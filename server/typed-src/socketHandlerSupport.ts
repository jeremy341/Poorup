import { RATE_LIMITED_CODE, RATE_LIMITED_MESSAGE } from './rateBuckets.js';

// Shared building blocks for the socket layer: the crash-safe per-event emitter, the ack helpers every handler funnels through,
// and the factory that installs repetitive room-verb handlers from a definition table (the pattern GAME_PASSTHROUGHS in rooms.js uses).
// Pinned by server/server.test.js (null-payload storm) and the ack-shape checks in server/rooms.test.js.

type WirePayload = Record<string, unknown>;
type WireCallback = (response: unknown) => unknown;
type SocketId = { id: string };
type SessionSocket = { data: { accountId?: string | null; sessionTokenHash?: string | null } };
type SessionLookup<Account extends { id: string }> = {
  sessionAccount(token: unknown): Account | null;
  accountForSessionHash?(token: unknown, accountId?: string | null): Account | null;
  sessionTokenHashFor?(token: unknown): string | null;
};
type SessionPayload = { sessionToken?: unknown } | null;
type RoomDirectory<Room> = { roomManager: { getRoomBySocket(socketId: string): Room | null | undefined } };
type EffectRuntime<Room> = { afterRoomCommit?(room: Room, effect: () => void): unknown };
type RoomCode = { roomCode: string };
type TargetSeat = { socketId?: string | null };
type RoomIo = { in(room: string): { emit(event: string, value: unknown): unknown } };
type RelayIo = { to(socketId: string): { emit(event: string, value: unknown): unknown } };
type VerbIo = RoomIo & RelayIo;
type VerbResult = WirePayload & { success?: boolean; error?: unknown; message?: unknown };
type MaybeVerbResult = VerbResult | null | undefined;
type Offer = Readonly<WirePayload>;
type OfferRelay = { field: string; event: string; recipient: string | ((offer: Offer) => string) };
type OfferRoom = { game: { getPlayerById(id: unknown): TargetSeat | null | undefined } };
type PublicActionKind = 'auction-bid' | 'purchase' | 'build' | 'trade-accept' | 'trade-counter' | 'contract-accept' | 'contract-counter';
type VerbRoom<Seat> = RoomCode & OfferRoom & {
  getPlayerBySocket(id: string): Seat | null | undefined;
  game: {
    presentation?: { readyAt?: unknown } | null;
    recordHumanAction?(player: Seat | null | undefined): unknown;
    recordPublicAction?(player: Seat | null | undefined, action: PublicActionKind): unknown;
  };
};
type VerbRoomMethods = Record<string, (id: string, ...args: unknown[]) => MaybeVerbResult>;
type AckExtras = (result: MaybeVerbResult) => WirePayload;
export type RoomVerbDefinition<Room> = {
  event: string;
  verb: string;
  args(payload: WirePayload): readonly unknown[];
  auctionRefresh?(result: MaybeVerbResult, room: Room): boolean;
  relay?: OfferRelay;
  message?: boolean;
  ackExtras?: AckExtras;
};
type VerbRuntime<Socket, Room> = EffectRuntime<Room> & {
  io: VerbIo;
  getRoomForSocket(socket: Socket, callback: unknown): Room | null | undefined;
  emitRoomState(room: Room): unknown;
  scheduleAuctionFinish(room: Room): unknown;
  now?(): number;
};

type Denial = { retryAfterMs?: unknown; blocked?: unknown };
type SafeEmitterOptions = {
  check?(socketId: string): Denial | null | undefined;
  allow?(socketId: string): boolean;
  onAccepted?(socketId: string, event: string): unknown;
};
type ListenerSocket = SocketId & {
  on(event: string, listener: (rawPayload?: unknown, rawCallback?: unknown) => void): unknown;
};
type SafeHandler = (payload: WirePayload, callback: WireCallback) => unknown;
type Catchable = { catch(handler: (error: unknown) => unknown): unknown };

// Ack payload the room verbs answer with. The property order (success,
// error, then verb-specific extras) is what rooms.test.js string-compares.
function roomVerbAck(result: MaybeVerbResult, extras?: AckExtras) {
  const extra = extras ? extras(result) : {};
  return { success: result?.success ?? false, error: result?.error, ...extra };
}

function reply(callback: unknown, payload: unknown) {
  if (typeof callback === 'function') {
    callback(payload);
  }
}

function getRoomForSocket<Room>(runtime: RoomDirectory<Room>, socket: SocketId, callback: unknown) {
  const room = runtime.roomManager.getRoomBySocket(socket.id);
  if (!room) {
    reply(callback, { success: false, error: 'Room not found.' });
    return null;
  }
  return room;
}

