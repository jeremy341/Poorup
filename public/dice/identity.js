// Generated from client-ts/dice/identity.ts. Do not edit directly.
import { DICE_ROLL_MS, ROLL_LEAD_MS } from '../gamePresentationTiming.js';
// Must still have most of the opening flight left. Late delivery shows the authoritative
// result directly, rather than pretending a queued/replayed throw just began.
export const FRESH_DICE_MAX_MS = 260;
export const SEAT_EDGES = Object.freeze(['south', 'north', 'west', 'east']);
const MAX_SCOPES = 8;
const positiveInteger = (value) => Number.isSafeInteger(value) && value > 0;
const validFaces = (dice) => Array.isArray(dice) && dice.length === 2
    && dice.every(face => Number.isInteger(face) && face >= 1 && face <= 6);
function seatFor(actorId, turnOrder) {
    const seat = typeof actorId === 'string' && Array.isArray(turnOrder) ? turnOrder.indexOf(actorId) : -1;
    if (seat < 0)
        return { edge: 'south', lane: 0 };
    const column = Math.floor(seat / SEAT_EDGES.length);
    return { edge: SEAT_EDGES[seat % SEAT_EDGES.length], lane: column === 0 ? 0 : (column % 2 ? -1 : 1) * Math.min(column, 3) * .55 };
}
function readEvent(game, match) {
    const sequence = positiveInteger(game.diceRollSequence) ? game.diceRollSequence : 0;
    const record = game.presentation;
    if (!record)
        return { id: sequence, faces: game.lastDice, actorId: game.currentPlayerId, canonical: false };
    const id = positiveInteger(record.id) ? record.id : 0;
    if (!id)
        return contradictoryEvent(sequence, id);
    if (!sequenceMatchesEvent(sequence, id))
        return contradictoryEvent(sequence, id);
    if (!eventMatchesGame(record, match))
        return contradictoryEvent(sequence, id);
    return { id, faces: record.dice, actorId: record.actorId, canonical: true, startedAt: record.startedAt, readyAt: record.readyAt };
}
function contradictoryEvent(sequence, id) {
    return { id: Math.max(sequence, id) }; // Do not turn contradictory canonical data into a synthetic throw.
}
function sequenceMatchesEvent(sequence, id) {
    return sequence === 0 || sequence === id;
}
function eventMatchesGame(record, match) {
    return record.gameStartedAt == null || record.gameStartedAt === match;
}
function clockElapsed(event, now) {
    if (!positiveInteger(event.startedAt) || !positiveInteger(event.readyAt) || !Number.isFinite(now)
        || event.readyAt < event.startedAt + ROLL_LEAD_MS || now < event.startedAt - 90)
        return undefined;
    return Math.max(0, now - event.startedAt);
}
function presentRoll({ room, match, previous, event, faces, turnOrder, now }) {
    const key = JSON.stringify([room, match, event.id]);
    const { edge, lane } = seatFor(event.actorId, turnOrder);
    const result = {
        key, seed: key, id: event.id, faces: [...faces], actorId: event.actorId ?? null,
        total: faces[0] + faces[1], edge, lane, canonical: event.canonical,
    };
    // Older servers only expose the last pair/sequence. No safe start time or actor-bound arc can
    // be inferred; a continuous, strictly next sequence gets a static result only.
    if (!event.canonical) {
        return event.id === previous + 1
            ? { event: { ...result, mode: 'instant', elapsedMs: 0, endMs: ROLL_LEAD_MS } }
            : { reason: 'sequence-backlog', clear: true };
    }
    const elapsedMs = clockElapsed(event, now);
    if (elapsedMs === undefined)
        return { reason: 'invalid-clock', clear: true };
    if (elapsedMs >= ROLL_LEAD_MS)
        return { reason: 'expired', clear: true };
    return { event: { ...result, mode: elapsedMs <= FRESH_DICE_MAX_MS ? 'animated' : 'instant', elapsedMs, endMs: ROLL_LEAD_MS } };
}
function isOlderMatch(known, match) {
    if (!known)
        return false;
    if (!positiveInteger(match))
        return false;
    return match < known.match;
}
function isPlaying(game, match) {
    return game.started === true && positiveInteger(match);
}
function readSnapshotContext(snapshot, watermarks) {
    const room = snapshot?.room?.roomCode;
    const game = snapshot?.game;
    if (typeof room !== 'string')
        return { reason: 'invalid' };
    if (!room)
        return { reason: 'invalid' };
    if (!game)
        return { reason: 'invalid' };
    const match = game.startedAt ?? game.presentation?.gameStartedAt;
    const known = watermarks.get(room);
    if (isOlderMatch(known, match))
        return { reason: 'old-match' };
    if (!isPlaying(game, match))
        return { reason: 'not-playing', clear: true };
    return { room, game, match, known };
}
function presentNewEvent({ room, match, previous, event, game }, now, canPresent) {
    if (!canPresent)
        return { reason: 'not-visible', clear: true };
    if (!validFaces(event.faces))
        return { reason: 'invalid-roll', clear: true };
    return presentRoll({ room, match, previous, event, faces: event.faces, turnOrder: game.turnOrder, now });
}
// Pure, bounded presentation observer. It consumes only accepted room snapshots and has
// no effect on the socket, pending actions, movement, or the authoritative timeline.
export function createDiceSnapshotTracker() {
    const watermarks = new Map();
    let scope = null;
    let baseline = true;
    function remember(room, current) {
        watermarks.delete(room);
        watermarks.set(room, current);
        if (watermarks.size > MAX_SCOPES)
            watermarks.delete(watermarks.keys().next().value);
    }
    function reset() {
        scope = null;
        baseline = true;
    }
    function rejectSnapshot(result) {
        if (result.reason === 'not-playing')
            reset();
        return result;
    }
    function receiveInScope(context, now, canPresent) {
        const { room, game, match, known } = context;
        const event = readEvent(game, match);
        const nextScope = JSON.stringify([room, match]);
        const previous = known?.match === match ? known.id : 0;
        const changed = scope !== nextScope;
        scope = nextScope;
        if (baseline || changed) {
            baseline = false;
            remember(room, { match, id: Math.max(previous, event.id) });
            return { reason: 'baseline', clear: true };
        }
        if (event.id <= previous)
            return { reason: 'seen' };
        // Consume every new event before visibility/face validation so it cannot replay later.
        remember(room, { match, id: event.id });
        return presentNewEvent({ ...context, previous, event }, now, canPresent);
    }
    function receive(snapshot, { now = snapshot?.serverTime, canPresent = true } = {}) {
        const context = readSnapshotContext(snapshot, watermarks);
        if ('reason' in context)
            return rejectSnapshot(context);
        return receiveInScope(context, now, canPresent);
    }
    return { receive, reset };
}
// The approved native motion settles around 0.95s; map its *whole* contact/pose timeline into
// the existing 800ms window instead of extending it or dropping the last bounce.
export const nativeSecondsAt = (elapsedMs, nativeSettle) => Math.max(0, Math.min(1, elapsedMs / DICE_ROLL_MS)) * nativeSettle;
export const contactTimeMs = (seconds, nativeSettle) => (seconds / nativeSettle) * DICE_ROLL_MS;
