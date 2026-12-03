// KEYBOARD: the single window "keydown" controller. Night-shift chords, the surface focus trap,
// the ordered modal Escape gate chain and KEY_ACTIONS shortcuts. Game-bound handlers come from
// the entry module. Surface and drawer helpers are imported directly.
import { state as roomState } from "./clientState.js";
import { PARLOR_PATROL_ENABLED } from "./clientParlorPatrolFlag.js";
import { shortcutsEnabled } from "./clientShortcutPrefs.js";
import {
  syncSurfaceA11y,
  surfaceFocusable,
  visibleSurfaces,
  closeSurface,
  closeConfirmModal,
} from "./clientSurfaces.js";
import {
  isLogDrawerOpen,
  closeLogDrawer,
  toggleLogDrawerFromKey,
} from "./clientLogDrawer.js";
import { dismissBankruptcyModal } from "./clientGameModalsUi.js";

import type { KeyboardHooks, KeyboardState } from "./clientSurfaceTypes.js";

type EscapeAction = (event: KeyboardEvent) => void;
interface EscapeGate {
  readonly visible: () => boolean;
  readonly escape: EscapeAction;
}

const state = roomState as unknown as KeyboardState;
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);

function eventElement(target: EventTarget | null) {
  // Native keyboard targets are generally elements; consumers only read
  // optional DOM properties to also accommodate body/window focus.
  return target as Partial<HTMLElement> | null;
}

let host: KeyboardHooks;

function modalOpen(selector: string) {
  const node = $(selector);
  return Boolean(node && !node.classList.contains("is-hidden"));
}

function typingTag(raw: EventTarget | null) {
  const target = eventElement(raw);
  const tag = target?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") return true;
  if (target?.isContentEditable) return true;
  return Boolean(target?.closest?.("button, [role=button], [role=tab], [role=menuitem], [contenteditable=true]"));
}

function editableTarget(target: EventTarget | null) {
  if (typingTag(target)) return true;
  return Boolean(eventElement(target)?.isContentEditable);
}

function pressedKey(event: KeyboardEvent) {
  return String(event.key || "").toLowerCase();
}

function modifierMask(event: KeyboardEvent) {
  const ctrl = event.ctrlKey ? "c" : "";
  const meta = event.metaKey ? "m" : "";
  const alt = event.altKey ? "a" : "";
  const shift = event.shiftKey ? "s" : "";
  return `${ctrl}${meta}${alt}${shift}`;
}

function keyChord(event: KeyboardEvent, key: string, mods: string) {
  if (pressedKey(event) !== key) return false;
  return modifierMask(event) === mods;
}

function preventEscape(event: KeyboardEvent) {
  event.preventDefault();
}

function handleShiftNightShift(event: KeyboardEvent, homeVisible: boolean) {
  if (!PARLOR_PATROL_ENABLED) return false;
  if (state.phase !== "home" || !homeVisible || visibleSurfaces().length) return false;
  if (!keyChord(event, "p", "s")) return false;
  if (isLogDrawerOpen() || host.isPanelMenuOpen?.() || host.isNightShiftActive()) return false;
  if (editableTarget(event.target)) return false;
  event.preventDefault();
  host.startNightShift();
  return true;
}

function cyclicIndex(index: number, length: number, shift: boolean) {
  if (!shift) return index === length - 1 ? 0 : index + 1;
  return index <= 0 ? length - 1 : index - 1;
}

function handleSurfaceTab(event: KeyboardEvent, activeSurface: HTMLElement) {
  const focusables = surfaceFocusable(activeSurface);
  if (!focusables.length) {
    event.preventDefault();
    return;
  }
  const index = focusables.findIndex(node => node === document.activeElement);
  const next = focusables[cyclicIndex(index, focusables.length, event.shiftKey)];
  event.preventDefault();
  next?.focus({ preventScroll: true });
}

