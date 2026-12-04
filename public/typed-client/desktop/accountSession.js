// Browser-side session coordination. Socket events and the server are still
// authoritative; this module preserves credential exchange ordering across
// both renderers and tabs while delegating UI/state updates to its host.
export const ACCOUNT_SESSION_READY_KEY = "poorup.account.session.ready.v1";
const ACCOUNT_SESSION_TIMEOUT_MS = 8_000;
const ACCOUNT_LOGOUT_TIMEOUT_MS = 8_000;
const COOKIE_MUTATION_LOCK_NAME = "poorup.account.cookie-session.v1";
const COOKIE_MUTATION_WAIT_MS = 20_000;
const COOKIE_MUTATION_TTL_MS = 90_000;
const COOKIE_MUTATION_PREFIX = "poorup.account.cookie-mutation.v1:";
const LOGOUT_BARRIER_PREFIX = "poorup.account.logout-pending.v1:";
function isRecord(value) {
    return typeof value === "object" && value !== null;
}
function decodeSessionReply(value) {
    if (!isRecord(value))
        return null;
    const account = value.account;
    return { success: Boolean(value.success), account: isRecord(account) ? account : null };
}
export function createAccountSessionCoordinator(host) {
    const { getSession, getAccountAuthGeneration, isAccountAuthGenerationCurrent, saveAccountSession, updateAccountFromResponse } = host;
    let pendingAccountLogout = Promise.resolve(true);
    let pendingCookieMutation = Promise.resolve();
    let pendingSessionExchange = null;
    let cookieMutationSequence = 0;
    const COOKIE_MUTATION_OWNER = `${String(host.getClientId() || "tab")}:${Math.random().toString(36).slice(2)}`;
    function postAccountLogout(token) {
        if (typeof fetch !== "function")
            return Promise.resolve(false);
        const options = { method: "POST", credentials: "include" };
        if (token)
            options.headers = { "x-poorup-session-token": token };
        const controller = typeof AbortController === "function" ? new AbortController() : null;
        if (controller)
            options.signal = controller.signal;
        const timeout = controller ? setTimeout(() => controller.abort(), ACCOUNT_LOGOUT_TIMEOUT_MS) : null;
        return fetch("/account/logout", options)
            .then((response) => response?.ok === true)
            .catch(() => false)
            .finally(() => { if (timeout !== null)
            clearTimeout(timeout); });
    }
    function removeStorageMarker(key) {
        if (!key)
            return;
        try {
            localStorage.removeItem(key);
        }
        catch { /* cross-tab coordination is best effort */ }
    }
    function addStorageMarker(prefix, value) {
        const key = `${prefix}${COOKIE_MUTATION_OWNER}:${++cookieMutationSequence}`;
        try {
            localStorage.setItem(key, JSON.stringify({ ...value, expiresAt: Date.now() + COOKIE_MUTATION_TTL_MS }));
            return key;
        }
        catch {
            return "";
        }
    }
    function readActiveStorageMarkers(prefix) {
        const active = [];
        try {
            const now = Date.now();
            for (let index = localStorage.length - 1; index >= 0; index -= 1) {
                const key = localStorage.key(index);
                if (typeof key !== "string" || !key.startsWith(prefix))
                    continue;
                let marker = null;
                try {
                    const stored = JSON.parse(localStorage.getItem(key) || "null");
                    if (isRecord(stored))
                        marker = stored;
                }
                catch { /* a malformed marker is removed */ }
                if (!marker || !Number.isFinite(Number(marker.expiresAt)) || Number(marker.expiresAt) <= now) {
                    removeStorageMarker(key);
                    continue;
                }
                active.push({ key, startedAt: Number(marker.startedAt) || 0 });
            }
        }
        catch {
            return null;
        }
        return active;
    }
    function beginAccountLogoutBarrier() {
        return addStorageMarker(LOGOUT_BARRIER_PREFIX, { startedAt: Date.now() });
    }
    async function waitForCrossTabLogoutBarrier() {
        const deadline = Date.now() + COOKIE_MUTATION_WAIT_MS;
        while (true) {
            const markers = readActiveStorageMarkers(LOGOUT_BARRIER_PREFIX);
            if (markers === null || markers.length === 0)
                return true;
            const remaining = deadline - Date.now();
            if (remaining <= 0)
                return false;
            await new Promise(resolve => setTimeout(resolve, Math.min(50, remaining)));
        }
    }
    async function acquireFallbackCookieMutation() {
        const startedAt = Date.now();
        const key = `${COOKIE_MUTATION_PREFIX}${COOKIE_MUTATION_OWNER}:${++cookieMutationSequence}`;
        try {
            localStorage.setItem(key, JSON.stringify({ startedAt, expiresAt: startedAt + COOKIE_MUTATION_TTL_MS }));
        }
        catch {
            return null;
        }
        const deadline = startedAt + COOKIE_MUTATION_WAIT_MS;
        while (Date.now() < deadline) {
            const active = readActiveStorageMarkers(COOKIE_MUTATION_PREFIX);
            if (active === null) {
                removeStorageMarker(key);
                return null;
            }
            active.sort((left, right) => left.startedAt - right.startedAt || left.key.localeCompare(right.key));
            if (active[0]?.key === key)
                return () => removeStorageMarker(key);
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        removeStorageMarker(key);
        return null;
    }
    function withAccountCookieMutation(operation) {
        const run = async () => {
            const locks = globalThis.navigator?.locks;
            if (typeof locks?.request === "function" && typeof AbortController === "function") {
                const controller = new AbortController();
                let acquired = false;
                const timeout = setTimeout(() => controller.abort(), COOKIE_MUTATION_WAIT_MS);
                try {
                    return await locks.request(COOKIE_MUTATION_LOCK_NAME, { mode: "exclusive", signal: controller.signal }, async () => {
                        acquired = true;
                        clearTimeout(timeout);
                        return operation();
                    });
                }
                catch (error) {
                    if (!acquired && controller.signal.aborted)
                        return null;
                    throw error;
                }
                finally {
                    clearTimeout(timeout);
                }
            }
            const release = await acquireFallbackCookieMutation();
            if (!release)
                return null;
            try {
                return await operation();
            }
            finally {
                release();
            }
        };
        const queued = pendingCookieMutation.then(run, run);
        pendingCookieMutation = queued.then(() => undefined, () => undefined);
        return queued;
    }
    function queueAccountLogout(token) {
        const clearBarrier = beginAccountLogoutBarrier();
        const request = () => withAccountCookieMutation(() => postAccountLogout(token)).then(result => result === true);
        const queued = pendingAccountLogout.then(request, request)
            .then(confirmed => confirmed ? true : request())
            .catch(() => false)
            .finally(() => removeStorageMarker(clearBarrier));
        pendingAccountLogout = queued;
        return queued;
    }
    function afterPendingAccountLogout(operation) {
        const run = async () => {
            if (!await waitForCrossTabLogoutBarrier())
                return null;
            return operation();
        };
        return pendingAccountLogout.then(run, run);
    }
    function isCurrentAccountExchange(token, accountId, generation) {
        const session = getSession();
        return isAccountAuthGenerationCurrent(generation)
            && session?.account?.id === accountId
            && (session?.sessionToken === token || session?.logoutToken === token);
    }
    function saveCookieSessionCredential(token, account = getSession()?.account) {
        if (!account)
            return;
        saveAccountSession({ sessionToken: "", logoutToken: token, account });
    }
    function publishAccountSessionReady(accountId) {
        if (!accountId)
            return;
        try {
            localStorage.setItem(ACCOUNT_SESSION_READY_KEY, JSON.stringify({ accountId, revision: `${Date.now()}-${Math.random().toString(36).slice(2)}` }));
        }
        catch { /* a tab without storage can still use its cookie session */ }
    }
    function sessionRequest(token = "") {
        if (typeof fetch !== "function" || typeof AbortController !== "function")
            return Promise.reject(new Error("Account session requests are unavailable."));
        const controller = new AbortController();
        const options = { credentials: "include", signal: controller.signal };
        if (token)
            options.headers = { "x-poorup-session-token": token };
        const request = fetch("/account/session", options).then(async (response) => {
            let payload = null;
            if (response?.ok) {
                try {
                    payload = decodeSessionReply(await response.json());
                }
                catch { /* invalid payload is treated as an auth failure */ }
            }
            return { response, payload };
        });
        let timeout;
        const deadline = new Promise((_, reject) => {
            timeout = setTimeout(() => {
                controller.abort();
                const error = new Error("Account session request timed out.");
                error.name = "TimeoutError";
                reject(error);
            }, ACCOUNT_SESSION_TIMEOUT_MS);
        });
        return Promise.race([request, deadline]).finally(() => clearTimeout(timeout));
    }
    function acceptCookieAccount(account, token, accountId, generation) {
        if (!account || account.id !== accountId || !isCurrentAccountExchange(token, accountId, generation))
            return false;
        updateAccountFromResponse({ account, sessionToken: "", logoutToken: token });
        publishAccountSessionReady(accountId);
        host.reconnectSocket();
        return true;
    }
    function sessionAccountFor(result, accountId) {
        const account = result?.response?.ok && result.payload?.success ? result.payload.account : null;
        return account?.id === accountId ? account : null;
    }
    function otherSessionAccount(result, accountId) {
        const account = result?.response?.ok && result.payload?.success ? result.payload.account : null;
        return Boolean(account?.id && account.id !== accountId);
    }
    async function retryWithCookieAfterUnauthorized(token, accountId, generation) {
        // The token may already have been consumed by a request whose response was
        // lost. The cookie is the authoritative credential after an exchange.
        let cookieResult;
        try {
            cookieResult = await sessionRequest();
        }
        catch {
            return false;
        }
        if (!isCurrentAccountExchange(token, accountId, generation))
            return null;
        const account = sessionAccountFor(cookieResult, accountId);
        return account ? acceptCookieAccount(account, token, accountId, generation) : false;
    }
    async function replaceCookieForOtherAccount(token, accountId, generation, previousAccountId, previousLogoutToken) {
        // A still-valid cookie wins over the legacy header on /account/session.
        // Clear that cookie before retrying the new account's unconsumed bearer.
        const session = getSession();
        if (!session)
            return null;
        saveAccountSession({ sessionToken: token, logoutToken: token, account: session.account });
        const oldProof = previousAccountId && previousAccountId !== accountId ? previousLogoutToken : "";
        if (!await postAccountLogout(oldProof) || !isCurrentAccountExchange(token, accountId, generation))
            return false;
        saveCookieSessionCredential(token);
        let result;
        try {
            result = await sessionRequest(token);
        }
        catch {
            return false;
        }
        if (!isCurrentAccountExchange(token, accountId, generation))
            return null;
        const account = sessionAccountFor(result, accountId);
        return account ? acceptCookieAccount(account, token, accountId, generation) : false;
    }
    async function exchangeCookieSession(token, accountId, generation, previousAccountId = null, previousLogoutToken = "") {
        if (!isCurrentAccountExchange(token, accountId, generation) || typeof fetch !== "function")
            return null;
        saveCookieSessionCredential(token);
        let result;
        try {
            result = await sessionRequest(token);
        }
        catch {
            return false;
        }
        if (!isCurrentAccountExchange(token, accountId, generation))
            return null;
        const account = sessionAccountFor(result, accountId);
        if (account)
            return acceptCookieAccount(account, token, accountId, generation);
        if (otherSessionAccount(result, accountId)) {
            return replaceCookieForOtherAccount(token, accountId, generation, previousAccountId, previousLogoutToken);
        }
        if (result?.response?.status === 401 && isCurrentAccountExchange(token, accountId, generation)) {
            return retryWithCookieAfterUnauthorized(token, accountId, generation);
        }
        return false;
    }
    function startCookieSessionExchange(token, accountId, generation, transitionLogout = null, previousAccountId = null, previousLogoutToken = "") {
        if (!token || typeof fetch !== "function")
            return Promise.resolve(null);
        if (pendingSessionExchange?.token === token && pendingSessionExchange.accountId === accountId && pendingSessionExchange.generation === generation) {
            return pendingSessionExchange.promise;
        }
        const promise = afterPendingAccountLogout(async () => {
            if (!isCurrentAccountExchange(token, accountId, generation))
                return null;
            if (transitionLogout && !await transitionLogout) {
                host.notice("ACCOUNT", "The previous account session could not be cleared. Reconnect and try again.", "error");
                return false;
            }
            return withAccountCookieMutation(() => exchangeCookieSession(token, accountId, generation, previousAccountId, previousLogoutToken));
        }).finally(() => {
            if (pendingSessionExchange?.promise === promise)
                pendingSessionExchange = null;
        });
        pendingSessionExchange = { token, accountId, generation, promise };
        return promise;
    }
    function bootstrapAccountCookieSession() {
        const session = getSession();
        const accountId = session?.account?.id || null;
        if (!session || !accountId || typeof fetch !== "function")
            return Promise.resolve(null);
        const generation = getAccountAuthGeneration();
        if (session.sessionToken)
            return startCookieSessionExchange(session.sessionToken, accountId, generation);
        if (pendingSessionExchange?.accountId === accountId && pendingSessionExchange.generation === generation)
            return pendingSessionExchange.promise;
        const logoutToken = session.logoutToken || "";
        return afterPendingAccountLogout(() => withAccountCookieMutation(async () => {
            const current = () => {
                const session = getSession();
                return isAccountAuthGenerationCurrent(generation) && session?.account?.id === accountId && !session?.sessionToken;
            };
            if (!current())
                return null;
            let result;
            try {
                result = await sessionRequest();
            }
            catch {
                return false;
            }
            if (!current())
                return null;
            if (result?.response?.ok && result.payload?.success && result.payload.account?.id === accountId) {
                updateAccountFromResponse({ account: result.payload.account, sessionToken: "", logoutToken });
                return true;
            }
            if (result?.response?.ok && result.payload?.success && result.payload.account?.id && result.payload.account.id !== accountId) {
                await postAccountLogout("");
                if (current())
                    host.reconcileSignedOutState("This account session changed in another tab.", { persistSession: false });
                return false;
            }
            if (result?.response?.status === 401 && current())
                host.reconcileSignedOutState("Account session expired. Sign in again.");
            return false;
        }));
    }
    return { queueAccountLogout, startCookieSessionExchange, bootstrapAccountCookieSession };
}
