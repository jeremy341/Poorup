import path from 'node:path';
import { proxyTrustAdvisory } from './serverConfig.js';
import { createMaintenanceAccess } from './maintenanceAccess.js';
import { bootMaintenanceMode, bootMaintenanceRecord, corruptMaintenanceMarker, createDrainController } from './drainController.js';
import type { MaintenanceSnapshot } from './maintenanceState.js';

type Room = { destroyed?: boolean; game: { started?: boolean } };
type RoomManager<R extends Room> = { rooms: Map<string, R> };
type LoadResult<S> = { corrupt?: boolean; value?: S | null };
type PersistedValue = { mode: string };
type RoomPersistence<R> = {
  commitRound(room: R): unknown;
  restore(): { restored: number; pruned: number; skipped: number };
  start(): NodeJS.Timeout | null;
};
type Services<R extends Room, Manager extends RoomManager<R>, Authority, Pubsub, Persistence extends RoomPersistence<R>, Pseudonymizer, Rollup, Audit, Tracker extends { observe(rooms: Iterable<R>): unknown }> = {
  env: NodeJS.ProcessEnv;
  dataDirectory: string | null;
  roomManager: Manager;
  incrementMetric(name: string, labels: { state: string }): unknown;
  initialBroadcast(snapshot: MaintenanceSnapshot): unknown;
  loadJson(file: string, validate: (value: unknown) => value is PersistedValue): LoadResult<PersistedValue>;
  writeJson(file: string, value: MaintenanceSnapshot): unknown;
  createAuthoritativeStore(options: { filePath: string }): Authority;
  createPubSubAdapter(): Pubsub;
  createRoomPersistence(options: { store: Authority; roomManager: Manager; liveRounds: boolean }): Persistence;
  createPseudonymizer(options: { key: string }): Pseudonymizer;
  createAnalyticsRollupStore(options: { filePath: string | null; pseudonymizer: Pseudonymizer }): Rollup;
  createAdminAuditLog(options: { filePath: string; key: string }): Audit;
  createRoomActivityTracker(): Tracker;
};
function isPersistedMode(value: unknown): value is PersistedValue {
  return Boolean(value && typeof value === 'object' && 'mode' in value && typeof value.mode === 'string');
}

