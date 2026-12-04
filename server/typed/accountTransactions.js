export function createAccountTransactions(cloneJson) {
    function snapshotStore(store) {
        return {
            accounts: new Map([...store.accounts].map(([key, account]) => [key, { account, state: cloneJson(account) }])),
            sessions: new Map(store.sessions),
            sessionHashes: new Map(store.sessionHashes),
            sessionIssuedAt: new Map(store.sessionIssuedAt),
        };
    }
    function restoreObject(target, state) {
        Object.keys(target).forEach(key => delete target[key]);
        Object.assign(target, cloneJson(state));
    }
    function restoreStore(store, snapshot) {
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
    function commitMutation(store, mutate, persistOptions = {}) {
        const snapshot = snapshotStore(store);
        try {
            const result = mutate();
            store.persist(persistOptions);
            return result;
        }
        catch (error) {
            restoreStore(store, snapshot);
            throw error;
        }
    }
    return { snapshotStore, restoreStore, commitMutation };
}
