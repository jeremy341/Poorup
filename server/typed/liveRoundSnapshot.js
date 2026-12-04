// Private, versioned data, never a socket payload. V8 serialization preserves
// Sets, Maps and references into the live object graph (notably auction tiles).
// Room, Player and BoundedReplayMap methods are rebuilt explicitly on restore.
import { deserialize, serialize } from 'node:v8';
import { gzipSync, gunzipSync } from 'node:zlib';
import { Player } from '../roomSeat.js';
const GAME_RUNTIME = new Set(['onSeatEliminated', 'onGameEnded', 'presentationClock', '_activePresentation']);
const NON_RESTORABLE_GAME_KEYS = new Set([...GAME_RUNTIME, '__proto__', 'prototype', 'constructor']);
const REPLAYS = ['contractTransactions', 'tradeTransactions', 'economyTransactions'];
const ROOM_FIELDS = ['botSeatSecret', 'matchFinished', 'statsRecorded', 'analyticsMatchStartRecorded', 'analyticsMatchStalledRecorded', 'analyticsTelemetryMatchId'];
export const LIVE_ROUND_SCHEMA = 1;
export function liveRoundSnapshot(room) {
    const excluded = new Set([...GAME_RUNTIME, ...REPLAYS, 'players']);
    const game = Object.fromEntries(Object.entries(room.game).filter(([key]) => !excluded.has(key)));
    const players = room.game.players.map(({ socketId: _socketId, presence: _presence, ...player }) => player);
    if (game.lastWinner)
        game.lastWinner = players.find(player => player.id === game.lastWinner.id) ?? game.lastWinner;
    const replays = Object.fromEntries(REPLAYS.map(name => [name, room.game[name].checkpoint()]));
    const fields = Object.fromEntries(ROOM_FIELDS.map(key => [key, room[key]]));
    const lobby = room.toLobbySnapshot();
    const packed = serialize({ game, players, replays, fields, receipts: room.liveActionReceipts ?? new Map() });
    if (packed.length > 12_000_000)
        throw new Error('Live round checkpoint is too large.');
    return {
        schema: LIVE_ROUND_SCHEMA,
        kind: 'live-round',
        lobby,
        ruleDigest: game.rulesetDigest,
        data: gzipSync(packed, { level: 1 }).toString('base64')
    };
}
function decodeLiveRound(snapshot) {
    if (snapshot?.schema !== LIVE_ROUND_SCHEMA || snapshot.kind !== 'live-round')
        return null;
    const encoded = snapshot.data;
    if (typeof encoded !== 'string' || encoded.length > 1_950_000)
        return null;
    return deserialize(gunzipSync(Buffer.from(encoded, 'base64'), { maxOutputLength: 12_000_000 }));
}
function hasRecoverableRound(game, fields) {
    if (typeof game?.started !== 'boolean')
        return false;
    return game.started || fields?.matchFinished === true;
}
function hasRoundBoard(game) {
    return [game.tiles, game.turnOrder, game.lastDice].every(Array.isArray);
}
function hasSeatRecords(players) {
    return Array.isArray(players) && players.length >= 1 && players.length <= 12;
}
function matchesRoundMetadata(game, players, receipts, ruleDigest) {
    return Number.isFinite(game.startedAt) && hasSeatRecords(players)
        && game.rulesetDigest === ruleDigest && receipts instanceof Map;
}
function validSeatRecord({ id, cash }) {
    return typeof id === 'string' && id.length > 0 && Number.isFinite(cash);
}
function matchesRoundSeats(game, players) {
    if (!players.every(validSeatRecord))
        return false;
    const ids = new Set(players.map(player => player.id));
    if (ids.size !== players.length)
        return false;
    return !game.started || game.currentPlayerId == null || ids.has(game.currentPlayerId);
}
function hasReplayCheckpoints(replays) {
    const columns = ['entries', 'timestamps', 'terminal'];
    return REPLAYS.every(name => columns.every(key => Array.isArray(replays?.[name]?.[key])));
}
// Decode only the content of our owner-only local store. Unexpected versions
// or a different ruleset must fail closed rather than invent a partial hand.
export function prepareLiveRound(snapshot) {
    const data = decodeLiveRound(snapshot);
    if (!hasRecoverableRound(data?.game, data?.fields))
        return null;
    const { game, players, receipts, replays } = data;
    if (!matchesRoundMetadata(game, players, receipts, snapshot.ruleDigest))
        return null;
    if (!hasRoundBoard(game) || !matchesRoundSeats(game, players))
        return null;
    return hasReplayCheckpoints(replays) ? data : null;
}
export function applyLiveRound(room, data, at, graceMs) {
    const game = room.game;
    Object.entries(data.game).forEach(([key, value]) => {
        if (!NON_RESTORABLE_GAME_KEYS.has(key))
            game[key] = value;
    });
    // Order is authoritative; lobbies provide only sanitized human identity at
    // the trust boundary. Every old socket is gone after a process restart.
    game.players = data.players.map(record => {
        const player = Object.assign(new Player(record), record);
        player.socketId = null;
        player.disconnected = !player.isBot;
        player.disconnectedAt = player.isBot ? 0 : at;
        player.disconnectDeadline = player.isBot ? 0 : at + graceMs;
        player.presence = { state: 'active', inactiveSince: null, inactiveUntil: null };
        return player;
    });
    if (game.lastWinner)
        game.lastWinner = game.getPlayerById(game.lastWinner.id) ?? game.lastWinner;
    game._activePresentation = null;
    game.presentation = null; // The whole outcome was committed; do not animate the old dice.
    for (const name of REPLAYS)
        game[name].restoreCheckpoint(data.replays[name]);
    for (const key of ROOM_FIELDS)
        room[key] = data.fields[key];
    room.liveActionReceipts = data.receipts;
    if (game.started) {
        room.recoveringUntil = at + graceMs;
        room.recoveryHostId = room.hostId;
    }
}
