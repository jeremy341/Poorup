type RoomManager = { rooms: Map<string, { destroyed?: boolean; game: { started?: boolean; players: Array<{ isBot?: boolean }> } }> };
type Snapshot = { mode: string; activeRounds: number; releaseId?: string };
type HealthApp = { get(path: string, handler: (request: unknown, response: { status(code: number): { json(body: object): unknown } }) => void): unknown };
type CheckState = 'ok' | 'warn' | 'fail';
type HealthDependencies = { env?: NodeJS.ProcessEnv; roomManager: RoomManager; maintenance: { snapshot(): Snapshot }; analyticsRollupStore: { health(): { loaded: boolean; fresh: boolean; empty?: boolean; lagSeconds: number | null; pendingWrites: number } }; isStoresLoaded(): boolean; getBackupHealth(): { configured: boolean; fresh: boolean } };
// Liveness (/healthz) and readiness (/readyz) for the deploy gate and the container health check.
// The readiness inputs are also exposed as a read-only collector so the Admin Desk timeline can sample
// the same signals without a second implementation. /readyz itself is unchanged: it still answers the
// same status code and the same JSON fields, including the legacy rollup freshness reporting.

// A lobby that is not started but holds a human seat is waiting for its round.
// A reload drops it, so the deploy gate waits for these as well as for rounds.
export function countWaitingRooms(roomManager: RoomManager) {
  return [...roomManager.rooms.values()].filter(room => !room.destroyed && !room.game.started && room.game.players.some(player => !player.isBot)).length;
}

function readinessStatus(snapshot: Snapshot, ready: boolean) {
  if (ready) return 'ready';
  if (snapshot.mode === 'draining') return 'draining';
  return 'unavailable';
}

/**
 * The inputs behind /readyz, collected once. `isStoresLoaded` and `getBackupHealth` are functions
 * because server.js updates both after boot. The returned `ready` is the exact legacy predicate.
 */
export function collectReadiness({ roomManager, maintenance, analyticsRollupStore, isStoresLoaded, getBackupHealth, env = process.env }: HealthDependencies) {
  const snapshot = maintenance.snapshot();
  const rollup = analyticsRollupStore.health();
  const backup = getBackupHealth();
  const storesLoaded = isStoresLoaded();
  const backupReady = !backup.configured || backup.fresh;
  const ready = snapshot.mode === 'normal' && storesLoaded && backupReady;
  return {
    snapshot, rollup, backup, storesLoaded, ready,
    status: readinessStatus(snapshot, ready),
    waitingRooms: countWaitingRooms(roomManager),
    releaseId: snapshot.releaseId || env.POORUP_RELEASE_ID || 'local',
  };
}

function maintenanceState(mode: string): CheckState {
  if (mode === 'normal') return 'ok';
  return mode === 'draining' ? 'warn' : 'fail';
}

function backupState(backup: ReturnType<typeof collectReadiness>['backup']): CheckState | null {
  if (!backup?.configured) return null;
  return backup.fresh ? 'ok' : 'fail';
}

function rollupState(rollup: ReturnType<typeof collectReadiness>['rollup']): CheckState {
  if (rollup?.loaded === false) return 'warn';
  if (rollup?.fresh === false && rollup?.empty !== true) return 'warn';
  return 'ok';
}

function safeState(run: () => CheckState | null) {
  try {
    const value = run();
    return value === 'ok' || value === 'warn' || value === 'fail' ? value : null;
  } catch {
    return null;
  }
}

/**
 * A timeline sample from the same collector. Each check is independently guarded, so one broken
 * signal is stored as null instead of losing the sample. No detail text is kept: it can name paths
 * and counters, and the timeline only needs the state.
 */
export function readinessSample(collected: ReturnType<typeof collectReadiness>, { processStartedAt = null }: { processStartedAt?: string | null } = {}) {
  const { snapshot, rollup, backup, storesLoaded, ready } = collected;
  const checks = [
    { id: 'mode', state: safeState(() => maintenanceState(snapshot.mode)) },
    { id: 'stores', state: safeState(() => storesLoaded ? 'ok' : 'fail') },
    { id: 'backup', state: safeState(() => backupState(backup)) },
    // The rollup is not part of the legacy `ready` predicate (/readyz is unchanged), so an unloaded rollup is a warning
    // beside the overall state, never a `fail` that sits next to an `ok` overall state.
    { id: 'analyticsRollup', state: safeState(() => rollupState(rollup)) },
  ];
  return {
    state: ready ? 'ok' : (snapshot.mode === 'draining' ? 'warn' : 'fail'),
    checks,
    releaseId: collected.releaseId,
    mode: snapshot.mode,
    processStartedAt,
  };
}

// `isStoresLoaded` and `getBackupHealth` are functions because server.js updates both after boot.
export function registerHealthRoutes(app: HealthApp, { roomManager, maintenance, analyticsRollupStore, isStoresLoaded, getBackupHealth, env = process.env }: HealthDependencies) {
  app.get('/healthz', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'poorup', releaseId: env.POORUP_RELEASE_ID || 'local' });
  });

  app.get('/readyz', (_req, res) => {
    const collected = collectReadiness({ roomManager, maintenance, analyticsRollupStore, isStoresLoaded, getBackupHealth, env });
    const { snapshot, rollup, backup, storesLoaded, ready } = collected;
    res.status(ready ? 200 : 503).json({
      status: collected.status,
      acceptingNewRounds: snapshot.mode === 'normal',
      activeRounds: snapshot.activeRounds,
      waitingRooms: collected.waitingRooms,
      storeLoaded: storesLoaded,
      backupConfigured: backup.configured,
      backupFresh: backup.configured ? backup.fresh : null,
      analyticsRollup: { loaded: rollup.loaded, fresh: rollup.fresh, lagSeconds: rollup.lagSeconds, pendingWrites: rollup.pendingWrites },
      releaseId: collected.releaseId
    });
  });
}
