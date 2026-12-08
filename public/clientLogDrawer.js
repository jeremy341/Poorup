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
function readDrawerScroll(body) {
    if (!body)
        return { previousScrollTop: 0, wasAtBottom: true };
    return {
        previousScrollTop: body.scrollTop || 0,
        wasAtBottom: body.scrollHeight - body.scrollTop - body.clientHeight <= 4,
    };
}
function renderDrawerEntries(body, entries, anchor) {
    if (!body)
        return;
    if (!renderGameLogRows(body, "drawer", entries)) {
        body.innerHTML = entries.length
            ? entries.map((line, i) => drawerLineHTML(line, i, entries.length)).join("")
            : '<p class="t-body ink-3">NO ENTRIES YET.</p>';
    }
    // Measure the new height after either renderer has painted.
    body.scrollTop = anchor.wasAtBottom ? body.scrollHeight : Math.min(anchor.previousScrollTop, body.scrollHeight);
}
function logStatusElement() {
    const foot = query("#log-drawer")?.querySelector(".log-drawer-foot");
    if (!foot)
        return null;
    const existing = foot.querySelector("[data-log-new-status]");
    if (existing)
        return existing;
    const status = document.createElement("span");
    status.className = "t-micro ink-3";
    status.dataset.logNewStatus = "true";
    status.setAttribute("aria-live", "polite");
    status.setAttribute("aria-atomic", "true");
    foot.appendChild(status);
    return status;
}
function renderDrawerSummary(count, announceUnread) {
    const countEl = query("#drawer-count");
    if (countEl) {
        countEl.textContent = `${count} ENTRIES`;
        countEl.setAttribute("aria-live", "polite");
    }
    const status = logStatusElement();
    if (status)
        status.textContent = announceUnread ? "NEW ENTRIES AVAILABLE" : "";
}
export function renderLogDrawer() {
    const entries = state.log;
    const body = query("#drawer-body");
    const anchor = readDrawerScroll(body);
    const signature = entries.join("\u0000");
    const logChanged = renderedLogSignature !== "" && signature !== renderedLogSignature;
    renderDrawerEntries(body, entries, anchor);
    renderDrawerSummary(entries.length, logChanged && !anchor.wasAtBottom);
    renderedLogSignature = signature;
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
