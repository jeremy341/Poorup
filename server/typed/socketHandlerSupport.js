import { RATE_LIMITED_CODE, RATE_LIMITED_MESSAGE } from './rateBuckets.js';
// Ack payload the room verbs answer with. The property order (success,
// error, then verb-specific extras) is what rooms.test.js string-compares.
function roomVerbAck(result, extras) {
    const extra = extras ? extras(result) : {};
    return { success: result?.success ?? false, error: result?.error, ...extra };
}
function reply(callback, payload) {
    if (typeof callback === 'function') {
        callback(payload);
    }
}
function getRoomForSocket(runtime, socket, callback) {
    const room = runtime.roomManager.getRoomBySocket(socket.id);
    if (!room) {
        reply(callback, { success: false, error: 'Room not found.' });
        return null;
    }
    return room;
}
function resolveAccount(accountStore, socket, payload = {}) {
    // An explicitly supplied token is authoritative. Never fall back to a
    // socket's cached account after that token fails, otherwise a logout or
    // revocation on another device leaves the old socket authenticated.
    const hasExplicitToken = payload && payload.sessionToken !== undefined && payload.sessionToken !== null;
    const account = hasExplicitToken
        ? accountStore.sessionAccount(payload.sessionToken)
        : accountStore.accountForSessionHash?.(socket.data?.sessionTokenHash, socket.data?.accountId);
    if (account) {
        socket.data.accountId = account.id;
        if (hasExplicitToken)
            socket.data.sessionTokenHash = accountStore.sessionTokenHashFor?.(payload.sessionToken) || null;
    }
    else {
        socket.data.accountId = null;
        socket.data.sessionTokenHash = null;
    }
    return account;
}
function emitResultMessage(io, room, result) {
    if (!result?.message)
        return;
    io.in(room.roomCode).emit('system-message', { text: result.message });
}
// The propose/respond relays: when the verb succeeded and carried its offer
// object, notify the opposite seat. field doubles as the emitted payload key.
function relayResultOffer(io, room, result, relay) {
    if (!relay)
        return;
    if (!result?.success)
        return;
    const offer = result[relay.field];
    if (!offer)
        return;
    relayOfferToSeat(io, room, offer, relay);
}
function relayOfferToSeat(io, room, offer, relay) {
    const recipientField = typeof relay.recipient === 'function' ? relay.recipient(offer) : relay.recipient;
    const target = room.game.getPlayerById(offer[recipientField]);
    if (!target?.socketId)
        return;
    io.to(target.socketId).emit(relay.event, { [relay.field]: offer });
}
function waitsForMovement(event, room, runtime) {
    if (!['end-turn', 'purchase-property', 'decline-property'].includes(event))
        return false;
    return Number(room.game.presentation?.readyAt || 0) > (runtime.now?.() ?? Date.now());
}
// One handler from a verb definition: resolve the socket's room, run the
// verb, refresh a live auction, broadcast, relay, ack. Definition shape:
// { verb, args, auctionRefresh?, relay?, message?, ackExtras? }.
function makeRoomVerbHandler(socket, runtime, definition) {
    return function roomVerbHandler(payload = {}, callback) {
        const room = runtime.getRoomForSocket(socket, callback);
        if (!room)
            return;
        if (waitsForMovement(definition.event, room, runtime)) {
            return reply(callback, { success: false, error: 'Wait until the current movement finishes.' });
        }
        // Only internal verb definitions supply a method name, never the incoming payload.
        const result = room[definition.verb](socket.id, ...definition.args(payload));
        const player = room.getPlayerBySocket(socket.id);
        if (result?.success !== false)
            room.game.recordHumanAction?.(player);
        const actionKind = publicActionHistoryKind(definition.event, payload, result);
        if (actionKind)
            room.game.recordPublicAction?.(player, actionKind);
        refreshLiveAuction(runtime, definition, room, result);
        runtime.emitRoomState(room);
        runRoomEffect(runtime, room, () => announceVerbResult(runtime.io, room, result, definition));
        reply(callback, roomVerbAck(result, definition.ackExtras));
    };
}
function runRoomEffect(runtime, room, effect) {
    if (runtime.afterRoomCommit)
        runtime.afterRoomCommit(room, effect);
    else
        effect();
}
const PUBLIC_ACTION_HISTORY_RULES = new Map([
    ['auction-bid', 'auction-bid'],
    ['purchase-property', 'purchase'],
    ['manage-property', payload => payload.action === 'build-house' ? 'build' : null],
    ['respond-trade', payload => payload.accept === true ? 'trade-accept' : null],
    ['counter-trade', 'trade-counter'],
    ['respond-player-contract', payload => payload.accept === true ? 'contract-accept' : null],
    ['counter-player-contract', 'contract-counter']
]);
function publicActionHistoryKind(event, payload = {}, result) {
    if (result?.success !== true)
        return null;
    const rule = PUBLIC_ACTION_HISTORY_RULES.get(event);
    return typeof rule === 'function' ? rule(payload) : rule ?? null;
}
function refreshLiveAuction(runtime, definition, room, result) {
    const needed = definition.auctionRefresh?.(result, room);
    if (!needed)
        return;
    runtime.scheduleAuctionFinish(room);
}
function announceVerbResult(io, room, result, definition) {
    if (definition.message)
        emitResultMessage(io, room, result);
    relayResultOffer(io, room, result, definition.relay);
}
// The refusal every rate-limited socket event answers with: a stable `code` a client can match, a retry hint, and no disconnect.
// `options.check` (preferred) returns null or { retryAfterMs, blocked }; a plain `options.allow` boolean is still accepted.
function socketLimitRefusal(socket, options) {
    let denial = null;
    if (typeof options.check === 'function')
        denial = options.check(socket.id);
    else if (typeof options.allow === 'function' && !options.allow(socket.id))
        denial = { retryAfterMs: 0 };
    if (!denial)
        return null;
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
function createSafeEmitter(socket, options = {}) {
    return function on(event, handler) {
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
            const trackedCallback = response => {
                if (response?.success === true)
                    options.onAccepted?.(socket.id, event);
                callback(response);
            };
            runSocketHandler(handler, payload, trackedCallback, event);
        });
    };
}
function runSocketHandler(handler, payload, callback, event) {
    try {
        const result = handler(payload, callback);
        if (!isPromiseLike(result))
            return;
        result.catch(error => reportHandlerFailure(callback, event, error));
    }
    catch (error) {
        reportHandlerFailure(callback, event, error);
    }
}
function reportHandlerFailure(callback, event, error) {
    console.error(`Unhandled error in ${event} handler:`, error);
    failSafely(callback);
}
function failSafely(callback) {
    try {
        callback({ success: false, error: 'The server could not process that request.' });
    }
    catch {
        // The socket is gone; nothing further to do.
    }
}
function normalizeWirePayload(rawPayload) {
    if (rawPayload && typeof rawPayload === 'object')
        return rawPayload;
    return {};
}
function normalizeWireCallback(rawCallback) {
    if (typeof rawCallback === 'function')
        return rawCallback;
    return noop;
}
function noop() { }
function isPromiseLike(result) {
    if (!result)
        return false;
    return typeof result.catch === 'function';
}
export { createSafeEmitter, emitResultMessage, getRoomForSocket, makeRoomVerbHandler, publicActionHistoryKind, reply, resolveAccount, roomVerbAck, runRoomEffect };
