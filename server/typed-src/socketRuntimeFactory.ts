// Builds one socket runtime per process and wires its domain modules into the object the socket handlers consume.

import { reassignHostIfNeeded, runRoomTimer } from './socketRuntimeHelpers.js';
import {
  AUCTION_WATCHDOG_INTERVAL_MS,
  DISCONNECT_GRACE_MS,
  EMPTY_ROOM_GC_INTERVAL_MS,
  IDLE_SEAT_SWEEP_INTERVAL_MS,
  TRADE_EXPIRY_SWEEP_INTERVAL_MS
} from './socketRuntimeConstants.js';

import type { AccountStore } from './accountStore.js';
import type { AchievementStore } from './achievementStore.js';
import type { AuthoritativeRoomStore } from './authoritativeStore.js';
import type { createDrainController } from './drainController.js';
import type { createMaintenanceAccess } from './maintenanceAccess.js';
import type { MaintenanceSnapshot } from './maintenanceState.js';
import type { MatchStore } from './matchStore.js';
import type { createMetricsRegistry } from './metricsRegistry.js';
import type { createRoomPresenceRuntime as buildPresenceRuntime } from './roomPresenceRuntime.js';
import type { RoomGame, RoomPlayer } from './rooms.js';
import type { SocialStore } from './socialStore.js';
import type { SocketEventListenerDependencies } from './socketEventListener.js';
import type { createSocialApi } from './socketSocialApi.js';
import type { TelemetryStore } from './telemetryModule.js';

