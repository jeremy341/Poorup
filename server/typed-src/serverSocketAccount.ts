// The account and room-lifecycle socket domain: registration, login, session restore, public-room browsing, and the create, join,
// leave, set-setting and start-game handlers. Their guard chains follow the propertyApi.js style. Every ack payload, system message
// and emit order are a contract with the client (server/rooms.test.js pins the error strings and order).
import {
  normalizeClientId,
  normalizeRequestId,
  normalizeRoomCode,
  normalizeRoomId,
  normalizeAvatarGrid,
  buildRoomParticipant,
  buildCreateRoomRequest,
  validateCreateRoomRequest,
  validateJoinRoomRequest,
  toRoomCreationOptions,
  toJoinPlayerInfo
} from '../roomSetup.js';
import { reply } from '../socketHandlerSupport.js';
import { readAbuseLimits, readTrustedProxy, resolveClientAddress } from './serverConfig.js';
import { createAbuseBudgets, SOCKET_BUDGET_FAMILIES } from './abuseBudgets.js';
import { noteJoinRejection, noteJoinSuccess, noteRateLimit, noteRoomCreated, noteRoundStarted } from '../opsTelemetry.js';
import { withAdminFlag } from '../analyticsApi.js';
import { RATE_LIMITED_CODE, RATE_LIMITED_MESSAGE, peerBucketKey, pruneWindowBuckets, windowBucket, type WindowBucket } from './rateBuckets.js';

import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import type { Listener } from './socketEventListener.js';
import type { AccountStore } from './accountStore.js';
import type { AccountRecord, AvatarGrid } from './accountTypes.js';

type Payload = Record<string, unknown>;
type Callback = unknown;
type Ack = { success?: boolean; code?: string; error?: unknown; dueAt?: unknown; requestId?: unknown };
type AccountIdentity = { id: string; displayName?: string; color?: string; avatarGrid?: unknown; accountDeactivated?: boolean };
type OwnerAccount = AccountIdentity & { displayName: string; color: string };
type OwnerAck = Ack & { account?: OwnerAccount; sessionToken?: string };
type Visibility = 'public' | 'private';
type BudgetConfig = { limit: number; windowMs: number };
type Limits = ReturnType<typeof readAbuseLimits>;
type Budget = ReturnType<typeof createAbuseBudgets>;
type Appearance = { nickname?: unknown; color?: unknown; avatarGrid?: AvatarGrid | readonly [] };
type Player = { id: string; socketId?: string | null; accountId?: string | null; isBot?: boolean; nickname?: string; bankrupt?: boolean; disconnected?: boolean };
type Room = {
  success?: true;
  roomCode: string;
  visibility: Visibility;
  hostId: string | null;
  recoveringUntil?: number | null;
  game: {
    started?: boolean;
    players: Player[];
    getPlayerByClient(clientId: string): Player | null | undefined;
    getPlayerBySocket(socketId: string): Player | null | undefined;
    setPlayerAppearance(socketId: string, appearance: Appearance): Ack | null | undefined;
  };
  getPlayerBySocket(socketId: string): Player | null | undefined;
  hasHumanSeats(): boolean;
  isSeatBlocked(clientId: string, accountId?: string): boolean;
  addOrReconnectPlayer(participant: ReturnType<typeof toJoinPlayerInfo>): { success: true; player: Player } | { success: false; error?: string };
  setRoomSetting(key: unknown, value: unknown): { rejected?: boolean; reason?: unknown } | null | undefined;
  setPlayerReady(socketId: string, ready: unknown): Ack & { ready?: boolean };
  startGame(options?: { requireReady: boolean }): Ack;
};
type FailedExit = Ack & { success: false };
type RoomMaybe = Room | null | undefined;
type PlayerMaybe = Player | null | undefined;
type AccountMaybe = AccountIdentity | null | undefined;
type DepartureRooms = { targetRoom: RoomMaybe; currentRoom: RoomMaybe };
type CreateRequest = ReturnType<typeof buildCreateRoomRequest>;
type RoomParticipant = ReturnType<typeof buildRoomParticipant>;
type RoomAccess = {
  success: boolean;
  roomCode: string | null;
  visibility: Visibility;
  created?: boolean;
  hostId?: string | null;
  playerId?: string | null;
  bots?: number;
  requestId?: string;
};
type Replay = { fingerprint: string; roomCode: string; expiresAt: number };
type CreateRoomReplayRequest = { requestId: string; key: string; fingerprint: string };
type CreateRoomReplayContext = { room: Room; clientId: string; account: AccountMaybe; requestId: string; callback: Callback };
type SocketPeer = { id: string; handshake?: { address?: string; headers?: IncomingHttpHeaders }; request?: IncomingMessage };
type AccountSocket = SocketPeer & {
  rooms: Iterable<string>;
  data: { accountId?: string | null; sessionTokenHash?: string | null; sessionId?: string | null; sessionAccountId?: string | null };
  join(roomCode: string): unknown;
  leave(roomCode: string): unknown;
  emit(event: string, data: unknown): unknown;
};
type AccountCall = { account: AccountRecord; payload: Payload; socket: AccountSocket };
type Rights = {
  export?(call: AccountCall): unknown;
  revokeSessions?(call: AccountCall): unknown;
  requestDeletion?(request: { accountId: string; sessionId: string | null; sessionToken: unknown; currentPassword: unknown; typedPhrase: unknown; requestId: unknown; activeRoom: boolean }): Ack | Promise<Ack>;
  cancelDeletion?(request: { accountId: string; currentPassword: unknown; requestId: unknown }): Ack | Promise<Ack>;
  requestRecoveryEmail?(request: { accountId: string; currentPassword: unknown; email: unknown }): Ack | Promise<Ack>;
  verifyRecoveryEmail?(request: { accountId: string; token: unknown }): boolean | Promise<boolean>;
};
type RoomManager = {
  rooms: ReadonlyMap<string, Room>;
  socketRoom: Map<string, Room>;
  getRoom(code: string): RoomMaybe;
  getRoomByPublicId(id: string): RoomMaybe;
  getRoomBySocket(socketId: string): RoomMaybe;
  getRoomByClient(clientId: string): RoomMaybe;
  findRestoreRoomFor?(clientId: string, socketId: string): RoomMaybe;
  findDisconnectedAccountSeat?(accountId: string): unknown;
  restoreConnection(clientId: string, socketId: string, accountId: string | undefined, clearTimer: (clientId: string, room: Room) => void): RoomMaybe;
  identitySeatElsewhere(room: Room | null, identities: { clientId: string; accountId: string | null; socketId: string }): string | null | undefined;
  leaveRoomByClient(clientId: string, socketId: string, room?: Room): RoomMaybe | FailedExit;
  createRoom(options: ReturnType<typeof toRoomCreationOptions>): Room;
  listPublicRooms(): unknown;
};
type SocketAccountStore = Pick<AccountStore, 'register' | 'login' | 'restore' | 'logout' | 'checkUsername' | 'updateProfile' | 'sessionTokenHashFor'> & Partial<Pick<AccountStore, 'updateProfileForAccount'>>;
type Maintenance = { lockout?: boolean };
type Runtime = {
  accountStore: SocketAccountStore;
  roomManager: RoomManager;
  accountRights?: Rights;
  abuseLimits?: Limits;
  abuseBudgets?: Budget;
  adminIds?: unknown;
  sessionStore?: { revoke?(sessionId: string): unknown; revokeLegacyTokenSessions?(token: string): unknown };
  social: { accountForSocket(socket: AccountSocket, payload: Payload | undefined): AccountRecord | null };
  io: { in(room: string): { emit(event: string, data: unknown): unknown } };
  maintenanceSnapshot(): Maintenance;
  maintenanceStateFor?(socket: AccountSocket): unknown;
  emitMaintenanceState?(socket: AccountSocket): void;
  lockoutRefusal?(socket: AccountSocket, reason: string): unknown;
  canCreateRoom?(socket: AccountSocket): boolean;
  canJoinRoom?(socket: AccountSocket, account: AccountRecord | null, options: { reconnecting: boolean }): boolean;
  canStartRound?(socket: AccountSocket): boolean;
  emitRoomState(room: Room): void;
  emitPendingInteractions(room: Room, socket: AccountSocket, player: PlayerMaybe): void;
  recordPlayerActivity?(socket: AccountSocket): void;
  clearDisconnectTimer(clientId: string, room: RoomMaybe, options?: { reconnected: boolean }): void;
  scheduleRoomsUpdated(): void;
  releaseSocketSeats?(socket: AccountSocket): void;
  leaveAllGameRooms(socket: AccountSocket): void;
  destroyRoom(room: Room): void;
  resolveSeatExitObligations?(room: Room, player: Player, reason: string): Ack | undefined;
  detachSocketFromOtherRoom(socket: AccountSocket, room: Room): void;
  reassignHostIfNeeded(room: Room, departedId: string): void;
  getRoomForSocket(socket: AccountSocket, callback: Callback): RoomMaybe;
  botProviderStatus?(): { state?: unknown };
  metrics?: { incrementMetric?(key: string, options: Payload): unknown };
};

