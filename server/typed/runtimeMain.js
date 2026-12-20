import { fileURLToPath } from 'node:url';
import { createOpsTelemetry, noteRateLimit, setOpsTelemetry } from '../opsTelemetry.js';
import { createReadinessHistory, readReadinessSampleMs } from '../readinessHistory.js';
import { collectReadiness, readinessSample } from './healthRoutes.js';
import { bindRuntimeSockets, listenAndManageRuntime, mountStatefulRuntimeHttp } from './runtimeFinalBindings.js';
import { createRuntimeTransport } from './runtimeTransport.js';
import { createMetricsRegistry, instrumentHandler } from './metricsRegistry.js';
import { createRuntimeRoomServices } from './runtimeRoomServices.js';
import { createRuntimeAccountServices } from './runtimeAccountServices.js';
import { startRuntimeBackups } from './runtimeBackups.js';
import { openRuntimeCoreStores } from './runtimeCoreStores.js';
import { createRuntimeAccountLifecycle } from './runtimeAccountLifecycle.js';
import { registerRuntimeAdminMcp } from './runtimeAdminMcp.js';
import { createRuntimeGameServices } from './runtimeGameServices.js';
import { registerPublicPageRoutes } from './publicPageRoutes.js';
import { resolveBackupDirectory, resolveDataDirectory } from './serverStorePaths.js';
// The application receives a prepared, non-listening transport: deployment
// checks, shared room services and store-independent pages are in place.
function prepareRuntimeFoundation(legacy, env) {
    const { createApp, staticMiddleware, assertPersistenceMode, metadataConfig, indexingWarning, errorPage, RoomManager, normalizeAdminIds, loadJson, writeJson, createAuthoritativeStore, createPubSubAdapter, createRoomPersistence, createPseudonymizer, createAnalyticsRollupStore, createAdminAuditLog, createRoomActivityTracker, registerMaintenanceAccessRoutes, registerAdminAppRoutes, gateIndexEnv, createMetadataRouter, registerSeoRoutes, } = legacy;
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
    const bindReadiness = (health) => readinessHistory.bindSampler(() => readinessSample(collectReadiness(health), { processStartedAt }));
    const { server } = transport;
    const network = {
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
export function startProductionRuntime(legacy, env = process.env) {
    const { transport, roomServices, roomManager, metrics, adminAccountIds, dataDirectory, opsContext, bindReadiness, listen, closeNetwork, stopReadinessHistory } = prepareRuntimeFoundation(legacy, env);
    const { app, io, productionRuntime, httpsDeployment, configuredPublicOrigin, socketRateLimiter, peerSocketCounts, socketPeerKey } = transport;
    const { maintenance, maintenanceAccess, setMaintenanceBroadcast, authoritativeStore, pubsubAdapter, roomPersistence, onLiveRoundFailure, commitLiveRound, roomPersistenceTimer, analyticsRollupStore, adminAuditLog, roomActivity, roomActivityTimer } = roomServices;
    const { AccountStore, SocialStore, MatchStore, AchievementStore, RetiredAccountStore, parseCookieHeader, sessionCookieName, createSessionStore, createRequestAccount, createMailAdapter, createAccountRecovery, isBackupStoreCandidate, isQuarantinedStore, backupJsonStores, createBotAdvisor, registerAiProviderRoutes, registerAdminOpsRoutes, createSocialApi, createRuntime, createBackupRetentionAdapter, createAccountDeletionCoordinator, createRetentionJob, buildAccountExport, registerAccountHttpRoutes, registerAnalyticsRoutes, registerInternalRoutes, eventCatalog, isDurable, createSafeOn, registerAccount, registerGame, registerSocial, errorPage, } = legacy;
    // Load durable stores and bind the health sampler to their live backup status.
    const { auxiliaryStorePaths, allStorePaths, accountStore, socialStore, matchStore, achievementStore, retiredAccountStore, telemetryStore } = openRuntimeCoreStores({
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
    const healthInputs = { roomManager, maintenance, analyticsRollupStore, isStoresLoaded: () => storesLoaded, getBackupHealth, env };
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
                if (candidate.data?.accountId === accountId)
                    candidate.emit('account-lifecycle', state);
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
