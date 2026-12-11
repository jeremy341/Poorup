// Retention of unfinished Parlor Patrol runs, shared by the sweep and the game clock.
// A run may wait for its first ready signal without spending its later pause allowance.
export const PATROL_PAUSE_LIMIT_MS = 5 * 60_000;
export const PATROL_END_RETENTION_MS = 5 * 60_000;
export function priorPatrolPauseMs(run) {
    return run.initialWaiting ? 0 : (run.pausedTotal || 0);
}
export function patrolRunRetentionExpired(run, now) {
    if (run.ended && now - run.endedAt >= PATROL_END_RETENTION_MS)
        return true;
    if (run.pausedAt == null)
        return false;
    return priorPatrolPauseMs(run) + now - run.pausedAt >= PATROL_PAUSE_LIMIT_MS;
}
