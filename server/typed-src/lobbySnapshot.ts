// Validation of a persisted lobby snapshot (see roomStore.js). Restore never trusts the file: anything malformed is dropped.
import { isValidAvatarGrid } from '../appearanceApi.js';
import { normalizeClientId } from '../roomSetup.js';

// A lobby snapshot holds stable room and human-seat identity. It is also the
// validated envelope around a separate live-round data checkpoint.
export const LOBBY_SNAPSHOT_SCHEMA = 1;
const LOBBY_SNAPSHOT_MAX_SEATS = 12;
const LOBBY_SNAPSHOT_MAX_KICKS = 200;
const LOBBY_ROOM_CODE = /^[A-Z0-9]{4,12}$/;
const LOBBY_PUBLIC_ID = /^room_[A-Za-z0-9-]{8,80}$/;

export function plainJson(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value));
}

function snapshotString(value: unknown, max: number) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function snapshotStringList(value: unknown, max: number) {
  if (!Array.isArray(value)) return [];
  return value.filter(item => typeof item === 'string' && item && item.length <= 120).slice(0, max);
}

function validLobbySeat(seat: unknown) {
  if (!seat || typeof seat !== 'object') return null;
  const row = seat as Record<string, unknown>;
  const id = snapshotString(row.id, 80);
  const clientId = normalizeClientId(row.clientId);
  if (!id || !clientId) return null;
  const avatarGrid = isValidAvatarGrid(row.avatarGrid) ? row.avatarGrid : null;
  return {
    id,
    clientId,
    nickname: snapshotString(row.nickname, 60),
    color: row.color,
    avatarGrid,
    accountId: snapshotString(row.accountId, 120) || null
  };
}

// Returns a normalized snapshot, or null for anything that is not a well-formed lobby. Restore never trusts the file.
function snapshotSeats(players: unknown) {
  if (!Array.isArray(players)) return null;
  const seats = players.slice(0, LOBBY_SNAPSHOT_MAX_SEATS).map(validLobbySeat).filter((seat): seat is NonNullable<typeof seat> => Boolean(seat));
  const clientIds = new Set(seats.map(seat => seat.clientId));
  if (!seats.length || clientIds.size !== seats.length) return null;
  return seats;
}

function isLobbySettings(settings: unknown): settings is Record<string, unknown> {
  return typeof settings === 'object' && settings !== null && !Array.isArray(settings);
}

export function validLobbySnapshot(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const snap = snapshot as Record<string, unknown>;
  if (snap.schema !== LOBBY_SNAPSHOT_SCHEMA || snap.kind !== 'lobby') return null;
  const roomCode = snapshotString(snap.roomCode, 12).toUpperCase();
  const publicId = snapshotString(snap.publicId, 90);
  if (!LOBBY_ROOM_CODE.test(roomCode) || !LOBBY_PUBLIC_ID.test(publicId)) return null;
  if (!isLobbySettings(snap.settings)) return null;
  const seats = snapshotSeats(snap.players);
  if (!seats) return null;
  return {
    roomCode,
    publicId,
    roomName: snapshotString(snap.roomName, 60) || 'AFTER HOURS',
    // An unknown visibility restores as the safer private table.
    visibility: snap.visibility === 'public' ? 'public' : 'private',
    hostId: snapshotString(snap.hostId, 80),
    settings: plainJson(snap.settings),
    kickedClientIds: snapshotStringList(snap.kickedClientIds, LOBBY_SNAPSHOT_MAX_KICKS),
    kickedAccountIds: snapshotStringList(snap.kickedAccountIds, LOBBY_SNAPSHOT_MAX_KICKS),
    seats
  };
}
