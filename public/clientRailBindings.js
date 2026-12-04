// Rail bindings: right-rail tabs, delegated actions and URL surface deep links.
// Generated from client-ts/clientRailBindings.ts. Do not edit directly.
import { state as roomState } from "./clientState.js";
import { renderRightRail } from "./clientRailRender.js";
import { onRailClick, onRailSubmit } from "./clientRailEvents.js";
import { closePopup } from "./clientPopupUi.js";
import { closeFinancingModal, closeTradeModal } from "./clientTradeUi.js";
import { openRankingsSurface, openRulesSurface, openSocialSurface, } from "./clientSocialSurfaces.js";
const state = roomState;
const $ = (selector) => document.querySelector(selector);
let host = null;
// Economy snapshot refresh stays in the entry module with the socket emit.
export function configureRailBindings(deps) {
    host = deps;
}
function tabNeedsEconomySnapshot() {
    return state.tab === "activity";
}
export function openSurfaceFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const route = params.get("rules") || params.get("surface");
    if (route === "book" || route === "rules")
        openRulesSurface();
    else if (route === "rankings")
        openRankingsSurface();
    else if (route === "social")
        openSocialSurface();
}
function onRailTabClick(event) {
    const tab = event.target instanceof Element ? event.target.closest(".tab") : null;
    if (!tab)
        return;
    state.tab = tab.dataset.tab;
    renderRightRail();
    if (tabNeedsEconomySnapshot())
        host?.refreshEconomySnapshot();
}
function railTabIndex(key, index, length) {
    if (key === "Home")
        return 0;
    if (key === "End")
        return length - 1;
    if (key === "ArrowRight" || key === "ArrowDown")
        return (index + 1) % length;
    if (key === "ArrowLeft" || key === "ArrowUp")
        return (index - 1 + length) % length;
    return -1;
}
function onRailTabKeyDown(event) {
    const tab = event.target instanceof Element ? event.target.closest('[role="tab"]') : null;
    if (!tab?.parentElement)
        return;
    const tabs = [...tab.parentElement.querySelectorAll('[role="tab"]')];
    if (!tabs.length)
        return;
    const index = railTabIndex(event.key, tabs.indexOf(tab), tabs.length);
    const next = tabs[index];
    if (!next)
        return;
    event.preventDefault();
    next.focus({ preventScroll: true });
    next.click();
}
export function bindRail() {
    const tabs = $("#tabs");
    tabs?.addEventListener("click", onRailTabClick);
    tabs?.addEventListener("keydown", onRailTabKeyDown);
    // Holdings, Deals, and Activity actions are delegated from the rail body.
    const body = $("#right-rail-body");
    body?.addEventListener("click", onRailClick);
    body?.addEventListener("keydown", onRailTabKeyDown);
    body?.addEventListener("submit", onRailSubmit);
    body?.addEventListener("toggle", (event) => {
        const details = event.target;
        if (details instanceof HTMLDetailsElement && details.matches("details.finance-bank"))
            state.financeBankOpen = details.open;
    }, true);
    $("#popup-scrim")?.addEventListener("click", closePopup);
    $("#trade-scrim")?.addEventListener("click", closeTradeModal);
    $("#financing-scrim")?.addEventListener("click", closeFinancingModal);
}
