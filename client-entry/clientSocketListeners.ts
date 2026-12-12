// Stable browser entry and account/cross-tab adapter. Gameplay packet binding
// and its table projections come from the strict TypeScript runtime.
import { state, saveAccountSession, activeAppearance, buildPlayers } from "./clientState.js";
import { $ } from "../public/clientDom.js";
import { roomIngress } from "../public/clientRoomProjection.js";
import { afterPieceMovement, applyServerState, markContractOfferAnnounced } from "../public/clientStateSync.js";
import { TILES, TILE_COUNT } from "../public/clientBoardData.js";
import { serverTileFor } from "../client-ts/clientDeedRules.js";
import { renderRightRail } from "../client-ts/clientRailRender.js";
import {
  ACCOUNT_SESSION_READY_KEY,
  bootstrapAccountCookieSession,
  canApplyAccountSocialUpdate,
  getAccountAuthGeneration,
  isAccountAuthGenerationCurrent,
  resetAccountScopedClientState,
  renderAchievements,
  updateAccountFromResponse,
} from "./clientAccountIdentity.js";
import { applyProfileToHomeUI, renderAccountPanel, renderProfileLibrary } from "../public/clientProfileRender.js";
import {
  announceSocialNotification,
  renderPlayerSurface,
  renderSocialSurface,
} from "../public/clientSocialSurfaces.js";
import { applyRoomsUpdated } from "../public/clientRoomsUi.js";
import { onSponsorshipUpdate } from "../client-ts/clientSponsorshipUi.js";
import { ACCOUNT_SESSION_KEY, clearLocalPlayerData, loadAccountSession, loadGuestAlias } from "./clientSanitize.js";
import { DEFAULT_THEME_ID } from "../public/clientThemeData.js";
import { reconcileAccountLifecycleEvent } from "../client-ts/clientAccountRights.js";
import { isTradeOfferDismissed } from "../public/clientTradeOfferDismissal.js";
import { createTableSocketEffects } from "../client-v2/src/gameplay/socketEffects.js";
import { createGameplaySocketBinder } from "../client-v2/src/gameplay/socketComposition.js";

import type { createGameplayStateSync, GameplayHost } from "../client-v2/src/gameplay/stateSync.js";
import type { ClientState } from "./clientState.js";

export { normalizeTradeOffer } from "../client-v2/src/gameplay/socketComposition.js";

type SnapshotInputs = Parameters<ReturnType<typeof createGameplayStateSync>["applyServerState"]>;
type Snapshot = NonNullable<SnapshotInputs[0]>;
type CoreProjection = NonNullable<SnapshotInputs[2]>;
type SyncHost = GameplayHost | Record<string, never>;
type Binder = typeof createGameplaySocketBinder<Snapshot, CoreProjection, SyncHost>;
type GameplaySocket = Parameters<ReturnType<Binder>>[0];
type BrowserSocket = typeof import("./clientSocketAdapter.js").socket;
type BinderPorts = Parameters<Binder>[1];
type GameplayListenerHost = ReturnType<BinderPorts["host"]>;
type EffectsHost = ReturnType<Parameters<typeof createTableSocketEffects>[0]["host"]>;
type ExistingModals = typeof import("../client-ts/clientGameModalsUi.js");
type ListenerHost = Omit<GameplayListenerHost, "openOfferModal" | "notice"> & Omit<EffectsHost, "openChoiceModal" | "openCardReveal"> & {
  openOfferModal: ExistingModals["openOfferModal"];
  openChoiceModal: ExistingModals["presentPurchaseChoice"];
  openCardReveal: ExistingModals["openCardReveal"];
  notice(title: string, text: string, severity?: "warning"): void;
  syncAudioButtons(): void;
  syncHomeMusic(): void;
  renderSocialSurfaces?(): void;
  closePlayerSurface?(): void;
  reconnectSocket(): void;
};
type AccountView = NonNullable<ClientState["account"]>["account"];
type SocialSnapshot = ClientState["social"];
type Notification = SocialSnapshot["notifications"][number] & {
  readonly id?: string;
  readonly title?: string;
  readonly kind?: string;
  readonly achievementId?: string;
  readonly createdAt?: string;
};
interface AccountSyncPacket { readonly account?: AccountView | null }
interface AccountStamp { readonly accountId: string | null; readonly generation: number }
interface StorageChange { readonly key: string | null; readonly newValue: string | null }
interface PendingAccountSync { readonly account: AccountView; readonly generation: number }
interface AccountSyncTarget {
  readonly account: AccountView;
  readonly accountId: string;
  readonly session: NonNullable<ClientState["account"]>;
}

