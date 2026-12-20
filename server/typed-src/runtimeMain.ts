import { fileURLToPath } from 'node:url';
import { createOpsTelemetry, noteRateLimit, setOpsTelemetry } from '../opsTelemetry.js';
import { createReadinessHistory, readReadinessSampleMs } from '../readinessHistory.js';
import { collectReadiness, readinessSample } from './healthRoutes.js';
import type { Server as SocketIo } from 'socket.io';
import { bindRuntimeSockets, listenAndManageRuntime, mountStatefulRuntimeHttp } from './runtimeFinalBindings.js';
import { createRuntimeTransport } from './runtimeTransport.js';
import { createMetricsRegistry, instrumentHandler } from './metricsRegistry.js';
import { createRuntimeRoomServices } from './runtimeRoomServices.js';
import type { createMaintenanceAccess } from './maintenanceAccess.js';
import { createRuntimeAccountServices } from './runtimeAccountServices.js';
import { startRuntimeBackups } from './runtimeBackups.js';
import { openRuntimeCoreStores } from './runtimeCoreStores.js';
import type { TelemetryRollup, TelemetryStore } from './telemetryModule.js';
import { createRuntimeAccountLifecycle } from './runtimeAccountLifecycle.js';
import { registerRuntimeAdminMcp } from './runtimeAdminMcp.js';
import { createRuntimeGameServices } from './runtimeGameServices.js';
import { registerPublicPageRoutes } from './publicPageRoutes.js';
import { resolveBackupDirectory, resolveDataDirectory } from './serverStorePaths.js';
import type { RouteRequest } from './httpRouteContracts.js';
import type { MaintenanceSnapshot } from './maintenanceState.js';
import type { createDrainController } from './drainController.js';

// Legacy domain modules still use JS. The composition root only consumes the
// portion of each adapter needed to connect it to the rest of the runtime.
type TransportApp = ReturnType<Parameters<typeof createRuntimeTransport>[0]['createApp']>;
type RuntimeApp = TransportApp & Parameters<typeof registerPublicPageRoutes>[0]
  & Parameters<typeof mountStatefulRuntimeHttp>[0] & Parameters<typeof registerRuntimeAdminMcp>[0];
type TransportPorts = Parameters<typeof createRuntimeTransport<RuntimeApp>>[0];
type Health = Parameters<typeof mountStatefulRuntimeHttp>[2];
type Rooms = Health['roomManager'];
type Room = Rooms['rooms'] extends Map<string, infer Item> ? Item : never;
type Shutdown = Parameters<typeof listenAndManageRuntime>[0];
type Maintenance = ReturnType<typeof createDrainController>;
type Access = ReturnType<typeof createMaintenanceAccess>;
type Pubsub = Shutdown['pubsubAdapter'];
type RoomPersistence = NonNullable<Shutdown['roomPersistence']> & {
  commitRound(room: Room): unknown;
  restore(): { restored: number; pruned: number; skipped: number };
  start(): NodeJS.Timeout | null;
};
type Rollup = Health['analyticsRollupStore'] & Shutdown['analyticsRollupStore'] & TelemetryRollup;
type RoomActivity = { observe(rooms: Iterable<Room>): unknown };
type RoomPorts = Parameters<typeof createRuntimeRoomServices<
  Room, Rooms, unknown, Pubsub, RoomPersistence, unknown, Rollup, unknown, RoomActivity
