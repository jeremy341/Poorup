import { boundedTimerDelay } from './runtimeBackups.js';

type Account = { id: string; username: string };
type AccountStore = { revokeSessionsForAccount(id: string, persist: true, sessionToken: string | null): number };
type SessionStore = { revokeAccountSessionsExcept(id: string, sessionId: string | null): number };
type SocialStore = { listFor(id: string): unknown };
type MatchStore = { listForAccount(id: string): unknown };
type RetiredStore = { exportForAccount(id: string): unknown };
type RecoveryInput = { accountId: string; currentPassword?: string; email?: string };
type Recovery = {
  requestEmailVerification(input: RecoveryInput): Promise<unknown>;
  consumeEmailVerification(token: string, options: { accountId: string }): Promise<unknown>;
};
type OwnedInput = { accountId: string };
type CancellationInput = OwnedInput & { currentPassword?: string; requestId?: string };
type DeletionInput = CancellationInput & {
  sessionId?: string | null;
  sessionToken?: string | null;
  typedPhrase?: string;
  activeRoom?: boolean;
};
type DeletionResult = { success?: boolean; dueAt?: string | null; requestId?: string | null } | null | undefined;
type DeletionCoordinator = {
  request(input: DeletionInput): Promise<DeletionResult>;
  cancel(input: CancellationInput): Promise<DeletionResult>;
};
type Retention = { runOnce(): Promise<unknown>; start(): unknown; stop(): unknown };
type LifecycleState = { state: string; dueAt?: string | null; requestId?: string | null };
type DeletionOptions<A, S, Room, Social, Match, Achievement, Retired, Telemetry, Analytics, Backup, Mail, Recover> = {
  accountStore: A; sessionStore: S; roomManager: Room; stores: Array<Recover | { purgeAccount(id: string): unknown }>;
  socialStore: Social; matchStore: Match; achievementStore: Achievement; retiredStore: Retired;
  telemetryStore: Telemetry; analyticsRollupStore: Analytics; backupStore: Backup; mailAdapter: Mail;
  onLifecycle(event: { accountId: string; state: string }): unknown;
};
type Dependencies<A extends AccountStore, S extends SessionStore, Room, Social extends SocialStore, Match extends MatchStore, Achievement, Retired extends RetiredStore, Telemetry, Analytics, Backup, Mail, Recover extends Recovery, Deletion extends DeletionCoordinator, Job extends Retention> = {
  env: NodeJS.ProcessEnv;
  accountStore: A; sessionStore: S; roomManager: Room; socialStore: Social; matchStore: Match; achievementStore: Achievement;
  retiredAccountStore: Retired; telemetryStore: Telemetry; analyticsRollupStore: Analytics; mailAdapter: Mail; accountRecovery: Recover;
  backupDirectory: string; allStorePaths: Record<string, string | undefined>;
  broadcast(accountId: string, state: LifecycleState): unknown;
  revokeMcpTokens?(accountId: string): unknown;
  createBackupRetentionAdapter(directory: string, options?: { storeFiles: string[] }): Backup;
  createAccountDeletionCoordinator(options: DeletionOptions<A, S, Room, Social, Match, Achievement, Retired, Telemetry, Analytics, Backup, Mail, Recover>): Deletion;
  createRetentionJob(options: {
    deletionCoordinator: Deletion; recovery: Recover; analyticsRollupStore: Analytics; telemetryStore: Telemetry;
    backupStore: Backup | null; intervalMs?: string | number; analyticsRetentionMs?: string; backupRetentionMs?: string;
  }): Job;
  buildAccountExport(input: { account: Account; social: unknown; retiredData: unknown; matches: unknown }): unknown;
};
type RevokeInput = { account: Account; payload?: { sessionToken?: string }; socket?: { data?: { sessionId?: string } } };

