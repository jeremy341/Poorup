type AccountId = string | undefined;

type DeletionAccount = {
  id: string;
  username: string;
  displayName?: string;
  recoveryEmail?: string | null;
  recoveryEmailVerified?: boolean;
  deletionRequestedAt?: string | null;
  deletionDueAt?: string | null;
  deletionRequestId?: string | null;
  accountDeactivated?: boolean;
};
type AccountStore<Account extends DeletionAccount, Snapshot> = {
  getAccountById?(accountId: AccountId): Account | null | undefined;
  listAccounts?(): readonly Account[];
  accounts?: ReadonlyMap<string, Account>;
  verifyPassword?(account: Account, password: unknown): boolean;
  revokeSessionsForAccount?(accountId: AccountId, persist: true, keepToken: string | null): unknown;
  setAccountDeactivated?(account: Account, enabled: boolean): unknown;
  snapshot?(): Snapshot;
  restoreSnapshot?(snapshot: Snapshot): unknown;
  persist?(): unknown;
  purgeAccount?(accountId: string): unknown;
};
type Sessions = {
  revokeAccountSessionsExcept?(accountId: AccountId, keepSessionId: string | null): unknown;
  revokeAllForAccount?(accountId: string): unknown;
};
type Room = { game?: { players?: Iterable<{ accountId?: string | null; bankrupt?: boolean; spectating?: boolean }> | null } | null };
type RoomPresence = { rooms?: { values(): Iterable<Room | null> } | null };
type ErasableStore = {
  purgeAccount?(accountId: string, context: { displayName?: string }): unknown;
  anonymizeAccount?(accountId: string): { skipped?: unknown } | null | undefined | Promise<{ skipped?: unknown } | null | undefined>;
};
type MailNotice = {
  to?: string | null;
  subject: string;
  template: 'deletion-requested' | 'deletion-cancelled' | 'account-deleted';
  variables: { username: string; dueAt?: string };
};
type CoordinatorOptions<Account extends DeletionAccount, Snapshot> = {
  accountStore?: AccountStore<Account, Snapshot>;
  sessionStore?: Sessions | null;
  roomManager?: RoomPresence | null;
  stores?: readonly (ErasableStore | null | undefined)[];
  socialStore?: ErasableStore | null;
  matchStore?: ErasableStore | null;
  achievementStore?: ErasableStore | null;
  retiredStore?: ErasableStore | null;
  telemetryStore?: ErasableStore | null;
  analyticsRollupStore?: ErasableStore | null;
  backupStore?: ErasableStore | null;
  mailAdapter?: { send?(notice: MailNotice): unknown } | null;
  now?(): number;
  gracePeriodMs?: unknown;
  onLifecycle?(event: { accountId: string; state: 'deleted' }): void;
};
type CancelInput = { accountId?: string; currentPassword?: unknown; requestId?: unknown };
type RequestInput = CancelInput & { sessionId?: string | null; sessionToken?: unknown; typedPhrase?: unknown; activeRoom?: boolean };
type RequestCode = 'ACCOUNT_CONFIRMATION_INVALID' | 'DELETION_IN_PROGRESS' | 'DELETE_PHRASE_REQUIRED' | 'LEAVE_TABLE_FIRST' | 'DELETION_REQUEST_STALE' | 'DELETION_NOT_COMPLETED';
type RequestFailure = { success: false; code: RequestCode; error: string };
type PendingDeletion = { success: true; state: 'pending'; dueAt: string; requestId: string | null };
type ActiveAccount = { success: true; state: 'active' };
type PurgeOutcome = { success: true } | { success: false; code: 'DELETION_IN_PROGRESS' | 'DELETION_REQUEST_STALE' | 'DELETION_NOT_COMPLETED'; reason: unknown };
export type DeletionCounts = { processed: number; succeeded: number; failed: number };

const GRACE_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;
const CONFIRMATION_PHRASE = 'DELETE ACCOUNT';

function asTimestamp(value: unknown, fallback = 0) {
  const number = value instanceof Date ? value.getTime() : (typeof value === 'string' ? Date.parse(value) : Number(value));
  return Number.isFinite(number) ? number : fallback;
}

function accountList<Account extends DeletionAccount, Snapshot>(accountStore?: AccountStore<Account, Snapshot>): readonly Account[] {
  if (typeof accountStore?.listAccounts === 'function') return accountStore.listAccounts();
  if (accountStore?.accounts instanceof Map) return [...accountStore.accounts.values()];
  return [];
}

function seated(roomManager: RoomPresence | null | undefined, accountId: AccountId) {
  return [...(roomManager?.rooms?.values?.() || [])].some(room => [...(room?.game?.players || [])].some(player => player?.accountId === accountId && !player.bankrupt && !player.spectating));
}

