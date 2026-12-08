import { answerHttpError, createHttpErrorHandler } from './httpErrors.js';
import { countWaitingRooms, registerHealthRoutes } from './healthRoutes.js';
import { registerSocketConnection } from './socketConnection.js';
import { SHUTDOWN_RELEASE_ID, shutdownDrainMessage } from './drainController.js';
import { startServerLifecycle } from './serverLifecycle.js';
export function mountStatefulRuntimeHttp(app, mounts, health, metrics, errorPage) {
    mounts.account(app);
    mounts.analytics(app);
    mounts.internal(app);
    registerHealthRoutes(app, health);
    const notFound = (req, res) => answerHttpError(req, res, 404, errorPage);
    app.use(notFound);
    app.use(createHttpErrorHandler({ metrics, errorPage }));
}
export function bindRuntimeSockets(deps) {
    const { runtime } = deps;
    const registered = new Set(deps.eventCatalog.map(entry => entry.event));
    registerSocketConnection({
        onConnection: deps.onConnection,
        peerKey: deps.socketPeerKey,
        peerSocketCounts: deps.peerSocketCounts,
        listenerOptions: () => ({
            registered,
            check: (socketId, peer) => deps.socketRateLimiter.check(socketId, peer),
            noteSocketEvent: (socketId, event) => runtime.noteSocketEvent(socketId, event),
            actions: runtime.liveRoundActions,
            isDurable: deps.isDurable,
            instrument: deps.instrument,
        }),
        createSafeOn: deps.createSafeOn,
        registerHandlers: (on, socket) => {
            deps.registerAccount(on, socket, runtime);
            deps.registerGame(on, socket, runtime);
            deps.registerSocial(on, socket, runtime);
        },
        botStatus: () => runtime.botProviderStatus?.(),
        maintenanceState: socket => runtime.maintenanceStateFor(socket),
        countSockets: deps.countSockets,
        countRooms: deps.countRooms,
        countRounds: deps.countRounds,
        metric: (name, value) => deps.metrics.setMetric(name, value, { scope: 'all' }),
        disconnect: socket => runtime.handleSocketDisconnect(socket),
    });
}
export function listenAndManageRuntime(deps) {
    startServerLifecycle({
        port: deps.port,
        listen: deps.listen,
        beginDrain: options => deps.maintenance.beginDrain(options),
        activeRoundCount: () => deps.maintenance.activeRoundCount(),
        waitingRoomCount: () => countWaitingRooms(deps.roomManager),
        shutdownMessage: shutdownDrainMessage,
        shutdownReleaseId: SHUTDOWN_RELEASE_ID,
        dispose: () => {
            clearInterval(deps.roomActivityTimer);
            deps.stopReadinessHistory?.();
            if (deps.roomPersistenceTimer)
                clearInterval(deps.roomPersistenceTimer);
            deps.roomPersistence?.flush({ force: true });
            deps.social.dispose?.();
            deps.maintenance.dispose();
            deps.retentionJob.stop();
            deps.runtime.unsubscribeBotProviderStatus?.();
            deps.runtime.dispose();
            deps.pubsubAdapter.close?.();
        },
        flushTelemetry: async () => {
            try {
                await deps.telemetryStore.close?.();
            }
            catch (error) {
                console.error('Telemetry flush failed:', error?.message || 'unknown error');
            }
        },
        flushAnalytics: async () => {
            try {
                await deps.analyticsRollupStore.close?.();
            }
            catch (error) {
                console.error('Analytics rollup flush failed:', error?.message || 'unknown error');
            }
        },
        closeNetwork: deps.closeNetwork,
    });
}
