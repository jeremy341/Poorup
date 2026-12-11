// Seat lifecycle, reconnect grace, room teardown and the background sweeps that collect empty rooms and stale trades.

import { AUCTION_DURATION_MS } from '../gameLogic.js';
import { ensureRoomHost } from '../roomSeat.js';
import { noteReconnect } from '../opsTelemetry.js';
import { passPendingPurchaseForSeatRemoval, settleAfkPayment } from '../seatDeparture.js';
import { recordMatchStalledTelemetry, roomTelemetryVersions } from '../matchTelemetry.js';
import { reassignHostIfNeeded, runRoomTimer } from './socketRuntimeHelpers.js';
import {
  CANCELLED_OBLIGATIONS,
  EMPTY_ROOM_GRACE_PERIOD_MS,
  TRADE_OFFER_TTL_MS,
  disconnectTimerKey
} from './socketRuntimeConstants.js';

import type { RoomGame, RoomPlayer } from './rooms.js';
import type { RoomManager } from './roomManager.js';
import type { createSocialApi } from './socketSocialApi.js';

type SocketId = RoomPlayer['socketId'];
type Handle = ReturnType<typeof setTimeout>;
type Ack = { success?: boolean; error?: string; retryable?: boolean };
type ManagedRoom = NonNullable<ReturnType<RoomManager['getRoom']>>;
type Obligation = { fromPlayerId?: string; toPlayerId?: string };
type ObligationKey = 'pendingTrade' | 'pendingPlayerContract';
type SeatGame = RoomGame & {
  lastWinner?: RoomPlayer | null;
  pendingPayment?: { playerId?: string } | null;
  pendingPurchaseOffer?: { playerId?: string } | null;
  auction?: { active?: boolean; highestBidderId?: string | null; highestBid?: number; endsAt?: number } | null;
  pendingTrade?: Obligation | null;
  pendingPlayerContract?: Obligation | null;
  removePlayerBySocket(socketId: string): void;
  prepareCollateralForExit?(player: RoomPlayer): Ack | null | undefined;
  nonBankruptPlayers(): RoomPlayer[];
  endGame(player: RoomPlayer): void;
  removeQueuedPaymentsForPlayer?(playerId: string): unknown;
  clearSponsoredPurchaseForPlayer?(playerId: string): boolean;
  summarySponsoredPurchase(): unknown;
  expireStaleTrade?(timestamp: number, ttlMs: number): unknown;
  expireStaleContract?(timestamp: number, ttlMs: number): unknown;
};
type SeatRoom = ManagedRoom & { game: SeatGame; emptySince?: number | null };
type RoomMaybe = SeatRoom | null | undefined;
type SeatSocket = { id: string; rooms: Iterable<string>; leave(roomCode: string): unknown; emit(event: string, value: unknown): unknown };
type Timer = { room: SeatRoom; player: RoomPlayer; clientId: string; key: string; socketId: SocketId; deadline: number; handle: Handle | null; settleRetries?: number };
type SeatManager = Pick<RoomManager, 'disconnectPlayer' | 'removeRoomSeat'> & {
  getRoom(roomCode: string): RoomMaybe;
  getRoomBySocket(socketId: SocketId): RoomMaybe;
  liveSeatsOnSocket(socketId: string): Array<{ room: SeatRoom; player: RoomPlayer }>;
  rooms: Map<string, SeatRoom>;
  socketRoom: Map<string, SeatRoom>;
};
type SeatContext = {
  io: {
    sockets?: { sockets?: ReadonlyMap<SocketId, SeatSocket> };
    in(roomCode: string): { emit(event: string, value: unknown): unknown };
  };
  roomManager: SeatManager;
  telemetryStore?: unknown;
  social: Pick<ReturnType<typeof createSocialApi>, 'chatLastSent' | 'patrolRuns'>;
  metrics?: { incrementMetric?(key: string, dimensions: { scope: string }): unknown };
  now(): number;
  setTimeoutFn(callback: () => void, delay: number): Handle;
  clearTimeoutFn(handle: Handle | null | undefined): void;
  disconnectGraceMs: number;
  disconnectTimers: Map<string, Timer>;
  botTimers: Map<string, Handle>;
  botDecisionLocks: Set<string>;
  botDecisionWatchdogs: Map<string, Handle>;
  sponsorshipRechecks: Map<string, { handle: Handle }>;
  auctionDecisionLocks: Set<string>;
  auctionEvaluations: Map<string, unknown>;
  roomPresenceRuntime: { clearPlayer(room: SeatRoom, playerId: string): unknown; clearRoom(room: SeatRoom): unknown };
  roomVoteKickRuntime: { clearRoom(roomCode: string): unknown };
  scheduleRoomsUpdated(): void;
  emitRoomState(room: SeatRoom): void;
  scheduleAuctionFinish(room: SeatRoom): void;
  clearAuctionTimer(room: SeatRoom): void;
  clearBotAuctionTimersForRoom(roomCode: string): void;
  recordRoomActivityMetrics(): unknown;
  recordRoomStats(room: SeatRoom): unknown;
  commitLiveRound?(room: SeatRoom): unknown;
};

