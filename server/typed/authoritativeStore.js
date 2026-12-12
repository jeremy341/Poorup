import path from 'node:path';
import { loadJson, writeJson } from '../storeIO.js';
// This is the existing single-process compare/version guard, not a distributed CAS.
const MAX_ROOM_ID = 120;
const MAX_SNAPSHOT_BYTES = 2_000_000;
function safeRoomId(roomId) {
    if (typeof roomId !== 'string')
        return '';
    const value = roomId.trim().slice(0, MAX_ROOM_ID);
    return value && /^[A-Za-z0-9:_-]+$/.test(value) ? value : '';
}
function safeVersion(version) {
    const value = Number(version);
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
}
function cloneSnapshot(snapshot) {
    if (snapshot === undefined)
        return null;
    let serialized;
    try {
        serialized = JSON.stringify(snapshot);
    }
    catch {
        return null;
    }
    if (!serialized || serialized.length > MAX_SNAPSHOT_BYTES)
        return null;
    try {
        return JSON.parse(serialized);
    }
    catch {
        return null;
    }
}
function invalidResult(error) { return { success: false, error }; }
function staleWriteResult(id, current, version) {
    if (!current || version > current.version)
        return null;
    return { success: false, code: 'STALE_VERSION', roomId: id, version: current.version };
}
function staleDeleteResult(id, current, version) {
    if (!current || version === current.version)
        return null;
    return { success: false, code: 'STALE_VERSION', roomId: id, version: current.version };
}
function rowsFromObject(value) {
    const rows = new Map();
    if (!value || typeof value !== 'object')
        return rows;
    for (const [roomId, input] of Object.entries(value)) {
        const row = input && typeof input === 'object' ? input : {};
        const id = safeRoomId(roomId), version = safeVersion(row.version);
        const snapshot = cloneSnapshot(row.snapshot);
        if (id && version !== null && snapshot !== null)
            rows.set(id, { version, snapshot });
    }
    return rows;
}
function persistenceFailure(error) {
    const message = error && typeof error === 'object' && 'message' in error
        ? error.message : undefined;
    return { success: false, code: 'PERSIST_FAILED', error: message || 'Room snapshot could not be persisted.' };
}
function createAdapter(readRows, persistRows = null) {
    const rows = readRows();
    return {
        readRoom(roomId) {
            const id = safeRoomId(roomId);
            if (!id)
                return invalidResult('Room id is invalid.');
            const row = rows.get(id);
            if (!row)
                return { success: true, found: false, roomId: id, version: 0, snapshot: null };
            return { success: true, found: true, roomId: id, version: row.version, snapshot: cloneSnapshot(row.snapshot) };
        },
        writeRoom(roomId, snapshot, version) {
            const id = safeRoomId(roomId), nextVersion = safeVersion(version), nextSnapshot = cloneSnapshot(snapshot);
            if (!id)
                return invalidResult('Room id is invalid.');
            if (nextVersion === null)
                return invalidResult('Room version must be a non-negative integer.');
            if (nextSnapshot === null)
                return invalidResult('Room snapshot must be JSON-serializable and bounded.');
            const current = rows.get(id), stale = staleWriteResult(id, current, nextVersion);
            if (stale)
                return stale;
            rows.set(id, { version: nextVersion, snapshot: nextSnapshot });
            try {
                persistRows?.(rows);
            }
            catch (error) {
                if (current)
                    rows.set(id, current);
                else
                    rows.delete(id);
                return persistenceFailure(error);
            }
            return { success: true, roomId: id, version: nextVersion };
        },
        deleteRoom(roomId, version) {
            const id = safeRoomId(roomId), expected = safeVersion(version);
            if (!id)
                return invalidResult('Room id is invalid.');
            if (expected === null)
                return invalidResult('Room version must be a non-negative integer.');
            const current = rows.get(id);
            if (!current)
                return { success: true, deleted: false, roomId: id, version: expected };
            const stale = staleDeleteResult(id, current, expected);
            if (stale)
                return stale;
            rows.delete(id);
            try {
                persistRows?.(rows);
            }
            catch (error) {
                rows.set(id, current);
                return persistenceFailure(error);
            }
            return { success: true, deleted: true, roomId: id, version: expected };
        },
        listRooms() {
            return [...rows.entries()].map(([roomId, row]) => ({ roomId, version: row.version, snapshot: cloneSnapshot(row.snapshot) }));
        },
        size: () => rows.size,
    };
}
export function createMemoryAuthoritativeStore(initial = {}) {
    const rows = rowsFromObject(initial);
    return createAdapter(() => rows);
}
export function createJsonAuthoritativeStore(filePath) {
    const resolved = typeof filePath === 'string' && filePath.trim() ? path.resolve(filePath) : '';
    if (!resolved)
        return createMemoryAuthoritativeStore();
    const loaded = loadJson(resolved, value => value && typeof value === 'object' && !Array.isArray(value));
    return createAdapter(() => rowsFromObject(loaded.value || {}), rows => writeJson(resolved, Object.fromEntries(rows.entries())));
}
export function createAuthoritativeStore({ filePath = '', initial = {} } = {}) {
    return filePath ? createJsonAuthoritativeStore(filePath) : createMemoryAuthoritativeStore(initial);
}