// sessionToken to account, for handlers that act on a signed-in socket.
function resolveAccount<Account extends { id: string }>(
  accountStore: SessionLookup<Account> & Required<Pick<SessionLookup<Account>, 'accountForSessionHash'>>,
  socket: SessionSocket,
  payload?: SessionPayload,
): Account | null;
function resolveAccount<Account extends { id: string }>(
  accountStore: SessionLookup<Account>,
  socket: SessionSocket,
  payload?: SessionPayload,
): Account | null | undefined;
function resolveAccount<Account extends { id: string }>(
  accountStore: SessionLookup<Account>,
  socket: SessionSocket,
  payload: SessionPayload = {},
) {
  // An explicitly supplied token is authoritative. Never fall back to a
  // socket's cached account after that token fails, otherwise a logout or
  // revocation on another device leaves the old socket authenticated.
  const hasExplicitToken = payload && payload.sessionToken !== undefined && payload.sessionToken !== null;
  const account = hasExplicitToken
    ? accountStore.sessionAccount(payload.sessionToken)
    : accountStore.accountForSessionHash?.(socket.data?.sessionTokenHash, socket.data?.accountId);
  if (account) {
    socket.data.accountId = account.id;
    if (hasExplicitToken) socket.data.sessionTokenHash = accountStore.sessionTokenHashFor?.(payload.sessionToken) || null;
  } else {
    socket.data.accountId = null;
    socket.data.sessionTokenHash = null;
  }
  return account;
}

function emitResultMessage(io: RoomIo, room: RoomCode, result: MaybeVerbResult) {
  if (!result?.message) return;
  io.in(room.roomCode).emit('system-message', { text: result.message });
}

// The propose/respond relays: when the verb succeeded and carried its offer
// object, notify the opposite seat. field doubles as the emitted payload key.
function relayResultOffer(io: RelayIo, room: OfferRoom, result: MaybeVerbResult, relay?: OfferRelay) {
  if (!relay) return;
  if (!result?.success) return;
  const offer = result[relay.field] as Offer | null | undefined;
  if (!offer) return;
  relayOfferToSeat(io, room, offer, relay);
}

function relayOfferToSeat(io: RelayIo, room: OfferRoom, offer: Offer, relay: OfferRelay) {
  const recipientField = typeof relay.recipient === 'function' ? relay.recipient(offer) : relay.recipient;
  const target = room.game.getPlayerById(offer[recipientField]);
  if (!target?.socketId) return;
  io.to(target.socketId).emit(relay.event, { [relay.field]: offer });
}

function waitsForMovement<Seat>(event: string, room: VerbRoom<Seat>, runtime: { now?(): number }) {
  if (!['end-turn', 'purchase-property', 'decline-property'].includes(event)) return false;
  return Number(room.game.presentation?.readyAt || 0) > (runtime.now?.() ?? Date.now());
}

// One handler from a verb definition: resolve the socket's room, run the
// verb, refresh a live auction, broadcast, relay, ack. Definition shape:
// { verb, args, auctionRefresh?, relay?, message?, ackExtras? }.
function makeRoomVerbHandler<Socket extends SocketId, Seat, Room extends VerbRoom<Seat>>(
  socket: Socket, runtime: VerbRuntime<Socket, Room>, definition: RoomVerbDefinition<Room>
) {
  return function roomVerbHandler(payload: WirePayload = {}, callback?: unknown) {
    const room = runtime.getRoomForSocket(socket, callback);
    if (!room) return;
    if (waitsForMovement(definition.event, room, runtime)) {
      return reply(callback, { success: false, error: 'Wait until the current movement finishes.' });
    }
    // Only internal verb definitions supply a method name, never the incoming payload.
    const result = (room as Room & VerbRoomMethods)[definition.verb](socket.id, ...definition.args(payload));
    const player = room.getPlayerBySocket(socket.id);
    if (result?.success !== false) room.game.recordHumanAction?.(player);
    const actionKind = publicActionHistoryKind(definition.event, payload, result);
    if (actionKind) room.game.recordPublicAction?.(player, actionKind);
    refreshLiveAuction(runtime, definition, room, result);
    runtime.emitRoomState(room);
    runRoomEffect(runtime, room, () => announceVerbResult(runtime.io, room, result, definition));
    reply(callback, roomVerbAck(result, definition.ackExtras));
  };
}

function runRoomEffect<Room>(runtime: EffectRuntime<Room>, room: Room, effect: () => void) {
  if (runtime.afterRoomCommit) runtime.afterRoomCommit(room, effect);
  else effect();
}

type PublicActionHistoryRule =
  | PublicActionKind
  | ((payload: WirePayload) => PublicActionKind | null);

