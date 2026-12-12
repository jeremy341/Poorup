import { createHash, randomUUID } from 'node:crypto';
import { normalizeRequestId } from '../requestId.js';
// Keep all accepted IDs for a room's recoverable lifetime; never evict an ID
// and then execute a stale redelivery. Recent receipts retain the original ack.
const MAX_RECEIPTS = 16_000;
const ACK_LIMIT = 32;
const ACK_MAX_CHARS = 12_000;
const TRANSPORT_FIELDS = new Set(['actionId', 'actionRoomCode', 'actionStartedAt', 'clientId', 'sessionToken']);
function digest(value) {
    return createHash('sha256').update(JSON.stringify(value)).digest().subarray(0, 16).toString('base64url');
}
function fingerprint(event, payload) {
    const keys = Object.keys(payload).filter(key => !TRANSPORT_FIELDS.has(key)).sort();
    return digest([event, keys.map(key => [key, payload[key]])]);
}
function compactAck(response) {
    const serialized = JSON.stringify(response);
    if (!serialized || serialized.length > ACK_MAX_CHARS)
        return null;
    return JSON.parse(serialized);
}
const recentAcks = new WeakMap();
function retainReceipt(room, key, receipt) {
    let queue = recentAcks.get(room);
    if (!queue) {
        queue = [...room.liveActionReceipts.values()].filter(value => value.ack).slice(-ACK_LIMIT);
        recentAcks.set(room, queue);
    }
    room.liveActionReceipts.set(key, receipt);
    if (receipt.ack)
        queue.push(receipt);
    if (queue.length > ACK_LIMIT)
        delete queue.shift().ack;
}
function rejectedAction(code, error) {
    return { success: false, code, error };
}
function replayResponse(previous, hash) {
    if (previous.hash !== hash)
        return rejectedAction('ACTION_ID_REUSED', 'That action ID was already used.');
    return previous.ack ?? { success: true, replayed: true };
}
function belongsToAnotherRound(room, event, { actionStartedAt }) {
    return event !== 'start-game' && actionStartedAt && actionStartedAt !== room.game.startedAt;
}
function actionRefusal(room, event, payload) {
    if (payload.actionRoomCode && payload.actionRoomCode !== room.roomCode) {
        return rejectedAction('ACTION_ROOM_CHANGED', 'That action belongs to another table.');
    }
    if (belongsToAnotherRound(room, event, payload)) {
        return rejectedAction('ACTION_ROUND_CHANGED', 'That action belongs to another round.');
    }
    if (room.recoveringUntil) {
        return rejectedAction('ROUND_RECOVERING', 'The table is waiting for players to reconnect after a restart.');
    }
    if (room.liveActionReceipts.size >= MAX_RECEIPTS) {
        return rejectedAction('ACTION_HISTORY_FULL', 'This table reached its recovery action limit. Start a new room.');
    }
    return null;
}
export function createLiveRoundActions({ roomManager, commit, now = Date.now, beforeBroadcast, onFailure }) {
    let current = null;
    function deferBroadcast(room) {
        if (current?.room !== room)
            return false;
        current.broadcast = true;
        return true;
    }
    function afterCommit(room, effect) {
        if (current?.room === room)
            current.effects.push(effect);
        else
            effect();
    }
    function checkpointAction(transaction, action, response) {
        const { room, broadcast, effects } = transaction;
        const accepted = response?.success === true;
        if (accepted && (room.game.started || room.matchFinished)) {
            const { key, hash, event } = action;
            const receipt = { hash, event, at: now() };
            const ack = compactAck(response);
            if (ack)
                receipt.ack = ack;
            retainReceipt(room, key, receipt);
        }
        if (broadcast || accepted)
            commit(room);
        if (broadcast)
            beforeBroadcast(room);
        effects.forEach(effect => effect());
    }
    function executeAction(room, action, handler, payload, callback) {
        const transaction = { room, broadcast: false, effects: [] };
        let response;
        current = transaction;
        try {
            handler(payload, (result) => { response = result; });
        }
        catch (error) {
            return onFailure(error);
        }
        finally {
            current = null;
        }
        checkpointAction(transaction, action, response);
        if (response)
            callback(response);
    }
    const accept = (socket, event, handler, payload, callback) => {
        const transport = socket;
        const candidate = roomManager.getRoomBySocket(transport.id);
        const seat = candidate?.getPlayerBySocket(transport.id);
        if (!seat)
            return handler(payload, callback);
        // The safe listener gives the durable branch the existing object and ACK
        // function. Seat resolution stays ahead of any receipt or payload access.
        const actionPayload = payload;
        const actionId = normalizeRequestId(actionPayload.actionId ?? actionPayload.requestId) || randomUUID();
        const key = digest([seat.id, actionId]);
        const hash = fingerprint(event, actionPayload);
        // The local checkpoint hydrates these receipts; fresh rooms lazily get the same map.
        const room = candidate;
        room.liveActionReceipts ||= new Map();
        const ack = callback;
        const previous = room.liveActionReceipts.get(key);
        if (previous)
            return ack(replayResponse(previous, hash));
        const refusal = actionRefusal(room, event, actionPayload);
        if (refusal)
            return ack(refusal);
        return executeAction(room, { key, hash, event }, handler, actionPayload, ack);
    };
    return { accept, deferBroadcast, afterCommit };
}
