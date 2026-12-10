// Rail bindings: right-rail tabs, delegated actions and URL surface deep links.
import { state as roomState } from "./clientState.js";
import { renderRightRail } from "./clientRailRender.js";
import { onRailClick, onRailSubmit } from "./clientRailEvents.js";
import { closePopup } from "./clientPopupUi.js";
import { closeFinancingModal, closeTradeModal } from "./clientTradeUi.js";
import {
  openRankingsSurface,
  openRulesSurface,
  openSocialSurface,
} from "./clientSocialSurfaces.js";

import type { RailState } from "./clientRailTypes.js";

interface RailBindingHooks {
  refreshEconomySnapshot(): void;
}

const state = roomState as unknown as Pick<RailState, "tab" | "financeBankOpen">;
const $ = (selector: string) => document.querySelector<HTMLElement>(selector);
let host: RailBindingHooks | null = null;

// Economy snapshot refresh stays in the entry module with the socket emit.
export function configureRailBindings(deps: RailBindingHooks) {
  host = deps;
}

function tabNeedsEconomySnapshot() {
  return state.tab === "activity";
}

export function openSurfaceFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const route = params.get("rules") || params.get("surface");
  if (route === "book" || route === "rules") openRulesSurface();
  else if (route === "rankings") openRankingsSurface();
  else if (route === "social") openSocialSurface();
}

function onRailTabClick(event: MouseEvent) {
  const tab = event.target instanceof Element ? event.target.closest<HTMLElement>(".tab") : null;
  if (!tab) return;
  state.tab = tab.dataset.tab;
  renderRightRail();
  if (tabNeedsEconomySnapshot()) host?.refreshEconomySnapshot();
}

function railTabIndex(key: string, index: number, length: number) {
  if (key === "Home") return 0;
  if (key === "End") return length - 1;
  if (key === "ArrowRight" || key === "ArrowDown") return (index + 1) % length;
  if (key === "ArrowLeft" || key === "ArrowUp") return (index - 1 + length) % length;
  return -1;
}

function onRailTabKeyDown(event: KeyboardEvent) {
  const tab = event.target instanceof Element ? event.target.closest<HTMLElement>('[role="tab"]') : null;
  if (!tab?.parentElement) return;
  const tabs = [...tab.parentElement.querySelectorAll<HTMLElement>('[role="tab"]')];
  if (!tabs.length) return;
  const index = railTabIndex(event.key, tabs.indexOf(tab), tabs.length);
  const next = tabs[index];
  if (!next) return;
  event.preventDefault();
  next.focus({ preventScroll: true });
  next.click();
}

function bindRailTabs() {
  const tabs = $("#tabs");
  if (!tabs) return;
  tabs.addEventListener("click", onRailTabClick);
  tabs.addEventListener("keydown", onRailTabKeyDown);
}

function onFinanceBankToggle(event: Event) {
  const details = event.target;
  if (!(details instanceof HTMLDetailsElement)) return;
  if (!details.matches("details.finance-bank")) return;
  state.financeBankOpen = details.open;
}

function bindRailBody() {
  // Holdings, Deals, and Activity actions are delegated from the rail body.
  const body = $("#right-rail-body");
  if (!body) return;
  body.addEventListener("click", onRailClick);
  body.addEventListener("keydown", onRailTabKeyDown);
  body.addEventListener("submit", onRailSubmit);
  // `toggle` does not bubble, so keep this delegated listener in capture phase.
  body.addEventListener("toggle", onFinanceBankToggle, true);
}

function bindSurfaceScrim(selector: string, close: EventListener) {
  const scrim = $(selector);
  if (!scrim) return;
  scrim.addEventListener("click", close);
}

function bindRailScrims() {
  bindSurfaceScrim("#popup-scrim", closePopup);
  bindSurfaceScrim("#trade-scrim", closeTradeModal);
  bindSurfaceScrim("#financing-scrim", closeFinancingModal);
}

export function bindRail() {
  bindRailTabs();
  bindRailBody();
  bindRailScrims();
}
