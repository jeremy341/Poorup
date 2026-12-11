// Night Shift settlements that must survive a dropped connection. A settlement
// is written to sessionStorage (localStorage as the durable fallback) under a
// per-account, per-run key until the server acknowledges it or it expires.
// Nothing here touches the live run state; clientNightShift.js owns that.
import type { PatrolSettlement } from "./clientNightShiftTypes.js";
import type { PendingPatrolRecord } from "./clientNightShiftProtocolTypes.js";

type PatrolStorageKey = Pick<PatrolSettlement,"accountId" | "token" | "createdAt">;
type PatrolStorageVisitor = (storage: Storage, key: string) => void;

interface StoredPatrolFields {
  readonly accountId?: unknown;
  readonly runToken?: unknown;
  readonly createdAt?: unknown;
  readonly expiresAt?: unknown;
}

function readPatrolStorageFields(value: unknown): StoredPatrolFields | null {
  return value !== null && typeof value === "object" ? value as StoredPatrolFields : null;
}

const NIGHT_SHIFT_PENDING_TTL_MS = 6 * 60_000;
const NIGHT_SHIFT_PENDING_KEY_PREFIX = "poorup.night-shift.pending.v1.";

function pendingSettlementAccountKey(accountId: string) {
  const encodedAccountId = encodeURIComponent(accountId).replace(/\./g, "%2E");
  return `${NIGHT_SHIFT_PENDING_KEY_PREFIX}${encodedAccountId}`;
}

function pendingSettlementKey(settlement: PatrolStorageKey) {
  const { accountId, token } = settlement;
  if (!accountId || !token) return null;
  return `${pendingSettlementAccountKey(accountId)}.${encodeURIComponent(token)}`;
}

export function pendingSettlementCreatedAt(record: unknown) {
  const saved = readPatrolStorageFields(record);
  const createdAt = Number(saved?.createdAt);
  return Number.isFinite(createdAt) && createdAt > 0
    ? createdAt
    : Math.max(0, Number(saved?.expiresAt) - NIGHT_SHIFT_PENDING_TTL_MS);
}

function visitStorageAccountKeys(storage: Storage | undefined, accountId: string, visit: PatrolStorageVisitor) {
  if (!storage) return;
  const legacyKey = pendingSettlementAccountKey(accountId);
  const tokenKeyPrefix = `${legacyKey}.`;
  for (let index = storage.length - 1; index >= 0; index -= 1) {
    const key = storage.key(index);
    if (key === legacyKey || key?.startsWith(tokenKeyPrefix)) visit(storage, key);
  }
}

function eachPendingSettlementKey(accountId: string, visit: PatrolStorageVisitor) {
  for (const storageName of ["sessionStorage", "localStorage"] as const) {
    try {
      visitStorageAccountKeys(globalThis[storageName], accountId, visit);
    } catch { /* storage unavailable: try the other storage area */ }
  }
}

function isLivePendingSettlement(saved: StoredPatrolFields | null, accountId: string): saved is StoredPatrolFields & { readonly accountId: string; readonly runToken: string; readonly expiresAt: unknown } {
  return saved?.accountId === accountId
    && typeof saved.runToken === "string"
    && saved.runToken.length > 0
    && Number.isFinite(Number(saved.expiresAt))
    && Number(saved.expiresAt) > Date.now();
}

export function readPendingSettlementRecord(accountId: string): PendingPatrolRecord | null {
  const records: PendingPatrolRecord[] = [];
  eachPendingSettlementKey(accountId, (storage, key) => {
    const raw = storage.getItem(key);
    if (!raw) return;
    const saved = readPatrolStorageFields(JSON.parse(raw));
    if (isLivePendingSettlement(saved, accountId)) {
      records.push({ ...saved, createdAt: pendingSettlementCreatedAt(saved) });
    } else {
      storage.removeItem(key);
    }
  });
  return records.sort((left, right) => right.createdAt - left.createdAt)[0] || null;
}

export function persistPendingSettlement(settlement: PatrolStorageKey | null) {
  if (!settlement) return;
  const key = pendingSettlementKey(settlement);
  if (!key) return;
  const createdAt = Number(settlement.createdAt) || Date.now();
  const value = JSON.stringify({
    accountId: settlement.accountId,
    runToken: settlement.token,
    createdAt,
    expiresAt: Date.now() + NIGHT_SHIFT_PENDING_TTL_MS,
  });
  try {
    globalThis.sessionStorage.setItem(key, value);
    try { globalThis.localStorage.removeItem(key); } catch { /* old fallback may remain until expiry */ }
    return;
  } catch { /* fall back to durable same-origin storage */ }
  try { globalThis.localStorage.setItem(key, value); } catch { /* same-page reconnect retry still works */ }
}

export function clearPersistedPendingSettlement(settlement: PatrolStorageKey | null) {
  if (!settlement?.token || !settlement.accountId) return;
  eachPendingSettlementKey(settlement.accountId, (storage, key) => {
    const saved = readPatrolStorageFields(JSON.parse(storage.getItem(key) || "null"));
    const olderThanSettlement = pendingSettlementCreatedAt(saved) <= Number(settlement.createdAt || 0);
    if (saved?.runToken === settlement.token || olderThanSettlement) storage.removeItem(key);
  });
}