type Timer = ReturnType<typeof setTimeout>;
type SetTimer = (callback: () => void, delay: number) => Timer;
type ClearTimer = (handle: Timer | null | undefined) => void;
type PresenceOptions = Parameters<typeof buildPresenceRuntime<Timer>>[0];
type Presence = ReturnType<typeof buildPresenceRuntime<Timer>>;
type PresenceRoom = Parameters<PresenceOptions['emitRoomState']>[0];
type Room = PresenceRoom & {
  hostId: string | null;
  matchFinished?: boolean;
  statsRecorded?: boolean;
  recoveryHostId?: string | null;
  game: PresenceRoom['game'] & Pick<RoomGame, 'getPlayerById'>;
  hasConnectedHumans(): boolean;
};
type MaybeRoom = Room | null | undefined;
type Rooms = Omit<PresenceOptions['roomManager'], 'rooms'> & {
  rooms: ReadonlyMap<string, Room>;
  setRoomDestroyer?(destroyRoom: (room: Room) => void): unknown;
};
type Payload = Record<string, unknown>;
type Ack = { success: boolean; error?: string; code?: string };
type SocketId = { id: string };
type SeatSocket = SocketId & { rooms: Iterable<string>; leave(room: string): unknown; emit(event: string, value: unknown): unknown };
type Account = { id: string };
type PublicBotStatus = { state: string; revision: number; reason: string | null };
type Advisor = {
  subscribeProviderStatus?(listener: (status: unknown) => void): () => unknown;
};
type AppIo = {
  emit(event: string, payload: unknown): unknown;
  in(room: string): { emit(event: string, payload: unknown): unknown };
};
type PublishRoom = (room: PresenceRoom | null | undefined, options?: { alreadyCommitted?: boolean }) => void;
type RemoveSeat = (room: PresenceRoom, player: RoomPlayer, reason: string, preventRejoin?: boolean) => boolean;
type CommitRoom = (room: Room) => unknown;
type LiveActions = NonNullable<SocketEventListenerDependencies['actions']> & {
  deferBroadcast(room: Room): boolean;
  afterCommit(room: Room, effect: () => void): void;
};
type RuntimeServices = {
  io: AppIo;
  roomManager: Rooms;
  accountStore: AccountStore;
  socialStore: SocialStore;
  matchStore: MatchStore;
  achievementStore: AchievementStore;
  telemetryStore?: TelemetryStore;
  botAdvisor?: Advisor | null;
  social: ReturnType<typeof createSocialApi>;
  maintenance?: ReturnType<typeof createDrainController>;
  maintenanceAccess?: ReturnType<typeof createMaintenanceAccess>;
  metrics?: ReturnType<typeof createMetricsRegistry>;
  authoritativeStore?: AuthoritativeRoomStore;
  pubsubAdapter?: { close?(): unknown };
};
type RuntimeDependencies = RuntimeServices & {
  setTimeout?: SetTimer;
  clearTimeout?: ClearTimer;
  setInterval?: SetTimer;
  clearInterval?: ClearTimer;
  now?: () => number;
  disconnectGraceMs?: unknown;
  commitLiveRound?: CommitRoom | null;
  onLiveRoundFailure?: (error: unknown) => never;
};
type RuntimeDomainMethods = {
  emitRoomState: PublishRoom;
  emitPendingInteractions(room: Room, socket: SeatSocket, player: RoomPlayer | null | undefined): void;
  getRoomForSocket(socket: SocketId, callback?: unknown): MaybeRoom;
  scheduleRoomsUpdated(): void;
  botProviderStatus(): PublicBotStatus;
  acceptRoomInvite(socket: SeatSocket, account: Account, invite: unknown, payload: Payload): Ack;
  cachedContractCancel(room: Room, socket: SocketId, payload: Payload): Ack | null;
  cacheContractCancel(room: Room, socket: SocketId, payload: Payload, result: Ack, contractId?: string | null): void;
  clearDisconnectTimer(clientId: string, room: MaybeRoom, options?: { reconnected?: boolean }): unknown;
  destroyRoom(room: MaybeRoom): unknown;
  detachSocketFromOtherRoom(socket: SocketId, room: Room): unknown;
  leaveAllGameRooms(socket: SeatSocket): unknown;
  releaseSocketSeats(socket: SocketId): unknown;
  handleSocketDisconnect(socket: SocketId): unknown;
  resolveSeatExitObligations(room: Room, player: RoomPlayer, reason: string): Ack | null | undefined;
  removeSeatForReason: RemoveSeat;
  resumeRecoveredSeatTimers(room: Room): void;
  scheduleAuctionFinish(room: Room): void;
  scheduleBotAuction(room: Room): void;
  scheduleBotTurn(room: Room): void;
  emptyRoomGcTick(): void;
  auctionWatchdogTick(): void;
  tradeExpirySweepTick(): void;
};
type VoteRuntime = {
  startRoomVoteKick(socket: SocketId, payload: Payload): Ack;
  castRoomVoteKick(socket: SocketId, payload: Payload): Ack;
  reconcileRoomVoteKick(room: Room): unknown;
  clearRoom(roomCode: string): unknown;
};
type SocketMaintenanceState = MaintenanceSnapshot & { bypass: boolean };
type Gate = {
  maintenanceSnapshot(): MaintenanceSnapshot;
  maintenanceBypass(socket: SocketId, account?: Account | null): boolean;
  canCreateRoom(socket: SocketId, account?: Account | null): boolean;
  canStartRound(socket: SocketId, account?: Account | null): boolean;
  canJoinRoom(socket: SocketId, account?: Account | null, options?: { reconnecting?: boolean }): boolean;
  maintenanceStateFor(socket: SocketId, snapshot?: MaintenanceSnapshot): SocketMaintenanceState;
  emitMaintenanceState(socket: SeatSocket, snapshot?: MaintenanceSnapshot): void;
  broadcastMaintenanceState(snapshot?: MaintenanceSnapshot): void;
  lockoutRefusal(socket: SocketId, pausedError?: string): Ack & { maintenance: SocketMaintenanceState };
};
type InitializedRuntime = {
  roomManager: Rooms;
  adminIds?: string[];
};
type FactoryContext = RuntimeServices & Partial<RuntimeDomainMethods> & Partial<Gate> & {
  setTimeoutFn: SetTimer;
  clearTimeoutFn: ClearTimer;
  setIntervalFn: SetTimer;
  clearIntervalFn: ClearTimer;
  now(): number;
  disconnectGraceMs: number;
  auctionTimers: Map<string, Timer>;
  disconnectTimers: Map<string, unknown>;
  botTimers: Map<string, Timer>;
  botDecisionLocks: Map<string, object>;
  botDecisionWatchdogs: Map<string, Timer>;
  sponsorshipRechecks: Map<string, { sponsorship: object; handle: Timer | null }>;
  auctionBotTimers: Map<string, Timer>;
  auctionDecisionLocks: Set<string>;
  auctionEvaluations: Map<string, Map<string, unknown>>;
  auctionIds: WeakMap<object, number>;
  nextAuctionId: number;
  roomsUpdatedTimer: Timer | null;
  commitLiveRound?: CommitRoom;
  liveRoundActions?: LiveActions;
  roomPresenceRuntime?: Presence;
  roomVoteKickRuntime?: VoteRuntime;
  recoverRoomIfReady?(room: Room): boolean;
  runtime?: InitializedRuntime;
};
type FactoryBindings = {
  createRoomPresenceRuntime: typeof buildPresenceRuntime<Timer>;
  installDomains(ctx: FactoryContext): void;
  createLiveRoundActions(options: {
    roomManager: Rooms; now(): number; commit: CommitRoom;
    beforeBroadcast(room: Room): void; onFailure?: RuntimeDependencies['onLiveRoundFailure'];
  }): LiveActions;
  createRoomVoteKickRuntime(options: {
    io: AppIo; roomManager: Rooms; runRoomTimer: typeof runRoomTimer;
    setTimeoutFn: SetTimer; clearTimeoutFn: ClearTimer; now(): number; removeSeatForReason: RemoveSeat;
  }): VoteRuntime;
  createMaintenanceGate(options: Pick<RuntimeServices, 'io' | 'maintenance' | 'maintenanceAccess' | 'social'> & {
    getAdminIds(): string[] | undefined;
  }): Gate;
  safeBotProviderStatus(status: unknown): PublicBotStatus;
};

