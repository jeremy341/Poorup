// LOG DRAWER: the complete chronological event log.
// Generated from client-ts/clientLogDrawer.ts. Do not edit directly.
import { state } from "./clientState.js";
import { focusSurface, syncSurfaceA11y } from "./clientSurfaces.js";
import { applyPanelVisibility } from "./clientPanelMenu.js";
import { logLineHTML, renderGameLogRows } from "./clientBoardFeed.js";
let renderedLogSignature = "";
let drawerEscapeBound = false;
function query(selector) {
    return document.querySelector(selector);
}
function drawerLineHTML(line, index, total) {
    const num = String(total - index).padStart(2, "0");
    return `<p class="t-body log-line"><span class="log-n">${num} </span>${logLineHTML(line)}</p>`;
}
export function renderLogDrawer() {
    const filtered = state.log;
    const bodyEl = query("#drawer-body");
    const previousScrollTop = bodyEl?.scrollTop || 0;
    const wasAtBottom = !bodyEl
        || bodyEl.scrollHeight - bodyEl.scrollTop - bodyEl.clientHeight <= 4;
    const nextSignature = filtered.join("\u0000");
    const logChanged = renderedLogSignature !== "" && nextSignature !== renderedLogSignature;
    if (bodyEl) {
        if (!renderGameLogRows(bodyEl, "drawer", filtered)) {
            bodyEl.innerHTML = filtered.length
                ? filtered.map((line, i) => drawerLineHTML(line, i, filtered.length)).join("")
                : '<p class="t-body ink-3">NO ENTRIES YET.</p>';
        }
        bodyEl.scrollTop = wasAtBottom ? bodyEl.scrollHeight : Math.min(previousScrollTop, bodyEl.scrollHeight);
    }
    const countEl = query("#drawer-count");
    if (countEl) {
        countEl.textContent = `${filtered.length} ENTRIES`;
        countEl.setAttribute("aria-live", "polite");
    }
    const foot = query("#log-drawer")?.querySelector(".log-drawer-foot");
    let statusEl = foot?.querySelector("[data-log-new-status]");
    if (!statusEl && foot) {
        statusEl = document.createElement("span");
        statusEl.className = "t-micro ink-3";
        statusEl.dataset.logNewStatus = "true";
        statusEl.setAttribute("aria-live", "polite");
        statusEl.setAttribute("aria-atomic", "true");
        foot.appendChild(statusEl);
    }
    if (statusEl)
        statusEl.textContent = logChanged && !wasAtBottom ? "NEW ENTRIES AVAILABLE" : "";
    renderedLogSignature = nextSignature;
}
export function isLogDrawerOpen() {
    return Boolean(query("#log-drawer")?.classList.contains("is-open"));
}
function flipLogDrawer() {
    const drawer = query("#log-drawer");
    if (!drawer)
        return false;
    drawer.classList.toggle("is-open");
    const open = drawer.classList.contains("is-open");
    drawer.inert = !open;
    drawer.setAttribute("aria-hidden", String(!open));
    query("#log-toggle-btn")?.setAttribute("aria-expanded", String(open));
    applyPanelVisibility();
    syncSurfaceA11y();
    return open;
}
export function closeLogDrawer() {
    const drawer = query("#log-drawer");
    if (!drawer)
        return;
    const restoreFocus = drawer.contains(document.activeElement);
    drawer.classList.remove("is-open");
    drawer.inert = true;
    drawer.setAttribute("aria-hidden", "true");
    query("#log-toggle-btn")?.setAttribute("aria-expanded", "false");
    applyPanelVisibility();
    syncSurfaceA11y();
    if (restoreFocus)
        query("#log-toggle-btn")?.focus({ preventScroll: true });
}
export function toggleLogDrawerFromButton() {
    if (!flipLogDrawer())
        return;
    bindDrawerEscape();
    renderLogDrawer();
    revealDock();
    focusSurface("#log-drawer");
}
export function toggleLogDrawerFromKey() {
    if (flipLogDrawer()) {
        bindDrawerEscape();
        renderLogDrawer();
        revealDock();
        focusSurface("#log-drawer", "#drawer-close");
    }
}
function revealDock() {
    const drawer = query("#log-drawer");
    if (!drawer)
        return;
    const bounds = drawer.getBoundingClientRect?.();
    if (!bounds)
        return;
    if (bounds.top < 0 || bounds.bottom > window.innerHeight)
        drawer.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function bindDrawerEscape() {
    if (drawerEscapeBound)
        return;
    drawerEscapeBound = true;
    document.addEventListener("keydown", event => {
        if (event.key !== "Escape" || !isLogDrawerOpen())
            return;
        if (!query("#log-drawer")?.contains(document.activeElement))
            return;
        closeLogDrawer();
    });
}