// Limits come from readAbuseLimits unless the runtime carries its own (tests do). Per-identity budgets live on the runtime, so every
// socket of one server shares them and a reconnect cannot reset them.
let defaultAbuseLimits: Limits | null = null;
function limitsFor(runtime: Runtime) {
  if (runtime.abuseLimits) return runtime.abuseLimits;
  defaultAbuseLimits ||= readAbuseLimits(process.env);
  return defaultAbuseLimits;
}
function budgetsFor(runtime: Runtime) {
  if (!runtime.abuseBudgets) {
    runtime.abuseBudgets = createAbuseBudgets(limitsFor(runtime), {
      onReject: name => noteRateLimit('abuse_budget', SOCKET_BUDGET_FAMILIES[name as keyof typeof SOCKET_BUDGET_FAMILIES] || 'other'),
    });
  }
  return runtime.abuseBudgets;
}
// Stable refusals: `code` is the contract, `error` is text for people. Ack shapes of the existing handlers are unchanged.
function limitRefusal(error: string) {
  return { success: false, code: RATE_LIMITED_CODE, error };
}
function budgetRefusal(retryAfterMs: number) {
  return { success: false, code: RATE_LIMITED_CODE, error: RATE_LIMITED_MESSAGE, retryAfterMs: Math.max(0, Math.ceil(retryAfterMs)) };
}
function accountBudgetKey(socket: SocketPeer, account: AccountMaybe) {
  return account?.id ? `account:${account.id}` : `peer:${authAttemptKey(socket)}`;
}

function hostSettingRefusal(room: Room, socketId: string) {
  const player = room.getPlayerBySocket(socketId);
  if (!player || room.hostId !== player.id) return 'Only the host can change settings.';
  if (room.game.started) return 'Game settings can only be changed before the game starts.';
  return null;
}

function settingAvailabilityRefusal(runtime: Runtime, key: unknown, value: unknown): Ack | null {
  if (['rulesetPreset', 'rulesetBase', 'rulesetOverrides'].some(name => name === key)) {
    return { success: false, error: 'Ruleset presets and custom overrides are no longer supported.' };
  }
  const normalizedBrain = String(value ?? '').trim().toLowerCase().replace('_', '-');
  if (key === 'botBrain' && normalizedBrain !== 'no-ai'
    && runtime.botProviderStatus?.().state === 'quota-exhausted') {
    return { success: false, code: 'AI_CREDITS_EXHAUSTED', error: 'AI credits are exhausted. Choose NO-AI COMPUTER.' };
  }
  return null;
}

const AUTH_ATTEMPT_LIMITED = 'Too many account attempts. Try again shortly.';
const authAttempts = new Map<string, WindowBucket>();
const CREATE_ROOM_REPLAY_TTL_MS = 2 * 60_000;
const CREATE_ROOM_REPLAY_LIMIT = 1_000;
const createRoomReplays = new Map<string, Replay>();
// An empty list is never a valid avatar grid.
const INVALID_AVATAR_GRID = Object.freeze([] as const);

function canonicalValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalValue((value as Payload)[key])]));
}

function createRoomFingerprint(request: CreateRequest, clientId: string) {
  // Fingerprints only normalized room fields. Session tokens and
  // other credentials never enter the replay cache.
  return JSON.stringify(canonicalValue({ clientId, request }));
}

function createRoomReplayKey(account: AccountMaybe, clientId: string, socketId: string, requestId: string) {
  const actor = account?.id
    ? `account:${String(account.id)}`
    : clientId
      ? `client:${clientId}`
      : `socket:${socketId}`;
  return JSON.stringify([actor, requestId]);
}

function expireCreateRoomReplays(now: number) {
  for (const [key, entry] of createRoomReplays) {
    if (entry.expiresAt <= now) createRoomReplays.delete(key);
  }
}

function pruneCreateRoomReplays(now = Date.now()) {
  expireCreateRoomReplays(now);
  while (createRoomReplays.size > CREATE_ROOM_REPLAY_LIMIT) {
    const oldest = createRoomReplays.keys().next();
    if (oldest.done) break;
    createRoomReplays.delete(oldest.value);
  }
}

function readCreateRoomReplay(key: string) {
  const now = Date.now();
  const entry = createRoomReplays.get(key);
  if (!entry || entry.expiresAt <= now) {
    if (entry) createRoomReplays.delete(key);
    return null;
  }
  // Touch on read so the bounded map is LRU, not insertion-only FIFO.
  createRoomReplays.delete(key);
  createRoomReplays.set(key, entry);
  return entry;
}

function rememberCreateRoomReplay(key: string, entry: Omit<Replay, 'expiresAt'>) {
  createRoomReplays.delete(key);
  createRoomReplays.set(key, { ...entry, expiresAt: Date.now() + CREATE_ROOM_REPLAY_TTL_MS });
  pruneCreateRoomReplays();
}