export function createRuntime(deps: RuntimeDependencies, {
  installDomains, createLiveRoundActions, createRoomPresenceRuntime, createRoomVoteKickRuntime,
  createMaintenanceGate, safeBotProviderStatus,
}: FactoryBindings) {
  const { io, roomManager, accountStore, socialStore, matchStore, achievementStore, telemetryStore, botAdvisor, social, maintenance, maintenanceAccess, metrics, authoritativeStore, pubsubAdapter } = deps;
  const setTimeoutFn = deps.setTimeout || globalThis.setTimeout;
  // Existing registries use null for an unarmed timer, which Node's
  // cancellation functions ignore even though their declarations omit it.
  const clearTimeoutFn = deps.clearTimeout || (globalThis.clearTimeout as ClearTimer);
  const setIntervalFn = deps.setInterval || globalThis.setInterval;
  const clearIntervalFn = deps.clearInterval || (globalThis.clearInterval as ClearTimer);
  const now = deps.now || (() => Date.now());
  const configuredDisconnectGrace = Number(deps.disconnectGraceMs);
  const disconnectGraceMs = Number.isFinite(configuredDisconnectGrace) && configuredDisconnectGrace > 0
    ? Math.max(1, Math.floor(configuredDisconnectGrace))
    : DISCONNECT_GRACE_MS;

  // One shared context carries the injected dependencies, the timer registries
  // and every domain method; domains call each other through it so no module
  // needs to import another and no import cycle can form.
  const shared: FactoryContext = {
    io, roomManager, accountStore, socialStore, matchStore, achievementStore,
    telemetryStore, botAdvisor, social, maintenance, maintenanceAccess, metrics,
    authoritativeStore, pubsubAdapter,
    setTimeoutFn, clearTimeoutFn, setIntervalFn, clearIntervalFn, now, disconnectGraceMs,
    auctionTimers: new Map(),
    disconnectTimers: new Map(),
    botTimers: new Map(),
    // Room code: the token of the decision that owns the lock.
    botDecisionLocks: new Map(),
    // Room code: the watchdog timer of the decision that holds the lock, so a
    // room teardown can stop it.
    botDecisionWatchdogs: new Map(),
    // Room code: the one-shot re-check of a bot buyer's open sponsorship.
    sponsorshipRechecks: new Map(),
    // Auction decisions belong to a specific bot AND auction instance. A room-wide
    // lock serialized remote AI calls, letting one 4s request starve other bots
    // during the 5s bid window.
    auctionBotTimers: new Map(),
    auctionDecisionLocks: new Set(),
    auctionEvaluations: new Map(),
    auctionIds: new WeakMap(),
    nextAuctionId: 0,
    roomsUpdatedTimer: null
  };

  if (deps.commitLiveRound) {
    shared.commitLiveRound = deps.commitLiveRound;
    shared.liveRoundActions = createLiveRoundActions({
      roomManager, now, commit: shared.commitLiveRound,
      beforeBroadcast: room => shared.emitRoomState!(room, { alreadyCommitted: true }),
      onFailure: deps.onLiveRoundFailure,
    });
  }
  const recoveryTimers = new Map<string, Timer>();

  installDomains(shared);
  // Until the last legacy domains are typed, their mutating installer is the
  // boundary that establishes these callbacks on the same shared object.
  const ctx = shared as FactoryContext & RuntimeDomainMethods;

  ctx.roomPresenceRuntime = createRoomPresenceRuntime({
    roomManager,
    runRoomTimer,
    setTimeoutFn,
    clearTimeoutFn,
    now,
    emitRoomState: ctx.emitRoomState,
    removeSeatForReason: ctx.removeSeatForReason,
  });

  ctx.roomVoteKickRuntime = createRoomVoteKickRuntime({
    io,
    roomManager,
    runRoomTimer,
    setTimeoutFn,
    clearTimeoutFn,
    now,
    removeSeatForReason: ctx.removeSeatForReason,
  });

  const unsubscribeBotProviderStatus = typeof botAdvisor?.subscribeProviderStatus === 'function'
    ? botAdvisor.subscribeProviderStatus(status => io.emit('bot-provider-status', safeBotProviderStatus(status)))
    : null;

  const {
    maintenanceSnapshot, maintenanceBypass, canCreateRoom, canStartRound, canJoinRoom,
    maintenanceStateFor, emitMaintenanceState, broadcastMaintenanceState, lockoutRefusal
  } = createMaintenanceGate({ io, maintenance, maintenanceAccess, social, getAdminIds: () => (runtime as InitializedRuntime).adminIds });

  Object.assign(ctx, {
    maintenanceSnapshot, maintenanceBypass, canCreateRoom, canStartRound, canJoinRoom,
    maintenanceStateFor, emitMaintenanceState, broadcastMaintenanceState, lockoutRefusal
  });

  const runtime = {
    acceptRoomInvite: ctx.acceptRoomInvite,
    accountStore,
    authoritativeStore,
    achievementStore,
    cachedContractCancel: ctx.cachedContractCancel,
    cacheContractCancel: ctx.cacheContractCancel,
    clearDisconnectTimer: ctx.clearDisconnectTimer,
    destroyRoom: ctx.destroyRoom,
    detachSocketFromOtherRoom: ctx.detachSocketFromOtherRoom,
    releaseSocketSeats: ctx.releaseSocketSeats,
    getRoomForSocket: ctx.getRoomForSocket,
    handleSocketDisconnect: ctx.handleSocketDisconnect,
    resolveSeatExitObligations: ctx.resolveSeatExitObligations,
    io,
    leaveAllGameRooms: ctx.leaveAllGameRooms,
    matchStore,
    metrics,
    maintenance,
    pubsubAdapter,
    maintenanceSnapshot,
    maintenanceBypass,
    maintenanceStateFor,
    emitMaintenanceState,
    broadcastMaintenanceState,
    lockoutRefusal,
    canCreateRoom,
    canStartRound,
    canJoinRoom,
    botProviderStatus: ctx.botProviderStatus,
    unsubscribeBotProviderStatus,
    // Shutdown hook: stops every background interval (rooms GC, auction watchdog, idle seats, trade expiry).
    dispose: stopBackgroundTimers,
    now,
    telemetryStore,
    reassignHostIfNeeded,
    roomManager,
    scheduleAuctionFinish: ctx.scheduleAuctionFinish,
    scheduleBotAuction: ctx.scheduleBotAuction,
    scheduleBotTurn: ctx.scheduleBotTurn,
    scheduleRoomsUpdated: ctx.scheduleRoomsUpdated,
    social,
    socialStore,
    emitPendingInteractions: ctx.emitPendingInteractions,
    emitRoomState: ctx.emitRoomState,
    liveRoundActions: ctx.liveRoundActions,
    afterRoomCommit: ctx.liveRoundActions?.afterCommit,
    setPlayerPresence: ctx.roomPresenceRuntime.setPlayerPresence,
    noteSocketEvent: ctx.roomPresenceRuntime.noteSocketEvent,
    sweepIdleSeats: ctx.roomPresenceRuntime.sweepIdleSeats,
    startRoomVoteKick: ctx.roomVoteKickRuntime.startRoomVoteKick,
    castRoomVoteKick: ctx.roomVoteKickRuntime.castRoomVoteKick
  };
  ctx.runtime = runtime;
  function hasDisconnectedHumanSeat(room: Room) {
    return room.game.players.some(player => {
      if (player.isBot) return false;
      if (player.bankrupt) return false;
      return player.disconnected;
    });
  }

  ctx.recoverRoomIfReady = (room: Room) => {
    if (!room.recoveringUntil) return true;
    if (!room.hasConnectedHumans()) return false;
    if (now() < room.recoveringUntil && hasDisconnectedHumanSeat(room)) return false;
    clearTimeoutFn(recoveryTimers.get(room.roomCode));
    recoveryTimers.delete(room.roomCode);
    const previousHost = room.game.getPlayerById(room.recoveryHostId);
    if (previousHost && !previousHost.disconnected && !previousHost.bankrupt) {
      room.hostId = previousHost.id;
      room.game.players.forEach(player => { player.isHost = player.id === room.hostId; });
    }
    delete room.recoveringUntil;
    delete room.recoveryHostId;
    ctx.resumeRecoveredSeatTimers(room);
    ctx.scheduleAuctionFinish(room);
    return true;
  };

  for (const room of roomManager.rooms.values()) {
    if (ctx.commitLiveRound && room.matchFinished && !room.statsRecorded) {
      ctx.emitRoomState(room, { alreadyCommitted: true });
    }
    if (!room.recoveringUntil) continue;
    const timer = setTimeoutFn(() => {
      recoveryTimers.delete(room.roomCode);
      if (roomManager.getRoom(room.roomCode) === room) ctx.emitRoomState(room);
    }, Math.max(0, room.recoveringUntil - now()));
    recoveryTimers.set(room.roomCode, timer);
    timer?.unref?.();
  }

  roomManager.setRoomDestroyer?.(ctx.destroyRoom);
  const emptyRoomGcTimer = setIntervalFn(() => runRoomTimer('empty-room-gc', '*', ctx.emptyRoomGcTick), EMPTY_ROOM_GC_INTERVAL_MS);
  emptyRoomGcTimer?.unref?.();
  const auctionWatchdogTimer = setIntervalFn(() => runRoomTimer('auction-watchdog', '*', ctx.auctionWatchdogTick), AUCTION_WATCHDOG_INTERVAL_MS);
  auctionWatchdogTimer?.unref?.();
  const idleSeatSweepTimer = setIntervalFn(() => runRoomTimer('idle-seat-sweep', '*', () => ctx.roomPresenceRuntime!.sweepIdleSeats()), IDLE_SEAT_SWEEP_INTERVAL_MS);
  idleSeatSweepTimer?.unref?.();
  const tradeExpirySweepTimer = setIntervalFn(() => runRoomTimer('trade-expiry-sweep', '*', ctx.tradeExpirySweepTick), TRADE_EXPIRY_SWEEP_INTERVAL_MS);
  tradeExpirySweepTimer?.unref?.();

  function stopBackgroundTimers() {
    recoveryTimers.forEach(timer => clearTimeoutFn(timer));
    [emptyRoomGcTimer, auctionWatchdogTimer, idleSeatSweepTimer, tradeExpirySweepTimer].forEach(timer => clearIntervalFn(timer));
  }

  return runtime;
}