// ROVING TAB STOP: a tablist is one Tab stop. The selected tab (else the first) carries tabindex 0
// and its siblings -1; arrow keys reach the rest. Tablists are rendered by many modules and re-render
// often, so one observer re-syncs any list whose tabs or selection changed.
function syncTablistStops(list: Element) {
  const tabs = [...list.querySelectorAll('[role="tab"]:not([disabled])')];
  if (!tabs.length) return;
  const stop = tabs.find((tab) => tab.getAttribute("aria-selected") === "true") || tabs[0];
  tabs.forEach((tab) => {
    const want = tab === stop ? "0" : "-1";
    if (tab.getAttribute("tabindex") !== want) tab.setAttribute("tabindex", want);
  });
}

function tablistsTouchedBy(records: readonly MutationRecord[]) {
  const lists = new Set<Element>();
  for (const record of records) {
    const target = record.target.nodeType === 1 ? record.target as Element : null;
    const owner = target?.closest('[role="tablist"]');
    if (owner) lists.add(owner);
    record.addedNodes.forEach((node) => {
      if (node.nodeType !== 1) return;
      const element = node as Element;
      if (element.matches('[role="tablist"]')) lists.add(element);
      element.querySelectorAll('[role="tablist"]').forEach((list) => lists.add(list));
    });
  }
  return lists;
}

function bindRovingTablists() {
  if (typeof MutationObserver !== "function" || !document.body) return;
  document.querySelectorAll('[role="tablist"]').forEach(syncTablistStops);
  let queued: MutationRecord[] = [];
  const observer = new MutationObserver((records) => {
    if (!queued.length) {
      requestAnimationFrame(() => {
        const batch = queued;
        queued = [];
        tablistsTouchedBy(batch).forEach((list) => list.isConnected && syncTablistStops(list));
      });
    }
    queued.push(...records);
  });
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-selected"] });
}

function handleTabNavigation(event: KeyboardEvent) {
  if (event.defaultPrevented) return false;
  const tab = eventElement(event.target)?.closest?.<HTMLElement>('[role="tab"]');
  const list = tab?.closest?.('[role="tablist"]');
  if (!tab || !list) return false;
  const tabs = [...list.querySelectorAll<HTMLElement>('[role="tab"]:not([disabled])')];
  const current = tabs.indexOf(tab);
  if (current < 0) return false;
  let nextIndex: number;
  if (event.key === "ArrowRight" || event.key === "ArrowDown") nextIndex = (current + 1) % tabs.length;
  else if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextIndex = (current - 1 + tabs.length) % tabs.length;
  else if (event.key === "Home") nextIndex = 0;
  else if (event.key === "End") nextIndex = tabs.length - 1;
  else return false;
  event.preventDefault();
  const next = tabs[nextIndex];
  next?.focus({ preventScroll: true });
  next?.click();
  if (list.isConnected) syncTablistStops(list);
  return true;
}

function handleNightShiftOpen(event: KeyboardEvent) {
  const nightShiftOpen = modalOpen("#night-shift");
  if (!nightShiftOpen) return false;
  if (event.key === "Escape") {
    event.preventDefault();
    host.stopNightShift();
    return true;
  }
  return event.key !== "Tab";
}

/* Ordered blocking-surface gates: while one is open it consumes
   every key; Escape runs its closer. The order must match the
   if-chain so precedence is preserved. */
const ESCAPE_GATES: readonly EscapeGate[] = [
  { visible: () => modalOpen("#account-modal"), escape: () => host.closeAccountModal() },
  { visible: () => modalOpen("#confirm-modal"), escape: () => closeConfirmModal() },
  { visible: () => modalOpen("#achievement-modal"), escape: () => host.closeAchievementModal() },
  { visible: () => modalOpen("#rankings-modal"), escape: () => closeSurface("#rankings-modal") },
  { visible: () => modalOpen("#social-modal"), escape: () => closeSurface("#social-modal") },
  { visible: () => modalOpen("#player-modal"), escape: () => closeSurface("#player-modal") },
  { visible: () => modalOpen("#financing-modal"), escape: () => host.closeFinancingModal() },
  { visible: () => modalOpen("#wallet-modal"), escape: () => host.closeWalletModal() },
  { visible: () => modalOpen("#flight-modal"), escape: () => host.closeFlightDesk() },
  { visible: () => modalOpen("#market-modal"), escape: () => host.closeMarketDesk() },
  { visible: () => modalOpen("#casino-modal"), escape: () => host.closeCasinoDesk() },
  { visible: () => modalOpen("#sponsorship-modal"), escape: () => host.closeSponsorshipModal() },
  { visible: () => modalOpen("#deal-detail-modal"), escape: () => host.closeDealDetails() },
  { visible: () => modalOpen("#card-gallery"), escape: () => host.closeCardGallery() },
  { visible: () => modalOpen("#auction-modal"), escape: preventEscape },
  { visible: () => modalOpen("#bank-loan-modal"), escape: () => closeSurface("#bank-loan-modal") },
];