// The per-address key every pre-auth budget (and the anonymous social budgets)
// uses: the proxy-aware client address, with an IPv6 client collapsed to its /64.
export function authAttemptKey(socket: SocketPeer) {
  const address = resolveClientAddress({
    address: socket.handshake?.address || socket.request?.socket?.remoteAddress,
    headers: socket.handshake?.headers || socket.request?.headers,
    request: socket.request
  }, readTrustedProxy(process.env));
  return (address && peerBucketKey(address)) || String(socket.id || 'unknown');
}

// Every password-checking event (login, register, delete request or cancel, recovery-email request) spends this per-address budget.
// A success never refunds it: an attacker could otherwise interleave a login to an account they own between guesses at someone else's password.
function allowAuthAttempt(socket: SocketPeer, { limit, windowMs }: BudgetConfig) {
  if (!limit) return true;
  const now = Date.now();
  const bucket = windowBucket(authAttempts, authAttemptKey(socket), now, windowMs);
  bucket.count += 1;
  pruneWindowBuckets(authAttempts, now, windowMs);
  const allowed = bucket.count <= limit;
  if (!allowed) noteRateLimit('auth_attempt', 'account_auth');
  return allowed;
}

// Username availability answers "is this name registered", so it is walked at
// socket speed unless each address has its own budget.
const USERNAME_CHECK_LIMITED = 'Too many username checks. Try again shortly.';
const usernameChecks = new Map<string, WindowBucket>();

function allowUsernameCheck(socket: SocketPeer, { limit, windowMs }: BudgetConfig, now = Date.now()) {
  if (!limit) return true;
  const bucket = windowBucket(usernameChecks, authAttemptKey(socket), now, windowMs);
  bucket.count += 1;
  pruneWindowBuckets(usernameChecks, now, windowMs);
  const allowed = bucket.count <= limit;
  if (!allowed) noteRateLimit('auth_attempt', 'username_check');
  return allowed;
}

// Private invite codes are short enough to guess at socket speed, so each peer
// gets a budget of failed joins per window. Successful joins never count.
const joinFailures = new Map<string, WindowBucket>();
const JOIN_THROTTLED_ERROR = 'Too many join attempts. Try again shortly.';

function joinAttemptsExhausted(socket: SocketPeer, { limit, windowMs }: BudgetConfig, now = Date.now()) {
  if (!limit) return false;
  const current = joinFailures.get(authAttemptKey(socket));
  if (!current || now - current.startedAt >= windowMs) return false;
  const exhausted = current.count >= limit;
  if (exhausted) noteRateLimit('abuse_budget', 'join_failure');
  return exhausted;
}

function recordJoinFailure(socket: SocketPeer, { windowMs }: BudgetConfig, now = Date.now()) {
  const bucket = windowBucket(joinFailures, authAttemptKey(socket), now, windowMs);
  bucket.count += 1;
  pruneWindowBuckets(joinFailures, now, windowMs);
}

function joinRoomTarget(roomManager: RoomManager, roomCode: string, roomId: string) {
  const room = roomCode ? roomManager.getRoom(roomCode) : roomManager.getRoomByPublicId(roomId);
  if (!room) return null;
  if (roomId && room.visibility !== 'public') return null;
  return room;
}

function seatUnavailable(room: Room, clientId: string, socketId: string) {
  const existingSeat = room.game.getPlayerByClient(clientId);
  return Boolean(existingSeat?.socketId && existingSeat.socketId !== socketId && !existingSeat.disconnected);
}

