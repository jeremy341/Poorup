// Room-invite acceptance with all-or-nothing lobby roster rollback, and the contract-cancel request-id memo.

import { normalizeClientId, normalizeAvatarGrid } from './roomSetup.js';
import { normalizeRequestId } from '../requestId.js';

import type { AccountRecord } from './accountTypes.js';
import type { RoomGame, RoomPlayer, Room } from './rooms.js';
import type { SocialStore } from './socialStore.js';

type InviteAccount = Pick<AccountRecord, 'id' | 'displayName' | 'color' | 'avatarGrid'>;
type StoredInvite = ReturnType<SocialStore['getInvite']> | undefined;
type InviteResponse = ReturnType<SocialStore['respondInvite']>;
type InvitePayload = { inviteId?: unknown; clientId?: unknown };
type InviteRefusal = { success: boolean; error?: string; code?: string; maintenance?: unknown };
type InviteAck = InviteResponse | InviteRefusal | (InviteResponse & { roomId: string; roomCode: string | null; visibility: string });
type InviteSocket = { id: string; join(roomCode: string): unknown };
type InviteRoom = Pick<Room, 'publicId' | 'visibility' | 'hostId' | 'lobbyHasFreeSeat' | 'addOrReconnectPlayer'> & {
  roomCode: string;
  game: Pick<RoomGame, 'players' | 'started' | 'getPlayerByClient'>;
};

type ContractReceipt = { success: boolean; error?: string };
type ContractCancelMemo = { contractId?: string | null; result?: ContractReceipt | null; success?: boolean; error?: string };
type CancelMemoStore = {
  has(key: string): boolean;
  get(key: string): ContractCancelMemo | undefined;
  set(key: string, value: ContractCancelMemo): unknown;
};
type ReadCancelRoom = {
  game: { contractTransactions?: Pick<CancelMemoStore, 'has' | 'get'>; pendingPlayerContract?: { id?: string | number } | null };
};
type WriteCancelRoom = { game: { contractTransactions: Pick<CancelMemoStore, 'set'> } };
type CancelPayload = { requestId?: unknown; contractId?: unknown } | null | undefined;

export type InvitesDomain<Socket extends InviteSocket = InviteSocket, Account extends InviteAccount = InviteAccount> = {
  acceptRoomInvite(socket: Socket, account: Account, invite: StoredInvite, payload: InvitePayload): InviteAck;
  cachedContractCancel(room: ReadCancelRoom, socket: Pick<InviteSocket, 'id'>, payload: CancelPayload): ContractCancelMemo | ContractReceipt | null;
  cacheContractCancel(room: WriteCancelRoom, socket: Pick<InviteSocket, 'id'>, payload: CancelPayload, result: ContractReceipt, contractId?: string | number | null): void;
};
export type InvitesContext<ManagedRoom extends InviteRoom = InviteRoom, Socket extends InviteSocket = InviteSocket, Account extends InviteAccount = InviteAccount> =
  Partial<InvitesDomain<Socket, Account>> & {
    io: { in(roomCode: string): { emit(event: string, data: unknown): unknown } };
    roomManager: {
      getRoomByPublicId(publicId: unknown): ManagedRoom | null | undefined;
      getRoom(roomCode: unknown): ManagedRoom | null | undefined;
      identitySeatElsewhere(room: ManagedRoom, identity: { clientId: string; accountId: string; socketId: string }): string | null | undefined;
      socketRoom: Map<string, ManagedRoom>;
    };
    socialStore: Pick<SocialStore, 'respondInvite'>;
    social: { emitSocialUpdate(accountId: string): unknown };
    canJoinRoom(socket: Socket, account: Account, options: { reconnecting: boolean }): boolean;
    lockoutRefusal(socket: Socket): InviteRefusal;
    detachSocketFromOtherRoom(socket: Socket, room: ManagedRoom): void;
    leaveAllGameRooms(socket: Socket): void;
    clearDisconnectTimer(clientId: string, room: ManagedRoom): void;
    emitRoomState(room: ManagedRoom): void;
    emitPendingInteractions(room: ManagedRoom, socket: Socket, player: RoomPlayer): void;
  };

