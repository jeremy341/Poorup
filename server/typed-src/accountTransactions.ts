// Transactional account mutations preserve object identity on rollback so
// existing session references keep pointing at the restored account.
type Account = Record<string, unknown>;
type CloneJson = (value: unknown) => unknown;
interface TransactionalAccountStore {
  accounts: Map<string, Account>;
  sessions: Map<string, string>;
  sessionHashes: Map<string, string>;
  sessionIssuedAt: Map<string, number>;
  persist(options: Record<string, unknown>): void;
}
interface AccountSnapshot {
  accounts: Map<string, { account: Account; state: unknown }>;
  sessions: Map<string, string>;
  sessionHashes: Map<string, string>;
  sessionIssuedAt?: Map<string, number>;
}

export function createAccountTransactions(cloneJson: CloneJson) {
  function snapshotStore(store: TransactionalAccountStore): AccountSnapshot {
    return {
      accounts: new Map([...store.accounts].map(([key, account]) => [key, { account, state: cloneJson(account) }])),
      sessions: new Map(store.sessions),
      sessionHashes: new Map(store.sessionHashes),
      sessionIssuedAt: new Map(store.sessionIssuedAt),
    };
  }
  function restoreObject(target: Account, state: unknown): void {
    Object.keys(target).forEach(key => delete target[key]);
    Object.assign(target, cloneJson(state));
  }
  function restoreStore(store: TransactionalAccountStore, snapshot: AccountSnapshot): void {
    store.accounts.clear();
    snapshot.accounts.forEach(({ account, state }, key) => {
      restoreObject(account, state);
      store.accounts.set(key, account);
    });
    store.sessions.clear();
    snapshot.sessions.forEach((owner, token) => store.sessions.set(token, owner));
    store.sessionHashes.clear();
    snapshot.sessionHashes.forEach((owner, tokenHash) => store.sessionHashes.set(tokenHash, owner));
    store.sessionIssuedAt.clear();
    (snapshot.sessionIssuedAt || new Map()).forEach((ts, key) => store.sessionIssuedAt.set(key, ts));
  }
  function commitMutation<T>(store: TransactionalAccountStore, mutate: () => T, persistOptions: Record<string, unknown> = {}): T {
    const snapshot = snapshotStore(store);
    try {
      const result = mutate();
      store.persist(persistOptions);
      return result;
    } catch (error) {
      restoreStore(store, snapshot);
      throw error;
    }
  }
  return { snapshotStore, restoreStore, commitMutation };
}