function registerAccountSocketHandlers(listen: Listener, socket: AccountSocket, runtime: Runtime) {
  // The Socket.IO listener is shared with other domains. This boundary names
  // the existing optional payload envelope; its values remain unknown until
  // the original store, normalizer, or handler reads them.
  const on = (event: string, handler: (payload: Payload | undefined, callback: Callback) => unknown) =>
    listen(event, (payload, callback) => handler(payload as Payload | undefined, callback));
  const { accountStore, roomManager } = runtime;
  const accountRights = runtime.accountRights || {};
  const restrictedError = { success: false, code: 'ACCOUNT_DELETION_PENDING', error: 'Account deletion is pending.' };
  const limits = limitsFor(runtime);
  const budgets = budgetsFor(runtime);
  const joinBudget = () => limits.joinFailure;

  on('check-username', (payload = {}, callback) => {
    // Availability is a read-only hint for the form. Registration still
    // performs the authoritative uniqueness check inside AccountStore.
    if (!allowUsernameCheck(socket, limits.usernameCheck)) return reply(callback, limitRefusal(USERNAME_CHECK_LIMITED));
    reply(callback, accountStore.checkUsername(payload.username));
  });

  on('account-logout', (payload = {}, callback) => {
    socket.data.accountId = null;
    socket.data.sessionTokenHash = null;
    const legacyToken = typeof payload.sessionToken === 'string' ? payload.sessionToken : '';
    try {
      const result = accountStore.logout(legacyToken);
      if (result?.success && legacyToken) {
        if (typeof runtime.sessionStore?.revokeLegacyTokenSessions !== 'function') throw new Error('Legacy session lineage is unavailable.');
        runtime.sessionStore.revokeLegacyTokenSessions(legacyToken);
      }
      revokeSocketCookieSession();
      reply(callback, result);
    } catch {
      reply(callback, { success: false, code: 'ACCOUNT_LOGOUT_FAILED', error: 'Sign out could not be completed.' });
    }
    refreshLockoutState();
  });

  // The socket was opened with a cookie session (bound at the handshake). Sign-out must end it as the HTTP logout does: otherwise the
  // next social call re-binds the account from that cookie and the socket stays signed in after a successful sign-out.
  function revokeSocketCookieSession() {
    const sessionId = socket.data.sessionId;
    socket.data.sessionId = null;
    socket.data.sessionAccountId = null;
    if (sessionId) runtime.sessionStore?.revoke?.(sessionId);
  }

  on('account-update', handleAccountUpdate);
  on('restore-session', handleRestoreSession);
  on('list-rooms', (_, callback) => {
    reply(callback, { success: true, rooms: roomManager.listPublicRooms() });
  });
  on('get-maintenance-state', (_, callback) => {
    reply(callback, { success: true, maintenance: runtime.maintenanceStateFor ? runtime.maintenanceStateFor(socket) : runtime.maintenanceSnapshot() });
  });
  on('create-room', handleCreateRoom);
  on('leave-room', handleLeaveRoom);
  on('join-room', handleJoinRoom);
  on('set-player-appearance', handleSetPlayerAppearance);

  on('account-register', sessionGrantHandler(payload => accountStore.register(payload), false, true));
  on('account-login', sessionGrantHandler(payload => accountStore.login(payload, { source: authAttemptKey(socket) }), false, true));
  // Restore presents a 256-bit session token, not a guessable secret, so it
  // does not spend the password-attempt budget.
  on('account-restore', sessionGrantHandler(payload => accountStore.restore(payload.sessionToken), true, false));

  on('account-export', (payload = {}, callback) => {
    const account = runtime.social.accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, code: 'ACCOUNT_SESSION_REQUIRED', error: 'Sign in to download your account data.' });
    // An export walks every record the account owns, so it is the most expensive read this socket can ask for.
    const exportWait = budgets.accountExport.take(`account:${account.id}`);
    if (exportWait) return reply(callback, budgetRefusal(exportWait));
    try {
      const result = typeof accountRights.export === 'function'
        ? accountRights.export({ account, payload, socket })
        : { success: false, code: 'ACCOUNT_EXPORT_UNAVAILABLE', error: 'Account export is not configured.' };
      return reply(callback, result);
    } catch (error) {
      return reply(callback, { success: false, code: 'ACCOUNT_EXPORT_FAILED', error: 'Account export is temporarily unavailable.' });
    }
  });

  on('account-revoke-sessions', (payload = {}, callback) => {
    const account = runtime.social.accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, code: 'ACCOUNT_SESSION_REQUIRED', error: 'Sign in to manage sessions.' });
    const result = typeof accountRights.revokeSessions === 'function'
      ? accountRights.revokeSessions({ account, payload, socket })
      : { success: false, code: 'ACCOUNT_SESSION_UNAVAILABLE', error: 'Session management is not configured.' };
    return reply(callback, result);
  });

  on('account-delete-request', async (payload = {}, callback) => {
    const account = runtime.social.accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, code: 'ACCOUNT_SESSION_REQUIRED', error: 'Sign in to manage your account.' });
    if (!allowAuthAttempt(socket, limits.authAttempt)) return reply(callback, limitRefusal(AUTH_ATTEMPT_LIMITED));
    const room = roomManager.getRoomBySocket(socket.id);
    const result: Ack = typeof accountRights.requestDeletion === 'function'
      ? await accountRights.requestDeletion({ accountId: account.id, sessionId: socket.data.sessionId || null, sessionToken: payload.sessionToken || null, currentPassword: payload.currentPassword, typedPhrase: payload.typedPhrase, requestId: payload.requestId, activeRoom: Boolean(room) })
      : { success: false, code: 'ACCOUNT_DELETION_UNAVAILABLE', error: 'Account deletion is not configured.' };
    if (result?.success) socket.emit('account-lifecycle', { state: 'deletion-pending', dueAt: result.dueAt || null, requestId: result.requestId || null });
    return reply(callback, result);
  });

  on('account-delete-cancel', async (payload = {}, callback) => {
    const account = runtime.social.accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, code: 'ACCOUNT_SESSION_REQUIRED', error: 'Sign in to manage your account.' });
    if (!allowAuthAttempt(socket, limits.authAttempt)) return reply(callback, limitRefusal(AUTH_ATTEMPT_LIMITED));
    const result = typeof accountRights.cancelDeletion === 'function'
      ? await accountRights.cancelDeletion({ accountId: account.id, currentPassword: payload.currentPassword, requestId: payload.requestId })
      : { success: false, code: 'ACCOUNT_DELETION_UNAVAILABLE', error: 'Account deletion is not configured.' };
    if (result?.success) socket.emit('account-lifecycle', { state: 'deletion-cancelled' });
    return reply(callback, result);
  });

  on('account-recovery-email-request', async (payload = {}, callback) => {
    const account = runtime.social.accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, code: 'ACCOUNT_SESSION_REQUIRED', error: 'Sign in to manage recovery email.' });
    if (!allowAuthAttempt(socket, limits.authAttempt)) return reply(callback, limitRefusal(AUTH_ATTEMPT_LIMITED));
    const result = typeof accountRights.requestRecoveryEmail === 'function'
      ? await accountRights.requestRecoveryEmail({ accountId: account.id, currentPassword: payload.currentPassword, email: payload.email })
      : { success: false, code: 'ACCOUNT_RECOVERY_UNAVAILABLE', error: 'Recovery email is not configured.' };
    return reply(callback, result);
  });

  on('account-recovery-email-verify', async (payload = {}, callback) => {
    // Only the account that requested the address may confirm it from a socket.
    const account = runtime.social.accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, code: 'ACCOUNT_SESSION_REQUIRED', error: 'Sign in to verify your recovery email.' });
    // The token is single-use and unguessable, but every guess still costs a lookup, so it draws from the password-attempt budget.
    if (!allowAuthAttempt(socket, limits.authAttempt)) return reply(callback, limitRefusal(AUTH_ATTEMPT_LIMITED));
    const result = typeof accountRights.verifyRecoveryEmail === 'function'
      ? await accountRights.verifyRecoveryEmail({ token: payload.token, accountId: account.id })
      : false;
    return reply(callback, result === true ? { success: true, state: 'verified' } : { success: false, code: 'RECOVERY_TOKEN_INVALID', error: 'That verification link is invalid or expired.' });
  });

  on('set-setting', handleSetSetting);
  on('set-ready', handleSetReady);
  on('start-game', handleStartGame);

  // register/login/restore share the exact same flow: run the store verb,
  // adopt the session account on the socket, forward the store's ack verbatim.
  function stampOwnerAccount(result: OwnerAck): OwnerAck {
    if (!result?.account?.id) return result;
    return { ...result, account: withAdminFlag(result.account, runtime.adminIds) };
  }

  function sessionGrantHandler(run: (payload: Payload) => OwnerAck, clearOnFailure = false, rateLimit = false) {
    return function sessionGrant(payload: Payload = {}, callback: Callback) {
      if (rateLimit && !allowAuthAttempt(socket, limits.authAttempt)) {
        reply(callback, limitRefusal(AUTH_ATTEMPT_LIMITED));
        return;
      }
      const result = stampOwnerAccount(run(payload));
      if (result?.account?.id) {
        socket.data.accountId = result.account.id;
        const token = result.sessionToken || payload.sessionToken;
        socket.data.sessionTokenHash = accountStore.sessionTokenHashFor(token);
        bindAccountToLobbySeat(result.account);
      } else if (clearOnFailure) {
        socket.data.accountId = null;
        socket.data.sessionTokenHash = null;
      }
      reply(callback, result);
      refreshLockoutState();
    };
  }

  // Signing in or out as an admin account changes this socket's lockout
  // bypass, so the client is told its own state again (only during a lockout).
  function refreshLockoutState() {
    if (runtime.maintenanceSnapshot?.().lockout === true) runtime.emitMaintenanceState?.(socket);
  }

  function bindAccountToLobbySeat(account: OwnerAccount) {
    // A pending deletion may sign in to cancel it, but never takes a table seat.
    if (!account?.id || account.accountDeactivated === true) return;
    const room = roomManager.getRoomBySocket(socket.id);
    const player = room?.getPlayerBySocket(socket.id);
    if (!room || !player || room.game.started) return;
    if (lobbyAccountBindingConflicts(room, player, account.id)) return;
    commitLobbyAccountBinding(room, player, account);
  }

  function lobbyAccountBindingConflicts(room: Room, player: Player, accountId: string) {
    if (player.accountId && player.accountId !== accountId) return true;
    if (accountHasLobbySeatElsewhere(room, accountId)) return true;
    return accountHasDuplicateLobbySeat(room, player.id, accountId);
  }

  function commitLobbyAccountBinding(room: Room, player: Player, account: OwnerAccount) {
    player.accountId = account.id;
    room.game.setPlayerAppearance?.(socket.id, {
      nickname: account.displayName,
      color: account.color,
      avatarGrid: normalizeAvatarGrid(account.avatarGrid)
    });
    runtime.emitRoomState(room);
  }

  function accountHasLobbySeatElsewhere(room: Room, accountId: string) {
    return [...roomManager.rooms.values()].some(candidateRoom => candidateRoom !== room
      && candidateRoom.game.players.some(candidate => candidate.accountId === accountId && !candidate.bankrupt));
  }

  function accountHasDuplicateLobbySeat(room: Room, playerId: string, accountId: string) {
    return room.game.players.some(candidate => candidate.id !== playerId && candidate.accountId === accountId);
  }

  function handleAccountUpdate(payload: Payload = {}, callback: Callback) {
    const current = runtime.social.accountForSocket(socket, payload);
    if (current?.accountDeactivated === true) return reply(callback, restrictedError);
    const writeWait = budgets.accountWrite.take(accountBudgetKey(socket, current));
    if (writeWait) return reply(callback, budgetRefusal(writeWait));
    const hasBearerToken = typeof payload.sessionToken === 'string' && payload.sessionToken !== '';
    const result = stampOwnerAccount(hasBearerToken
      ? accountStore.updateProfile(payload.sessionToken, payload)
      : accountStore.updateProfileForAccount?.(current, payload) || { success: false, error: 'Account session expired. Sign in again.' });
    if (!result.success) return reply(callback, result);
    socket.data.accountId = result.account!.id;
    adoptBearerHash(payload);
    syncLobbySeatAppearance(result.account!);
    reply(callback, result);
  }

  // Remember the bearer a request presented. A request without one says nothing
  // about the socket's session, so it must not overwrite the binding with null.
  function adoptBearerHash(payload: Payload) {
    if (typeof payload.sessionToken !== 'string' || !payload.sessionToken) return;
    const hash = accountStore.sessionTokenHashFor(payload.sessionToken);
    if (hash) socket.data.sessionTokenHash = hash;
  }

  function syncLobbySeatAppearance(account: OwnerAccount) {
    const room = roomManager.getRoomBySocket(socket.id);
    const player = room?.getPlayerBySocket(socket.id);
    if (!player || !room) return;
    if (room.game.started) return;
    if (player.accountId !== account.id) return;
    room.game.setPlayerAppearance(socket.id, {
      nickname: account.displayName,
      color: account.color,
      avatarGrid: normalizeAvatarGrid(account.avatarGrid),
    });
    runtime.emitRoomState(room);
  }

  // The account-seat reclaim replaces a previous clientId; its grace timer is
  // keyed by the room that seat is in. The seat is attached just after this
  // runs, so the clear is flagged as the reconnect it is.
  function clearReclaimedTimer(previousClientId: string, reclaimedRoom: Room) {
    runtime.clearDisconnectTimer(previousClientId, reclaimedRoom, { reconnected: true });
  }

  function restoreFailureReporter(clientId: string, account: AccountMaybe) {
    // Empty "restore-session" requests are normal on a fresh tab. Only count
    // failures when the registry had a retained seat that this socket could
    // reasonably be trying to restore.
    const hadRestoreCandidate = Boolean(
      roomManager.findRestoreRoomFor?.(clientId, socket.id)
      || (account?.id && roomManager.findDisconnectedAccountSeat?.(account.id))
    );
    return () => {
      if (!hadRestoreCandidate) return;
      try { runtime.metrics?.incrementMetric?.('restore-failures', { source: 'room-session' }); } catch { /* metrics must not affect a reconnect */ }
    };
  }

  function handleRestoreSession(payload: Payload = {}, callback: Callback) {
    const account = runtime.social.accountForSocket(socket, payload);
    const clientId = normalizeClientId(payload.clientId);
    if (!clientId) return reply(callback, { success: false, error: 'No active session found.' });
    const recordRestoreFailure = restoreFailureReporter(clientId, account);
    let room;
    try {
      room = roomManager.restoreConnection(clientId, socket.id, account?.id, clearReclaimedTimer);
    } catch (error) {
      recordRestoreFailure();
      throw error;
    }
    if (!room) {
      recordRestoreFailure();
      return reply(callback, { success: false, error: 'No active session found.' });
    }
    adoptBearerHash(payload);
    runtime.clearDisconnectTimer(clientId, room);
    joinRestoredRoom(room, account, clientId, callback);
  }

  function joinRestoredRoom(room: Room, account: AccountMaybe, clientId: string, callback: Callback) {
    leaveForeignRooms(room.roomCode);
    socket.join(room.roomCode);
    if (account?.id) socket.data.accountId = account.id;
    runtime.recordPlayerActivity?.(socket);
    runtime.emitRoomState(room);
    runtime.emitPendingInteractions(room, socket, room.game.getPlayerByClient(clientId));
    socket.emit('system-message', { text: 'Reconnected to your room.' });
    reply(callback, roomAccessAck(room));
  }

  function leaveForeignRooms(keepRoomCode: string) {
    for (const joined of [...socket.rooms]) {
      if (joined === socket.id) continue;
      if (joined === keepRoomCode) continue;
      socket.leave(joined);
    }
  }

  // Private/public ack shape: only private tables ever reveal their code.
  // Create callers also receive authoritative identity metadata so the client
  // can render the host immediately without guessing from local placeholders.
  function roomAccessAck(room: Room, details: { created?: boolean; playerId?: string | null; requestId?: string } = {}): RoomAccess {
    const ack = { success: true, roomCode: room.visibility === 'private' ? room.roomCode : null, visibility: room.visibility };
    if (!details.created) return ack;
    return {
      ...ack,
      created: true,
      hostId: room.hostId,
      playerId: details.playerId || null,
      bots: room.game.players.filter(player => player.isBot).length,
      ...(details.requestId ? { requestId: details.requestId } : {})
    };
  }

  function maintenanceRefusal(pausedError: string) {
    if (typeof runtime.lockoutRefusal === 'function') return runtime.lockoutRefusal(socket, pausedError);
    return { success: false, error: pausedError, code: 'MAINTENANCE_DRAINING', maintenance: runtime.maintenanceSnapshot?.() || null };
  }

  function handleCreateRoom(payload: Payload | undefined, callback: Callback) {
    // Creating a table allocates a room that lives until it is emptied, so a socket cannot create them faster than a person could.
    const createWait = budgets.roomCreate.take(authAttemptKey(socket));
    if (createWait) return reply(callback, budgetRefusal(createWait));
    if (typeof runtime.canCreateRoom === 'function' && !runtime.canCreateRoom(socket)) {
      return reply(callback, maintenanceRefusal('New rooms are paused for maintenance.'));
    }
    const requestId = normalizeRequestId(payload?.requestId);
    const clientId = normalizeClientId(payload?.clientId);
    const account = runtime.social.accountForSocket(socket, payload);
    if (account?.accountDeactivated === true) return reply(callback, restrictedError);
    const request = buildCreateRoomRequest(payload, account);
    const replay = describeCreateRoomReplay(requestId, clientId, account, request);
    if (replay && tryReplayCreateRoom(replay, clientId, account, callback)) return;
    const refusal = prepareRoomCreation(request, clientId, account);
    if (refusal) return reply(callback, refusal);
    const ack = commitRoomCreation(request, clientId, replay);
    reply(callback, ack);
    runtime.scheduleRoomsUpdated();
  }

  function describeCreateRoomReplay(requestId: string, clientId: string, account: AccountMaybe, request: CreateRequest) {
    if (!requestId) return null;
    return {
      requestId,
      key: createRoomReplayKey(account, clientId, socket.id, requestId),
      fingerprint: createRoomFingerprint(request, clientId)
    };
  }

  function prepareRoomCreation(request: CreateRequest, clientId: string, account: AccountMaybe) {
    if (request.accountId) socket.data.accountId = request.accountId;
    const validationError = validateCreateRoomRequest(request);
    if (validationError) return { success: false, error: validationError };
    const conflict = privateCodeConflict(request, clientId, account);
    if (conflict) return { success: false, error: conflict };
    // One seat per clientId and per account across rooms, as the join guard enforces it: a seat held elsewhere is never duplicated.
    // The check runs before any seat is released, so a refused request never drops a seat still in disconnect grace or settles another
    // socket's seat as a bankruptcy. This socket's own live seat may move.
    const heldElsewhere = roomManager.identitySeatElsewhere(null, {
      clientId,
      accountId: request.accountId,
      socketId: socket.id
    });
    if (heldElsewhere) return { success: false, error: heldElsewhere };
    const previousExit = leavePreviousRoom(clientId, account);
    return typeof previousExit === 'object' && previousExit.success === false ? previousExit : null;
  }

  function commitRoomCreation(request: CreateRequest, clientId: string, replay: CreateRoomReplayRequest | null) {
    // Any other seat this socket still holds is abandoned by creating a room; an
    // empty lobby left behind would stay registered and listed until the GC.
    runtime.releaseSocketSeats?.(socket);
    runtime.leaveAllGameRooms(socket);
    const room = roomManager.createRoom(toRoomCreationOptions(request, clientId, socket.id));
    noteRoomCreated(room);
    socket.join(room.roomCode);
    runtime.emitRoomState(room);
    socket.emit('system-message', { text: 'Room created. Waiting for players...' });
    if (!replay) return roomAccessAck(room);
    rememberCreateRoomReplay(replay.key, { fingerprint: replay.fingerprint, roomCode: room.roomCode });
    return roomCreationAck(room, replay.requestId);
  }

  function roomCreationAck(room: Room, requestId: string) {
    const playerId = room.game.getPlayerBySocket(socket.id)?.id || null;
    return roomAccessAck(room, { created: true, playerId, requestId });
  }

  function tryReplayCreateRoom({ requestId, key, fingerprint }: CreateRoomReplayRequest, clientId: string, account: AccountMaybe, callback: Callback) {
    const replay = readCreateRoomReplay(key);
    if (!replay) return false;
    if (replay.fingerprint !== fingerprint) {
      reply(callback, { success: false, error: 'That create-room request ID was already used with different details.' });
      return true;
    }
    const replayRoom = roomManager.getRoom(replay.roomCode);
    if (!replayRoom) {
      createRoomReplays.delete(key);
      return false;
    }
    restoreCreateRoomReplay({ room: replayRoom, clientId, account, requestId, callback });
    return true;
  }

  function restoreCreateRoomReplay({ room, clientId, account, requestId, callback }: CreateRoomReplayContext) {
    const replayPlayer = room.game.getPlayerByClient(clientId);
    const mappedRoom = roomManager.getRoomBySocket(socket.id);
    // The seat check must hold for every replay, not just a socket that still
    // maps elsewhere: a socket already joined to this room must not reseat
    // or read a clientId seat that is live on another connection.
    if (seatIsLiveOnAnotherSocket(replayPlayer)) {
      return reply(callback, { success: false, error: 'That seat is already in use.' });
    }
    if (mappedRoom !== room) {
      const restored = roomManager.restoreConnection(
        clientId,
        socket.id,
        account?.id,
        clearReclaimedTimer,
      );
      if (restored !== room) return reply(callback, { success: false, error: 'No active session found.' });
    }
    runtime.clearDisconnectTimer(clientId, room);
    leaveForeignRooms(room.roomCode);
    socket.join(room.roomCode);
    runtime.emitRoomState(room);
    // Pending interactions belong to the seat this socket actually owns. When
    // the replay restored the clientId seat that is the same seat; a socket
    // already mapped to the room must not receive another seat's offers.
    runtime.emitPendingInteractions(room, socket, room.game.getPlayerBySocket(socket.id));
    // The idempotency key identifies the table creation, not a stale room
    // snapshot. An updated host must agree with the snapshot just emitted.
    reply(callback, roomCreationAck(room, requestId));
  }

  function seatIsLiveOnAnotherSocket(player: PlayerMaybe) {
    return Boolean(player?.socketId && player.socketId !== socket.id && !player.disconnected);
  }

  // A room with no human seat must not lock its private code for the full GC grace period, so it is reclaimed. A seat still in its
  // grace window belongs to a person who can restore it, and that room keeps the code. A clientId or account the room kicked may not
  // reclaim the code either.
  function privateCodeConflict(request: CreateRequest, clientId: string, account: AccountMaybe) {
    if (!request.requestedRoomCode) return null;
    const existingRoom = roomManager.getRoom(request.requestedRoomCode);
    if (!existingRoom) return null;
    // Answering 'in use' confirms a live code, so probing it spends the same
    // failed-join budget join-room does.
    if (joinAttemptsExhausted(socket, joinBudget())) return JOIN_THROTTLED_ERROR;
    if (!existingRoom.hasHumanSeats() && !existingRoom.isSeatBlocked(clientId, account?.id)) {
      runtime.destroyRoom(existingRoom);
      return null;
    }
    recordJoinFailure(socket, joinBudget());
    return 'That private room code is already in use. Choose another.';
  }

  // The room holding this client's seat, preferring the one this socket is
  // seated in: a live seat moved between rooms leaves a second, graced seat
  // under the same clientId, which the registry order would otherwise pick.
  function roomForClient(clientId: string) {
    const mapped = roomManager.getRoomBySocket(socket.id);
    if (mapped && mapped.game.getPlayerByClient(clientId)) return mapped;
    return roomManager.getRoomByClient(clientId);
  }

  function leavePreviousRoom(clientId: string, account: AccountMaybe) {
    const previousRoom = roomForClient(clientId);
    if (!previousRoom) return false;
    const previousPlayer = previousRoom.game.getPlayerByClient(clientId);
    if (!previousPlayer || !canManageSeat(previousRoom, previousPlayer, account)) return false;
    const prepared = runtime.resolveSeatExitObligations?.(previousRoom, previousPlayer, 'leaving the table');
    if (prepared?.success === false) return prepared;
    return finishPreviousRoomExit(clientId, previousRoom);
  }

  function finishPreviousRoomExit(clientId: string, previousRoom: Room) {
    const departedPlayerId = previousRoom.game.getPlayerByClient(clientId)?.id;
    const oldRoom = roomManager.leaveRoomByClient(clientId, socket.id, previousRoom);
    if (!oldRoom) return false;
    if (oldRoom.success === false) return oldRoom;
    runtime.clearDisconnectTimer(clientId, previousRoom);
    if (departedPlayerId) {
      runtime.reassignHostIfNeeded(oldRoom, departedPlayerId);
    }
    runtime.emitRoomState(oldRoom);
    return true;
  }

  // A room action carries a clientId for tab-restart recovery, but that value must not let an unrelated socket evict someone else's seat.
  // The current socket may release its own seat, and an authenticated account may release its own disconnected seat after a tab restart.
  // Guest seats have no durable identity, so they require the owning socket.
  function canManageSeat(room: RoomMaybe, player: PlayerMaybe, account: AccountMaybe) {
    if (!room || !player) return false;
    const mappedRoom = roomManager.getRoomBySocket(socket.id);
    const mappedPlayer = mappedRoom?.getPlayerBySocket(socket.id);
    if (mappedRoom === room && mappedPlayer?.id === player.id) return true;
    // A socket seated in another room may not release a seat there: that would
    // strand its own live seat behind a mapping that does not name it.
    if (mappedRoom && mappedRoom !== room) return false;
    return ownsDisconnectedSeat(player, account);
  }

  function ownsDisconnectedSeat(player: Player, account: AccountMaybe) {
    if (!account?.id) return false;
    return player.accountId === account.id && Boolean(player.disconnected);
  }

  function handleLeaveRoom(payload: Payload = {}, callback: Callback) {
    const clientId = normalizeClientId(payload?.clientId);
    if (!clientId) {
      return reply(callback, { success: false, error: 'A client session is required to leave.' });
    }
    const account = runtime.social.accountForSocket(socket, payload);
    const rooms = getRoomDeparture(clientId, account);
    if (!rooms.success) return reply(callback, rooms);
    return reply(callback, releaseRoomSeat(clientId, rooms));
  }

  function getRoomDeparture(clientId: string, account: AccountMaybe) {
    const targetRoom = roomForClient(clientId);
    const targetPlayer = targetRoom?.game.getPlayerByClient(clientId);
    if (targetPlayer && !canManageSeat(targetRoom, targetPlayer, account)) {
      return { success: false, error: 'No active session found.' } as const;
    }
    const currentRoom = roomForClient(clientId);
    if (currentRoom?.recoveringUntil) {
      return { success: false, code: 'ROUND_RECOVERING', error: 'Wait for the table to finish reconnecting before leaving.' } as const;
    }
    return { success: true, targetRoom, currentRoom } as const;
  }

  function releaseRoomSeat(clientId: string, { targetRoom, currentRoom }: DepartureRooms) {
    const departing = currentRoom?.game.getPlayerByClient(clientId) || null;
    const wasStarted = Boolean(currentRoom?.game.started);
    const prepared = prepareVoluntaryDeparture(currentRoom, departing);
    if (prepared?.success === false) return prepared;

    const oldRoom = roomManager.leaveRoomByClient(clientId, socket.id, currentRoom || undefined);
    if (oldRoom?.success === false) return oldRoom;
    runtime.clearDisconnectTimer(clientId, targetRoom);
    announceRoomDeparture(oldRoom, departing, currentRoom, wasStarted);
    return { success: true };
  }

  // A voluntary leave cancels and announces the same obligations an expiry does.
  function prepareVoluntaryDeparture(room: RoomMaybe, player: PlayerMaybe) {
    if (!room || !player) return;
    return runtime.resolveSeatExitObligations?.(room, player, 'leaving the table');
  }

  function announceRoomDeparture(oldRoom: RoomMaybe, departing: PlayerMaybe, currentRoom: RoomMaybe, wasStarted: boolean) {
    if (!oldRoom) return;
    const departedId = departing?.id;
    const nickname = departing?.nickname || 'A player';
    const wasPublic = currentRoom?.visibility === 'public';
    // Reassign the host on lobby AND started rooms, so a branch that skips it
    // cannot leave an orphan lobby.
    if (departedId) {
      runtime.reassignHostIfNeeded(oldRoom, departedId);
    }
    socket.leave(oldRoom.roomCode);
    runtime.emitRoomState(oldRoom);
    if (!wasStarted) {
      runtime.io.in(oldRoom.roomCode).emit('system-message', { text: `${nickname} left the room.` });
    }
    if (wasPublic) {
      runtime.scheduleRoomsUpdated();
    }
  }

  function rejectJoin(callback: Callback, error: unknown) {
    recordJoinFailure(socket, joinBudget());
    noteJoinRejection(error);
    return reply(callback, { success: false, error });
  }

  function joinMaintenanceBlocked(clientId: string, account: AccountRecord | null, roomCode: string, roomId: string) {
    if (typeof runtime.canJoinRoom !== 'function') return false;
    const seatRoom = roomManager.getRoomByClient(clientId);
    const reconnecting = Boolean(seatRoom) && seatRoom === joinRoomTarget(roomManager, roomCode, roomId);
    return !runtime.canJoinRoom(socket, account, { reconnecting });
  }

  function joinSeatRefusal(room: Room, clientId: string, accountId: string | null) {
    if (seatUnavailable(room, clientId, socket.id)) return 'That seat is already in use.';
    return roomManager.identitySeatElsewhere(room, { clientId, accountId, socketId: socket.id });
  }

  function prepareJoinRequest(payload: Payload | undefined, callback: Callback) {
    const roomCode = normalizeRoomCode(payload?.roomCode);
    const roomId = normalizeRoomId(payload?.roomId);
    const account = runtime.social.accountForSocket(socket, payload);
    if (account?.accountDeactivated === true) {
      reply(callback, restrictedError);
      return null;
    }
    const participant = buildRoomParticipant(payload, account);
    if (participant.accountId) socket.data.accountId = participant.accountId;
    const clientId = normalizeClientId(payload?.clientId);
    const validationError = validateJoinRoomRequest({ roomCode, roomId, nickname: participant.nickname });
    if (validationError) {
      rejectJoin(callback, validationError);
      return null;
    }
    return { roomCode, roomId, account, participant, clientId };
  }

  function handleJoinRoom(payload: Payload | undefined, callback: Callback) {
    if (joinAttemptsExhausted(socket, joinBudget())) {
      noteJoinRejection(JOIN_THROTTLED_ERROR, 'RATE_LIMITED');
      return reply(callback, { success: false, error: JOIN_THROTTLED_ERROR });
    }
    const request = prepareJoinRequest(payload, callback);
    if (!request) return;
    const { roomCode, roomId, account, participant, clientId } = request;
    // The lockout refuses a new seat before the room is looked up, so the
    // answer is the same whether or not the code exists. Only a client that
    // already holds a seat in that room may come back to it.
    if (joinMaintenanceBlocked(clientId, account, roomCode, roomId)) {
      const refusal = maintenanceRefusal('New rooms are paused for maintenance.');
      noteJoinRejection('New rooms are paused for maintenance.', 'MAINTENANCE_PAUSED');
      return reply(callback, refusal);
    }
    const room = joinRoomTarget(roomManager, roomCode, roomId);
    if (!room) {
      return rejectJoin(callback, 'Room not found.');
    }
    // One seat per clientId and per account across rooms: a seat held elsewhere
    // is never moved, duplicated, or left with a timer nobody owns.
    const seatRefusal = joinSeatRefusal(room, clientId, participant.accountId);
    if (seatRefusal) return rejectJoin(callback, seatRefusal);
    const reconnectingSeat = Boolean(room.game.getPlayerByClient(clientId));
    const result = room.addOrReconnectPlayer(toJoinPlayerInfo(participant, clientId, socket.id));
    if (!result.success) {
      return rejectJoin(callback, result.error);
    }
    runtime.clearDisconnectTimer(clientId, room);
    if (!reconnectingSeat) noteJoinSuccess();
    // Do not abandon the current room until the target seat has passed all
    // capacity/state checks. A failed join must leave the player exactly where
    // they were, including their socket-room membership and seat mapping.
    runtime.leaveAllGameRooms(socket);
    runtime.detachSocketFromOtherRoom(socket, room);
    completeRoomJoin(room, participant, result, reconnectingSeat);
    reply(callback, roomAccessAck(room));
    runtime.scheduleRoomsUpdated();
  }

  function completeRoomJoin(room: Room, participant: RoomParticipant, result: { player: Player }, reconnectingSeat = false) {
    roomManager.socketRoom.set(socket.id, room);
    socket.join(room.roomCode);
    runtime.emitRoomState(room);
    runtime.emitPendingInteractions(room, socket, result.player);
    if (reconnectingSeat) {
      runtime.io.in(room.roomCode).emit('system-message', { text: `${participant.nickname} joined the room.` });
    }
  }

  // An omitted grid keeps the current face and null clears it; anything else is
  // cleaned to canonical 8x8, and a grid that cannot be cleaned is passed on as
  // an invalid value so the game rejects it instead of wiping the face.
  function requestedAvatarGrid(value: unknown) {
    if (value === undefined || value === null) return value;
    return normalizeAvatarGrid(value) ?? INVALID_AVATAR_GRID;
  }

  function handleSetPlayerAppearance(payload: Payload = {}, callback: Callback) {
    const account = runtime.social.accountForSocket(socket, payload);
    if (account?.accountDeactivated === true) return reply(callback, restrictedError);
    const writeWait = budgets.accountWrite.take(accountBudgetKey(socket, account));
    if (writeWait) return reply(callback, budgetRefusal(writeWait));
    const { color, nickname } = payload;
    const avatarGrid = requestedAvatarGrid(payload.avatarGrid);
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room) {
      return reply(callback, { success: false, error: 'Room not found.' });
    }
    const result = room.game.setPlayerAppearance(socket.id, { color, nickname, avatarGrid });
    // gameLogic owns appearance-uniqueness rejection; forward its exact
    // { success, error? } shape so the client can surface the reason.
    if (result?.success) {
      runtime.emitRoomState(room);
    }
    reply(callback, result);
  }

  function handleSetSetting(payload: Payload = {}, callback: Callback) {
    const { key, value } = payload;
    const account = runtime.social.accountForSocket(socket, payload);
    if (account?.accountDeactivated === true) return reply(callback, restrictedError);
    const writeWait = budgets.accountWrite.take(accountBudgetKey(socket, account));
    if (writeWait) return reply(callback, budgetRefusal(writeWait));
    const room = runtime.getRoomForSocket(socket, callback);
    if (!room) return;
    const hostRefusal = hostSettingRefusal(room, socket.id);
    if (hostRefusal) return reply(callback, { success: false, error: hostRefusal });
    const availabilityRefusal = settingAvailabilityRefusal(runtime, key, value);
    if (availabilityRefusal) return reply(callback, availabilityRefusal);
    const settingResult = room.setRoomSetting(key, value);
    if (settingResult?.rejected) {
      return reply(callback, { success: false, error: settingResult.reason });
    }
    runtime.emitRoomState(room);
    reply(callback, { success: true });
    if (room.visibility === 'public') {
      // Seat counts / settings show in the public directory.
      runtime.scheduleRoomsUpdated();
    }
  }

  function handleSetReady(payload: Payload = {}, callback: Callback) {
    const account = runtime.social.accountForSocket(socket, payload);
    if (account?.accountDeactivated === true) return reply(callback, restrictedError);
    const writeWait = budgets.accountWrite.take(accountBudgetKey(socket, account));
    if (writeWait) return reply(callback, budgetRefusal(writeWait));
    const room = runtime.getRoomForSocket(socket, callback);
    if (!room) return;
    const result = room.setPlayerReady(socket.id, payload?.ready);
    if (!result.success) return reply(callback, result);
    runtime.emitRoomState(room);
    reply(callback, result);
  }

  function handleStartGame(_: Payload | undefined, callback: Callback) {
    const room = runtime.getRoomForSocket(socket, callback);
    if (!room) return;
    const player = room.getPlayerBySocket(socket.id);
    if (!player || room.hostId !== player.id) {
      return reply(callback, { success: false, error: 'Only the host can start the game.' });
    }
    if (typeof runtime.canStartRound === 'function' && !runtime.canStartRound(socket)) {
      return reply(callback, maintenanceRefusal('New rounds are paused for maintenance.'));
    }
    const result = room.startGame({ requireReady: true });
    if (!result.success) {
      const error = result.code ? { code: result.code, error: result.error } : { error: result.error };
      return reply(callback, { success: false, ...error });
    }
    noteRoundStarted(room);
    runtime.emitRoomState(room);
    reply(callback, { success: true });
    runtime.scheduleRoomsUpdated();
  }
}

export { registerAccountSocketHandlers };