export function createInvitesDomain<ManagedRoom extends InviteRoom, Socket extends InviteSocket, Account extends InviteAccount>(
  ctx: InvitesContext<ManagedRoom, Socket, Account>
) {
  const { io, roomManager, socialStore, social } = ctx;

  function validateInvite(account: Account, invite: NonNullable<StoredInvite>, payload: InvitePayload): InviteRefusal | null {
    if (String(payload?.inviteId || '') !== String(invite.id || '')) return { success: false, error: 'That room invite is no longer valid.' };
    const expiresAt = Date.parse((invite.expiresAt || '') as string);
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      // Mark the stale record before doing any seat mutation, or an
      // invite that expired between lookup and acceptance could still join a
      // room even though the response returned an expiry error.
      socialStore.respondInvite(account.id, invite.id, true);
      return { success: false, error: 'That room invite has expired.' };
    }
    return null;
  }

  // Accept-branch of respond-room-invite: gate order, seat transfer, and ack
  // shape are pinned by server/rooms.test.js. Returns the ack payload so the
  // handler stays a validate, then delegate, then respond flow.
  function acceptRoomInvite(socket: Socket, account: Account, invite: StoredInvite, payload: InvitePayload): InviteAck {
    if (!invite) return { success: false, error: 'That room invite has expired.' };
    const refusal = validateInvite(account, invite, payload);
    if (refusal) return refusal;
    const room = invite.roomId
      ? roomManager.getRoomByPublicId(invite.roomId)
      : roomManager.getRoom(invite.roomCode);
    if (!room) return { success: false, error: 'That room no longer exists.' };
    if (invite.roomId && room.publicId !== invite.roomId) return { success: false, error: 'That room invite is no longer valid.' };
    if (room.game.started) return { success: false, error: 'That round has already started.' };
    const clientId = normalizeClientId(payload.clientId);
    if (!clientId) return { success: false, error: 'A client session is required to join.' };
    if (!ctx.canJoinRoom(socket, account, { reconnecting: Boolean(room.game.getPlayerByClient(clientId)) })) return ctx.lockoutRefusal(socket);
    // The same capacity rule join-room uses: every retained lobby seat counts.
    if (!room.lobbyHasFreeSeat()) return { success: false, error: 'That room is full.' };
    return joinRoomViaInvite(socket, account, room, payload);
  }

  function seatRefusal(socket: Socket, account: Account, room: ManagedRoom, clientId: string): InviteRefusal | null {
    const existing = room.game.getPlayerByClient(clientId);
    if (existing?.socketId && existing.socketId !== socket.id && !existing.disconnected) {
      return { success: false, error: 'That seat is already in use.' };
    }
    const seatConflict = roomManager.identitySeatElsewhere(room, { clientId, accountId: account.id, socketId: socket.id });
    if (seatConflict) return { success: false, error: seatConflict };
    return null;
  }

  function joinRoomViaInvite(socket: Socket, account: Account, room: ManagedRoom, payload: InvitePayload): InviteAck {
    const clientId = normalizeClientId(payload.clientId);
    const conflict = seatRefusal(socket, account, room, clientId);
    if (conflict) return conflict;
    // The lobby as it is before the seat is staged: the seat that is about to
    // be added, the host seat it may take over and the bot roster it may
    // change. A refused invite gives all of it back.
    const rosterBefore = snapshotLobbyRoster(room);
    const socketRoomBefore = roomManager.socketRoom.get(socket.id) || null;
    let joined: ReturnType<InviteRoom['addOrReconnectPlayer']>;
    try {
      joined = room.addOrReconnectPlayer({
        clientId,
        socketId: socket.id,
        nickname: account.displayName,
        color: account.color,
        avatarGrid: normalizeAvatarGrid(account.avatarGrid),
        accountId: account.id
      });
    } catch (error) {
      console.error('Invite seating failed for room', room.roomCode, error);
      restoreLobbyRoster(room, rosterBefore);
      return { success: false, error: 'That seat could not be prepared. Please try again.' };
    }
    if (!joined.success) {
      restoreLobbyRoster(room, rosterBefore);
      return { success: false, error: joined.error };
    }
    // Validate and consume the invite while the source room is still intact. If the record was declined or expired concurrently, or the store
    // failed, the staged target seat is rolled back and the source socket is untouched: a failed invite never leaves a live seat behind.
    let result: InviteResponse;
    try {
      result = socialStore.respondInvite(account.id, payload.inviteId, true);
      if (!result.success) {
        restoreLobbyRoster(room, rosterBefore);
        return result;
      }
      transferSocket(socket, room, clientId);
    } catch (error) {
      console.error('Invite acceptance failed for room', room.roomCode, error);
      restoreLobbyRoster(room, rosterBefore);
      if (socketRoomBefore) roomManager.socketRoom.set(socket.id, socketRoomBefore);
      else roomManager.socketRoom.delete(socket.id);
      return { success: false, error: 'That room invite could not be accepted. Please try again.' };
    }
    social.emitSocialUpdate(account.id);
    ctx.emitRoomState(room);
    io.in(room.roomCode).emit('system-message', { text: account.displayName + ' joined from a room invite.' });
    ctx.emitPendingInteractions(room, socket, joined.player);
    return { ...result, roomId: room.publicId, roomCode: room.visibility === 'private' ? room.roomCode : null, visibility: room.visibility };
  }

  function transferSocket(socket: Socket, room: ManagedRoom, clientId: string) {
    ctx.detachSocketFromOtherRoom(socket, room);
    ctx.leaveAllGameRooms(socket);
    ctx.clearDisconnectTimer(clientId, room);
    roomManager.socketRoom.set(socket.id, room);
    socket.join(room.roomCode);
  }

  // The lobby roster as it is right now: every seat with the fields a seat
  // carries, plus the host seat. An invite that fails gives all of it back.
  function snapshotLobbyRoster(room: ManagedRoom) {
    return {
      players: room.game.players.map(player => ({ player, props: { ...player } })),
      hostId: room.hostId
    };
  }

  function restoreLobbyRoster(room: ManagedRoom, snapshot: ReturnType<typeof snapshotLobbyRoster>) {
    const roster = room.game.players;
    roster.length = 0;
    snapshot.players.forEach(entry => {
      const player = entry.player;
      Object.keys(player).forEach(key => {
        if (!(key in entry.props)) delete player[key];
      });
      Object.assign(player, entry.props);
      roster.push(player);
    });
    room.hostId = snapshot.hostId;
    roster.forEach(player => { player.isHost = player.id === snapshot.hostId; });
  }

  function contractCancelKey(socket: Pick<InviteSocket, 'id'>, payload: CancelPayload) {
    const requestId = normalizeRequestId(payload?.requestId);
    if (!requestId) return null;
    return `${socket.id}:cancel:${requestId}`;
  }

  // The memo records which contract the cancel settled, as the contract
  // response memo does: a reused request id must not report a cancel for a
  // different contract that is still pending.
  function cachedContractCancel(room: ReadCancelRoom, socket: Pick<InviteSocket, 'id'>, payload: CancelPayload) {
    const key = contractCancelKey(socket, payload);
    if (!key) return null;
    if (!room.game.contractTransactions?.has(key)) return null;
    const memo = room.game.contractTransactions.get(key);
    return cachedContractCancelMemoResponse(room, payload, memo);
  }

  function cachedContractCancelMemoResponse(room: ReadCancelRoom, payload: CancelPayload, memo: ContractCancelMemo | undefined) {
    // An evicted id answers with the map's terminal rejection.
    if (memo && memo.result === undefined && memo.error) return memo;
    if (!cancelMatches(room, payload, memo)) return null;
    return memo?.result ?? null;
  }

  function cancelMatches(room: ReadCancelRoom, payload: CancelPayload, memo: ContractCancelMemo | undefined) {
    if (payload?.contractId) return String(payload.contractId) === memo?.contractId;
    return !room.game.pendingPlayerContract?.id;
  }

  function cacheContractCancel(
    room: WriteCancelRoom, socket: Pick<InviteSocket, 'id'>, payload: CancelPayload, result: ContractReceipt, contractId: string | number | null = null
  ) {
    const key = contractCancelKey(socket, payload);
    if (key) room.game.contractTransactions.set(key, { contractId: contractId ? String(contractId) : null, result });
  }

  Object.assign(ctx, {
    acceptRoomInvite,
    cachedContractCancel,
    cacheContractCancel
  } satisfies InvitesDomain<Socket, Account>);
}
