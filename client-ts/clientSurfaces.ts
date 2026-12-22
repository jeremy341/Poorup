// SHARED SURFACE / DIALOG CONTROLLER: keeps every blocking surface keyboard-safe without coupling
// the game state machine to a modal implementation. The entry module injects parlorNotice for the
// table-notice throttle.
import { esc, REDUCED_MOTION } from "./clientDom.js";
import { hydrateSprites as hydrateSharedSprites } from "./clientSprites.js";
import { state as roomState } from "./clientState.js";
import { snoozeAuctionSurface } from "./clientStateSync.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import type { ConfirmDialogModel } from "../client-v2/src/ConfirmDialog";

import type {
  CloseSurfaceOptions, ConfirmSurfaceOptions, OpenSurfaceOptions, SurfaceHooks, SurfaceState,
} from "./clientSurfaceTypes.js";

type FocusTarget = HTMLElement & { readonly disabled?: boolean };
type InertTarget = Element & { inert: boolean };

const state = roomState as unknown as SurfaceState;
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);
// The shared sprite helper defaults to document but accepts nested scopes.
const hydrateSprites = hydrateSharedSprites as (root: ParentNode) => void;

const SURFACE_SELECTORS = [
  "#rooms-modal", "#account-modal", "#confirm-modal", "#achievement-modal", "#rankings-modal", "#social-modal", "#player-modal", "#setup-wrap", "#popup", "#trade-modal", "#deal-detail-modal", "#choice-modal", "#sponsorship-modal",
  "#auction-modal", "#offer-modal", "#deed-modal", "#financing-modal", "#bank-loan-modal", "#wallet-modal", "#flight-modal", "#market-modal", "#casino-modal", "#bankruptcy-modal",
  "#card-modal", "#card-gallery", "#gameover-modal",
];

/* Table popups belong only to a live game; blocked while parked at parlor home. */
const GAME_POPUP = new Set([
  "#popup", "#deed-modal", "#card-modal", "#choice-modal", "#offer-modal", "#trade-modal", "#deal-detail-modal",
  "#auction-modal", "#financing-modal", "#bank-loan-modal", "#wallet-modal", "#flight-modal", "#market-modal", "#casino-modal", "#sponsorship-modal", "#gameover-modal", "#bankruptcy-modal",
]);
let nextTableNoticeAt = 0;
let surfaceReturnFocus: HTMLElement | null = null;
let surfaceStack: string[] = [];
const surfaceReturns = new Map<string, HTMLElement>();
const surfaceInertNodes = new Set<InertTarget>();
let pendingConfirmation: (() => void) | null = null;
let notice: SurfaceHooks["notice"] = () => {};
let beforeUnloadBound = false;

function surfaceVisible(el: HTMLElement | null) {
  if (!el) return false;
  return !el.classList.contains("is-hidden");
}

// EXIT MOTION (visual only): a closed .popup keeps `.is-closing` for one short fall-away (public/css/17-popups-rules-social-and-rankings.css
// parlor-modal-exit) while every logical state (is-hidden, aria-hidden, the stack, inert, focus) already
// reflects "closed". The closing node is inert and click-through, and reopening it cancels the exit.
export const MODAL_EXIT_MS = 130;
const MODAL_EXIT_SAFETY_MS = 60;
const closingSurfaces = new Map<HTMLElement, ReturnType<typeof setTimeout>>();

function cancelSurfaceExit(el: HTMLElement) {
  const timer = closingSurfaces.get(el);
  if (timer === undefined) return;
  clearTimeout(timer);
  closingSurfaces.delete(el);
  el.classList.remove("is-closing");
  el.inert = false;
}

function beginSurfaceExit(el: HTMLElement) {
  if (REDUCED_MOTION || !el.classList.contains("popup")) return;
  cancelSurfaceExit(el);
  el.classList.add("is-closing");
  el.inert = true;
  closingSurfaces.set(el, setTimeout(() => cancelSurfaceExit(el), MODAL_EXIT_MS + MODAL_EXIT_SAFETY_MS));
}

function setSurfaceHidden(el: HTMLElement | null, hidden: boolean) {
  if (!el) return;
  if (!hidden) cancelSurfaceExit(el);
  el.classList.toggle("is-hidden", hidden);
  el.setAttribute("aria-hidden", String(hidden));
}

export function configureSurfaces(hooks: SurfaceHooks) {
  notice = hooks.notice;
}

export function shouldConfirmSurfaceClose(selector: string) {
  if (selector === "#bankruptcy-modal") return true;
  if (selector === "#auction-modal") return Boolean(state.auction?.active);
  if (selector === "#choice-modal") return Boolean(state.settings?.auction && state.pendingBuyTile != null);
  if (selector === "#sponsorship-modal") return Boolean(state.sponsorship);
  return false;
}