>>[0];
type Account = { id: string; username: string; accountDeactivated?: boolean };
type AccountStore = {
  revokeSessionsForAccount(id: string, persist: true, sessionToken: string | null): number;
  getAccountById(id: string): Account | null;
};
type SessionStore = {
  resolve(value: string | undefined): { sessionId: string; accountId: string } | null;
  revokeAccountSessionsExcept(id: string, keepSessionId: string | null): number;
};
type SessionRequest = RouteRequest & { sessionCookie?: string };
type AccountResolver = (request: SessionRequest) => Account | null;
type Recovery = {
  requestEmailVerification(input: { accountId: string; currentPassword?: string; email?: string }): Promise<unknown>;
  consumeEmailVerification(token: string, options: { accountId: string }): Promise<unknown>;
};
type AccountPorts = Parameters<typeof createRuntimeAccountServices<AccountStore, SessionStore, unknown, AccountResolver, unknown, Recovery>>[0];
type SocialStore = { listFor(id: string): unknown };
type MatchStore = { listForAccount(id: string): unknown };
type Retired = { exportForAccount(id: string): unknown };
type Telemetry = TelemetryStore;
type StorePorts = Parameters<typeof openRuntimeCoreStores<AccountStore, SocialStore, MatchStore, unknown, Retired, Rollup>>[0];
type BackupPorts = Parameters<typeof startRuntimeBackups>[0];
type SocketPorts = Parameters<typeof bindRuntimeSockets>[0];
type Metrics = ReturnType<typeof createMetricsRegistry>;
type AccountLifecyclePorts = Parameters<typeof createRuntimeAccountLifecycle<AccountStore, SessionStore, Rooms, SocialStore, MatchStore, unknown, Retired, Telemetry, Rollup, unknown, unknown, Recovery,
  {
    request(input: { accountId: string }): Promise<{ success?: boolean; dueAt?: string | null; requestId?: string | null } | null | undefined>;
    cancel(input: { accountId: string }): Promise<{ success?: boolean; dueAt?: string | null; requestId?: string | null } | null | undefined>;
  },
  { runOnce(): Promise<unknown>; start(): unknown; stop(): unknown }
>>[0];
type AccountLifecycle = ReturnType<typeof createRuntimeAccountLifecycle>;
type Social = Shutdown['social'] & {
  reconcileAchievementMirrors(): { failed: number };
  startAchievementReconciliation(): unknown;
};
type GameRuntime = Shutdown['runtime'] & SocketPorts['runtime'] & {
  sessionStore?: SessionStore;
  adminIds?: string[];
  accountRights?: AccountLifecycle['accountRights'];
  broadcastMaintenanceState(snapshot: MaintenanceSnapshot): unknown;
};
type GamePorts = Parameters<typeof createRuntimeGameServices<
  RuntimeApp, SocketIo, Rooms, AccountStore, SocialStore, MatchStore, unknown,
  Telemetry, Social, Maintenance, Access, Metrics, unknown, Pubsub, Room,
  SessionStore, MaintenanceSnapshot, GameRuntime, AccountResolver, unknown, Rollup, RoomActivity
>>[0];
type PagePorts = Parameters<typeof registerPublicPageRoutes<RuntimeApp>>[1];
type SocketAdapterPorts = Parameters<typeof bindRuntimeSockets<GameRuntime>>[0];
type Job = AccountLifecycle['retentionJob'];

type FoundationBindings =
  Omit<TransportPorts, 'env' | 'publicPath' | 'noteAdmissionRejection'>
  & Omit<RoomPorts, 'env' | 'dataDirectory' | 'roomManager' | 'incrementMetric' | 'initialBroadcast'>
  & Pick<PagePorts, 'gateIndexEnv' | 'createMetadataRouter' | 'registerSeoRoutes'>
  & {
    RoomManager: new () => Rooms;
    normalizeAdminIds(value: string | undefined): string[];
    registerAdminAppRoutes(app: RuntimeApp, options: { publicPath: string; adminDistPath: string; mode: string }): unknown;
    registerMaintenanceAccessRoutes(app: RuntimeApp, options: {
      access: Access; publicOrigin: string; forceSecure: boolean; trustProxy: boolean;
    }): unknown;
  };