let host: ListenerHost = {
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
let pendingAccountSync: PendingAccountSync | null = null;
let cookieSessionReady: AccountStamp | null = null;
let pendingCrossTabAccountId: string | null = null;

// The mounted presenters own the original display defaults. This boundary
// keeps their callback and packet references instead of copying the views.
const listenerHost = () => host as ListenerHost & EffectsHost & GameplayListenerHost;

const tableEffects = createTableSocketEffects({
  state,
  document: () => typeof document === "undefined" ? undefined : document,
  host: listenerHost,
  tiles: () => TILES,
  tileCount: () => TILE_COUNT,
  serverTileFor,
  afterPieceMovement,
});

function noop(): void {}

function clearLocalPlayerDataPreservingAccountSession() {
  const storage = globalThis.localStorage;
  if (!storage || typeof storage.length !== "number") return clearLocalPlayerData();
  const keys: string[] = [];
  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (typeof key === "string" && key !== ACCOUNT_SESSION_KEY) keys.push(key);
    }
  } catch { return clearLocalPlayerData(); }
  return clearLocalPlayerData({
    get length() { return keys.length; },
    key(index: number) { return keys[index] || null; },
    removeItem(key: string) { storage.removeItem(key); },
  });
}

export function reconcileSignedOutState(message = "This account session ended in another tab.", { persistSession = true, notify = true } = {}): void {
  resetAccountScopedClientState();
  pendingAccountSync = null;
  cookieSessionReady = null;
  const clearPrivateStorage = persistSession ? clearLocalPlayerData : clearLocalPlayerDataPreservingAccountSession;
  clearPrivateStorage();
  if (persistSession) saveAccountSession(null);
  else state.account = null;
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
  if (notify) host.notice("ACCOUNT", message);
}

function applyLifecycleStorage(newValue: string): void {
  try {
    reconcileAccountLifecycleEvent(JSON.parse(newValue), state);
    renderAccountPanel();
    host.renderAll();
  } catch { /* malformed cross-tab lifecycle data is ignored */ }
}

function applySessionReadyStorage(newValue: string): void {
  try {
    const ready: { readonly accountId?: unknown } | null = JSON.parse(newValue);
    const account = loadAccountSession()?.account;
    if (!account || account.id !== ready?.accountId) return;
    if (state.account?.account?.id && state.account.account.id !== account.id) {
      pendingCrossTabAccountId = account.id;
      reconcileSignedOutState("Account changed in another tab.", { persistSession: false });
    }
    if (pendingCrossTabAccountId && pendingCrossTabAccountId !== account.id) return;
    pendingCrossTabAccountId = null;
    pendingAccountSync = null;
    cookieSessionReady = null;
    updateAccountFromResponse({ account, sessionToken: "", logoutToken: "" });
    host.reconnectSocket();
  } catch { /* malformed cross-tab session readiness is ignored */ }
}

function reconcileStoredAccountChange(): void {
  const nextAccount = loadAccountSession()?.account;
  const currentAccountId = state.account?.account?.id || null;
  if (!nextAccount?.id || !currentAccountId || nextAccount.id === currentAccountId) return;
  pendingCrossTabAccountId = nextAccount.id;
  reconcileSignedOutState("Account changed in another tab.", { persistSession: false });
}