export function hasUnresolvedSurfaceDecision() {
  return Boolean(state.pendingDebt
    || state.auction?.active
    || (state.settings?.auction && state.pendingBuyTile != null)
    || state.sponsorship);
}

export function bindBeforeUnloadGuard() {
  if (beforeUnloadBound) return;
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") return;
  beforeUnloadBound = true;
  window.addEventListener("beforeunload", (event) => {
    if (!hasUnresolvedSurfaceDecision()) return;
    event.preventDefault();
    event.returnValue = "";
  });
}

function closeConfirmationCopy(selector: string) {
  if (selector === "#bankruptcy-modal") {
    return { title: "Leave this decision open?", message: "Your payment or bankruptcy decision is still required. Close without choosing and the table will keep waiting for you." };
  }
  if (selector === "#auction-modal") {
    return { title: "Leave the auction?", message: "The auction is still active. Keep this window open to keep bidding, or close it without changing your bid." };
  }
  if (selector === "#choice-modal") {
    return { title: "Leave the required choice?", message: "This auction purchase choice is still required. Close without choosing and the table will keep waiting." };
  }
  return { title: "Leave this decision open?", message: "This table action is still waiting for a decision. Close without changing it?" };
}

export function setSurfaceReturnFocus(el: HTMLElement | null) {
  surfaceReturnFocus = el;
}

export function visibleSurfaces() {
  const visible = SURFACE_SELECTORS
    .map((selector) => $(selector))
    .filter((surface): surface is HTMLElement => surface !== null && surfaceVisible(surface));
  return visible.sort((a, b) => {
    const aIndex = surfaceStack.indexOf("#" + a.id);
    const bIndex = surfaceStack.indexOf("#" + b.id);
    return (aIndex < 0 ? -1 : aIndex) - (bIndex < 0 ? -1 : bIndex);
  });
}

export function surfaceFocusable(surface: HTMLElement): FocusTarget[] {
  return [...surface.querySelectorAll<FocusTarget>(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )].filter((el) => !el.hidden
    && !el.closest("[hidden]")
    && !el.closest(".is-hidden")
    && !el.closest('[aria-hidden="true"]'));
}

function resetInertNodes() {
  surfaceInertNodes.forEach((node) => { node.inert = false; });
  surfaceInertNodes.clear();
}

function inertNode(node: Element | null, active: HTMLElement) {
  if (!node) return;
  if (node === active) return;
  const target = node as InertTarget;
  target.inert = true;
  surfaceInertNodes.add(target);
}

function markSurfaceAria(el: HTMLElement) {
  const hidden = !surfaceVisible(el);
  el.setAttribute("aria-hidden", String(hidden));
  if (hidden) return;
  el.setAttribute("aria-modal", "true");
}

function inertOtherViews(active: HTMLElement | null) {
  if (!active) return;
  document.querySelectorAll(".view").forEach((view) => {
    if (view.contains(active)) return;
    inertNode(view, active);
  });
}

function inertSiblings(node: HTMLElement, active: HTMLElement) {
  [...(node.parentElement?.children || [])].forEach((sibling) => {
    if (sibling === node) return;
    if (sibling.contains(active)) return;
    inertNode(sibling, active);
  });
}

function isView(node: HTMLElement) {
  return Boolean(node.classList?.contains("view"));
}

function inertAncestorSiblings(active: HTMLElement | null) {
  if (!active) return;
  let node = active;
  while (node.parentElement) {
    inertSiblings(node, active);
    node = node.parentElement;
    if (isView(node)) break;
  }
}

export function syncSurfaceA11y() {
  const visible = visibleSurfaces();
  const active = visible.at(-1) || null;
  resetInertNodes();
  SURFACE_SELECTORS.forEach((selector) => {
    const el = $(selector);
    if (el) markSurfaceAria(el);
  });
  inertOtherViews(active);
  inertAncestorSiblings(active);
  return active;
}

function tableNoticeThrottled() {
  if (Date.now() < nextTableNoticeAt) return false;
  nextTableNoticeAt = Date.now() + 8000;
  return true;
}

function blockedAsGamePopup(selector: string) {
  if (!GAME_POPUP.has(selector)) return false;
  if (state.phase !== "home") return false;
  if (tableNoticeThrottled()) {
    notice("TABLE NOTICE", "That notice belongs to the table. It can be opened during a game.");
  }
  return true;
}

function usableFocusTarget(el: FocusTarget | null): el is FocusTarget {
  if (!el || el === document.body) return false;
  if (el.disabled) return false;
  if (!document.contains(el)) return false;
  // A remembered invoker can have been hidden meanwhile (view switch, closed
  // card); focusing it would silently drop focus to <body>.
  return typeof el.getClientRects !== "function" || el.getClientRects().length > 0;
}

