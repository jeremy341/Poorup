// Generated from client-entry/clientSocketListeners.ts. Run npm run build:typed-clients.
// Stable browser entry and account/cross-tab adapter. Gameplay packet binding
// and its table projections come from the strict TypeScript runtime.
import { state, saveAccountSession, activeAppearance, buildPlayers } from "./clientState.js";
import { $ } from "./clientDom.js";
import { roomIngress } from "./clientRoomProjection.js";
import { afterPieceMovement, applyServerState, markContractOfferAnnounced } from "./clientStateSync.js";
import { TILES, TILE_COUNT } from "./clientBoardData.js";
import { serverTileFor } from "./clientDeedRules.js";
import { renderRightRail } from "./clientRailRender.js";
import { ACCOUNT_SESSION_READY_KEY, bootstrapAccountCookieSession, canApplyAccountSocialUpdate, getAccountAuthGeneration, isAccountAuthGenerationCurrent, resetAccountScopedClientState, renderAchievements, updateAccountFromResponse, } from "./clientAccountIdentity.js";
import { applyProfileToHomeUI, renderAccountPanel, renderProfileLibrary } from "./clientProfileRender.js";
import { announceSocialNotification, renderPlayerSurface, renderSocialSurface, } from "./clientSocialSurfaces.js";
import { applyRoomsUpdated } from "./clientRoomsUi.js";
import { onSponsorshipUpdate } from "./clientSponsorshipUi.js";
import { ACCOUNT_SESSION_KEY, clearLocalPlayerData, loadAccountSession, loadGuestAlias } from "./clientSanitize.js";
import { DEFAULT_THEME_ID } from "./clientThemeData.js";
import { reconcileAccountLifecycleEvent } from "./clientAccountRights.js";
import { isTradeOfferDismissed } from "./clientTradeOfferDismissal.js";
import { createTableSocketEffects } from "./typed-client/gameplay/socketEffects.js";
import { createGameplaySocketBinder } from "./typed-client/gameplay/socketComposition.js";
export { normalizeTradeOffer } from "./typed-client/gameplay/socketComposition.js";
let host = {
    setConnectionStatus: noop,
    emitServer: noop,
    handleRestoreSessionResponse: noop,
    reconcileParlorEntrySnapshot: noop,
    say: noop,
    notice: noop,
    renderChat: noop,
    renderAll: noop,
    addActivityNotice: noop,
    openChoiceModal: noop,
    openCardReveal: noop,
    openOfferModal: noop,
    openDealDetails: noop,
    renderDealDetailsIfOpen: noop,
    applyMaintenanceState: noop,
    syncAudioButtons: noop,
    syncHomeMusic: noop,
    closePlayerSurface: noop,
    reconnectSocket: noop,
    serverSyncHost: {},
};
let storageListenerInstalled = false;
let pendingAccountSync = null;
let cookieSessionReady = null;
let pendingCrossTabAccountId = null;
// The mounted presenters own the original display defaults. This boundary
// keeps their callback and packet references instead of copying the views.
const listenerHost = () => host;
const tableEffects = createTableSocketEffects({
    state,
    document: () => typeof document === "undefined" ? undefined : document,
    host: listenerHost,
    tiles: () => TILES,
    tileCount: () => TILE_COUNT,
    serverTileFor,
    afterPieceMovement,
});
function noop() { }
function clearLocalPlayerDataPreservingAccountSession() {
    const storage = globalThis.localStorage;
    if (!storage || typeof storage.length !== "number")
        return clearLocalPlayerData();
    const keys = [];
    try {
        for (let index = 0; index < storage.length; index += 1) {
            const key = storage.key(index);
            if (typeof key === "string" && key !== ACCOUNT_SESSION_KEY)
                keys.push(key);
        }
    }
    catch {
        return clearLocalPlayerData();
    }
    return clearLocalPlayerData({
        get length() { return keys.length; },
        key(index) { return keys[index] || null; },
        removeItem(key) { storage.removeItem(key); },
    });
}
export function reconcileSignedOutState(message = "This account session ended in another tab.", { persistSession = true, notify = true } = {}) {
    resetAccountScopedClientState();
    pendingAccountSync = null;
    cookieSessionReady = null;
    const clearPrivateStorage = persistSession ? clearLocalPlayerData : clearLocalPlayerDataPreservingAccountSession;
    clearPrivateStorage();
    if (persistSession)
        saveAccountSession(null);
    else
        state.account = null;
    state.account = null;
    state.profiles = [];
    state.appearance = 0;
    state.themeId = DEFAULT_THEME_ID;
    state.tableAppearanceOverride = null;
    state.profileDraft = null;
    state.editingProfileId = null;
    state.alias = loadGuestAlias();
    state.players = buildPlayers(activeAppearance(), state.alias);
    state.sound = false;
    state.music = false;
    state.unlockedAchievements = new Set();
    state.achievementRecords = new Map();
    renderAccountPanel();
    applyProfileToHomeUI();
    renderProfileLibrary();
    host.syncAudioButtons();
    host.syncHomeMusic();
    host.renderAll();
    host.renderSocialSurfaces?.();
    host.closePlayerSurface?.();
    // A live-room render can persist a guest save. Account-owned local data
    // must stay cleared after the render hook completes.
    clearPrivateStorage();
    if (notify)
        host.notice("ACCOUNT", message);
}
function applyLifecycleStorage(newValue) {
    try {
        reconcileAccountLifecycleEvent(JSON.parse(newValue), state);
        renderAccountPanel();
        host.renderAll();
    }
    catch { /* malformed cross-tab lifecycle data is ignored */ }
}
function applySessionReadyStorage(newValue) {
    try {
        const ready = JSON.parse(newValue);
        const account = loadAccountSession()?.account;
        if (!account || account.id !== ready?.accountId)
            return;
        if (state.account?.account?.id && state.account.account.id !== account.id) {
            pendingCrossTabAccountId = account.id;
            reconcileSignedOutState("Account changed in another tab.", { persistSession: false });
        }
        if (pendingCrossTabAccountId && pendingCrossTabAccountId !== account.id)
            return;
        pendingCrossTabAccountId = null;
        pendingAccountSync = null;
        cookieSessionReady = null;
        updateAccountFromResponse({ account, sessionToken: "", logoutToken: "" });
        host.reconnectSocket();
    }
    catch { /* malformed cross-tab session readiness is ignored */ }
}
function reconcileStoredAccountChange() {
    const nextAccount = loadAccountSession()?.account;
    const currentAccountId = state.account?.account?.id || null;
    if (!nextAccount?.id || !currentAccountId || nextAccount.id === currentAccountId)
        return;
    pendingCrossTabAccountId = nextAccount.id;
    reconcileSignedOutState("Account changed in another tab.", { persistSession: false });
}
function applyAccountSessionStorage(newValue) {
    if (newValue !== null)
        return reconcileStoredAccountChange();
    pendingCrossTabAccountId = null;
    if (state.account?.account?.id)
        reconcileSignedOutState();
}
const STORAGE_CHANGE_HANDLERS = new Map([
    ["poorup.account.lifecycle.v1", newValue => {
            if (newValue)
                applyLifecycleStorage(newValue);
        }],
    [ACCOUNT_SESSION_READY_KEY, newValue => {
            if (newValue)
                applySessionReadyStorage(newValue);
        }],
    [ACCOUNT_SESSION_KEY, applyAccountSessionStorage],
]);
export function onStorage(event) {
    if (!event?.key)
        return;
    STORAGE_CHANGE_HANDLERS.get(event.key)?.(event.newValue);
}
export function isExplicitSessionInvalidation(response) {
    const code = String(response?.code || response?.errorCode || response?.reason || "").toLowerCase();
    const message = String(response?.error || "").toLowerCase();
    return /expired|invalid|revoked|sign in again|not found/.test(`${code} ${message}`);
}
function onConnectedAccount() {
    if (!state.account)
        return;
    const generation = getAccountAuthGeneration();
    const accountId = state.account.account?.id || null;
    Promise.resolve(bootstrapAccountCookieSession()).then((ready) => {
        if (!isCurrentCookieSession(ready, generation, accountId))
            return;
        cookieSessionReady = { accountId, generation };
        applyPendingAccountSync(generation, accountId);
    }).catch(() => { });
}
function isCurrentCookieSession(ready, generation, accountId) {
    if (!ready)
        return false;
    if (!isAccountAuthGenerationCurrent(generation))
        return false;
    return state.account?.account?.id === accountId;
}
function applyPendingAccountSync(generation, accountId) {
    if (!pendingAccountSync)
        return;
    const buffered = pendingAccountSync;
    pendingAccountSync = null;
    if (buffered.generation !== generation)
        return;
    if (buffered.account?.id !== accountId)
        return;
    updateAccountFromResponse({ account: buffered.account, sessionToken: state.account?.sessionToken || "", logoutToken: state.account?.logoutToken || "" });
}
function onSocialNotification(notification) {
    const list = state.social.notifications || [];
    state.social.notifications = [notification, ...list.filter(item => item.id !== notification.id)].slice(0, 50);
    if (notification?.kind === "achievement-unlocked")
        return;
    announceSocialNotification(notification);
    renderSocialSurface("#social-page-content");
    renderSocialSurface("#social-card");
}
function onMythicalAchievement(notification, { includePrivate = true } = {}) {
    announceSocialNotification(notification);
    if (!includePrivate)
        return;
    state.social.notifications = [notification, ...(state.social.notifications || [])].slice(0, 50);
    renderSocialSurface("#social-page-content");
}
function syncSelectedPlayerRelationship() {
    const accountId = state.selectedPlayer?.accountId;
    if (!accountId)
        return;
    const social = state.social || {};
    if ((social.friends || []).some((friend) => friend.id === accountId)) {
        state.selectedPlayerRelationship = "accepted";
    }
    else if ((social.outgoing || []).some((request) => request.to?.id === accountId)) {
        state.selectedPlayerRelationship = "requested";
    }
    else {
        state.selectedPlayerRelationship = "none";
    }
    if (!$("#player-modal")?.classList.contains("is-hidden"))
        renderPlayerSurface();
}
function mergeAchievementIntoAccount(notification) {
    if (!state.account?.account)
        return;
    if (!notification?.achievementId)
        return;
    const account = state.account.account;
    const existing = Array.isArray(account.achievements) ? account.achievements : [];
    if (existing.some((entry) => entry.id === notification.achievementId))
        return;
    account.achievements = [{ id: notification.achievementId, unlockedAt: notification.createdAt || new Date().toISOString() }, ...existing].slice(0, 100);
    saveAccountSession(state.account);
}
function announceAchievementUnlocked(notification) {
    if (!notification)
        return;
    announceSocialNotification({ ...notification, title: notification.title || "ACHIEVEMENT UNLOCKED" });
    renderAchievements();
    renderAccountPanel();
}
function onAchievementUnlocked(raw) {
    const notification = raw;
    mergeAchievementIntoAccount(notification);
    announceAchievementUnlocked(notification);
}
function resolveAccountSyncTarget(account, session) {
    const accountId = session?.account?.id;
    if (!account || !accountId || account.id !== accountId)
        return null;
    return { account, accountId, session: session };
}
function hasAccountSyncSession(target, generation) {
    const hasActiveBearer = Boolean(target.session.sessionToken);
    const hasVerifiedCookieSession = cookieSessionReady?.accountId === target.accountId && cookieSessionReady.generation === generation;
    return hasActiveBearer || hasVerifiedCookieSession;
}
function onAccountSync(snapshot = {}) {
    const { account } = snapshot;
    const target = resolveAccountSyncTarget(account, state.account);
    if (!target)
        return;
    const generation = getAccountAuthGeneration();
    if (!hasAccountSyncSession(target, generation)) {
        pendingAccountSync = { account: target.account, generation };
        return;
    }
    pendingAccountSync = null;
    updateAccountFromResponse({
        account: target.account,
        sessionToken: target.session.sessionToken || "",
        logoutToken: target.session.logoutToken || "",
    });
}
function onAccountLifecycle(event) {
    if (!event?.state)
        return;
    reconcileAccountLifecycleEvent(event, state);
    renderAccountPanel();
    host.renderAll();
}
function onSocialUpdate(social) {
    if (!canApplyAccountSocialUpdate())
        return;
    state.social = social || state.social;
    syncSelectedPlayerRelationship();
    renderSocialSurface("#social-page-content");
    renderSocialSurface("#social-card");
}
const bindGameplaySocket = createGameplaySocketBinder(state, {
    host: listenerHost,
    effects: tableEffects,
    bindBoard: (socket, consumers) => roomIngress.bindBoard(socket, consumers),
    // The legacy snapshot facade's JS default obscures its checked core type.
    applyServerState: applyServerState,
    applyRoomsUpdated,
    onConnectedAccount, onSocialUpdate,
    onSocialNotification: notification => {
        if (canApplyAccountSocialUpdate())
            onSocialNotification(notification);
    },
    onMythicalAchievement: notification => onMythicalAchievement(notification, { includePrivate: canApplyAccountSocialUpdate() }),
    onAchievementUnlocked, onAccountSync, onAccountLifecycle,
    onSponsorshipUpdate, isTradeOfferDismissed, markContractOfferAnnounced,
    announceSocialNotification, renderRightRail,
    document: () => typeof document === "undefined" ? undefined : document,
    publishBotProviderStatus: status => document.dispatchEvent(new CustomEvent("poorup-bot-provider-status", { detail: status })),
});
export function configureSocketListeners(socket, hooks) {
    host = { ...host, ...hooks };
    if (!storageListenerInstalled && typeof window !== "undefined" && typeof window.addEventListener === "function") {
        window.addEventListener("storage", onStorage);
        storageListenerInstalled = true;
    }
    // The Socket.IO script is untyped at runtime. The application events use
    // the existing binder on that same socket; no transport or packet is copied.
    if (socket)
        bindGameplaySocket(socket);
}