export function createSeatsDomain(ctx: SeatContext) {
  const { io, roomManager, telemetryStore, social, metrics, now, setTimeoutFn, clearTimeoutFn } = ctx;

  // Leave any previous game rooms, so no ghost updates arrive.
  function leaveAllGameRooms(socket: SeatSocket) {
    for (const joined of [...socket.rooms]) {
      if (joined !== socket.id) {
        socket.leave(joined);
      }
    }
  }

  // Drop this socket's seat in any room other than the one being joined:
  // lobby seats are removed outright, started-game seats become disconnected.
  function detachSocketFromOtherRoom(socket: Pick<SeatSocket, 'id'>, room: SeatRoom) {
    const oldRoom = roomManager.getRoomBySocket(socket.id);
    if (!oldRoom) return;
    if (oldRoom.roomCode === room.roomCode) return;
    const oldPlayer = oldRoom.getPlayerBySocket(socket.id);
    if (!oldPlayer) return;
    if (oldRoom.game.started) {
      detachStartedSeat(oldRoom, oldPlayer);
      return;
    }
    releaseLobbySeat(oldRoom, oldPlayer, socket.id);
  }

  function releaseLobbySeat(oldRoom: SeatRoom, oldPlayer: RoomPlayer, socketId: string) {
    oldRoom.game.removePlayerBySocket(socketId);
    // Lobby hosts that leave must hand the room over, or Start stays dead.
    reassignHostIfNeeded(oldRoom, oldPlayer.id);
    // A lobby nobody is left in has no one to come back to it.
    if (typeof oldRoom.hasHumanSeats === 'function' && !oldRoom.hasHumanSeats()) {
      destroyRoom(oldRoom);
      ctx.scheduleRoomsUpdated();
      return;
    }
    ctx.emitRoomState(oldRoom);
  }

  // Every live seat this socket holds, whichever room it is mapped to: lobby
  // seats are removed, started-game seats enter their grace window. Used when
  // the socket creates a new room.
  function releaseSocketSeats(socket: Pick<SeatSocket, 'id'>) {
    roomManager.liveSeatsOnSocket(socket.id).forEach(({ room, player }) => {
      if (room.game.started) detachStartedSeat(room, player);
      else releaseLobbySeat(room, player, socket.id);
    });
  }

  function detachStartedSeat(oldRoom: SeatRoom, oldPlayer: RoomPlayer) {
    scheduleDisconnect(oldRoom, oldPlayer.socketId, oldPlayer);
    if (!oldRoom.recoveringUntil) revokeAuctionLeadIfLeader(oldRoom, oldPlayer, 'disconnect');
    reassignHostIfNeeded(oldRoom, oldPlayer.id);
    ctx.emitRoomState(oldRoom);
  }

  function resolveSeatObligations(room: SeatRoom, player: RoomPlayer, reason: string) {
    const prepared = room.game.prepareCollateralForExit?.(player);
    if (prepared?.success === false) return prepared;
    if (room.game.pendingPayment?.playerId === player.id && !settleAfkPayment(room.game, player)) return { success: false };
    return resolveSeatExitObligations(room, player, reason);
  }

  // Shared by expiry and voluntary leave: a seat that leaves cancels the trade, contract and sponsorship it owns with the same announcement,
  // and auctions its pending purchase offer. Payment settlement stays with resolveSeatObligations, which only the expiry path runs.
  function resolveSeatExitObligations(room: SeatRoom, player: RoomPlayer, reason: string) {
    const prepared = room.game.prepareCollateralForExit?.(player);
    if (prepared?.success === false) return prepared;
    clearPendingObligations(room, room.game, player, reason);
    revokeAuctionLeadIfLeader(room, player, reason);
    resolvePendingPurchaseForLeaving(room, player);
    return { success: true };
  }

  function resolvePendingPurchaseForLeaving(room: SeatRoom, player: RoomPlayer) {
    if (room.game.pendingPurchaseOffer?.playerId !== player.id) return;
    const result = passPendingPurchaseForSeatRemoval(room.game, player);
    if (result.auctionStarted) ctx.scheduleAuctionFinish(room);
  }

  function seatRemovalMessage(player: RoomPlayer, reason: string) {
    if (reason === 'disconnect') return `${player.nickname} disconnected.`;
    if (reason === 'vote-kick') return `${player.nickname} was removed after the room vote-kick passed.`;
    return `${player.nickname} was removed for ${reason}.`;
  }

  function removeSeatForReason(room: SeatRoom, player: RoomPlayer, reason: string, preventRejoin = false) {
    const prepared = resolveSeatObligations(room, player, reason);
    if (prepared?.success === false) return false;
    const socket = io.sockets?.sockets?.get(player.socketId);
    const message = seatRemovalMessage(player, reason);
    const removed = roomManager.removeRoomSeat({
      clientId: player.clientId,
      socketId: player.socketId,
      reason,
      preventRejoin,
      room,
    });
    if (!removed.success) return false;
    socket?.emit('system-message', { text: message });
    ctx.roomPresenceRuntime.clearPlayer(room, player.id);
    socket?.leave(room.roomCode);
    ctx.emitRoomState(room);
    if (reason !== 'vote-kick') io.in(room.roomCode).emit('system-message', { text: message });
    ctx.scheduleRoomsUpdated();
    return true;
  }

  function dropDisconnectTimer(clientId: string, room: RoomMaybe) {
    if (!room) return null;
    const key = disconnectTimerKey(room.roomCode, clientId);
    const timer = ctx.disconnectTimers.get(key);
    if (!timer) return null;
    clearTimeoutFn(timer.handle);
    ctx.disconnectTimers.delete(key);
    return timer;
  }

  // The reconnect seam. A seat that lost its socket holds one disconnect timer, and every way back (restore-session, rejoin, create-room replay,
  // accepted invite) clears it once the seat is live, so a cleared timer on a live seat counts as one reconnect. Callers that clear it before attaching
  // the seat (the account-seat reclaim swaps the clientId first) say so with `reconnected`. Leaving and teardown never count.
  function clearDisconnectTimer(clientId: string, room: RoomMaybe, { reconnected = false } = {}) {
    const timer = dropDisconnectTimer(clientId, room);
    if (!timer) return;
    const seat = timer.player;
    if (seat && !seat.disconnected && seat.socketId) seat.disconnectedAt = 0;
    // Account-seat reclaim clears the old timer before attaching the new tab.
    // All other callers count only after the seat is live on its renewed socket.
    if (!reconnected) {
      if (!seat) return;
      if (seat.disconnected) return;
      if (!seat.socketId) return;
    }
    try { metrics?.incrementMetric?.('room-reconnects', { scope: 'seat' }); } catch { /* best effort */ }
    noteReconnect('recovered_within_grace');
  }

  function clearDisconnectTimersForRoom(room: RoomMaybe) {
    if (!room) return;
    room.game.players.forEach(player => {
      dropDisconnectTimer(player.clientId, room);
    });
  }

  // Shared teardown for rooms removed outside of the normal lifecycle (GC and
  // stale private-code reclaim): clears every timer keyed by this room and
  // drops it from the live map.
  function destroyRoom(room: RoomMaybe) {
    if (!room) return;
    const roomCode = room.roomCode;
    if (room.game?.started && !room.game?.lastWinner) recordMatchStalledTelemetry({ telemetryStore, room, telemetryVersions: roomTelemetryVersions(room) });
    // A match that ended but was never settled (the room was torn down before
    // its last broadcast) still owes the table a settlement.
    settleCompletedRoom(room);
    room.destroyed = true;
    ctx.commitLiveRound?.(room);
    ctx.clearAuctionTimer(room);
    ctx.roomPresenceRuntime.clearRoom(room);
    ctx.roomVoteKickRuntime.clearRoom(roomCode);
    clearDisconnectTimersForRoom(room);
    ctx.clearBotAuctionTimersForRoom(roomCode);
    clearTimeoutFn(ctx.botTimers.get(roomCode));
    ctx.botTimers.delete(roomCode);
    ctx.botDecisionLocks.delete(roomCode);
    clearTimeoutFn(ctx.botDecisionWatchdogs.get(roomCode));
    ctx.botDecisionWatchdogs.delete(roomCode);
    clearTimeoutFn(ctx.sponsorshipRechecks.get(roomCode)?.handle);
    ctx.sponsorshipRechecks.delete(roomCode);
    for (const botKey of ctx.auctionDecisionLocks) {
      if (botKey.startsWith(`${roomCode}:`)) ctx.auctionDecisionLocks.delete(botKey);
    }
    ctx.auctionEvaluations.delete(roomCode);
    // Drop the socket to room index for everyone still mapped to this room;
    // otherwise connected players keep acting on a zombie room that is gone
    // from the registry (getRoomBySocket would still resolve it).
    forgetSocketMappings(room);
    roomManager.rooms.delete(roomCode);
    ctx.recordRoomActivityMetrics();
  }

  function forgetSocketMappings(room: SeatRoom) {
    for (const [socketId, mappedRoom] of roomManager.socketRoom.entries()) {
      if (mappedRoom === room) roomManager.socketRoom.delete(socketId);
    }
  }

  // A finished match that was never settled is settled once, here. A store
  // outage must not stop the room from being torn down.
  function settleCompletedRoom(room: RoomMaybe) {
    if (!room?.game?.lastWinner || room.statsRecorded) return false;
    try {
      ctx.recordRoomStats(room);
    } catch (error) {
      console.error('settlement failed for room', room.roomCode, error);
    }
    return true;
  }

  function resumeRecoveredSeatTimers(room: SeatRoom) {
    for (const player of room.game.players) {
      if (player.isBot || !player.disconnected || player.bankrupt) continue;
      // A disconnected leader cannot hold an auction open or take payment.
      // Reconnect quarantine itself did not cancel anyone's committed bid.
      revokeAuctionLeadIfLeader(room, player, 'disconnect');
      scheduleDisconnect(room, null, player);
    }
  }

  function scheduleDisconnect(room: RoomMaybe, socketId: SocketId, disconnectedPlayer: RoomPlayer | null = null) {
    if (!room) return;
    const player = disconnectedPlayer || room.getPlayerBySocket(socketId);
    if (!player) return;
    dropDisconnectTimer(player.clientId, room);
    ctx.roomPresenceRuntime.clearPlayer(room, player.id);
    const droppedAt = now();
    const deadline = droppedAt + ctx.disconnectGraceMs;
    player.disconnected = true;
    // Readiness is an agreement from this connection, not a persisted seat property.
    player.ready = false;
    player.socketId = null;
    player.disconnectDeadline = deadline;
    // A lobby seat's grace restarts for ever, so the deadline cannot tell a
    // fresh drop from a ghost; the first drop time can.
    player.disconnectedAt = droppedAt;
    if (room.recoveringUntil) return;
    const key = disconnectTimerKey(room.roomCode, player.clientId);
    const timer: Timer = { room, player, clientId: player.clientId, key, socketId, deadline, handle: null };
    ctx.disconnectTimers.set(key, timer);
    scheduleDisconnectExpiry(timer);
  }

  function scheduleDisconnectExpiry(timer: Timer) {
    timer.handle = setTimeoutFn(() => runRoomTimer('disconnect-expiry', timer.room.roomCode, () => expireDisconnectedSeat(timer)), Math.max(0, timer.deadline - now()));
  }

  function currentDisconnectSeat(timer: Timer): { room: SeatRoom; player: RoomPlayer } | null {
    if (ctx.disconnectTimers.get(timer.key) !== timer) return null;
    const currentRoom = roomManager.getRoom(timer.room.roomCode);
    if (currentRoom !== timer.room) {
      ctx.disconnectTimers.delete(timer.key);
      return null;
    }
    const currentPlayer = currentRoom.game.getPlayerByClient(timer.clientId);
    if (currentPlayer !== timer.player) {
      ctx.disconnectTimers.delete(timer.key);
      return null;
    }
    if (currentPlayer.socketId !== null) {
      ctx.disconnectTimers.delete(timer.key);
      return null;
    }
    if (!currentPlayer.disconnected) {
      ctx.disconnectTimers.delete(timer.key);
      return null;
    }
    if (Number(currentPlayer.disconnectDeadline) !== timer.deadline) {
      ctx.disconnectTimers.delete(timer.key);
      return null;
    }
    return { room: currentRoom, player: currentPlayer };
  }

  function retryDisconnectExpiry(timer: Timer, currentRoom: SeatRoom, currentPlayer: RoomPlayer) {
    // A transactional settlement failure keeps the original seat/deadline
    // eligible for a bounded retry, rather than abandoning its expiry.
    // Retries back off from 1s to a 30s ceiling and announce once, so a
    // seat that cannot settle (a parked payment no bankruptcy path
    // resolves) cannot burn a 1s timer loop indefinitely while the table
    // waits on the ghost.
    timer.settleRetries = (timer.settleRetries || 0) + 1;
    if (timer.settleRetries === 5) {
      io.in(currentRoom.roomCode).emit('system-message', { text: `${currentPlayer.nickname}'s seat could not be settled after leaving. The table is waiting on a stalled settlement.` });
    }
    const retryDelay = Math.min(30_000, 1_000 * 2 ** Math.min(timer.settleRetries - 1, 5));
    timer.handle = setTimeoutFn(() => runRoomTimer('disconnect-expiry', timer.room.roomCode, () => expireDisconnectedSeat(timer)), retryDelay);
  }

  function expireDisconnectedSeat(timer: Timer) {
    const currentSeat = currentDisconnectSeat(timer);
    if (!currentSeat) return false;
    const { room: currentRoom, player: currentPlayer } = currentSeat;
    const remaining = timer.deadline - now();
    if (remaining > 0) {
      scheduleDisconnectExpiry(timer);
      return false;
    }

    if (!currentRoom.game.started) {
      // A lobby seat never times out on a dropped connection: the grace window
      // restarts, and the empty-room GC still reclaims a lobby nobody returns to.
      timer.deadline = now() + ctx.disconnectGraceMs;
      currentPlayer.disconnectDeadline = timer.deadline;
      scheduleDisconnectExpiry(timer);
      return false;
    }
    const removed = crownLoneSolventSeat(currentRoom, currentPlayer)
      || removeSeatForReason(currentRoom, currentPlayer, 'disconnect', false);
    if (!removed) {
      retryDisconnectExpiry(timer, currentRoom, currentPlayer);
      return false;
    }
    ctx.disconnectTimers.delete(timer.key);
    if (roomManager.getRoomBySocket(timer.socketId) === currentRoom) roomManager.socketRoom.delete(timer.socketId!);
    noteReconnect('grace_expired');
    return true;
  }

  // The last solvent seat keeps the table when its grace runs out: it is
  // crowned, not removed, so the winner stays on the seat list for the match
  // record. A seat that still owes a parked debt is removed as usual.
  function crownLoneSolventSeat(room: SeatRoom, player: RoomPlayer) {
    const game = room.game;
    if (!game.started || player.bankrupt) return false;
    if (game.pendingPayment?.playerId === player.id) return false;
    if (game.nonBankruptPlayers().some(other => other !== player)) return false;
    game.endGame(player);
    ensureRoomHost(room);
    ctx.emitRoomState(room);
    return true;
  }

  function revokeAuctionLeadIfLeader(room: SeatRoom, player: RoomPlayer, reason = 'disconnect') {
    const auction = room.game.auction;
    if (!auction?.active) return;
    if (auction.highestBidderId !== player.id) return;
    auction.highestBidderId = null;
    auction.highestBid = 0;
    const message = reason === 'disconnect'
      ? 'The highest bidder disconnected. The bid is reset.'
      : `${player.nickname} left the room. The highest bid is reset.`;
    io.in(room.roomCode).emit('system-message', { text: message });
    // Rivals bid against a lead that does not exist, so they get a fresh window.
    auction.endsAt = Math.max(Number(auction.endsAt) || 0, now() + AUCTION_DURATION_MS);
    ctx.scheduleAuctionFinish(room);
  }

  function obligationInvolvesPlayer(obligation: Obligation | null | undefined, playerId: string) {
    if (obligation?.fromPlayerId === playerId) return true;
    return obligation?.toPlayerId === playerId;
  }

  function clearPendingObligations(room: SeatRoom, game: SeatGame, player: RoomPlayer, reason: string) {
    const context = { room, game, player, reason };
    CANCELLED_OBLIGATIONS.forEach(obligation => cancelObligation(context, obligation));
    game.removeQueuedPaymentsForPlayer?.(player.id);
    if (game.clearSponsoredPurchaseForPlayer?.(player.id)) {
      io.in(room.roomCode).emit('sponsorship-update', { sponsorship: game.summarySponsoredPurchase() });
      io.in(room.roomCode).emit('system-message', { text: `${player.nickname}'s sponsorship reservation was released.` });
    }
  }

  function cancelObligation(context: { room: SeatRoom; game: SeatGame; player: RoomPlayer; reason: string }, obligation: { key: string; label: string }) {
    const game = context.game;
    const key = obligation.key as ObligationKey; // The shared list contains only the two pending offers.
    const pending = game[key];
    if (!obligationInvolvesPlayer(pending, context.player.id)) return;
    game[key] = null;
    const text = `A pending ${obligation.label} was cancelled due to ${context.reason}.`;
    io.in(context.room.roomCode).emit('system-message', { text });
  }

  // createdAt is stamped with the wall clock in proposeTrade, so compare with it.
  function tradeExpirySweepTick() {
    const at = Date.now();
    for (const room of roomManager.rooms.values()) {
      if (!room.game?.started || room.recoveringUntil) continue;
      // An unanswered trade or player contract gates the whole table, so both lapse.
      const staleTrade = room.game.expireStaleTrade?.(at, TRADE_OFFER_TTL_MS);
      const staleContract = room.game.expireStaleContract?.(at, TRADE_OFFER_TTL_MS);
      if (staleTrade || staleContract) ctx.emitRoomState(room);
    }
  }

  function emptyRoomGcTick() {
    const current = now();
    for (const [roomCode, room] of roomManager.rooms.entries()) {
      garbageCollectRoom(room, roomCode, current);
    }
  }

  function garbageCollectRoom(room: SeatRoom, roomCode: string, current: number) {
    // Bots and ghost seats must not keep a room alive.
    if (room.hasConnectedHumans()) {
      room.emptySince = null;
      return;
    }
    if (!room.emptySince) {
      room.emptySince = current;
      return;
    }
    if (current - room.emptySince <= EMPTY_ROOM_GRACE_PERIOD_MS) return;
    console.log(`Garbage collecting empty room: ${roomCode}`);
    destroyRoom(room);
    ctx.scheduleRoomsUpdated();
  }

  function handleSocketDisconnect(socket: Pick<SeatSocket, 'id'>) {
    social.chatLastSent.delete(socket.id);
    forgetPatrolRuns(socket.id);
    // Every live seat bound to this socket enters grace, including one left in
    // a room the socket is not mapped to; it must not stay live forever.
    const seats = roomManager.liveSeatsOnSocket(socket.id);
    roomManager.disconnectPlayer(socket.id);
    seats.forEach(({ room, player }) => {
      scheduleDisconnect(room, socket.id, player);
      // A disconnected leader cannot be paid out, and its frozen bid would keep
      // every rival from winning below it: the lead is released now, not at
      // grace expiry, which is long after the auction closes.
      if (room.game.started && !room.recoveringUntil) revokeAuctionLeadIfLeader(room, player, 'disconnect');
      reassignHostIfNeeded(room, player.id);
      ctx.emitRoomState(room);
    });
    console.log('Socket disconnected:', socket.id);
  }

  function forgetPatrolRuns(socketId: string) {
    social.patrolRuns.forEach((run, token) => {
      if (run.socketId === socketId && !run.settlementPending) social.patrolRuns.delete(token);
    });
  }

  Object.assign(ctx, {
    leaveAllGameRooms,
    detachSocketFromOtherRoom,
    releaseSocketSeats,
    resolveSeatExitObligations,
    removeSeatForReason,
    clearDisconnectTimer,
    destroyRoom,
    tradeExpirySweepTick,
    emptyRoomGcTick,
    handleSocketDisconnect,
    resumeRecoveredSeatTimers
  });
}