export type LegacyRuntimeBindings =
  FoundationBindings
  & Omit<AccountPorts, 'env' | 'dataDirectory' | 'publicOrigin' | 'httpsDeployment' | 'io' | 'accountStore' | 'maintenanceAccess'>
  & Omit<StorePorts, 'env' | 'dataDirectory' | 'analyticsRollupStore' | 'noteLoginLockout'>
  & Pick<BackupPorts, 'isBackupStoreCandidate' | 'isQuarantinedStore' | 'backupJsonStores'>
  & Pick<GamePorts, 'createBotAdvisor'
    | 'registerAiProviderRoutes' | 'registerAdminOpsRoutes' | 'createSocialApi' | 'createRuntime'>
  & Pick<AccountLifecyclePorts, 'createBackupRetentionAdapter' | 'createAccountDeletionCoordinator' | 'createRetentionJob' | 'buildAccountExport'>
  & Pick<SocketAdapterPorts, 'eventCatalog' | 'isDurable' | 'createSafeOn' | 'registerAccount' | 'registerGame' | 'registerSocial'>
  & {
    registerAccountHttpRoutes(app: RuntimeApp, options: {
      requestAccount: AccountResolver; accountStore: AccountStore; sessionStore: SessionStore; accountRecovery: Recovery;
      accountRights: AccountLifecycle['accountRights']; adminIds: string[];
    }): unknown;
    registerAnalyticsRoutes(app: RuntimeApp, options: {
      requestAccount: AccountResolver; accountStore: AccountStore; metrics: Metrics; analyticsRollupStore: Rollup; adminIds: string[];
    }): unknown;
    registerInternalRoutes(app: RuntimeApp, options: { maintenance: Maintenance; adminAuditLog: unknown; retentionJob: Job }): unknown;
  };

// The application receives a prepared, non-listening transport: deployment
// checks, shared room services and store-independent pages are in place.
function prepareRuntimeFoundation(legacy: FoundationBindings, env: NodeJS.ProcessEnv) {
  const {
    createApp, staticMiddleware, assertPersistenceMode, metadataConfig, indexingWarning, errorPage,
    RoomManager, normalizeAdminIds, loadJson, writeJson, createAuthoritativeStore, createPubSubAdapter, createRoomPersistence,
    createPseudonymizer, createAnalyticsRollupStore, createAdminAuditLog, createRoomActivityTracker,
    registerMaintenanceAccessRoutes, registerAdminAppRoutes, gateIndexEnv, createMetadataRouter, registerSeoRoutes,
  } = legacy;

  // Validate deployment posture before any store opens.
  const publicPath = fileURLToPath(new URL('../../public', import.meta.url));
  const transport = createRuntimeTransport({
    env, publicPath, createApp, staticMiddleware, assertPersistenceMode, metadataConfig, indexingWarning, errorPage,
    noteAdmissionRejection: () => metrics?.incrementMetric('socket-admission-rejections', { scope: 'handshake' })
  });

  // Set up shared room state and activate process telemetry before account stores open.
  const roomManager = new RoomManager();
  const metrics = createMetricsRegistry();
  metrics.initializeCounter('restore-failures', { source: 'room-session' });
  metrics.initializeCounter('room-reconnects', { scope: 'seat' });
  metrics.initializeCounter('bot-fallbacks', { scope: 'ai' });
  const opsTelemetry = createOpsTelemetry();
  setOpsTelemetry(opsTelemetry);
  const { processStartedAt } = opsTelemetry.processInfo();
  const readinessHistory = createReadinessHistory({ intervalMs: readReadinessSampleMs(env) });
  const adminAccountIds = normalizeAdminIds(env.POORUP_ADMIN_ACCOUNT_IDS);
  const dataDirectory = resolveDataDirectory(env);
  const { app, io, trustedProxy, httpsDeployment, configuredPublicOrigin } = transport;
  const roomServices = createRuntimeRoomServices({
    env, dataDirectory, roomManager,
    incrementMetric: (name, labels) => metrics.incrementMetric(name, labels),
    initialBroadcast: snapshot => io.emit('maintenance-state', { ...snapshot, bypass: false }),
    loadJson, writeJson, createAuthoritativeStore, createPubSubAdapter,
    createRoomPersistence, createPseudonymizer, createAnalyticsRollupStore, createAdminAuditLog,
    createRoomActivityTracker
  });

  // GET/POST /maintenance/unlock and POST /maintenance/logout. Mounted before the
  // metadata router and static files so the 404 for an unset password is JSON.
  registerMaintenanceAccessRoutes(app, {
    access: roomServices.maintenanceAccess,
    publicOrigin: configuredPublicOrigin,
    forceSecure: httpsDeployment,
    trustProxy: trustedProxy.enabled
  });
  registerAdminAppRoutes(app, {
    publicPath,
    adminDistPath: fileURLToPath(new URL('../../admin/dist', import.meta.url)),
    mode: env.POORUP_ADMIN_UI || '',
  });
  registerPublicPageRoutes(app, {
    env, publicPath, publicOrigin: configuredPublicOrigin, gateIndexEnv, createMetadataRouter, registerSeoRoutes,
  });

  const bindReadiness = (health: Health) =>
    readinessHistory.bindSampler(() => readinessSample(collectReadiness(health), { processStartedAt }));
  const { server } = transport;
  const network: Pick<Shutdown, 'listen' | 'closeNetwork' | 'stopReadinessHistory'> = {
    listen: (port, ready) => server.listen(port, () => { readinessHistory.start(); ready(); }),
    closeNetwork: done => io.close(() => server.close(done)),
    stopReadinessHistory: () => { readinessHistory.stop(); setOpsTelemetry(null); },
  };
  return {
    transport, roomServices, roomManager, metrics, adminAccountIds, dataDirectory,
    opsContext: { opsTelemetry, readinessHistory, processStartedAt },
    bindReadiness, ...network,
  };
}