const LATER_GATES: readonly EscapeGate[] = [
  { visible: () => modalOpen("#rooms-modal"), escape: () => host.closeRoomsModal() },
  { visible: () => Boolean(state.profileDraft), escape: () => host.closeProfileEditor(false) },
  { visible: () => modalOpen("#offer-modal"), escape: () => host.closeOfferWithoutResponse() },
  { visible: () => cardModalOpen(), escape: () => closeCardModal() },
  { visible: () => gameOverOpen(), escape: preventEscape },
  { visible: () => state.deedDetail != null, escape: () => host.closeDeedDetail() },
  { visible: () => Boolean(state.tradeWith), escape: () => host.closeTradeModal() },
  { visible: () => Boolean(state.selectedTile), escape: () => host.closePopup() },
];

const TOP_SURFACE_ESCAPE: Readonly<Partial<Record<string, EscapeAction>>> = {
  "account-modal": () => host.closeAccountModal(),
  "confirm-modal": () => closeConfirmModal(),
  "achievement-modal": () => host.closeAchievementModal(),
  "rankings-modal": () => closeSurface("#rankings-modal"),
  "social-modal": () => closeSurface("#social-modal"),
  "player-modal": () => closeSurface("#player-modal"),
  "financing-modal": () => host.closeFinancingModal(),
  "bank-loan-modal": () => closeSurface("#bank-loan-modal"),
  "wallet-modal": () => host.closeWalletModal(),
  "flight-modal": () => host.closeFlightDesk(),
  "market-modal": () => host.closeMarketDesk(),
  "casino-modal": () => host.closeCasinoDesk(),
  "sponsorship-modal": () => host.closeSponsorshipModal(),
  "deal-detail-modal": () => host.closeDealDetails(),
  "card-gallery": () => host.closeCardGallery(),
  "card-modal": () => closeCardModal(),
  "rooms-modal": () => host.closeRoomsModal(),
  "setup-wrap": () => host.goHome(),
  "deed-modal": () => host.closeDeedDetail(),
  "trade-modal": () => host.closeTradeModal(),
  "popup": () => host.closePopup(),
  "choice-modal": () => closeSurface("#choice-modal"),
  "offer-modal": () => host.closeOfferWithoutResponse(),
  "auction-modal": () => closeSurface("#auction-modal"),
  "gameover-modal": preventEscape,
  "bankruptcy-modal": closeBankruptcyEscape,
  "log-drawer": () => closeLogDrawer(),
};

function cardModalOpen() {
  return modalOpen("#card-modal");
}

function closeBankruptcyEscape() {
  // The voluntary-exit card shares this surface: Escape takes its Keep Playing
  // path. Debt decisions dismiss silently, exactly like their CLOSE control.
  if ($("#bank-retire-cancel")) {
    closeSurface("#bankruptcy-modal", { force: true });
    return;
  }
  dismissBankruptcyModal();
}

function closeCardModal() {
  state.card = null;
  closeSurface("#card-modal");
}

function gameOverOpen() {
  if (state.gameOver) return true;
  return modalOpen("#gameover-modal");
}

function consumeGate(event: KeyboardEvent, gate: EscapeGate) {
  if (!gate.visible()) return false;
  if (event.key === "Escape") gate.escape(event);
  return true;
}

function handlePendingBuy(event: KeyboardEvent) {
  if (state.pendingBuyTile == null) return false;
  if (state.settings.auction) {
    if (event.key === "Escape") event.preventDefault();
    return true;
  }
  if (event.key === "Escape") {
    closeSurface("#choice-modal");
    return true;
  }
  return modalOpen("#choice-modal");
}

