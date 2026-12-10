// Generated from client-entry/clientAccountIdentity.ts. Run npm run build:typed-clients.
// ACCOUNT IDENTITY: optional Poorup accounts and achievement records.
// The checked profile controller handles display; account/guest unlocks
// and socket-backed identity stay here.
import { createAccountSessionCoordinator } from "./typed-client/desktop/accountSession.js";
import { createAccountDialog } from "./typed-client/desktop/accountDialog.js";
import { esc } from "./clientDom.js";
import { ACHIEVEMENTS } from "./clientAchievements.js";
import { renderAchievements } from "./clientProfileAchievements.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { state, saveAccountSession, saveUnlockedAchievements, activeAppearance, buildPlayers } from "./clientState.js";
import { clearLocalPlayerData, loadGuestAlias } from "./clientSanitize.js";
import { DEFAULT_THEME_ID } from "./clientThemeData.js";
import { openSurface, closeSurface, focusSurface, setSurfaceReturnFocus, MODAL_EXIT_MS } from "./clientSurfaces.js";
import { adoptAccountAppearance } from "./clientAccountAppearance.js";
import { renderAccountPanel, applyProfileToHomeUI, renderProfileEditor, renderProfileLibrary } from "./clientProfileRender.js";
import { closeButtonHTML } from "./clientCloseButton.js";
import { announceSystemLine } from "./clientAnnouncer.js";
function noop() { }
let host = { emitServer: noop, say: noop, notice: noop, announceActionStatus: noop, syncAudioButtons: noop, syncHomeMusic: noop, reconcileSignedOutState: noop };
let accountAuthGeneration = 0;
let socialStateGeneration = -1;
const ACCOUNT_ACK_TIMEOUT_MS = 8_000;
export function configureAccountIdentity(hooks) {
    host = { ...host, ...hooks };
}
export function getAccountAuthGeneration() {
    return accountAuthGeneration;
}
export function isAccountAuthGenerationCurrent(generation) {
    return generation === accountAuthGeneration;
}
export function guardAccountAuthCallback(callback, generation = accountAuthGeneration) {
    return (...args) => {
        if (!isAccountAuthGenerationCurrent(generation))
            return undefined;
        return callback(...args);
    };
}
export function beginAccountAuthTransition() {
    accountAuthGeneration += 1;
    return accountAuthGeneration;
}
export function markAccountSocialStateFresh(generation) {
    if (isAccountAuthGenerationCurrent(generation) && state.account?.account?.id) {
        socialStateGeneration = generation;
    }
}
export function canApplyAccountSocialUpdate() {
    return Boolean(state.account?.account?.id) && socialStateGeneration === accountAuthGeneration;
}
export function resetAccountScopedClientState() {
    beginAccountAuthTransition();
    socialStateGeneration = -1;
    state.social = { friends: [], requests: [], outgoing: [], invites: [], notifications: [], recentPlayers: [] };
    state.socialSearchResults = [];
    state.socialSearchQuery = "";
    state.socialSearchLoading = false;
    state.socialSearchError = "";
    state.socialLoading = false;
    state.socialError = "";
    state.socialStale = false;
    state.selectedPlayer = null;
    state.selectedPlayerRelationship = "none";
    state.selectedPlayerView = "profile";
    state.selectedPlayerHistory = null;
    state.selectedPlayerHistoryScope = "all";
    state.rankingSearchQuery = "";
    state.rankingSearchResults = [];
    state.rankingSearchExpanded = false;
    state.rankingSearchLoading = false;
    state.rankingSearchError = "";
    state.leaderboard = {
        ...state.leaderboard,
        rows: [],
        snapshots: {},
        generatedAt: null,
        loading: false,
        error: "",
        stale: false,
        requestId: (state.leaderboard?.requestId || 0) + 1,
    };
    return accountAuthGeneration;
}
function emitAccountRequest(eventName, payload, callback, generation = null, onStaleResponse = null) {
    let settled = false;
    const finish = (response) => {
        if (settled)
            return;
        settled = true;
        clearTimeout(timeout);
        if (generation !== null && !isAccountAuthGenerationCurrent(generation)) {
            onStaleResponse?.(response);
            return;
        }
        callback(response && typeof response === "object" ? response : { success: false, error: "Account request failed." });
    };
    const timeout = setTimeout(() => finish({
        success: false,
        code: "ACK_TIMEOUT",
        error: "Account request timed out. Please try again.",
    }), ACCOUNT_ACK_TIMEOUT_MS);
    try {
        host.emitServer(eventName, payload, finish);
    }
    catch {
        finish({ success: false, error: "Account request failed. Please try again." });
    }
}
// Lazy creation preserves the browser controller's lifetime without reaching
// into the DOM or storage when importing the existing identity helpers.
let accountSession;
function getAccountSessionCoordinator() {
    return accountSession ??= createAccountSessionCoordinator({
        getClientId: () => state.clientId,
        getSession: () => state.account,
        getAccountAuthGeneration,
        isAccountAuthGenerationCurrent,
        // The existing coordinator verifies the owner ID before persisting its
        // server-projected account view. This does not reshape or store its proof.
        saveAccountSession: saveAccountSession,
        updateAccountFromResponse,
        reconnectSocket: () => host.reconnectSocket?.(),
        reconcileSignedOutState: (...args) => host.reconcileSignedOutState(...args),
        notice: (...args) => host.notice(...args),
    });
}
export { ACCOUNT_SESSION_READY_KEY } from "./typed-client/desktop/accountSession.js";
export function bootstrapAccountCookieSession() {
    return getAccountSessionCoordinator().bootstrapAccountCookieSession();
}
export { renderAchievements, openAchievementModal, closeAchievementModal, setAchievementFilter, setAchievementDateFilter, setAchievementRarityFilter, } from "./clientProfileAchievements.js";
export function unlockAchievement(id) {
    if (!ACHIEVEMENTS.some((achievement) => achievement.id === id))
        return false;
    // Signed-in accounts accept unlocks only from the server evaluator. Guest
    // sessions may keep their temporary local collection.
    if (state.account?.account)
        return false;
    if (state.unlockedAchievements.has(id))
        return false;
    state.unlockedAchievements.add(id);
    state.achievementRecords.set(id, new Date().toISOString());
    saveUnlockedAchievements();
    renderAchievements();
    const achievement = ACHIEVEMENTS.find((entry) => entry.id === id);
    if (achievement)
        announceSystemLine(`ACHIEVEMENT UNLOCKED: ${achievement.title}`);
    return true;
}
function applyAccountAchievements(account) {
    (account.achievements || []).forEach((entry) => {
        if (!ACHIEVEMENTS.some((achievement) => achievement.id === entry.id))
            return;
        state.unlockedAchievements.add(entry.id);
        state.achievementRecords.set(entry.id, entry.unlockedAt || null);
    });
}
function accountSessionTokenForResponse(response, accountChanged, previousSession) {
    if (typeof response.sessionToken === "string")
        return response.sessionToken;
    if (accountChanged)
        return "";
    return previousSession?.sessionToken || "";
}
function accountLogoutTokenForResponse(response, accountChanged, token, previousSession) {
    if (typeof response.logoutToken === "string")
        return response.logoutToken;
    if (accountChanged)
        return token;
    if (token && token !== previousSession?.sessionToken)
        return token;
    return previousSession?.logoutToken || token;
}
function queuePreviousAccountLogout(accountChanged, previousSession, token, previousProof) {
    if (!accountChanged || !previousSession || !token)
        return null;
    return getAccountSessionCoordinator().queueAccountLogout(previousProof);
}
function prepareAccountResponse(response) {
    // Retain the exact view from the existing dialog reply or cookie snapshot.
    const account = response.account;
    const previousSession = state.account;
    const previousAccountId = previousSession?.account?.id || null;
    const nextAccountId = account.id || null;
    const accountChanged = previousAccountId !== nextAccountId;
    if (accountChanged)
        resetAccountScopedClientState();
    const token = accountSessionTokenForResponse(response, accountChanged, previousSession);
    const previousProof = previousSession?.logoutToken || previousSession?.sessionToken || "";
    const logoutToken = accountLogoutTokenForResponse(response, accountChanged, token, previousSession);
    const transitionLogout = queuePreviousAccountLogout(accountChanged, previousSession, token, previousProof);
    return { account, previousAccountId, nextAccountId, accountChanged, token, logoutToken, previousProof, transitionLogout };
}
function persistAccountResponse(context) {
    saveAccountSession({ sessionToken: context.token, logoutToken: context.logoutToken, account: context.account });
    if (context.token) {
        getAccountSessionCoordinator().startCookieSessionExchange(context.token, context.nextAccountId, getAccountAuthGeneration(), context.transitionLogout, context.previousAccountId, context.previousProof);
    }
}
function applyAccountResponse(context) {
    state.alias = context.account.displayName;
    adoptAccountAppearance(context.account);
    state.unlockedAchievements = new Set();
    state.achievementRecords = new Map();
    applyAccountAchievements(context.account);
    saveUnlockedAchievements();
    renderAccountPanel();
    renderAchievements();
    applyProfileToHomeUI();
    if (context.accountChanged) {
        host.renderSocialSurfaces?.();
        host.closePlayerSurface?.();
    }
}
export function updateAccountFromResponse(response) {
    if (!response?.account)
        return;
    const context = prepareAccountResponse(response);
    persistAccountResponse(context);
    applyAccountResponse(context);
}
// Keep the public functions available to the original client entry and
// bindings; all account-dialog state lives in its checked controller.
let accountDialog;
function getAccountDialog() {
    return accountDialog ??= createAccountDialog({
        getAccount: () => state.account?.account || null,
        hasClientRenderer,
        renderClientSlot,
        openSurface,
        closeSurface,
        focusSurface,
        setSurfaceReturnFocus,
        modalExitMs: MODAL_EXIT_MS,
        emitAccountRequest,
        beginAccountAuthTransition,
        getAccountAuthGeneration,
        updateAccountFromResponse,
        notice: (...args) => host.notice(...args),
        announceActionStatus: (...args) => host.announceActionStatus(...args),
        esc,
        closeButtonHTML,
    });
}
export function openAccountModal(mode = "register", trigger = null) {
    getAccountDialog().openAccountModal(mode, trigger);
}
export function closeAccountModal() {
    getAccountDialog().closeAccountModal();
}
export function logoutAccount() {
    const token = state.account?.logoutToken || state.account?.sessionToken || "";
    const logoutGeneration = resetAccountScopedClientState();
    if (token)
        host.emitServer("account-logout", { sessionToken: token }, noop);
    const serverLogout = getAccountSessionCoordinator().queueAccountLogout(token);
    clearLocalPlayerData();
    saveAccountSession(null);
    state.profiles = [];
    state.appearance = 0;
    state.themeId = DEFAULT_THEME_ID;
    state.sound = false;
    state.music = false;
    state.unlockedAchievements = new Set();
    state.achievementRecords = new Map();
    state.profileDraft = null;
    state.editingProfileId = null;
    state.tableAppearanceOverride = null;
    state.alias = loadGuestAlias();
    state.players = buildPlayers(activeAppearance(), state.alias);
    renderAccountPanel();
    applyProfileToHomeUI();
    renderProfileLibrary();
    renderProfileEditor();
    host.renderSocialSurfaces?.();
    host.closePlayerSurface?.();
    host.syncAudioButtons();
    host.syncHomeMusic();
    return serverLogout.then((confirmed) => {
        if (!confirmed)
            host.notice("ACCOUNT", "Sign out could not be confirmed. Reconnect and try again.", "error");
        else if (isAccountAuthGenerationCurrent(logoutGeneration))
            host.notice("ACCOUNT", "Signed out. Guest mode is active.");
        return confirmed;
    });
}
