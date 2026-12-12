// Compile-only consumer: core fields require a successful decode; unrelated
// extensions still require their own decoder instead of being typed `any`.
import { decodeDirectoryEntry, decodeRoomProjection } from './roomProjection.ts';

export function roomSummary(raw: unknown, viewer: string | null) {
  const result = decodeRoomProjection(raw, viewer);
  if (!result.ok) return { rejected: result.reason };
  const { game, room, serverTime } = result.value;
  return { turn: game.currentPlayerId, name: room.roomName, tiles: game.tiles.map(t => t.name),
    movementSecondsRemaining: game.presentation ? Math.max(0, game.presentation.readyAt - serverTime) / 1000 : 0,
    myBalance: game.players.find(p => p.clientId === viewer)?.cash ?? null };
}
export function joinIdentifier(input: unknown) {
  const row = decodeDirectoryEntry(input);
  return row.ok ? row.value.visibility === 'public' ? {roomId: row.value.roomId} : {roomCode: row.value.code} : null;
}
