// Parlor Patrol was removed. Its saved data is deleted as the stores load, so
// the next write of each store leaves it out. This module is the one list of
// what belonged to it; nothing else may be dropped here.

// Stats counters are not listed: sanitizeStats only keeps the counters it knows.
const ACHIEVEMENT_IDS = new Set(['patrol-rookie', 'patrol-regular', 'patrol-ace', 'clean-run']);
const ACHIEVEMENT_TITLES = new Set(['PATROL ROOKIE', 'PATROL REGULAR', 'PATROL ACE', 'CLEAN RUN']);
const ACCOUNT_FIELDS = ['pendingPatrolAchievementSettlements'];
const STANDING_FIELD = 'patrolBest';

export function isRetiredPatrolAchievement(achievementId: unknown) {
  return typeof achievementId === 'string' && ACHIEVEMENT_IDS.has(achievementId);
}

// Stored notifications keep no achievement id, only the kind and the title.
export function isRetiredPatrolNotification(notification: { kind: unknown; title: string }) {
  return notification.kind === 'achievement-unlocked' && ACHIEVEMENT_TITLES.has(notification.title);
}

export function deleteRetiredPatrolFields(account: Record<string, unknown>) {
  for (const field of ACCOUNT_FIELDS) delete account[field];
}

function deleteStandingField(standing: unknown) {
  if (!standing || typeof standing !== 'object' || !Object.prototype.hasOwnProperty.call(standing, STANDING_FIELD)) return false;
  delete (standing as Record<string, unknown>)[STANDING_FIELD];
  return true;
}

/** Strips the score from legacy season standings in place; true when anything changed. */
export function deleteRetiredPatrolStandings(seasons: unknown[]) {
  let changed = false;
  for (const season of seasons) {
    const standings = (season as { standings?: unknown } | null)?.standings;
    if (!standings || typeof standings !== 'object') continue;
    for (const standing of Object.values(standings)) changed = deleteStandingField(standing) || changed;
  }
  return changed;
}