function handleDrawerEscape(event: KeyboardEvent) {
  if (event.key !== "Escape") return false;
  if (!isLogDrawerOpen()) return false;
  closeLogDrawer();
  return true;
}

function handleSetupEscape(event: KeyboardEvent) {
  if (event.key !== "Escape") return false;
  if (state.phase !== "setup") return false;
  event.preventDefault();
  host.goHome();
  return true;
}

function consumeGates(event: KeyboardEvent, gates: readonly EscapeGate[]) {
  for (const gate of gates) {
    if (consumeGate(event, gate)) return true;
  }
  return false;
}

function handleModalEscape(event: KeyboardEvent) {
  if (event.key === "Escape" && host.isPanelMenuOpen?.()) {
    event.preventDefault();
    host.closePanelMenu();
    return true;
  }
  if (handleSetupEscape(event)) return true;
  const top = visibleSurfaces().at(-1);
  const closeTop = top ? TOP_SURFACE_ESCAPE[top.id] : null;
  if (closeTop) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeTop(event);
    }
    return true;
  }
  if (consumeGates(event, ESCAPE_GATES)) return true;
  if (handlePendingBuy(event)) return true;
  if (consumeGates(event, LATER_GATES)) return true;
  return handleDrawerEscape(event);
}

/* KEY_ACTIONS: shortcuts available once no surface owns the key. */
const HOME_KEYS: Readonly<Partial<Record<string, () => void>>> = {
  b: () => {
    host.setHomeTab("rooms");
    host.openRoomsModal("browse");
  },
  c: () => host.openRoomsModal("create"),
  p: () => host.openProfileEditor("home"),
  j: () => host.openRoomsModal("join"),
};

function handleHomeKeys(event: KeyboardEvent) {
  const action = HOME_KEYS[pressedKey(event)];
  if (!action) return false;
  if (state.phase !== "home") return false;
  event.preventDefault();
  action();
  return true;
}

function handleTurnKey(event: KeyboardEvent) {
  if (event.code === "Space" || pressedKey(event) === "r") {
    if (state.phase !== "playing") return;
    event.preventDefault();
    host.primaryTurnAction();
  }
}

function handleGameShortcuts(event: KeyboardEvent, target: EventTarget | null) {
  if (typingTag(target)) return;
  // Browser chords (Ctrl/Cmd/Alt + key: print, copy, find...) are never ours.
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  // Single-key shortcuts never act behind an open blocking surface.
  if (visibleSurfaces().length) return;
  // WCAG 2.1.4: the viewer can switch every single-key shortcut off.
  if (!shortcutsEnabled()) return;
  if (handleHomeKeys(event)) return;
  if (pressedKey(event) === "l") {
    event.preventDefault();
    toggleLogDrawerFromKey();
    return;
  }
  handleTurnKey(event);
}

function onKeyDown(event: KeyboardEvent) {
  const target = event.target;
  const homeVisible = modalOpen("#view-home");
  if (handleShiftNightShift(event, homeVisible)) return;
  const activeSurface = syncSurfaceA11y();
  if (event.key === "Tab" && activeSurface) {
    handleSurfaceTab(event, activeSurface);
    return;
  }
  if (handleTabNavigation(event)) return;
  if (handleNightShiftOpen(event)) return;
  if (handleModalEscape(event)) return;
  handleGameShortcuts(event, target);
}

/* Skip link target: jump past the header, rails and ~40 board tiles to the
   HUD primary action (Roll / End Turn / Resolve). Falls back to the table
   region while that action is disabled (not your turn). */
export function skipToGameAction(event?: Pick<Event, "preventDefault">) {
  event?.preventDefault?.();
  const action = $<HTMLButtonElement>("#roll-btn");
  const target = action && !action.disabled ? action : $("#game-main");
  target?.focus({ preventScroll: true });
}

export function bindKeyboard(hooks: KeyboardHooks) {
  host = hooks;
  window.addEventListener("keydown", onKeyDown);
  $("#skip-to-action")?.addEventListener("click", skipToGameAction);
  bindRovingTablists();
}