function rememberReturnFocus() {
  if (visibleSurfaces().length) return;
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body) surfaceReturnFocus = active;
}

/** No invoker to return to: land on the HUD primary action so keyboard users
 *  keep their place at the table instead of dropping to <body>. */
function focusHudPrimaryAction() {
  if ($("#view-game")?.classList.contains("is-hidden")) return;
  const hud = $<HTMLButtonElement>("#roll-btn");
  if (!hud || hud.disabled) return;
  hud.focus({ preventScroll: true });
}

function preferredFocusable(surface: HTMLElement, preferred: FocusTarget | null) {
  if (preferred && !preferred.disabled) return preferred;
  return surfaceFocusable(surface)[0];
}

function focusPreferred(surface: HTMLElement, focusSelector?: string | null) {
  const preferred = focusSelector ? surface.querySelector<FocusTarget>(focusSelector) : null;
  const target = preferredFocusable(surface, preferred);
  target?.focus({ preventScroll: true });
}

function rememberSurfaceTrigger(surface: HTMLElement, trigger: Element | null | undefined) {
  if (!trigger) return;
  if (typeof HTMLElement === "undefined") return;
  if (!(trigger instanceof HTMLElement)) return;
  if (surface.contains(trigger)) return;
  setSurfaceReturnFocus(trigger);
}

export function openSurface(selector: string, focusSelector?: string | null, options: OpenSurfaceOptions = {}) {
  if (!options.allowHome && blockedAsGamePopup(selector)) return;
  const surface = $(selector);
  if (!surface) return;
  const wasVisible = surfaceVisible(surface);
  rememberReturnFocus();
  rememberSurfaceTrigger(surface, options.trigger);
  if (!wasVisible) {
    surfaceStack = surfaceStack.filter(entry => entry !== selector);
    surfaceStack.push(selector);
    if (surfaceReturnFocus) surfaceReturns.set(selector, surfaceReturnFocus);
    surfaceReturnFocus = null;
  }
  setSurfaceHidden(surface, false);
  syncSurfaceA11y();
  if (wasVisible) return;
  requestAnimationFrame(() => focusPreferred(surface, focusSelector));
}

function restoreReturnFocus() {
  const target = surfaceReturnFocus;
  surfaceReturnFocus = null;
  if (usableFocusTarget(target)) {
    target.focus({ preventScroll: true });
    return;
  }
  focusHudPrimaryAction();
}

function requestCloseConfirmation(selector: string, surface: HTMLElement, options: CloseSurfaceOptions) {
  if (options.force) return false;
  if (!shouldConfirmSurfaceClose(selector)) return false;
  if (!surfaceVisible(surface)) return false;
  const copy = closeConfirmationCopy(selector);
  openConfirmModal({ ...copy, confirmLabel: "CLOSE WITHOUT ACTION", confirmTone: "neutral", onConfirm: () => closeSurface(selector, { force: true }) });
  return true;
}

function prepareSurfaceClose(selector: string, options: CloseSurfaceOptions) {
  const returnFocus = surfaceReturns.get(selector) || null;
  if (selector === "#bankruptcy-modal" && !options.resolved) state.debtRescueDismissed = true;
  // An actually-dismissed auction card stays closed for this auction: the next
  // snapshot must not reopen it and steal focus. The HUD button reopens it.
  if (selector === "#auction-modal") snoozeAuctionSurface();
  surfaceReturns.delete(selector);
  surfaceStack = surfaceStack.filter(entry => entry !== selector);
  return returnFocus;
}

function shouldPreserveReactControlFocus(active: HTMLElement, wasOpen: boolean) {
  if (wasOpen) return false;
  const focused = document.activeElement;
  if (!focused) return false;
  if (!focused.closest?.('[data-client-renderer="react"]')) return false;
  return active.contains(focused);
}

function focusActiveSurface(active: HTMLElement, wasOpen: boolean) {
  // Resolving a snapshot may hide an already-dismissed dialog. Keep a focused
  // React control in the new active card instead of moving it to the first button.
  if (shouldPreserveReactControlFocus(active, wasOpen)) return;
  surfaceFocusable(active)[0]?.focus({ preventScroll: true });
}

function restoreSurfaceFocus(active: HTMLElement | null, returnFocus: HTMLElement | null, wasOpen: boolean) {
  if (active) {
    focusActiveSurface(active, wasOpen);
    return;
  }
  if (usableFocusTarget(returnFocus)) {
    returnFocus.focus({ preventScroll: true });
    return;
  }
  restoreReturnFocus();
}

