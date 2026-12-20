import { allowPrivateEndpointsFromEnv } from './aiProviderModel.js';
import { createAiProviderStore } from './aiProviderStore.js';
import { createAiProviderManager } from './aiProviderManager.js';
export function createRuntimeGameServices(deps) {
    const { app, env, productionRuntime, providerFilePath, publicOrigin, accountResolver, adminIds, sessionStore, auditLog, rollup, roomActivity, getBackupHealth, backupIntervalMs, storesLoaded, dataDirectory, io, roomManager, accountStore, socialStore, matchStore, achievementStore, telemetryStore, maintenance, maintenanceAccess, metrics, authoritativeStore, pubsubAdapter, commitLiveRound, onLiveRoundFailure, } = deps;
    const botAdvisor = deps.createBotAdvisor();
    const providerStore = createAiProviderStore({
        filePath: providerFilePath || '',
        masterKey: env.POORUP_AI_CONFIG_KEY,
        production: productionRuntime,
        allowPrivateEndpoints: !productionRuntime || allowPrivateEndpointsFromEnv(env),
    });
    const providerManager = createAiProviderManager({ store: providerStore, advisor: botAdvisor, env });
    const accountRouteDependencies = { accountStore, accountResolver, adminIds, publicOrigin, auditLog, registerMcpAction: deps.registerMcpAction };
    deps.registerAiProviderRoutes(app, { manager: providerManager, ...accountRouteDependencies });
    deps.registerAdminOpsRoutes(app, {
        ...accountRouteDependencies, maintenance, metrics, rollup, providerManager, roomManager, roomActivity,
        operatorPassword: maintenanceAccess.enabled,
        ...deps.opsContext,
        readRuntime: () => ({
            uptimeSeconds: process.uptime(),
            sockets: io.sockets.sockets.size,
            rooms: roomManager.rooms.size,
            activeRounds: maintenance.activeRoundCount(),
            backup: getBackupHealth(),
            backupIntervalMs,
            storesLoaded,
            dataDirectory: Boolean(dataDirectory),
        }),
    });
    const social = deps.createSocialApi({ io, accountStore, socialStore, matchStore, achievementStore, sessionStore });
    const reconciliation = social.reconcileAchievementMirrors();
    if (reconciliation.failed) {
        console.error(`Achievement mirror reconciliation incomplete: ${reconciliation.failed} record(s) could not be repaired.`);
    }
    social.startAchievementReconciliation();
    const runtime = deps.createRuntime({
        io, roomManager, accountStore, socialStore, matchStore, achievementStore, telemetryStore, botAdvisor, social,
        maintenance, maintenanceAccess, metrics, authoritativeStore, pubsubAdapter, commitLiveRound, onLiveRoundFailure,
    });
    runtime.sessionStore = sessionStore;
    runtime.adminIds = adminIds;
    deps.setMaintenanceBroadcast(snapshot => runtime.broadcastMaintenanceState(snapshot));
    return { runtime, social };
}
