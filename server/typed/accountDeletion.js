const GRACE_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;
const CONFIRMATION_PHRASE = 'DELETE ACCOUNT';
function asTimestamp(value, fallback = 0) {
    const number = value instanceof Date ? value.getTime() : (typeof value === 'string' ? Date.parse(value) : Number(value));
    return Number.isFinite(number) ? number : fallback;
}
function accountList(accountStore) {
    if (typeof accountStore?.listAccounts === 'function')
        return accountStore.listAccounts();
    if (accountStore?.accounts instanceof Map)
        return [...accountStore.accounts.values()];
    return [];
}
function seated(roomManager, accountId) {
    return [...(roomManager?.rooms?.values?.() || [])].some(room => [...(room?.game?.players || [])].some(player => player?.accountId === accountId && !player.bankrupt && !player.spectating));
}
export function createAccountDeletionCoordinator({ accountStore, sessionStore, roomManager, stores = [], socialStore, matchStore, achievementStore, retiredStore, telemetryStore, analyticsRollupStore, backupStore, mailAdapter, now = Date.now, gracePeriodMs = GRACE_PERIOD_MS, onLifecycle = () => { }, } = {}) {
    const linkedStores = [...stores, socialStore, matchStore, achievementStore, retiredStore, telemetryStore, analyticsRollupStore, backupStore].filter((store) => Boolean(store));
    const requests = new Map();
    const pendingAccounts = new Map();
    // Accounts whose purge has started. Cancel and new requests are refused
    // until it finishes, so a purge cannot race a cancellation.
    const purgesInProgress = new Set();
    function getAccount(accountId) {
        return accountStore?.getAccountById?.(accountId) || null;
    }
    function verify(account, password) {
        return Boolean(accountStore?.verifyPassword?.(account, password));
    }
    function revokeOtherSessions(accountId, sessionId, sessionToken) {
        let succeeded = true;
        try {
            sessionStore?.revokeAccountSessionsExcept?.(accountId, sessionId || null);
        }
        catch {
            succeeded = false;
        }
        // Bearer-token sessions live in a separate store and must be attempted even
        // when cookie revocation fails. Keep only the requesting device's token.
        try {
            if (!accountStore)
                return false;
            accountStore.revokeSessionsForAccount?.(accountId, true, typeof sessionToken === 'string' && sessionToken ? sessionToken : null);
        }
        catch {
            succeeded = false;
        }
        return succeeded;
    }
    function isStaleRequest(account, requestId) {
        return Boolean(account.deletionRequestId && requestId && account.deletionRequestId !== String(requestId).slice(0, 100));
    }
    function validateDeletionRequest(account, input) {
        if (input.typedPhrase !== CONFIRMATION_PHRASE)
            return { success: false, code: 'DELETE_PHRASE_REQUIRED', error: `Type ${CONFIRMATION_PHRASE} to continue.` };
        if (input.activeRoom || seated(roomManager, input.accountId))
            return { success: false, code: 'LEAVE_TABLE_FIRST', error: 'Leave the table before deleting your account.' };
        if (!verify(account, input.currentPassword))
            return { success: false, code: 'ACCOUNT_CONFIRMATION_INVALID', error: 'Password confirmation failed.' };
        return null;
    }
    async function retainPendingRequest(account, input) {
        if (isStaleRequest(account, input.requestId))
            return { success: false, code: 'DELETION_REQUEST_STALE', error: 'That deletion request is no longer current.' };
        if (!revokeOtherSessions(input.accountId, input.sessionId, input.sessionToken)) {
            return { success: false, code: 'DELETION_NOT_COMPLETED', error: 'Account deletion was scheduled, but your other devices could not be signed out.' };
        }
        return { success: true, state: 'pending', dueAt: account.deletionDueAt, requestId: account.deletionRequestId || null };
    }
    function persistDeletionRequest(account, input, timestamp, dueAt) {
        const accountSnapshot = accountStore?.snapshot?.();
        account.deletionRequestedAt = new Date(timestamp).toISOString();
        account.deletionDueAt = new Date(dueAt).toISOString();
        account.deletionRequestId = typeof input.requestId === 'string' ? input.requestId.slice(0, 100) : null;
        account.accountDeactivated = true;
        accountStore?.setAccountDeactivated?.(account, true);
        try {
            accountStore?.persist?.();
        }
        catch {
            restoreAccount(accountSnapshot);
            return { success: false, code: 'DELETION_NOT_COMPLETED', error: 'Account deletion could not be scheduled.' };
        }
        requests.set(account.id, { requestId: account.deletionRequestId, dueAt });
        pendingAccounts.set(account.id, account);
        return null;
    }
    async function sendNotice(account, notice) {
        try {
            await mailAdapter?.send?.({ ...notice, to: account.recoveryEmailVerified ? account.recoveryEmail : '' });
        }
        catch { /* Notification delivery must not change the durable account state. */ }
    }
    async function sendDeletionRequested(account, dueAt) {
        await sendNotice(account, { subject: 'Poorup account deletion requested', template: 'deletion-requested', variables: { dueAt: new Date(dueAt).toISOString(), username: account.username } });
    }
    async function scheduleDeletion(account, input) {
        const timestamp = Number(now()) || Date.now();
        const dueAt = timestamp + Math.max(60_000, Number(gracePeriodMs) || GRACE_PERIOD_MS);
        const persistenceFailure = persistDeletionRequest(account, input, timestamp, dueAt);
        if (persistenceFailure)
            return persistenceFailure;
        // The other devices are signed out only once the request is durable: a
        // failed write must not leave them signed out for a deletion that was not
        // scheduled. A failure here keeps the (durable) deletion.
        const sessionsRevoked = revokeOtherSessions(input.accountId, input.sessionId, input.sessionToken);
        await sendDeletionRequested(account, dueAt);
        if (!sessionsRevoked)
            return { success: false, code: 'DELETION_NOT_COMPLETED', error: 'Account deletion was scheduled, but your other devices could not be signed out.' };
        return { success: true, state: 'pending', dueAt: account.deletionDueAt, requestId: account.deletionRequestId || null };
    }
    // One snapshot/restore/durable-write pattern for the deletion fields. The account store
    // writes atomically, so a failed write leaves the previous snapshot on disk. Restore
    // resyncs memory, and re-persisting covers a failure that came after a write had landed.
    function restoreAccount(snapshot) {
        if (!snapshot || !accountStore)
            return;
        try {
            accountStore.restoreSnapshot?.(snapshot);
        }
        catch { /* the account keeps the state the failed write left it in */ }
        try {
            accountStore.persist?.();
        }
        catch { /* the next write retries */ }
    }
    async function request({ accountId, sessionId, sessionToken = null, currentPassword, typedPhrase, requestId = '', activeRoom = false } = {}) {
        const account = getAccount(accountId);
        if (!accountStore || !account)
            return { success: false, code: 'ACCOUNT_CONFIRMATION_INVALID', error: 'Password confirmation failed.' };
        if (purgesInProgress.has(account.id))
            return { success: false, code: 'DELETION_IN_PROGRESS', error: 'Account deletion is already running.' };
        // Cheap checks first: a request that cannot succeed never costs a scrypt.
        const input = { accountId, currentPassword, typedPhrase, requestId, sessionId, sessionToken, activeRoom };
        const validationFailure = validateDeletionRequest(account, input);
        if (validationFailure)
            return validationFailure;
        if (account.deletionRequestedAt && account.deletionDueAt)
            return retainPendingRequest(account, input);
        return scheduleDeletion(account, input);
    }
    function cancellationStatus(account, requestId) {
        if (purgesInProgress.has(account.id))
            return { success: false, code: 'DELETION_IN_PROGRESS', error: 'Account deletion is already running.' };
        if (!account.deletionRequestedAt)
            return { success: true, state: 'active' };
        // Past the deadline, stores may already have been erased and cannot be restored.
        if (asTimestamp(account.deletionDueAt, Infinity) <= (Number(now()) || Date.now()))
            return { success: false, code: 'DELETION_IN_PROGRESS', error: 'Account deletion has already started and can no longer be cancelled.' };
        if (isStaleRequest(account, requestId))
            return { success: false, code: 'DELETION_REQUEST_STALE', error: 'That deletion request is no longer current.' };
        return null;
    }
    async function cancelPendingDeletion(account) {
        // The cancellation is a state change on disk like any other: a write that
        // fails must leave the account pending, not half-cancelled.
        const accountSnapshot = accountStore?.snapshot?.();
        account.deletionRequestedAt = null;
        account.deletionDueAt = null;
        account.deletionRequestId = null;
        account.accountDeactivated = false;
        accountStore?.setAccountDeactivated?.(account, false);
        try {
            accountStore?.persist?.();
        }
        catch {
            restoreAccount(accountSnapshot);
            return { success: false, code: 'DELETION_NOT_COMPLETED', error: 'Account deletion could not be cancelled.' };
        }
        requests.delete(account.id);
        pendingAccounts.delete(account.id);
        await sendNotice(account, { subject: 'Poorup account deletion cancelled', template: 'deletion-cancelled', variables: { username: account.username } });
        return { success: true, state: 'active' };
    }
    async function cancel({ accountId, currentPassword, requestId = '' } = {}) {
        const account = getAccount(accountId);
        if (!accountStore || !account)
            return { success: false, code: 'ACCOUNT_CONFIRMATION_INVALID', error: 'Password confirmation failed.' };
        const status = cancellationStatus(account, requestId);
        if (status)
            return status;
        if (!verify(account, currentPassword))
            return { success: false, code: 'ACCOUNT_CONFIRMATION_INVALID', error: 'Password confirmation failed.' };
        return cancelPendingDeletion(account);
    }
    async function purge(account) {
        if (purgesInProgress.has(account.id))
            return { success: false, code: 'DELETION_IN_PROGRESS', reason: 'purge-running' };
        // The purge is only for a request that is still pending and due.
        if (!account.deletionRequestedAt || asTimestamp(account.deletionDueAt) > (Number(now()) || Date.now())) {
            return { success: false, code: 'DELETION_REQUEST_STALE', reason: 'not-due' };
        }
        const requestId = account.deletionRequestId;
        purgesInProgress.add(account.id);
        try {
            return await purgeAccountData(account, requestId);
        }
        finally {
            purgesInProgress.delete(account.id);
        }
    }
    // Erases the account from one linked store, using whichever erase hook it offers.
    async function eraseFromStore(store, account) {
        if (typeof store.purgeAccount === 'function') {
            await store.purgeAccount(account.id, { displayName: account.displayName });
            return;
        }
        if (typeof store.anonymizeAccount !== 'function')
            return;
        const outcome = await store.anonymizeAccount(account.id);
        // A copy that could not be reached still holds the account, so the
        // purge stays pending and is retried.
        if (Number(outcome?.skipped) > 0)
            throw Object.assign(new Error('Backup erasure is incomplete.'), { reason: 'erasure-incomplete' });
    }
    function deletionRequestIsCurrent(account, requestId) {
        return Boolean(account.deletionRequestedAt) && account.deletionRequestId === requestId;
    }
    async function purgeAccountData(account, requestId) {
        // Each store owns the atomicity of its purge. Do not restore whole-store snapshots
        // after an await: a rollback would erase concurrent writes to unrelated accounts or records.
        // Completed erasures stay, and this pending request retries the remaining stores.
        try {
            for (const store of linkedStores)
                await eraseFromStore(store, account);
            // Re-check before deleting the account. If the request changed, retain
            // completed erasures but do not delete the account under the stale request.
            if (!deletionRequestIsCurrent(account, requestId))
                throw new Error('deletion request changed during purge');
            await completeAccountPurge(account);
            return { success: true };
        }
        catch (error) {
            // Completed stores keep their idempotent erasures; the account stays
            // pending and retries until all stores and the final account purge work.
            return { success: false, code: 'DELETION_NOT_COMPLETED', reason: error?.reason || 'store-write-failed' };
        }
    }
    async function completeAccountPurge(account) {
        // The sessions are revoked last: the revocation cannot be undone, so it
        // only happens once every store is erased and the account is about to
        // go. A store that failed above leaves the account signed in.
        sessionStore?.revokeAllForAccount?.(account.id);
        if (!accountStore)
            throw new Error('Account store unavailable.');
        accountStore.purgeAccount?.(account.id);
        requests.delete(account.id);
        pendingAccounts.delete(account.id);
        try {
            onLifecycle({ accountId: account.id, state: 'deleted' });
        }
        catch { /* lifecycle fan-out must not undo a completed purge */ }
        // The notice waits until the account is gone: a mail round trip here would
        // let a scheduled backup copy the account while it still exists, and a
        // rolled-back purge must not announce a deletion that did not happen.
        await sendNotice(account, { subject: 'Poorup account deleted', template: 'account-deleted', variables: { username: account.username } });
    }
    function deletionCandidates() {
        const accounts = [...accountList(accountStore), ...pendingAccounts.values()];
        return new Map(accounts.map(account => [account.id, account])).values();
    }
    function deletionIsDue(account, timestamp) {
        const dueAt = asTimestamp(account.deletionDueAt);
        return Boolean(account.deletionRequestedAt && dueAt && dueAt <= timestamp);
    }
    async function runDue() {
        const timestamp = Number(now()) || Date.now();
        const result = { processed: 0, succeeded: 0, failed: 0 };
        for (const account of deletionCandidates()) {
            // A cancellation can arrive while a different account is being purged.
            if (!deletionIsDue(account, timestamp))
                continue;
            result.processed += 1;
            const outcome = await purge(account);
            result.succeeded += Number(outcome.success);
            result.failed += Number(!outcome.success);
        }
        return result;
    }
    function status(accountId) {
        const account = getAccount(accountId);
        if (!account)
            return null;
        return { state: account.deletionRequestedAt ? 'pending' : 'active', requestedAt: account.deletionRequestedAt || null, dueAt: account.deletionDueAt || null };
    }
    return { request, cancel, runDue, purge, status, constants: { gracePeriodMs: Math.max(60_000, Number(gracePeriodMs) || GRACE_PERIOD_MS), confirmationPhrase: CONFIRMATION_PHRASE } };
}
