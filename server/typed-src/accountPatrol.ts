// Parlor Patrol score settlement for accounts: achievement ids, the journal of
// settlements that have not been acknowledged yet, and the replay rules.
import { PENDING_PATROL_ACHIEVEMENT_LIMIT, clampInt } from './accountShared.js';
import type { AccountRecord } from './accountTypes.js';

interface PendingPatrolSettlement {
  id: string;
  score: number;
  aceRuns: number;
  cleanRun: boolean;
}

interface PatrolScoreResult {
  success: true;
  score: number;
  misses: number;
  best: number;
  aceRuns: number;
  settlementId?: string;
}

interface PatrolSettlementOptions {
  safeScore: number;
  safeMisses: number;
  safeSettlementId: string | null;
  cleanRun: boolean;
}

function isPendingSettlement(entry: unknown): entry is { id: string; score?: unknown; aceRuns?: unknown; cleanRun?: unknown } {
  return Boolean(entry && typeof entry === 'object' && 'id' in entry && typeof entry.id === 'string' && entry.id.trim());
}

export function sanitizePendingPatrolAchievementSettlements(value: unknown): PendingPatrolSettlement[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(isPendingSettlement)
    .map(entry => ({
      id: entry.id.trim().slice(0, 120),
      score: clampInt(entry.score, Number.MAX_SAFE_INTEGER),
      aceRuns: clampInt(entry.aceRuns, Number.MAX_SAFE_INTEGER),
      cleanRun: entry.cleanRun === true
    }))
    .slice(-PENDING_PATROL_ACHIEVEMENT_LIMIT);
}

export function patrolReplayResult(account: AccountRecord, prior: PendingPatrolSettlement, misses: number, settlementId: string) {
  const stats = account.stats || {};
  return { success: true, score: prior.score, misses, best: Math.max(0, Number(stats.patrolVerifiedBest) || 0), aceRuns: prior.aceRuns, settlementId, replayed: true };
}

// Only a finish that may unlock a Patrol achievement needs a durable journal entry.
export function patrolEarnsJournal(score: number, cleanRun: boolean, projectedAceRuns: number) {
  return score >= 10 || (score > 0 && cleanRun === true) || projectedAceRuns >= 3;
}

function patrolAchievementIds({ score, cleanRun, aceRuns }: Omit<PendingPatrolSettlement, 'id'>) {
  return [
    ...(score >= 10 ? ['patrol-rookie'] : []),
    ...(score >= 50 ? ['patrol-regular'] : []),
    ...(score > 0 && cleanRun === true ? ['clean-run'] : []),
    ...(aceRuns >= 3 ? ['patrol-ace'] : [])
  ];
}

function applyPatrolScore(account: AccountRecord, { score, misses }: Pick<PatrolScoreResult, 'score' | 'misses'>): PatrolScoreResult {
  const stats = account.stats || (account.stats = {});
  const previousBest = Math.max(0, Number(stats.patrolVerifiedBest) || 0);
  const beatBest = score > previousBest;
  stats.patrolVerifiedBest = Math.max(previousBest, score);
  stats.patrolVerifiedAceRuns = Math.max(0, Number(stats.patrolVerifiedAceRuns) || 0) + (beatBest && previousBest > 0 ? 1 : 0);
  return { success: true, score, misses, best: stats.patrolVerifiedBest, aceRuns: stats.patrolVerifiedAceRuns };
}

function journalPatrolSettlement(account: AccountRecord, settlement: PendingPatrolSettlement) {
  const pending = sanitizePendingPatrolAchievementSettlements(account.pendingPatrolAchievementSettlements);
  account.pendingPatrolAchievementSettlements = [
    ...pending.filter(entry => entry.id !== settlement.id),
    settlement
  ];
}

export function normalizedSettlementId(settlementId: unknown) {
  return typeof settlementId === 'string' ? settlementId.trim().slice(0, 120) : '';
}

export function projectedPatrolAceRuns(account: AccountRecord, safeScore: number) {
  const priorBest = Math.max(0, Number(account.stats?.patrolVerifiedBest) || 0);
  return Math.max(0, Number(account.stats?.patrolVerifiedAceRuns) || 0) + (safeScore > priorBest && priorBest > 0 ? 1 : 0);
}

export function applyPatrolSettlement(account: AccountRecord, { safeScore, safeMisses, safeSettlementId, cleanRun }: PatrolSettlementOptions) {
  const result = applyPatrolScore(account, { score: safeScore, misses: safeMisses });
  const stats = { score: safeScore, aceRuns: result.aceRuns, cleanRun: cleanRun === true };
  if (safeSettlementId && patrolAchievementIds(stats).length) {
    journalPatrolSettlement(account, { id: safeSettlementId, ...stats });
  }
  if (safeSettlementId) result.settlementId = safeSettlementId;
  return result;
}