export function startProductionRuntime(legacy: LegacyRuntimeBindings, env: NodeJS.ProcessEnv = process.env) {
  const { transport, roomServices, roomManager, metrics, adminAccountIds, dataDirectory,
    opsContext, bindReadiness, listen, closeNetwork, stopReadinessHistory } = prepareRuntimeFoundation(legacy, env);
  const { app, io, productionRuntime, httpsDeployment, configuredPublicOrigin, socketRateLimiter, peerSocketCounts, socketPeerKey } = transport;
  const { maintenance, maintenanceAccess, setMaintenanceBroadcast, authoritativeStore, pubsubAdapter, roomPersistence,
    onLiveRoundFailure, commitLiveRound, roomPersistenceTimer, analyticsRollupStore, adminAuditLog, roomActivity, roomActivityTimer } = roomServices;
  const {
    AccountStore, SocialStore, MatchStore, AchievementStore, RetiredAccountStore, parseCookieHeader, sessionCookieName,
    createSessionStore, createRequestAccount, createMailAdapter, createAccountRecovery, isBackupStoreCandidate, isQuarantinedStore,
    backupJsonStores, createBotAdvisor, registerAiProviderRoutes, registerAdminOpsRoutes, createSocialApi, createRuntime,
    createBackupRetentionAdapter, createAccountDeletionCoordinator, createRetentionJob, buildAccountExport,
    registerAccountHttpRoutes, registerAnalyticsRoutes, registerInternalRoutes,
    eventCatalog, isDurable, createSafeOn, registerAccount, registerGame, registerSocial, errorPage,
  } = legacy;

  // Load durable stores and bind the health sampler to their live backup status.
  const {
    auxiliaryStorePaths, allStorePaths, accountStore, socialStore, matchStore, achievementStore, retiredAccountStore, telemetryStore
  } = openRuntimeCoreStores({
    env, dataDirectory, analyticsRollupStore,
    noteLoginLockout: () => noteRateLimit('login_lockout', 'sign_in'),
    AccountStore, SocialStore, MatchStore, AchievementStore, RetiredAccountStore
  });
  const storesLoaded = true;
  const { sessionStore, requestAccount, mailAdapter, accountRecovery } = createRuntimeAccountServices({
    env, dataDirectory, publicOrigin: configuredPublicOrigin, httpsDeployment, io,
    accountStore, maintenanceAccess, parseCookieHeader, sessionCookieName,
    createSessionStore, createRequestAccount, createMailAdapter, createAccountRecovery
  });
  const backupDirectory = resolveBackupDirectory(env);
  const { backupIntervalMs, getBackupHealth } = startRuntimeBackups({
    backupDirectory, configuredIntervalMs: env.POORUP_BACKUP_INTERVAL_MS, allStorePaths,
    isBackupStoreCandidate, isQuarantinedStore, backupJsonStores,
    incrementMetric: (name, labels) => metrics.incrementMetric(name, labels)
  });
  const healthInputs: Health = { roomManager, maintenance, analyticsRollupStore, isStoresLoaded: () => storesLoaded, getBackupHealth, env };
  bindReadiness(healthInputs);

  const mcp = registerRuntimeAdminMcp(app, {
    env, production: productionRuntime, dataDirectory, publicOrigin: configuredPublicOrigin,
    accountStore, adminIds: adminAccountIds, rollup: analyticsRollupStore, registry: metrics,
    accountResolver: req => {
      const cookies = parseCookieHeader(req.headers.cookie || '');
      const session = sessionStore.resolve(cookies[sessionCookieName]);
      return session ? accountStore.getAccountById(session.accountId) : null;
    },
  });

  // Assemble the application before accepting requests.
  const { runtime, social } = createRuntimeGameServices({
    app, env, productionRuntime, providerFilePath: auxiliaryStorePaths.aiProviders,
    opsContext, publicOrigin: configuredPublicOrigin, accountResolver: requestAccount, adminIds: adminAccountIds, sessionStore,
    auditLog: adminAuditLog, rollup: analyticsRollupStore, roomActivity, getBackupHealth, backupIntervalMs, storesLoaded, dataDirectory,
    io, roomManager, accountStore, socialStore, matchStore, achievementStore, telemetryStore,
    maintenance, maintenanceAccess, metrics, authoritativeStore, pubsubAdapter, commitLiveRound, onLiveRoundFailure,
    createBotAdvisor, registerMcpAction: mcp.registerAction,
    registerAiProviderRoutes, registerAdminOpsRoutes, createSocialApi, createRuntime, setMaintenanceBroadcast
  });
  const { accountRights, retentionJob, startRetention } = createRuntimeAccountLifecycle({
    env, accountStore, sessionStore, roomManager, socialStore, matchStore, achievementStore,
    retiredAccountStore, telemetryStore, analyticsRollupStore, mailAdapter, accountRecovery, backupDirectory, allStorePaths,
    createBackupRetentionAdapter, createAccountDeletionCoordinator, createRetentionJob, buildAccountExport,
    revokeMcpTokens: mcp.purgeCredentials,
    broadcast: (accountId, state) => {
      io.sockets.sockets.forEach(candidate => {
        if (candidate.data?.accountId === accountId) candidate.emit('account-lifecycle', state);
      });
    }
  });
  runtime.accountRights = accountRights;
  startRetention();

  // Register all handlers before the server starts accepting connections.
  mountStatefulRuntimeHttp(app, {
    account: target => registerAccountHttpRoutes(target, { requestAccount, accountStore, sessionStore, accountRecovery, accountRights, adminIds: adminAccountIds }),
    analytics: target => registerAnalyticsRoutes(target, { requestAccount, accountStore, metrics, analyticsRollupStore, adminIds: adminAccountIds }),
    internal: target => registerInternalRoutes(target, { maintenance, adminAuditLog, retentionJob })
  }, healthInputs, metrics, errorPage);

  bindRuntimeSockets({
    onConnection: listener => io.on('connection', listener),
    socketPeerKey, peerSocketCounts, eventCatalog,
    socketRateLimiter, runtime, isDurable,
    instrument: handler => instrumentHandler(metrics, handler),
    createSafeOn,
    registerAccount, registerGame, registerSocial,
    countSockets: () => io.sockets.sockets.size,
    countRooms: () => roomManager.rooms.size,
    countRounds: () => maintenance.activeRoundCount(),
    metrics
  });

  listenAndManageRuntime({
    port: env.PORT || 8080, listen, closeNetwork, stopReadinessHistory,
    maintenance, roomManager, roomActivityTimer, roomPersistenceTimer, roomPersistence,
    social, retentionJob, runtime, pubsubAdapter, telemetryStore, analyticsRollupStore
  });
}
