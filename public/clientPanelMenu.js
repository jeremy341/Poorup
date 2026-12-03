// PANEL MENU: explicit, reversible visibility controls for the two rails.
// Generated from client-ts/clientPanelMenu.ts. Do not edit directly.
// Critical turn state stays visible; this surface only changes presentation.
import { state } from "./clientState.js";
// Older saves can contain additional fields or non-boolean rail values. Keep
// those values in storage; the checkboxes and class changes use their truthiness.
const panelState = state;
const PANEL_PREF_KEY = "poorup-panel-visibility-v1";
const DEFAULT_VISIBILITY = { players: true, chat: true, rightRail: true, hud: "full" };
let returnFocus = null;
function query(selector) {
    return document.querySelector(selector);
}
function loadSavedVisibility() {
    if (panelState.panelVisibilityLoaded)
        return;
    try {
        const saved = JSON.parse(localStorage.getItem(PANEL_PREF_KEY) || "null");
        if (saved && typeof saved === "object")
            panelState.panelVisibility = { ...panelState.panelVisibility, ...saved };
    }
    catch { /* storage unavailable or malformed; use safe defaults */ }
    panelState.panelVisibilityLoaded = true;
}
function hudDensity(value) {
    return value === "compact" ? "compact" : "full";
}
function normalizeVisibility() {
    const stored = { ...DEFAULT_VISIBILITY, ...(panelState.panelVisibility || {}) };
    const next = { ...stored, hud: hudDensity(stored.hud) };
    if (!next.players && !next.chat)
        next.chat = true;
    panelState.panelVisibility = next;
    return next;
}
function visibility() {
    loadSavedVisibility();
    return normalizeVisibility();
}
function applyLeftRailClasses(next) {
    query(".rail-left")?.classList.toggle("is-panel-hidden", !next.players && !next.chat);
    query(".rail-left")?.classList.toggle("is-players-hidden", !next.players);
    query(".rail-left")?.classList.toggle("is-chat-hidden", !next.chat);
    query("#view-game")?.classList.toggle("is-left-rail-hidden", !next.players && !next.chat);
}
function applyRightRailClasses(next) {
    const visible = next.rightRail || query("#log-drawer")?.classList.contains("is-open");
    query("#right-rail-game")?.classList.toggle("is-panel-hidden", !visible);
    query("#view-game")?.classList.toggle("is-right-rail-hidden", !visible);
}
function applyRailClasses(next) {
    applyLeftRailClasses(next);
    applyRightRailClasses(next);
}
function applyHudDensity(next) {
    query("#hud")?.classList.toggle("is-compact", next.hud === "compact");
}
function syncPanelControls(next) {
    const players = query("[data-panel-toggle=players]");
    const chat = query("[data-panel-toggle=chat]");
    const rightRail = query("[data-panel-toggle=rightRail]");
    if (players)
        players.checked = Boolean(next.players);
    if (chat)
        chat.checked = Boolean(next.chat);
    if (rightRail)
        rightRail.checked = Boolean(next.rightRail);
    const density = query("#panel-hud-density");
    if (density)
        density.value = next.hud;
}
export function applyPanelVisibility() {
    const next = visibility();
    applyRailClasses(next);
    applyHudDensity(next);
    syncPanelControls(next);
}
function persistVisibility() {
    try {
        localStorage.setItem(PANEL_PREF_KEY, JSON.stringify(visibility()));
    }
    catch { /* storage unavailable */ }
}
export function renderPanelMenu() {
    applyPanelVisibility();
    persistVisibility();
    const menu = query("#panel-menu");
    const trigger = query("#panels-btn");
    if (!menu || !trigger)
        return;
    const open = menu.classList.contains("is-open");
    menu.classList.toggle("is-hidden", !open);
    menu.setAttribute("aria-hidden", String(!open));
    trigger.setAttribute("aria-expanded", String(open));
}
export function isPanelMenuOpen() {
    return Boolean(query("#panel-menu")?.classList.contains("is-open"));
}
export function closePanelMenu({ restore = true } = {}) {
    const menu = query("#panel-menu");
    if (!menu)
        return;
    menu.classList.remove("is-open");
    menu.classList.add("is-hidden");
    menu.setAttribute("aria-hidden", "true");
    query("#panels-btn")?.setAttribute("aria-expanded", "false");
    if (restore && returnFocus?.isConnected)
        returnFocus.focus({ preventScroll: true });
    returnFocus = null;
}
function openPanelMenu(trigger = null) {
    const menu = query("#panel-menu");
    if (!menu)
        return;
    if (trigger instanceof HTMLElement)
        returnFocus = trigger;
    // Opening the panel menu only reveals visibility controls; it never changes
    // game state or moves the board.
    menu.classList.remove("is-hidden");
    menu.classList.add("is-open");
    menu.setAttribute("aria-hidden", "false");
    query("#panels-btn")?.setAttribute("aria-expanded", "true");
    applyPanelVisibility();
    requestAnimationFrame(() => menu.querySelector("[data-panel-toggle]")?.focus({ preventScroll: true }));
}
function onPanelToggle(event) {
    const input = event.target instanceof Element ? event.target.closest("[data-panel-toggle]") : null;
    if (!input)
        return;
    const key = input.dataset.panelToggle;
    const next = visibility();
    if (key === undefined || !(key in next) || key === "hud")
        return;
    next[key] = input.checked;
    // At least one of the player list or chat must remain available.
    if (!next.players && !next.chat) {
        next.chat = true;
        const chat = query("[data-panel-toggle=chat]");
        if (chat)
            chat.checked = true;
    }
    applyPanelVisibility();
    persistVisibility();
}
function onDensityChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLSelectElement) || target.id !== "panel-hud-density")
        return;
    panelState.panelVisibility.hud = hudDensity(target.value);
    applyPanelVisibility();
    persistVisibility();
}
export function bindPanelMenu() {
    const trigger = query("#panels-btn");
    const menu = query("#panel-menu");
    if (!trigger || !menu)
        return;
    trigger.addEventListener("click", () => isPanelMenuOpen() ? closePanelMenu() : openPanelMenu(trigger));
    query("#panel-menu-close")?.addEventListener("click", () => closePanelMenu());
    document.addEventListener("click", event => {
        if (!isPanelMenuOpen())
            return;
        const target = event.target;
        if (target instanceof Node && (menu.contains(target) || trigger.contains(target)))
            return;
        closePanelMenu({ restore: false });
    });
    menu.addEventListener("change", onPanelToggle);
    menu.addEventListener("change", onDensityChange);
    renderPanelMenu();
}