const PUBLIC_ACTION_HISTORY_RULES: ReadonlyMap<string, PublicActionHistoryRule> = new Map<string, PublicActionHistoryRule>([
  ['auction-bid', 'auction-bid'],
  ['purchase-property', 'purchase'],
  ['manage-property', payload => payload.action === 'build-house' ? 'build' : null],
  ['respond-trade', payload => payload.accept === true ? 'trade-accept' : null],
  ['counter-trade', 'trade-counter'],
  ['respond-player-contract', payload => payload.accept === true ? 'contract-accept' : null],
  ['counter-player-contract', 'contract-counter']
]);

function publicActionHistoryKind(event: string, payload: WirePayload = {}, result?: MaybeVerbResult): PublicActionKind | null {
  if (result?.success !== true) return null;
  const rule = PUBLIC_ACTION_HISTORY_RULES.get(event);
  return typeof rule === 'function' ? rule(payload) : rule ?? null;
}

function refreshLiveAuction<Room>(
  runtime: { scheduleAuctionFinish(room: Room): unknown }, definition: RoomVerbDefinition<Room>, room: Room, result: MaybeVerbResult
) {
  const needed = definition.auctionRefresh?.(result, room);
  if (!needed) return;
  runtime.scheduleAuctionFinish(room);
}

function announceVerbResult<Room extends RoomCode & OfferRoom>(io: VerbIo, room: Room, result: MaybeVerbResult, definition: RoomVerbDefinition<Room>) {
  if (definition.message) emitResultMessage(io, room, result);
  relayResultOffer(io, room, result, definition.relay);
}

// The refusal every rate-limited socket event answers with: a stable `code` a client can match, a retry hint, and no disconnect.
// `options.check` (preferred) returns null or { retryAfterMs, blocked }; a plain `options.allow` boolean is still accepted.
function socketLimitRefusal(socket: SocketId, options: SafeEmitterOptions) {
  let denial: Denial | null | undefined = null;
  if (typeof options.check === 'function') denial = options.check(socket.id);
  else if (typeof options.allow === 'function' && !options.allow(socket.id)) denial = { retryAfterMs: 0 };
  if (!denial) return null;
  return {
    success: false,
    code: RATE_LIMITED_CODE,
    error: RATE_LIMITED_MESSAGE,
    retryAfterMs: Math.max(0, Math.ceil(Number(denial.retryAfterMs) || 0)),
    ...(denial.blocked ? { blocked: true } : {}),
  };
}

// Single scaffold for every socket event. Malformed payloads (null, strings, numbers) would reach handler bodies written against
// `payload = {}` defaults, which only guard undefined, and a throw inside a socket.io listener would kill the whole server.
// The wrapper normalizes the payload, provides a callable callback, and turns any handler failure into a logged, ack'd error.
function createSafeEmitter(socket: ListenerSocket, options: SafeEmitterOptions = {}) {
  return function on(event: string, handler: SafeHandler) {
    socket.on(event, (rawPayload, rawCallback) => {
      // socket.emit(event, callback) has no payload, so the ack arrives first.
      const noPayload = typeof rawPayload === 'function';
      const payload = normalizeWirePayload(noPayload ? undefined : rawPayload);
      const callback = normalizeWireCallback(noPayload ? rawPayload : rawCallback);
      const refusal = socketLimitRefusal(socket, options);
      if (refusal) {
        callback(refusal);
        return;
      }
      const trackedCallback: WireCallback = response => {
        if ((response as { success?: unknown } | null)?.success === true) options.onAccepted?.(socket.id, event);
        callback(response);
      };
      runSocketHandler(handler, payload, trackedCallback, event);
    });
  };
}

function runSocketHandler(handler: SafeHandler, payload: WirePayload, callback: WireCallback, event: string) {
  try {
    const result = handler(payload, callback);
    if (!isPromiseLike(result)) return;
    result.catch(error => reportHandlerFailure(callback, event, error));
  } catch (error) {
    reportHandlerFailure(callback, event, error);
  }
}

function reportHandlerFailure(callback: WireCallback, event: string, error: unknown) {
  console.error(`Unhandled error in ${event} handler:`, error);
  failSafely(callback);
}

function failSafely(callback: WireCallback) {
  try {
    callback({ success: false, error: 'The server could not process that request.' });
  } catch {
    // The socket is gone; nothing further to do.
  }
}

function normalizeWirePayload(rawPayload: unknown): WirePayload {
  if (rawPayload && typeof rawPayload === 'object') return rawPayload as WirePayload;
  return {};
}

function normalizeWireCallback(rawCallback: unknown): WireCallback {
  if (typeof rawCallback === 'function') return rawCallback as WireCallback;
  return noop;
}

function noop() {}

function isPromiseLike(result: unknown): result is Catchable {
  if (!result) return false;
  return typeof (result as Partial<Catchable>).catch === 'function';
}

export { createSafeEmitter, emitResultMessage, getRoomForSocket, makeRoomVerbHandler, publicActionHistoryKind, reply, resolveAccount, roomVerbAck, runRoomEffect };