export function closeSurface(selector: string, options: CloseSurfaceOptions = {}) {
  const surface = $(selector);
  if (!surface) return;
  if (requestCloseConfirmation(selector, surface, options)) return false;
  const returnFocus = prepareSurfaceClose(selector, options);
  const wasOpen = surfaceVisible(surface);
  setSurfaceHidden(surface, true);
  const active = syncSurfaceA11y();
  if (wasOpen) beginSurfaceExit(surface);
  restoreSurfaceFocus(active, returnFocus, wasOpen);
}

/** The server cleared the reason this surface existed (e.g. a paid-off debt):
 *  hide it through the shared controller so inert, aria and the surface stack
 *  are re-applied, without recording it as a player dismissal. */
export function hideSurfaceResolved(selector: string) {
  const surface = $(selector);
  if (!surface || !surfaceVisible(surface)) return;
  closeSurface(selector, { force: true, resolved: true });
}

export function closeAllSurfaces() {
  pendingConfirmation = null;
  surfaceStack = [];
  surfaceReturns.clear();
  // Instant semantics: no exit motion here, and any exit already in flight is dropped.
  closingSurfaces.forEach((_timer, el) => cancelSurfaceExit(el));
  SURFACE_SELECTORS.forEach((selector) => {
    const surface = $(selector);
    setSurfaceHidden(surface, true);
  });
  $("#log-drawer")?.classList.remove("is-open");
  $("#log-drawer")?.setAttribute("aria-hidden", "true");
  const drawer = $("#log-drawer");
  if (drawer) drawer.inert = true;
  $("#log-toggle-btn")?.setAttribute("aria-expanded", "false");
  syncSurfaceA11y();
  surfaceReturnFocus = null;
}

export function focusSurface(selector: string, focusSelector?: string | null) {
  const surface = $(selector);
  if (!surface) return;
  if (surface.classList.contains("is-hidden")) return;
  requestAnimationFrame(() => focusPreferred(surface, focusSelector));
}

type ConfirmView = Omit<ConfirmDialogModel, "revision">;
let confirmRevision = 0;

function paintConfirmCard(card: HTMLElement, view: ConfirmView) {
  if (hasClientRenderer("confirmDialog")) {
    // The markup rewrite also drops any request status note left on the card.
    card.querySelector(":scope > .action-status")?.remove();
    renderClientSlot("confirmDialog", card, { ...view, revision: ++confirmRevision });
    return;
  }
  card.innerHTML = `
    <div class="confirm-body">
      <div class="confirm-head">
        <div>
          <div class="t-micro red">CONFIRM ACTION</div>
          <h2 class="t-section g100" id="confirm-title">${esc(view.title)}</h2>
        </div>
        ${view.mark ? '<span data-sprite="diamond" data-size="3" aria-hidden="true"></span>' : ""}
      </div>
      <p class="t-body ink-2 confirm-message" id="confirm-description">${esc(view.message)}</p>
      <div class="confirm-actions">
        <button class="btn-dark" type="button" id="confirm-cancel"><span class="t-label f11">CANCEL</span></button>
        ${view.neutral
          ? `<button class="btn-dark" type="button" id="confirm-accept"><span class="t-label f11">${esc(view.confirmLabel)}</span></button>`
          : `<button class="cta-red" type="button" id="confirm-accept"><span class="cta-text cta-text-sm">${esc(view.confirmLabel)}</span></button>`}
      </div>
    </div>`;
}

/**
 * Poorup-styled confirmation surface. Keep destructive actions inside the
 * shared dialog controller so they inherit focus trapping, Escape handling,
 * inert background behaviour, and focus restoration.
 */
export function openConfirmModal({ title = "Confirm action", message = "", confirmLabel = "CONFIRM", confirmTone = "red", onConfirm, mark = true }: ConfirmSurfaceOptions = {}) {
  const card = $("#confirm-card");
  if (!card) return;
  pendingConfirmation = typeof onConfirm === "function" ? onConfirm : null;
  paintConfirmCard(card, {
    title: String(title), message: String(message), confirmLabel: String(confirmLabel),
    neutral: confirmTone === "neutral", mark: Boolean(mark),
  });
  hydrateSprites(card);
  openSurface("#confirm-modal", "#confirm-cancel");
  const scrim = $("#confirm-scrim");
  const cancel = $("#confirm-cancel");
  const accept = $("#confirm-accept");
  if (scrim) scrim.onclick = closeConfirmModal;
  if (cancel) cancel.onclick = closeConfirmModal;
  if (accept) accept.onclick = () => {
    const action = pendingConfirmation;
    pendingConfirmation = null;
    closeSurface("#confirm-modal");
    action?.();
  };
}

export function closeConfirmModal() {
  pendingConfirmation = null;
  closeSurface("#confirm-modal");
}