export function createRuntimeRoomServices<R extends Room, Manager extends RoomManager<R>, Authority, Pubsub, Persistence extends RoomPersistence<R>, Pseudonymizer, Rollup, Audit, Tracker extends { observe(rooms: Iterable<R>): unknown }>(deps: Services<R, Manager, Authority, Pubsub, Persistence, Pseudonymizer, Rollup, Audit, Tracker>) {
  const { env, dataDirectory, roomManager } = deps;
  const maintenanceFile = dataDirectory ? path.join(dataDirectory, 'maintenance.json') : null;
  // Retain the load envelope. Corruption must never be treated as an absent record.
  const persistedMaintenanceStore = maintenanceFile
    ? deps.loadJson(maintenanceFile, isPersistedMode)
    : null;
  const corruptMaintenance = persistedMaintenanceStore?.corrupt === true ? corruptMaintenanceMarker() : null;
  if (maintenanceFile && corruptMaintenance) {
    try {
      deps.writeJson(maintenanceFile, corruptMaintenance);
    } catch (error) {
      console.error('Maintenance state was corrupt and the closed marker could not be saved; refusing to start.');
      throw new Error('Maintenance state could not be recovered; refusing to start.', { cause: error });
    }
    console.error('Maintenance state was corrupt; the table stays closed until an operator reopens it.');
  }
  const persistedMaintenance = corruptMaintenance ?? bootMaintenanceRecord(persistedMaintenanceStore);
  const maintenanceAccess = createMaintenanceAccess({
    password: env.POORUP_MAINTENANCE_PASSWORD,
    cookieSecret: env.POORUP_MAINTENANCE_COOKIE_SECRET,
    ttlMs: env.POORUP_MAINTENANCE_ACCESS_TTL_MS,
  });
  if (maintenanceAccess.enabled && String(env.POORUP_MAINTENANCE_PASSWORD).trim().length < 12) {
    console.warn('POORUP_MAINTENANCE_PASSWORD is shorter than 12 characters; choose a longer one.');
  }
  const trustProxyNote = proxyTrustAdvisory(env);
  if (trustProxyNote) console.warn(trustProxyNote);
  const bootMode = bootMaintenanceMode(persistedMaintenanceStore, env.POORUP_MAINTENANCE_MODE);
  let publishMaintenanceState = deps.initialBroadcast;
  function setMaintenanceBroadcast(broadcast: (snapshot: MaintenanceSnapshot) => unknown) {
    publishMaintenanceState = broadcast;
  }
  const maintenance = createDrainController({
    initialMode: bootMode,
    initialState: persistedMaintenance,
    initialLockout: bootMode === 'maintenance' && persistedMaintenance?.mode === 'maintenance' && persistedMaintenance?.lockout === true,
    getActiveRounds: () => [...roomManager.rooms.values()].filter(room => room.game.started && !room.destroyed).length,
    onChange: (snapshot, { persist }) => {
      deps.incrementMetric('maintenance-transitions', { state: snapshot.mode });
      let persisted = true;
      if (maintenanceFile && persist) {
        try {
          deps.writeJson(maintenanceFile, snapshot);
        } catch (error) {
          persisted = false;
          console.error('Maintenance state persist failed:', (error as { message?: unknown } | null)?.message || 'unknown error');
        }
      }
      publishMaintenanceState(snapshot);
      return persisted;
    },
  });
  const authoritativeStore = deps.createAuthoritativeStore({
    filePath: dataDirectory ? path.join(dataDirectory, 'rooms.json') : '',
  });
  const pubsubAdapter = deps.createPubSubAdapter();
  const liveRoundRecovery = env.POORUP_LIVE_ROUND_RECOVERY === 'true';
  if (liveRoundRecovery && !dataDirectory) throw new Error('Live round recovery requires POORUP_DATA_DIR.');
  const roomPersistence = dataDirectory
    ? deps.createRoomPersistence({ store: authoritativeStore, roomManager, liveRounds: liveRoundRecovery })
    : null;
  function onLiveRoundFailure(error: unknown): never {
    console.error('Live round checkpoint failed; exiting without acknowledging the action.', error);
    process.exit(1);
  }
  const commitLiveRound = !liveRoundRecovery || !roomPersistence ? null : (room: R) => {
    try { roomPersistence.commitRound(room); } catch (error) { onLiveRoundFailure(error); }
  };
  if (roomPersistence) {
    const restoredLobbies = roomPersistence.restore();
    if (restoredLobbies.restored || restoredLobbies.pruned || restoredLobbies.skipped) {
      console.log(`Restored ${restoredLobbies.restored} ${liveRoundRecovery ? 'room checkpoint(s)' : 'lobby room(s)'}; dropped ${restoredLobbies.pruned} stale and ${restoredLobbies.skipped} unreadable.`);
    }
  }
  const roomPersistenceTimer = roomPersistence?.start() ?? null;
  const analyticsPseudonymKey = String(env.POORUP_ANALYTICS_PSEUDONYM_KEY || '').trim();
  const analyticsRollupStore = deps.createAnalyticsRollupStore({
    filePath: dataDirectory ? path.join(dataDirectory, 'analytics-rollup.json') : null,
    pseudonymizer: deps.createPseudonymizer({ key: analyticsPseudonymKey }),
  });
  const adminAuditLog = deps.createAdminAuditLog({
    filePath: dataDirectory ? path.join(dataDirectory, 'admin-audit.json') : '',
    key: analyticsPseudonymKey,
  });
  const roomActivity = deps.createRoomActivityTracker();
  const roomActivityTimer = setInterval(() => roomActivity.observe(roomManager.rooms.values()), 5_000);
  roomActivityTimer.unref?.();
  return {
    maintenance, maintenanceAccess, setMaintenanceBroadcast,
    authoritativeStore, pubsubAdapter, roomPersistence, onLiveRoundFailure, commitLiveRound, roomPersistenceTimer,
    analyticsRollupStore, adminAuditLog, roomActivity, roomActivityTimer,
  };
}