export function createAccountDeletionCoordinator<Account extends DeletionAccount, Snapshot>({
  accountStore, sessionStore, roomManager, stores = [], socialStore, matchStore, achievementStore,
  retiredStore, telemetryStore, analyticsRollupStore, backupStore, mailAdapter, now = Date.now,
  gracePeriodMs = GRACE_PERIOD_MS, onLifecycle = () => {},
}: CoordinatorOptions<Account, Snapshot> = {}) {
  const linkedStores = [...stores, socialStore, matchStore, achievementStore, retiredStore, telemetryStore, analyticsRollupStore, backupStore].filter((store): store is ErasableStore => Boolean(store));
  const requests = new Map<string, { requestId: DeletionAccount['deletionRequestId']; dueAt: number }>();
  const pendingAccounts = new Map<string, Account>();
  // Accounts whose purge has started. Cancel and new requests are refused
  // until it finishes, so a purge cannot race a cancellation.
  const purgesInProgress = new Set<string>();

  function getAccount(accountId: AccountId) {
    return accountStore?.getAccountById?.(accountId) || null;
  }

  function verify(account: Account, password: unknown) {
    return Boolean(accountStore?.verifyPassword?.(account, password));
  }

  function revokeOtherSessions(accountId: AccountId, sessionId: string | null | undefined, sessionToken: unknown) {
    let succeeded = true;
    try {
      sessionStore?.revokeAccountSessionsExcept?.(accountId, sessionId || null);
    } catch {
      succeeded = false;
    }
    // Bearer-token sessions live in a separate store and must be attempted even
    // when cookie revocation fails. Keep only the requesting device's token.
    try {
      if (!accountStore) return false;
      accountStore.revokeSessionsForAccount?.(accountId, true, typeof sessionToken === 'string' && sessionToken ? sessionToken : null);
    } catch {
      succeeded = false;
    }
    return succeeded;
  }

  function isStaleRequest(account: Account, requestId: unknown) {
    return Boolean(account.deletionRequestId && requestId && account.deletionRequestId !== String(requestId).slice(0, 100));
  }

  function validateDeletionRequest(account: Account, input: RequestInput): RequestFailure | null {
    if (input.typedPhrase !== CONFIRMATION_PHRASE) return { success: false, code: 'DELETE_PHRASE_REQUIRED', error: `Type ${CONFIRMATION_PHRASE} to continue.` };
    if (input.activeRoom || seated(roomManager, input.accountId)) return { success: false, code: 'LEAVE_TABLE_FIRST', error: 'Leave the table before deleting your account.' };
    if (!verify(account, input.currentPassword)) return { success: false, code: 'ACCOUNT_CONFIRMATION_INVALID', error: 'Password confirmation failed.' };
    return null;
  }

  async function retainPendingRequest(account: Account, input: RequestInput): Promise<PendingDeletion | RequestFailure> {
    if (isStaleRequest(account, input.requestId)) return { success: false, code: 'DELETION_REQUEST_STALE', error: 'That deletion request is no longer current.' };
    if (!revokeOtherSessions(input.accountId, input.sessionId, input.sessionToken)) {
      return { success: false, code: 'DELETION_NOT_COMPLETED', error: 'Account deletion was scheduled, but your other devices could not be signed out.' };
    }
    return { success: true, state: 'pending', dueAt: account.deletionDueAt!, requestId: account.deletionRequestId || null };
  }

  function persistDeletionRequest(account: Account, input: RequestInput, timestamp: number, dueAt: number): RequestFailure | null {
    const accountSnapshot = accountStore?.snapshot?.();
    account.deletionRequestedAt = new Date(timestamp).toISOString();
    account.deletionDueAt = new Date(dueAt).toISOString();
    account.deletionRequestId = typeof input.requestId === 'string' ? input.requestId.slice(0, 100) : null;
    account.accountDeactivated = true;
    accountStore?.setAccountDeactivated?.(account, true);
    try {
      accountStore?.persist?.();
    } catch {
      restoreAccount(accountSnapshot);
      return { success: false, code: 'DELETION_NOT_COMPLETED', error: 'Account deletion could not be scheduled.' };
    }
    requests.set(account.id, { requestId: account.deletionRequestId, dueAt });
    pendingAccounts.set(account.id, account);
    return null;
  }

  async function sendNotice(account: Account, notice: Omit<MailNotice, 'to'>) {
    try {
      await mailAdapter?.send?.({ ...notice, to: account.recoveryEmailVerified ? account.recoveryEmail : '' });
    } catch { /* Notification delivery must not change the durable account state. */ }
  }

  async function sendDeletionRequested(account: Account, dueAt: number) {
    await sendNotice(account, { subject: 'Poorup account deletion requested', template: 'deletion-requested', variables: { dueAt: new Date(dueAt).toISOString(), username: account.username } });
  }

  async function scheduleDeletion(account: Account, input: RequestInput): Promise<PendingDeletion | RequestFailure> {
    const timestamp = Number(now()) || Date.now();
    const dueAt = timestamp + Math.max(60_000, Number(gracePeriodMs) || GRACE_PERIOD_MS);
    const persistenceFailure = persistDeletionRequest(account, input, timestamp, dueAt);
    if (persistenceFailure) return persistenceFailure;
    // The other devices are signed out only once the request is durable: a
    // failed write must not leave them signed out for a deletion that was not
    // scheduled. A failure here keeps the (durable) deletion.
    const sessionsRevoked = revokeOtherSessions(input.accountId, input.sessionId, input.sessionToken);
    await sendDeletionRequested(account, dueAt);
    if (!sessionsRevoked) return { success: false, code: 'DELETION_NOT_COMPLETED', error: 'Account deletion was scheduled, but your other devices could not be signed out.' };
    return { success: true, state: 'pending', dueAt: account.deletionDueAt!, requestId: account.deletionRequestId || null };
  }

  // One snapshot/restore/durable-write pattern for the deletion fields. The account store
  // writes atomically, so a failed write leaves the previous snapshot on disk. Restore
  // resyncs memory, and re-persisting covers a failure that came after a write had landed.
  function restoreAccount(snapshot: Snapshot | undefined) {
    if (!snapshot || !accountStore) return;
    try {
      accountStore.restoreSnapshot?.(snapshot);
    } catch { /* the account keeps the state the failed write left it in */ }
    try { accountStore.persist?.(); } catch { /* the next write retries */ }
  }

  async function request({ accountId, sessionId, sessionToken = null, currentPassword, typedPhrase, requestId = '', activeRoom = false }: RequestInput = {}): Promise<PendingDeletion | RequestFailure> {
    const account = getAccount(accountId);
    if (!accountStore || !account) return { success: false, code: 'ACCOUNT_CONFIRMATION_INVALID', error: 'Password confirmation failed.' };
    if (purgesInProgress.has(account.id)) return { success: false, code: 'DELETION_IN_PROGRESS', error: 'Account deletion is already running.' };
    // Cheap checks first: a request that cannot succeed never costs a scrypt.
    const input = { accountId, currentPassword, typedPhrase, requestId, sessionId, sessionToken, activeRoom };
    const validationFailure = validateDeletionRequest(account, input);
    if (validationFailure) return validationFailure;
    if (account.deletionRequestedAt && account.deletionDueAt) return retainPendingRequest(account, input);
    return scheduleDeletion(account, input);
  }

  function cancellationStatus(account: Account, requestId: unknown): ActiveAccount | RequestFailure | null {
    if (purgesInProgress.has(account.id)) return { success: false, code: 'DELETION_IN_PROGRESS', error: 'Account deletion is already running.' };
    if (!account.deletionRequestedAt) return { success: true, state: 'active' };
    // Past the deadline, stores may already have been erased and cannot be restored.
    if (asTimestamp(account.deletionDueAt, Infinity) <= (Number(now()) || Date.now())) return { success: false, code: 'DELETION_IN_PROGRESS', error: 'Account deletion has already started and can no longer be cancelled.' };
    if (isStaleRequest(account, requestId)) return { success: false, code: 'DELETION_REQUEST_STALE', error: 'That deletion request is no longer current.' };
    return null;
  }

  async function cancelPendingDeletion(account: Account): Promise<ActiveAccount | RequestFailure> {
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
    } catch {
      restoreAccount(accountSnapshot);
      return { success: false, code: 'DELETION_NOT_COMPLETED', error: 'Account deletion could not be cancelled.' };
    }
    requests.delete(account.id);
    pendingAccounts.delete(account.id);
    await sendNotice(account, { subject: 'Poorup account deletion cancelled', template: 'deletion-cancelled', variables: { username: account.username } });
    return { success: true, state: 'active' };
  }

  async function cancel({ accountId, currentPassword, requestId = '' }: CancelInput = {}): Promise<ActiveAccount | RequestFailure> {
    const account = getAccount(accountId);
    if (!accountStore || !account) return { success: false, code: 'ACCOUNT_CONFIRMATION_INVALID', error: 'Password confirmation failed.' };
    const status = cancellationStatus(account, requestId);
    if (status) return status;
    if (!verify(account, currentPassword)) return { success: false, code: 'ACCOUNT_CONFIRMATION_INVALID', error: 'Password confirmation failed.' };
    return cancelPendingDeletion(account);
  }

  async function purge(account: Account): Promise<PurgeOutcome> {
    if (purgesInProgress.has(account.id)) return { success: false, code: 'DELETION_IN_PROGRESS', reason: 'purge-running' };
    // The purge is only for a request that is still pending and due.
    if (!account.deletionRequestedAt || asTimestamp(account.deletionDueAt) > (Number(now()) || Date.now())) {
      return { success: false, code: 'DELETION_REQUEST_STALE', reason: 'not-due' };
    }
    const requestId = account.deletionRequestId;
    purgesInProgress.add(account.id);
    try {
      return await purgeAccountData(account, requestId);
    } finally {
      purgesInProgress.delete(account.id);
    }
  }

  // Erases the account from one linked store, using whichever erase hook it offers.
  async function eraseFromStore(store: ErasableStore, account: Account) {
    if (typeof store.purgeAccount === 'function') {
      await store.purgeAccount(account.id, { displayName: account.displayName });
      return;
    }
    if (typeof store.anonymizeAccount !== 'function') return;
    const outcome = await store.anonymizeAccount(account.id);
    // A copy that could not be reached still holds the account, so the
    // purge stays pending and is retried.
    if (Number(outcome?.skipped) > 0) throw Object.assign(new Error('Backup erasure is incomplete.'), { reason: 'erasure-incomplete' });
  }

  function deletionRequestIsCurrent(account: Account, requestId: DeletionAccount['deletionRequestId']) {
    return Boolean(account.deletionRequestedAt) && account.deletionRequestId === requestId;
  }

  async function purgeAccountData(account: Account, requestId: DeletionAccount['deletionRequestId']): Promise<PurgeOutcome> {
    // Each store owns the atomicity of its purge. Do not restore whole-store snapshots
    // after an await: a rollback would erase concurrent writes to unrelated accounts or records.
    // Completed erasures stay, and this pending request retries the remaining stores.
    try {
      for (const store of linkedStores) await eraseFromStore(store, account);
      // Re-check before deleting the account. If the request changed, retain
      // completed erasures but do not delete the account under the stale request.
      if (!deletionRequestIsCurrent(account, requestId)) throw new Error('deletion request changed during purge');
      await completeAccountPurge(account);
      return { success: true };
    } catch (error) {
      // Completed stores keep their idempotent erasures; the account stays
      // pending and retries until all stores and the final account purge work.
      return { success: false, code: 'DELETION_NOT_COMPLETED', reason: (error as { reason?: unknown } | null)?.reason || 'store-write-failed' };
    }
  }

  async function completeAccountPurge(account: Account) {
    // The sessions are revoked last: the revocation cannot be undone, so it
    // only happens once every store is erased and the account is about to
    // go. A store that failed above leaves the account signed in.
    sessionStore?.revokeAllForAccount?.(account.id);
    if (!accountStore) throw new Error('Account store unavailable.');
    accountStore.purgeAccount?.(account.id);
    requests.delete(account.id);
    pendingAccounts.delete(account.id);
    try { onLifecycle({ accountId: account.id, state: 'deleted' }); } catch { /* lifecycle fan-out must not undo a completed purge */ }
    // The notice waits until the account is gone: a mail round trip here would
    // let a scheduled backup copy the account while it still exists, and a
    // rolled-back purge must not announce a deletion that did not happen.
    await sendNotice(account, { subject: 'Poorup account deleted', template: 'account-deleted', variables: { username: account.username } });
  }

  function deletionCandidates() {
    const accounts = [...accountList(accountStore), ...pendingAccounts.values()];
    return new Map(accounts.map(account => [account.id, account])).values();
  }

  function deletionIsDue(account: Account, timestamp: number) {
    const dueAt = asTimestamp(account.deletionDueAt);
    return Boolean(account.deletionRequestedAt && dueAt && dueAt <= timestamp);
  }

  async function runDue(): Promise<DeletionCounts> {
    const timestamp = Number(now()) || Date.now();
    const result = { processed: 0, succeeded: 0, failed: 0 };
    for (const account of deletionCandidates()) {
      // A cancellation can arrive while a different account is being purged.
      if (!deletionIsDue(account, timestamp)) continue;
      result.processed += 1;
      const outcome = await purge(account);
      result.succeeded += Number(outcome.success);
      result.failed += Number(!outcome.success);
    }
    return result;
  }

  function status(accountId: string) {
    const account = getAccount(accountId);
    if (!account) return null;
    return { state: account.deletionRequestedAt ? 'pending' : 'active', requestedAt: account.deletionRequestedAt || null, dueAt: account.deletionDueAt || null };
  }

  return { request, cancel, runDue, purge, status, constants: { gracePeriodMs: Math.max(60_000, Number(gracePeriodMs) || GRACE_PERIOD_MS), confirmationPhrase: CONFIRMATION_PHRASE } };
}
