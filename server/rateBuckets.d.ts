export interface RateBucket {
  startedAt: number;
  count: number;
  tokens?: number;
  lastRefill?: number;
}
export const MAX_TRACKED_BUCKETS: number;
export const RATE_LIMITED_CODE: 'RATE_LIMITED';
export const RATE_LIMITED_MESSAGE: string;
export function windowBucket(buckets: Map<string, RateBucket>, key: string, now: number, windowMs: number, cap?: number): RateBucket;
export function pruneWindowBuckets(buckets: Map<string, RateBucket>, now: number, windowMs: number, cap?: number): void;
export function spendToken(bucket: RateBucket, limit: unknown, now: number, windowMs: unknown): number | null;
export function createActionBudget(options?: { limit?: unknown; windowMs?: unknown; cap?: number; now?: () => number }): {
  limit: number;
  windowMs: number;
  take(key: unknown, at?: number): number | null;
  size(): number;
};
export function peerBucketKey(address: unknown): string;
