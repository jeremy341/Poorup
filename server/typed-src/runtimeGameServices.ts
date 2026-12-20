import type { OpsTelemetry } from '../opsTelemetry.js';
import type { ReadinessHistory } from '../readinessHistory.js';
import type { RegisterMcpAction } from './adminMcpActions.js';
import { allowPrivateEndpointsFromEnv } from './aiProviderModel.js';
import { createAiProviderStore } from './aiProviderStore.js';
import { createAiProviderManager } from './aiProviderManager.js';

type ProviderManager = ReturnType<typeof createAiProviderManager>;
type Advisor = NonNullable<Parameters<typeof createAiProviderManager>[0]>['advisor'];
type OpsContext = { opsTelemetry: OpsTelemetry; readinessHistory: ReadinessHistory; processStartedAt: string };
type RuntimeStatus = {
  uptimeSeconds: number;
  sockets: number;
  rooms: number;
  activeRounds: number;
  backup: { configured: boolean; fresh: boolean; lastRunAt: string | null; failures: number };
  backupIntervalMs: number | null;
  storesLoaded: boolean;
  dataDirectory: boolean;
};
type AccountRouteDependencies<AccountStore, AccountResolver, AuditLog> = {
  accountStore: AccountStore;
  accountResolver: AccountResolver;
  adminIds: string[];
  publicOrigin: string;
  auditLog: AuditLog;
  registerMcpAction?: RegisterMcpAction;
};
type DomainDependencies<Io, Rooms, Accounts, SocialStore, Matches, Achievements, Telemetry, Social, Maintenance, Access, Metrics, Authority, Pubsub, Room> = {
  io: Io;
  roomManager: Rooms;
  accountStore: Accounts;
  socialStore: SocialStore;
  matchStore: Matches;
  achievementStore: Achievements;
  telemetryStore: Telemetry;
  botAdvisor: Advisor;
  social: Social;
  maintenance: Maintenance;
  maintenanceAccess: Access;
  metrics: Metrics;
  authoritativeStore: Authority;
  pubsubAdapter: Pubsub;
  commitLiveRound: ((room: Room) => void) | null;
  onLiveRoundFailure(error: unknown): never;
};
type SocialApi = {
  reconcileAchievementMirrors(): { failed: number };
  startAchievementReconciliation(): unknown;
};
type RuntimeExports<Session, Snapshot> = {
  sessionStore?: Session;
  adminIds?: string[];
  broadcastMaintenanceState(snapshot: Snapshot): unknown;
};
type GameBootstrap<App, Io extends { sockets: { sockets: ReadonlyMap<string, unknown> } }, Rooms extends { rooms: ReadonlyMap<string, Room> }, Accounts, SocialStore, Matches, Achievements, Telemetry, Social extends SocialApi, Maintenance extends { activeRoundCount(): number }, Access extends { enabled: boolean }, Metrics, Authority, Pubsub, Room, Session, Snapshot, Runtime extends RuntimeExports<Session, Snapshot>, AccountResolver, AuditLog, Rollup, RoomActivity> =
  Omit<DomainDependencies<Io, Rooms, Accounts, SocialStore, Matches, Achievements, Telemetry, Social, Maintenance, Access, Metrics, Authority, Pubsub, Room>, 'botAdvisor' | 'social'> & {
    app: App;
    env: NodeJS.ProcessEnv;
    productionRuntime: boolean;
    opsContext: OpsContext;
    providerFilePath?: string;
    publicOrigin: string;
    accountResolver: AccountResolver;
    adminIds: string[];
    sessionStore: Session;
    auditLog: AuditLog;
    rollup: Rollup;
    roomActivity: RoomActivity;
    getBackupHealth(): RuntimeStatus['backup'];
    backupIntervalMs: number | null;
    storesLoaded: boolean;
    dataDirectory: string;
    registerMcpAction?: RegisterMcpAction;
    createBotAdvisor(): Advisor;
    registerAiProviderRoutes(app: App, options: AccountRouteDependencies<Accounts, AccountResolver, AuditLog> & { manager: ProviderManager }): unknown;
    registerAdminOpsRoutes(app: App, options: AccountRouteDependencies<Accounts, AccountResolver, AuditLog> & {
      maintenance: Maintenance;
      metrics: Metrics;
      rollup: Rollup;
      providerManager: ProviderManager;
      roomManager: Rooms;
      roomActivity: RoomActivity;
      operatorPassword: boolean;
      readRuntime(): RuntimeStatus;
    } & OpsContext): unknown;
    createSocialApi(options: {
      io: Io; accountStore: Accounts; socialStore: SocialStore; matchStore: Matches; achievementStore: Achievements; sessionStore: Session;
    }): Social;
    createRuntime(options: DomainDependencies<Io, Rooms, Accounts, SocialStore, Matches, Achievements, Telemetry, Social, Maintenance, Access, Metrics, Authority, Pubsub, Room>): Runtime;
    setMaintenanceBroadcast(broadcast: (snapshot: Snapshot) => unknown): unknown;
  };

export function createRuntimeGameServices<App, Io extends { sockets: { sockets: ReadonlyMap<string, unknown> } }, Rooms extends { rooms: ReadonlyMap<string, Room> }, Accounts, SocialStore, Matches, Achievements, Telemetry, Social extends SocialApi, Maintenance extends { activeRoundCount(): number }, Access extends { enabled: boolean }, Metrics, Authority, Pubsub, Room, Session, Snapshot, Runtime extends RuntimeExports<Session, Snapshot>, AccountResolver, AuditLog, Rollup, RoomActivity>(
  deps: GameBootstrap<App, Io, Rooms, Accounts, SocialStore, Matches, Achievements, Telemetry, Social, Maintenance, Access, Metrics, Authority, Pubsub, Room, Session, Snapshot, Runtime, AccountResolver, AuditLog, Rollup, RoomActivity>,
) {
  const {
    app, env, productionRuntime, providerFilePath, publicOrigin, accountResolver, adminIds, sessionStore, auditLog,
    rollup, roomActivity, getBackupHealth, backupIntervalMs, storesLoaded, dataDirectory, io, roomManager, accountStore,
    socialStore, matchStore, achievementStore, telemetryStore, maintenance, maintenanceAccess,
    metrics, authoritativeStore, pubsubAdapter, commitLiveRound, onLiveRoundFailure,
  } = deps;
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
