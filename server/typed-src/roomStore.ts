// The existing lobby sweep remains independent of synchronous live-round commits.
import { liveRoundSnapshot } from './liveRoundSnapshot.js';


type Snapshot = Record<string, unknown> & { updatedAt?: number; kind?: string };
type PersistRoom = Parameters<typeof liveRoundSnapshot>[0] & { roomCode: string; recoveringUntil?: number; destroyed?: boolean; matchFinished?: boolean; hasConnectedHumans(): boolean; hasHumanSeats(): boolean; isPersistableLobby(): boolean; };
interface StoreResult { success?: boolean; code?: string; error?: unknown; version: number; }
interface Row { roomId: string; version: number; snapshot: Snapshot; }
interface RoomStore { deleteRoom(roomId: string, version: number): StoreResult; listRooms?(): Row[]; writeRoom(roomId: string, snapshot: Snapshot, version: number): StoreResult; }
interface RoomManager { rooms: Map<string, PersistRoom>; restoreLiveRound(snapshot: Snapshot, options: { now: number; graceMs?: number }): PersistRoom | null; restoreLobby(snapshot: Snapshot, options: { now: number; graceMs?: number }): PersistRoom | null; }
interface Entry { version: number; body?: string; active?: boolean; at: number; }
interface Options { store?: RoomStore; roomManager?: RoomManager; now?: () => number; maxAgeMs?: number; heartbeatMs?: number; graceMs?: number; liveRounds?: boolean; log?: Pick<Console, 'error'>; }

// Mirrors EMPTY_ROOM_GRACE_PERIOD_MS in socketRuntime.js: a lobby nobody has touched for this long would be garbage collected anyway.
export const LOBBY_SNAPSHOT_MAX_AGE_MS = 10 * 60 * 1000;
// A lobby with a connected human is re-stamped this often so an idle but occupied lobby is not mistaken for an abandoned one at boot.
export const LOBBY_HEARTBEAT_MS = 60 * 1000;
export const LOBBY_FLUSH_INTERVAL_MS = 2_000;

function stampedSnapshot(snapshot: object, updatedAt: number) {
  return { ...snapshot, updatedAt };
}

