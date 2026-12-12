// Match history has a durable MatchStore record and a legacy AccountStore snapshot. Keep the compatibility merge in one read adapter
// so every reader applies the same precedence and ordering until migration is complete.

import type { MatchRecord } from './accountTypes.js';

function recordsOrEmpty(value: readonly (MatchRecord | null)[] | null | undefined): readonly (MatchRecord | null)[] {
  return Array.isArray(value) ? value : [];
}

function mergeMatchRecords(legacyRecords: readonly (MatchRecord | null)[] = [], storedRecords: readonly (MatchRecord | null)[] = []) {
  const merged = new Map<string, MatchRecord>();
  [...recordsOrEmpty(legacyRecords), ...recordsOrEmpty(storedRecords)].forEach(record => {
    if (!record?.matchId) return;
    // MatchStore is the newer source during the compatibility window, so it
    // overwrites a legacy record with the same match ID.
    merged.set(record.matchId, record);
  });
  return [...merged.values()]
    .sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
}

type HistorySources = {
  accountId?: string;
  accountStore?: { getMatchHistory?(accountId: string): MatchRecord[] | null };
  matchStore?: { listForAccount?(accountId: string, limit: number): MatchRecord[] | null };
  limit?: unknown;
};

function listMatchRecordsForAccount({ accountId, accountStore, matchStore, limit = 50 }: HistorySources = {}) {
  if (!accountId) return [];
  const boundedLimit = Math.trunc(Math.max(1, Math.min(100, Number(limit) || 50)));
  const storedRecords = matchStore?.listForAccount?.(accountId, boundedLimit) || [];
  const legacyRecords = accountStore?.getMatchHistory?.(accountId) || [];
  return mergeMatchRecords(legacyRecords, storedRecords).slice(0, boundedLimit);
}

export { listMatchRecordsForAccount, mergeMatchRecords };
