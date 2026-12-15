import { answerHttpError, createHttpErrorHandler } from './httpErrors.js';
import { countWaitingRooms, registerHealthRoutes } from './healthRoutes.js';
import { registerSocketConnection, type SocketConnectionDependencies } from './socketConnection.js';
import type { Handler, Listener } from './socketEventListener.js';
import { SHUTDOWN_RELEASE_ID, shutdownDrainMessage } from './drainController.js';
import { startServerLifecycle, type ServerLifecycleDependencies } from './serverLifecycle.js';

type HealthApp = Parameters<typeof registerHealthRoutes>[0];
type HealthDependencies = Parameters<typeof registerHealthRoutes>[1];
type ErrorOptions = NonNullable<Parameters<typeof createHttpErrorHandler>[0]>;
type ErrorPage = Parameters<typeof answerHttpError>[3];
type NotFound = (req: Parameters<typeof answerHttpError>[0], res: Parameters<typeof answerHttpError>[1]) => unknown;
type StatefulHttpApp = HealthApp & { use(handler: NotFound | ReturnType<typeof createHttpErrorHandler>): unknown };
type MountRoutes<A extends StatefulHttpApp> = {
  account(app: A): unknown;
  analytics(app: A): unknown;
  internal(app: A): unknown;
};

export function mountStatefulRuntimeHttp<A extends StatefulHttpApp>(
  app: A, mounts: MountRoutes<A>, health: HealthDependencies, metrics: ErrorOptions['metrics'], errorPage: ErrorPage,
) {
  mounts.account(app);
  mounts.analytics(app);
  mounts.internal(app);
  registerHealthRoutes(app, health);
  const notFound: NotFound = (req, res) => answerHttpError(req, res, 404, errorPage);
  app.use(notFound);
  app.use(createHttpErrorHandler({ metrics, errorPage }));
}

type Socket = Parameters<SocketConnectionDependencies['maintenanceState']>[0];
type ConnectionOptions = ReturnType<SocketConnectionDependencies['listenerOptions']>;
type SafeOptions = Parameters<SocketConnectionDependencies['createSafeOn']>[1];
type Runtime = {
  liveRoundActions?: ConnectionOptions['actions'];
  noteSocketEvent(socketId: string, event: string): void;
  botProviderStatus?(): unknown;
  maintenanceStateFor(socket: Socket): unknown;
  handleSocketDisconnect(socket: Socket): void;
};
type SocketBindings<R extends Runtime> = {
  onConnection: SocketConnectionDependencies['onConnection'];
  socketPeerKey: SocketConnectionDependencies['peerKey'];
  peerSocketCounts: Map<string, number>;
  eventCatalog: readonly { event: string }[];
  socketRateLimiter: { check(socketId: string, peer: string): unknown };
  runtime: R;
  isDurable: ConnectionOptions['isDurable'];
  instrument(handler: Handler): Handler;
  createSafeOn(socket: Socket, options: SafeOptions): Listener;
  registerAccount(on: Listener, socket: Socket, runtime: R): unknown;
  registerGame(on: Listener, socket: Socket, runtime: R): unknown;
  registerSocial(on: Listener, socket: Socket, runtime: R): unknown;
  countSockets(): number;
  countRooms(): number;
  countRounds(): number;
  metrics: { setMetric(name: string, value: number, labels: { scope: string }): unknown };
};
export function bindRuntimeSockets<R extends Runtime>(deps: SocketBindings<R>) {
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

type Timers = { roomActivityTimer: NodeJS.Timeout; roomPersistenceTimer: NodeJS.Timeout | null };
type Shutdown = Timers & {
  port: ServerLifecycleDependencies['port'];
  listen: ServerLifecycleDependencies['listen'];
  maintenance: {
    beginDrain: ServerLifecycleDependencies['beginDrain'];
    activeRoundCount(): number;
    dispose(): unknown;
  };
  roomManager: Parameters<typeof countWaitingRooms>[0];
  roomPersistence: { flush(options: { force: true }): unknown } | null;
  social: { dispose?(): unknown };
  retentionJob: { stop(): unknown };
  runtime: { unsubscribeBotProviderStatus?(): unknown; dispose(): unknown };
  pubsubAdapter: { close?(): unknown };
  telemetryStore: { close?(): Promise<unknown> | unknown };
  analyticsRollupStore: { close?(): Promise<unknown> | unknown };
  closeNetwork: ServerLifecycleDependencies['closeNetwork'];
  stopReadinessHistory?(): void;
};

function closeRuntimeServices(deps: Shutdown) {
  deps.roomPersistence?.flush({ force: true });
  deps.social.dispose?.();
  deps.maintenance.dispose();
  deps.retentionJob.stop();
  deps.runtime.unsubscribeBotProviderStatus?.();
  deps.runtime.dispose();
  deps.pubsubAdapter.close?.();
}

async function flushStore(store: Shutdown['telemetryStore'] | Shutdown['analyticsRollupStore'], label: string) {
  try { await store.close?.(); } catch (error) {
    console.error(label, (error as { message?: unknown } | null)?.message || 'unknown error');
  }
}

export function listenAndManageRuntime(deps: Shutdown) {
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
      if (deps.roomPersistenceTimer) clearInterval(deps.roomPersistenceTimer);
      closeRuntimeServices(deps);
    },
    flushTelemetry: () => flushStore(deps.telemetryStore, 'Telemetry flush failed:'),
    flushAnalytics: () => flushStore(deps.analyticsRollupStore, 'Analytics rollup flush failed:'),
    closeNetwork: deps.closeNetwork,
  });
}