function applyAccountSessionStorage(newValue: string | null): void {
  if (newValue !== null) return reconcileStoredAccountChange();
  pendingCrossTabAccountId = null;
  if (state.account?.account?.id) reconcileSignedOutState();
}

const STORAGE_CHANGE_HANDLERS: ReadonlyMap<string, (newValue: string | null) => void> = new Map([
  ["poorup.account.lifecycle.v1", newValue => {
    if (newValue) applyLifecycleStorage(newValue);
  }],
  [ACCOUNT_SESSION_READY_KEY, newValue => {
    if (newValue) applySessionReadyStorage(newValue);
  }],
  [ACCOUNT_SESSION_KEY, applyAccountSessionStorage],
]);

export function onStorage(event?: StorageChange | null): void {
  if (!event?.key) return;
  STORAGE_CHANGE_HANDLERS.get(event.key)?.(event.newValue);
}

interface SessionInvalidation {
  readonly code?: unknown;
  readonly errorCode?: unknown;
  readonly reason?: unknown;
  readonly error?: unknown;
}
export function isExplicitSessionInvalidation(response?: SessionInvalidation | null): boolean {
  const code = String(response?.code || response?.errorCode || response?.reason || "").toLowerCase();
  const message = String(response?.error || "").toLowerCase();
  return /expired|invalid|revoked|sign in again|not found/.test(`${code} ${message}`);
}

function onConnectedAccount(): void {
  if (!state.account) return;
  const generation = getAccountAuthGeneration();
  const accountId = state.account.account?.id || null;
  Promise.resolve(bootstrapAccountCookieSession()).then((ready: unknown) => {
    if (!isCurrentCookieSession(ready, generation, accountId)) return;
    cookieSessionReady = { accountId, generation };
    applyPendingAccountSync(generation, accountId);
  }).catch(() => {});
}

function isCurrentCookieSession(ready: unknown, generation: number, accountId: string | null): boolean {
  if (!ready) return false;
  if (!isAccountAuthGenerationCurrent(generation)) return false;
  return state.account?.account?.id === accountId;
}

function applyPendingAccountSync(generation: number, accountId: string | null): void {
  if (!pendingAccountSync) return;
  const buffered = pendingAccountSync;
  pendingAccountSync = null;
  if (buffered.generation !== generation) return;
  if (buffered.account?.id !== accountId) return;
  updateAccountFromResponse({ account: buffered.account, sessionToken: state.account?.sessionToken || "", logoutToken: state.account?.logoutToken || "" });
}

function onSocialNotification(notification: Notification): void {
  const list = state.social.notifications || [];
  state.social.notifications = [notification, ...list.filter(item => item.id !== notification.id)].slice(0, 50);
  if (notification?.kind === "achievement-unlocked") return;
  announceSocialNotification(notification);
  renderSocialSurface("#social-page-content");
  renderSocialSurface("#social-card");
}

function onMythicalAchievement(notification: Notification, { includePrivate = true } = {}): void {
  announceSocialNotification(notification);
  if (!includePrivate) return;
  state.social.notifications = [notification, ...(state.social.notifications || [])].slice(0, 50);
  renderSocialSurface("#social-page-content");
}

function syncSelectedPlayerRelationship(): void {
  const accountId = state.selectedPlayer?.accountId;
  if (!accountId) return;
  const social: Partial<SocialSnapshot> = state.social || {};
  if ((social.friends || []).some((friend) => friend.id === accountId)) {
    state.selectedPlayerRelationship = "accepted";
  } else if ((social.outgoing || []).some((request) => (request.to as { readonly id?: unknown } | null | undefined)?.id === accountId)) {
    state.selectedPlayerRelationship = "requested";
  } else {
    state.selectedPlayerRelationship = "none";
  }
  if (!$("#player-modal")?.classList.contains("is-hidden")) renderPlayerSurface();
}

