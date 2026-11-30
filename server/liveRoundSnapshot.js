// Private, versioned data, never a socket payload. V8 serialization preserves
// Sets, Maps and references into the live object graph (notably auction tiles).
// Room, Player and BoundedReplayMap methods are rebuilt explicitly on restore.
import { deserialize, serialize } from 'node:v8';
import { gzipSync, gunzipSync } from 'node:zlib';
import { Player } from './roomSeat.js';

const GAME_RUNTIME = new Set(['onSeatEliminated', 'onGameEnded', 'presentationClock', '_activePresentation']);
const REPLAYS = ['contractTransactions', 'tradeTransactions', 'economyTransactions'];
const ROOM_FIELDS = ['botSeatSecret', 'matchFinished', 'statsRecorded', 'analyticsMatchStartRecorded', 'analyticsMatchStalledRecorded', 'analyticsTelemetryMatchId'];
export const LIVE_ROUND_SCHEMA = 1;

export function liveRoundSnapshot(room) {
  const excluded = new Set([...GAME_RUNTIME, ...REPLAYS, 'players']);
  const game = Object.fromEntries(Object.entries(room.game).filter(([key]) => !excluded.has(key)));
  const players = room.game.players.map(({ socketId: _socketId, presence: _presence, ...player }) => player);
  if (game.lastWinner) game.lastWinner = players.find(player => player.id === game.lastWinner.id) ?? game.lastWinner;
  const replays = Object.fromEntries(REPLAYS.map(name => [name, room.game[name].checkpoint()]));
  const fields = Object.fromEntries(ROOM_FIELDS.map(key => [key, room[key]]));
  const lobby = room.toLobbySnapshot();
  const packed = serialize({ game, players, replays, fields, receipts: room.liveActionReceipts ?? new Map() });
  if (packed.length > 12_000_000) throw new Error('Live round checkpoint is too large.');
  return {
    schema: LIVE_ROUND_SCHEMA,
    kind: 'live-round',
    lobby,
    ruleDigest: game.rulesetDigest,
    data: gzipSync(packed, { level: 1 }).toString('base64')
  };
}

// Decode only the content of our owner-only local store. Unexpected versions
// or a different ruleset must fail closed rather than invent a partial hand.
export function prepareLiveRound(snapshot) {
  if (snapshot?.schema !== LIVE_ROUND_SCHEMA || snapshot.kind !== 'live-round') return null;
  if (typeof snapshot.data !== 'string' || snapshot.data.length > 1_950_000) return null;
  const data = deserialize(gunzipSync(Buffer.from(snapshot.data, 'base64'), { maxOutputLength: 12_000_000 }));
  if (typeof data?.game?.started !== 'boolean' || (data.game.started !== true && data.fields?.matchFinished !== true)) return null;
  if (!Number.isFinite(data.game.startedAt) || !Array.isArray(data.players) || data.players.length < 1 || data.players.length > 12) return null;
  if (data.game.rulesetDigest !== snapshot.ruleDigest || !(data.receipts instanceof Map)) return null;
  if (!Array.isArray(data.game.tiles) || !Array.isArray(data.game.turnOrder) || !Array.isArray(data.game.lastDice)) return null;
  if (data.players.some(player => typeof player.id !== 'string' || !player.id || typeof player.cash !== 'number' || !Number.isFinite(player.cash))) return null;
  const playerIds = new Set(data.players.map(player => player.id));
  if (playerIds.size !== data.players.length || (data.game.started && data.game.currentPlayerId != null && !playerIds.has(data.game.currentPlayerId))) return null;
  for (const name of REPLAYS) {
    if (!['entries', 'timestamps', 'terminal'].every(key => Array.isArray(data.replays?.[name]?.[key]))) return null;
  }
  return data;
}

export function applyLiveRound(room, data, at, graceMs) {
  const game = room.game;
  Object.entries(data.game).forEach(([key, value]) => {
    if (key !== '__proto__' && key !== 'prototype' && key !== 'constructor' && !GAME_RUNTIME.has(key)) game[key] = value;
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
  if (game.lastWinner) game.lastWinner = game.getPlayerById(game.lastWinner.id) ?? game.lastWinner;
  game._activePresentation = null;
  game.presentation = null; // The whole outcome was committed; do not animate the old dice.
  for (const name of REPLAYS) game[name].restoreCheckpoint(data.replays[name]);
  for (const key of ROOM_FIELDS) room[key] = data.fields[key];
  room.liveActionReceipts = data.receipts;
  if (game.started) {
    room.recoveringUntil = at + graceMs;
    room.recoveryHostId = room.hostId;
  }
}