export function createRuntimeAccountLifecycle<A extends AccountStore, S extends SessionStore, Room, Social extends SocialStore, Match extends MatchStore, Achievement, Retired extends RetiredStore, Telemetry, Analytics, Backup, Mail, Recover extends Recovery, Deletion extends DeletionCoordinator, Job extends Retention>(deps: Dependencies<A, S, Room, Social, Match, Achievement, Retired, Telemetry, Analytics, Backup, Mail, Recover, Deletion, Job>) {
  const {
    env, accountStore, sessionStore, roomManager, socialStore, matchStore, achievementStore,
    retiredAccountStore, telemetryStore, analyticsRollupStore, mailAdapter, accountRecovery, backupDirectory, allStorePaths,
  } = deps;
  // Even with no backup directory, erasure includes corrupt copies beside live stores.
  const erasureBackups = deps.createBackupRetentionAdapter(backupDirectory, {
    storeFiles: Object.values(allStorePaths).filter(value => typeof value === 'string'),
  });
  const { createAccountDeletionCoordinator } = deps;
  const accountDeletion = createAccountDeletionCoordinator({
    accountStore,
    sessionStore,
    roomManager,
    stores: deps.revokeMcpTokens ? [accountRecovery, { purgeAccount: deps.revokeMcpTokens }] : [accountRecovery],
    socialStore,
    matchStore,
    achievementStore,
    retiredStore: retiredAccountStore,
    telemetryStore,
    analyticsRollupStore,
    backupStore: erasureBackups,
    mailAdapter,
    onLifecycle: event => deps.broadcast(event.accountId, { state: event.state }),
  });
  const retentionJob = deps.createRetentionJob({
    deletionCoordinator: accountDeletion,
    recovery: accountRecovery,
    analyticsRollupStore,
    telemetryStore,
    backupStore: backupDirectory ? deps.createBackupRetentionAdapter(backupDirectory) : null,
    intervalMs: boundedTimerDelay(env.POORUP_RETENTION_INTERVAL_MS),
    analyticsRetentionMs: env.POORUP_RETENTION_ANALYTICS_MS,
    backupRetentionMs: env.POORUP_RETENTION_BACKUPS_MS,
  });
  const accountRights = {
    export: ({ account }: { account: Account }) => {
      const document = deps.buildAccountExport({
        account,
        social: socialStore.listFor(account.id),
        retiredData: retiredAccountStore.exportForAccount(account.id),
        matches: matchStore.listForAccount(account.id),
      });
      return { success: true, filename: `poorup-account-export-${account.username}.json`, contentType: 'application/json', document };
    },
    // Leave only the requesting device signed in. A bearer-only socket keeps no cookie session.
    revokeSessions: ({ account, payload, socket }: RevokeInput) => ({
      success: true,
      revoked: accountStore.revokeSessionsForAccount(account.id, true, payload?.sessionToken || null)
        + sessionStore.revokeAccountSessionsExcept(account.id, socket?.data?.sessionId || null),
    }),
    requestDeletion: async (input: DeletionInput) => {
      const result = await accountDeletion.request(input);
      if (result?.success) deps.broadcast(input.accountId, { state: 'deletion-pending', dueAt: result.dueAt || null, requestId: result.requestId || null });
      return result;
    },
    cancelDeletion: async (input: CancellationInput) => {
      const result = await accountDeletion.cancel(input);
      if (result?.success) deps.broadcast(input.accountId, { state: 'deletion-cancelled' });
      return result;
    },
    requestRecoveryEmail: (input: RecoveryInput) => accountRecovery.requestEmailVerification(input),
    verifyRecoveryEmail: (input: OwnedInput & { token: string }) => accountRecovery.consumeEmailVerification(input.token, { accountId: input.accountId }),
  };
  function startRetention() {
    retentionJob.runOnce().catch((error: unknown) => console.error('Retention job failed:', (error as { message?: unknown } | null)?.message || 'unknown error'));
    retentionJob.start();
  }
  return { accountRights, retentionJob, startRetention };
}