function mergeAchievementIntoAccount(notification: Notification | null | undefined): void {
  if (!state.account?.account) return;
  if (!notification?.achievementId) return;
  const account = state.account.account;
  const existing = Array.isArray(account.achievements) ? account.achievements : [];
  if (existing.some((entry) => entry.id === notification.achievementId)) return;
  account.achievements = [{ id: notification.achievementId, unlockedAt: notification.createdAt || new Date().toISOString() }, ...existing].slice(0, 100);
  saveAccountSession(state.account);
}

function announceAchievementUnlocked(notification: Notification | null | undefined): void {
  if (!notification) return;
  announceSocialNotification({ ...notification, title: notification.title || "ACHIEVEMENT UNLOCKED" });
  renderAchievements();
  renderAccountPanel();
}

function onAchievementUnlocked(raw: unknown): void {
  const notification = raw as Notification | null | undefined;
  mergeAchievementIntoAccount(notification);
  announceAchievementUnlocked(notification);
}

function resolveAccountSyncTarget(account: AccountView | null | undefined, session: ClientState["account"]): AccountSyncTarget | null {
  const accountId = session?.account?.id;
  if (!account || !accountId || account.id !== accountId) return null;
  return { account, accountId, session: session as NonNullable<ClientState["account"]> };
}

function hasAccountSyncSession(target: AccountSyncTarget, generation: number): boolean {
  const hasActiveBearer = Boolean(target.session.sessionToken);
  const hasVerifiedCookieSession = cookieSessionReady?.accountId === target.accountId && cookieSessionReady.generation === generation;
  return hasActiveBearer || hasVerifiedCookieSession;
}

function onAccountSync(snapshot: unknown = {}): void {
  const { account } = snapshot as AccountSyncPacket;
  const target = resolveAccountSyncTarget(account, state.account);
  if (!target) return;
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
function onAccountLifecycle(event: unknown): void {
  if (!(event as { readonly state?: unknown } | null | undefined)?.state) return;
  reconcileAccountLifecycleEvent(event, state);
  renderAccountPanel();
  host.renderAll();
}

function onSocialUpdate(social: unknown): void {
  if (!canApplyAccountSocialUpdate()) return;
  state.social = (social as SocialSnapshot | null | undefined) || state.social;
  syncSelectedPlayerRelationship();
  renderSocialSurface("#social-page-content");
  renderSocialSurface("#social-card");
}

const bindGameplaySocket = createGameplaySocketBinder<Snapshot, CoreProjection, SyncHost>(state, {
  host: listenerHost,
  effects: tableEffects,
  bindBoard: (socket, consumers) => roomIngress.bindBoard(socket, consumers),
  // The legacy snapshot facade's JS default obscures its checked core type.
  applyServerState: applyServerState as typeof applyServerState & BinderPorts["applyServerState"],
  applyRoomsUpdated,
  onConnectedAccount, onSocialUpdate,
  onSocialNotification: notification => {
    if (canApplyAccountSocialUpdate()) onSocialNotification(notification as Notification);
  },
  onMythicalAchievement: notification => onMythicalAchievement(notification as Notification, { includePrivate: canApplyAccountSocialUpdate() }),
  onAchievementUnlocked, onAccountSync, onAccountLifecycle,
  onSponsorshipUpdate, isTradeOfferDismissed, markContractOfferAnnounced,
  announceSocialNotification, renderRightRail,
  document: () => typeof document === "undefined" ? undefined : document,
  publishBotProviderStatus: status => document.dispatchEvent(new CustomEvent("poorup-bot-provider-status", { detail: status })),
});

export function configureSocketListeners(socket: BrowserSocket | undefined, hooks: Partial<ListenerHost>): void {
  host = { ...host, ...hooks };
  if (!storageListenerInstalled && typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("storage", onStorage);
    storageListenerInstalled = true;
  }
  // The Socket.IO script is untyped at runtime. The application events use
  // the existing binder on that same socket; no transport or packet is copied.
  if (socket) bindGameplaySocket(socket as GameplaySocket);
}
