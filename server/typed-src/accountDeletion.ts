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
    if (typeof accountStore?.verifyPassword === 'function') return accountStore.verifyPassword(account, password);
    return false;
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
    if (typedPhrase !== CONFIRMATION_PHRASE) return { success: false, code: 'DELETE_PHRASE_REQUIRED', error: `Type ${CONFIRMATION_PHRASE} to continue.` };
    if (activeRoom || seated(roomManager, accountId)) return { success: false, code: 'LEAVE_TABLE_FIRST', error: 'Leave the table before deleting your account.' };
    if (!verify(account, currentPassword)) return { success: false, code: 'ACCOUNT_CONFIRMATION_INVALID', error: 'Password confirmation failed.' };
    if (account.deletionRequestedAt && account.deletionDueAt) {
      if (account.deletionRequestId && requestId && account.deletionRequestId !== String(requestId).slice(0, 100)) return { success: false, code: 'DELETION_REQUEST_STALE', error: 'That deletion request is no longer current.' };
      if (!revokeOtherSessions(accountId, sessionId, sessionToken)) return { success: false, code: 'DELETION_NOT_COMPLETED', error: 'Account deletion was scheduled, but your other devices could not be signed out.' };
      return { success: true, state: 'pending', dueAt: account.deletionDueAt, requestId: account.deletionRequestId || null };
    }
    const timestamp = Number(now()) || Date.now();
    const dueAt = timestamp + Math.max(60_000, Number(gracePeriodMs) || GRACE_PERIOD_MS);
    const accountSnapshot = accountStore.snapshot?.();
    account.deletionRequestedAt = new Date(timestamp).toISOString();
    account.deletionDueAt = new Date(dueAt).toISOString();
    account.deletionRequestId = typeof requestId === 'string' ? requestId.slice(0, 100) : null;
    account.accountDeactivated = true;
    accountStore.setAccountDeactivated?.(account, true);
    try {
      accountStore.persist?.();
    } catch {
      restoreAccount(accountSnapshot);
      return { success: false, code: 'DELETION_NOT_COMPLETED', error: 'Account deletion could not be scheduled.' };
    }
    requests.set(account.id, { requestId: account.deletionRequestId, dueAt });
    pendingAccounts.set(account.id, account);
    // The other devices are signed out only once the request is durable: a
    // failed write must not leave them signed out for a deletion that was not
    // scheduled. A failure here keeps the (durable) deletion.
    const sessionsRevoked = revokeOtherSessions(accountId, sessionId, sessionToken);
    try { await mailAdapter?.send?.({ to: account.recoveryEmailVerified ? account.recoveryEmail : '', subject: 'Poorup account deletion requested', template: 'deletion-requested', variables: { dueAt: new Date(dueAt).toISOString(), username: account.username } }); } catch { /* deletion state is authoritative; mail is best effort */ }
    if (!sessionsRevoked) return { success: false, code: 'DELETION_NOT_COMPLETED', error: 'Account deletion was scheduled, but your other devices could not be signed out.' };
    return { success: true, state: 'pending', dueAt: account.deletionDueAt, requestId: account.deletionRequestId || null };
  }

  async function cancel({ accountId, currentPassword, requestId = '' }: CancelInput = {}): Promise<ActiveAccount | RequestFailure> {
    const account = getAccount(accountId);
    if (!accountStore || !account) return { success: false, code: 'ACCOUNT_CONFIRMATION_INVALID', error: 'Password confirmation failed.' };
    if (purgesInProgress.has(account.id)) return { success: false, code: 'DELETION_IN_PROGRESS', error: 'Account deletion is already running.' };
    if (!account.deletionRequestedAt) return { success: true, state: 'active' };
    // Past the deadline a purge may have run and erased stores that cannot be
    // rolled back (social, achievements, recovery, analytics, backups), so the
    // account cannot be reactivated; the deletion stays pending and is retried.
    if (asTimestamp(account.deletionDueAt, Infinity) <= (Number(now()) || Date.now())) return { success: false, code: 'DELETION_IN_PROGRESS', error: 'Account deletion has already started and can no longer be cancelled.' };
    if (account.deletionRequestId && requestId && account.deletionRequestId !== String(requestId).slice(0, 100)) return { success: false, code: 'DELETION_REQUEST_STALE', error: 'That deletion request is no longer current.' };
    if (!verify(account, currentPassword)) return { success: false, code: 'ACCOUNT_CONFIRMATION_INVALID', error: 'Password confirmation failed.' };
    // The cancellation is a state change on disk like any other: a write that
    // fails must leave the account pending, not half-cancelled.
    const accountSnapshot = accountStore.snapshot?.();
    account.deletionRequestedAt = null;
    account.deletionDueAt = null;
    account.deletionRequestId = null;
    account.accountDeactivated = false;
    accountStore.setAccountDeactivated?.(account, false);
    try {
      accountStore.persist?.();
    } catch {
      restoreAccount(accountSnapshot);
      return { success: false, code: 'DELETION_NOT_COMPLETED', error: 'Account deletion could not be cancelled.' };
    }
    requests.delete(account.id);
    pendingAccounts.delete(account.id);
    try { await mailAdapter?.send?.({ to: account.recoveryEmailVerified ? account.recoveryEmail : '', subject: 'Poorup account deletion cancelled', template: 'deletion-cancelled', variables: { username: account.username } }); } catch { /* notification is best effort */ }
    return { success: true, state: 'active' };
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
      try { await mailAdapter?.send?.({ to: account.recoveryEmailVerified ? account.recoveryEmail : '', subject: 'Poorup account deleted', template: 'account-deleted', variables: { username: account.username } }); } catch { /* purge does not depend on notification delivery */ }
      return { success: true };
    } catch (error) {
      // Completed stores keep their idempotent erasures; the account stays
      // pending and retries until all stores and the final account purge work.
      return { success: false, code: 'DELETION_NOT_COMPLETED', reason: (error as { reason?: unknown } | null)?.reason || 'store-write-failed' };
    }
  }

  async function runDue(): Promise<DeletionCounts> {
    const timestamp = Number(now()) || Date.now();
    const result = { processed: 0, succeeded: 0, failed: 0 };
    const candidates = [...new Map([...accountList(accountStore), ...pendingAccounts.values()].map(account => [account.id, account])).values()];
    for (const account of candidates) {
      const dueAt = asTimestamp(account.deletionDueAt);
      if (!account.deletionRequestedAt || !dueAt || dueAt > timestamp) continue;
      result.processed += 1;
      const outcome = await purge(account);
      if (outcome.success) result.succeeded += 1;
      else result.failed += 1;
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
