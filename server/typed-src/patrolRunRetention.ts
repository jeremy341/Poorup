// Retention of unfinished Parlor Patrol runs, shared by the sweep and the game clock.
// A run may wait for its first ready signal without spending its later pause allowance.
export const PATROL_PAUSE_LIMIT_MS = 5 * 60_000;
export const PATROL_END_RETENTION_MS = 5 * 60_000;

type PatrolClock = {
  ended?: boolean;
  endedAt?: number;
  pausedAt?: number | null;
  pausedTotal?: number;
  initialWaiting?: boolean;
};

export function priorPatrolPauseMs(run: PatrolClock) {
  return run.initialWaiting ? 0 : (run.pausedTotal || 0);
}

export function patrolRunRetentionExpired(run: PatrolClock, now: number) {
  if (run.ended && now - run.endedAt! >= PATROL_END_RETENTION_MS) return true;
  if (run.pausedAt == null) return false;
  return priorPatrolPauseMs(run) + now - run.pausedAt >= PATROL_PAUSE_LIMIT_MS;
}