export function createRoomPersistence({
  store,
  roomManager,
  now = Date.now,
  maxAgeMs = LOBBY_SNAPSHOT_MAX_AGE_MS,
  heartbeatMs = LOBBY_HEARTBEAT_MS,
  graceMs,
  liveRounds = false,
  log = console
}: Options = {}) {
  if (!store || !roomManager) throw new Error('Room persistence needs a store and a room manager.');
  const persistenceStore = store;
  const manager = roomManager;
  // roomCode -> { version, body (snapshot JSON without the volatile stamp), at (last write time) }
  const written = new Map<string, Entry>();

  function warn(message: string, error?: unknown) {
    const detail = error as { message?: unknown } | null | undefined;
    log?.error?.(`Room persistence: ${message}${detail?.message ? ` (${detail.message})` : ''}`);
  }

  function dropRow(roomId: string, version: number) {
    const result = persistenceStore.deleteRoom(roomId, version);
    if (result?.success === false && result.code !== 'STALE_VERSION') warn(`could not delete ${roomId}: ${result.error || result.code}`);
    return result?.success !== false;
  }

  // Boot: rebuild every fresh, well-formed lobby; delete rows that are stale, malformed or collide. One bad row never blocks the rest, and a
  // store that failed to load was already quarantined by the JSON adapter (it simply lists nothing), so boot cannot fail on a corrupt file.
  function restore() {
    const at = now();
    const summary = { restored: 0, pruned: 0, skipped: 0 };
    let rows: Row[] = [];
    try {
      rows = persistenceStore.listRooms?.() || [];
    } catch (error) {
      warn('could not list stored rooms', error);
    }
    rows.sort((left, right) => Number(right.snapshot?.updatedAt || 0) - Number(left.snapshot?.updatedAt || 0));
    for (const row of rows) {
      const active = row.snapshot?.kind === 'live-round';
      if (active && !liveRounds) continue;
      const updatedAt = Number(row.snapshot?.updatedAt);
      const fresh = Number.isFinite(updatedAt) && at - updatedAt <= maxAgeMs && updatedAt <= at + maxAgeMs;
      let room = null;
      try {
        if (fresh) room = active
          ? manager.restoreLiveRound(row.snapshot, { now: at, graceMs })
          : manager.restoreLobby(row.snapshot, { now: at, graceMs });
      } catch (error) {
        warn(`skipped unreadable room ${row.roomId}`, error);
      }
      if (!room) {
        summary[fresh ? 'skipped' : 'pruned'] += 1;
        dropRow(row.roomId, row.version);
        continue;
      }
      summary.restored += 1;
      written.set(room.roomCode, { version: row.version, body: active ? '' : JSON.stringify(room.toLobbySnapshot()), active, at: updatedAt });
    }
    return summary;
  }

  // Persists changed lobbies and removes rows for rooms that are gone. force re-stamps every occupied lobby (shutdown).
  function flush({ force = false } = {}) {
    const at = now();
    const live = new Set<string>();
    for (const room of manager.rooms.values()) {
      if (liveRounds && isRecoverable(room)) {
        live.add(room.roomCode);
        const last = written.get(room.roomCode);
        if (last?.active && !room.recoveringUntil && room.hasConnectedHumans() && at - last.at >= heartbeatMs) {
          try { commitRound(room, at); } catch (error) { warn('live checkpoint heartbeat failed', error); }
        }
        continue;
      }
      if (!room.isPersistableLobby()) continue;
      live.add(room.roomCode);
      try {
        writeIfChanged(room, at, force);
      } catch (error) {
        warn(`could not snapshot ${room.roomCode}`, error);
      }
    }
    for (const [roomCode, entry] of [...written]) {
      if (live.has(roomCode)) continue;
      if (dropRow(roomCode, entry.version)) written.delete(roomCode);
    }
  }

  function isRecoverable(room: PersistRoom) {
    return !room.destroyed && room.hasHumanSeats() && (room.game.started || room.matchFinished);
  }

  // Save the state and its action receipts TOGETHER. Returning successfully
  // from this method is the only commit point for a recoverable game action.
  // A previous lobby row is replaced atomically at the first start.
  function commitRound(room: PersistRoom, at = now()) {
    if (!liveRounds || !room || (room.recoveringUntil && !room.destroyed)) return;
    if (!isRecoverable(room)) {
      const previous = written.get(room.roomCode);
      if (previous?.active) {
        if (!dropRow(room.roomCode, previous.version)) throw new Error('Could not delete the live room checkpoint.');
        written.delete(room.roomCode);
      }
      return;
    }
    const snapshot = liveRoundSnapshot(room);
    const prior = written.get(room.roomCode);
    const newVersion = (prior?.version || 0) + 1;
    const result = persistenceStore.writeRoom(room.roomCode, stampedSnapshot(snapshot, at), newVersion);
    if (!result?.success) throw new Error(`Could not commit live round: ${result?.code || 'store rejected checkpoint'}.`);
    written.set(room.roomCode, { version: newVersion, active: true, at });
  }

  function writeIfChanged(room: PersistRoom, at: number, force: boolean) {
    const body = JSON.stringify(room.toLobbySnapshot());
    const entry = written.get(room.roomCode);
    const heartbeatDue = room.hasConnectedHumans() && (force || !entry || at - entry.at >= heartbeatMs);
    if (entry && entry.body === body && !heartbeatDue) return;
    const version = (entry?.version || 0) + 1;
    const result = persistenceStore.writeRoom(room.roomCode, stampedSnapshot(JSON.parse(body), at), version);
    if (result?.success) {
      written.set(room.roomCode, { version, body, at });
      return;
    }
    // A stale version means another writer advanced the row (an old process); adopt it so the next sweep retries above it.
    if (result?.code === 'STALE_VERSION') written.set(room.roomCode, { version: result.version, body: '', at: 0 });
    else warn(`could not persist ${room.roomCode}: ${result?.error || result?.code}`);
  }

  function start({ intervalMs = LOBBY_FLUSH_INTERVAL_MS, setIntervalFn = setInterval } = {}) {
    const timer = setIntervalFn(() => flush(), intervalMs);
    timer?.unref?.();
    return timer;
  }

  return { restore, flush, start, commitRound, writtenRoomCodes: () => [...written.keys()] };
}
