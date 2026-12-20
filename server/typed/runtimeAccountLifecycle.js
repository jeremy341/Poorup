import { boundedTimerDelay } from './runtimeBackups.js';
export function createRuntimeAccountLifecycle(deps) {
    const { env, accountStore, sessionStore, roomManager, socialStore, matchStore, achievementStore, retiredAccountStore, telemetryStore, analyticsRollupStore, mailAdapter, accountRecovery, backupDirectory, allStorePaths, } = deps;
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
        export: ({ account }) => {
            const document = deps.buildAccountExport({
                account,
                social: socialStore.listFor(account.id),
                retiredData: retiredAccountStore.exportForAccount(account.id),
                matches: matchStore.listForAccount(account.id),
            });
            return { success: true, filename: `poorup-account-export-${account.username}.json`, contentType: 'application/json', document };
        },
        // Leave only the requesting device signed in. A bearer-only socket keeps no cookie session.
        revokeSessions: ({ account, payload, socket }) => ({
            success: true,
            revoked: accountStore.revokeSessionsForAccount(account.id, true, payload?.sessionToken || null)
                + sessionStore.revokeAccountSessionsExcept(account.id, socket?.data?.sessionId || null),
        }),
        requestDeletion: async (input) => {
            const result = await accountDeletion.request(input);
            if (result?.success)
                deps.broadcast(input.accountId, { state: 'deletion-pending', dueAt: result.dueAt || null, requestId: result.requestId || null });
            return result;
        },
        cancelDeletion: async (input) => {
            const result = await accountDeletion.cancel(input);
            if (result?.success)
                deps.broadcast(input.accountId, { state: 'deletion-cancelled' });
            return result;
        },
        requestRecoveryEmail: (input) => accountRecovery.requestEmailVerification(input),
        verifyRecoveryEmail: (input) => accountRecovery.consumeEmailVerification(input.token, { accountId: input.accountId }),
    };
    function startRetention() {
        retentionJob.runOnce().catch((error) => console.error('Retention job failed:', error?.message || 'unknown error'));
        retentionJob.start();
    }
    return { accountRights, retentionJob, startRetention };
}
