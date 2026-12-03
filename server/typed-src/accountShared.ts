// Small constants and value helpers shared by the account modules.

export const USERNAME_RE = /^[a-z0-9_]{3,16}$/;

export const num = (value: unknown) => Number(value) || 0;

// A hybrid is a loan only while its debt leg is active/due/settled; once it
// converts, the remaining live instrument is equity and must not inflate the
// player-loan leaderboard counters.
export const loanLikeContract = (contract: { kind?: unknown; status?: unknown } | null | undefined) => contract?.kind === 'loan'
  || (contract?.kind === 'hybrid' && contract.status !== 'converted');

export const equityLikeContract = (contract: { kind?: unknown; status?: unknown } | null | undefined) => contract?.kind === 'equity' || (contract?.kind === 'hybrid' && contract?.status === 'converted');

export const clampInt = (value: unknown, max: number) => Math.max(0, Math.min(max, Math.floor(Number(value) || 0)));

export const PENDING_PATROL_ACHIEVEMENT_LIMIT = 100;

export const nonNegative = (value: unknown) => Math.max(0, Number(value) || 0);

export function clippedList<T>(value: T[] | null | undefined, cap: number): T[];
export function clippedList(value: unknown, cap: number): unknown[];
export function clippedList(value: unknown, cap: number): unknown[] {
  return Array.isArray(value) ? value.slice(0, cap) : [];
}
