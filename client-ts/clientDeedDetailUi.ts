// DEED DETAIL / HOUSE MANAGER: the deed modal (renderDeedDetail, open and close), the even-build
// and even-sell rule mirrors, and the build, sell and mortgage emitters. The MY DEEDS card click
// that opens it is here too. emitServer is injected; markup and payloads must match main.js.
import { esc } from "./clientDom.js";
import { friendlyActionError } from "./clientActionErrorCopy.js";
import { closeButtonHTML } from "./clientCloseButton.js";
import { state as roomState } from "./clientState.js";
import { HOTEL_LEVEL, TILES, mortgageValue, unmortgageCost } from "./clientBoardData.js";
import { deedRentSchedule, ownsFullGroup } from "./clientDeedRules.js";
import { deedCurrentRentLabel, deedLadderHTML, propertyRentSteps } from "./clientDeedsRender.js";
import { closeSurface, openSurface } from "./clientSurfaces.js";
import { accentOf, kindLabel, popIconHTML, popRow } from "./clientPopupUi.js";
import { airportFeesHTML, bindAirportFees } from "./clientFlightUi.js";
import { boardBuildingFaceView } from "./clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { openTradeModalForDeed } from "./clientTradeUi.js";

import type { PropertyDeedModel } from "../client-v2/src/PropertyDeed";
import type { DeedAffordance, DeedProjection, DeedState, DeedTile, ManagePropertyAction } from "./clientDeedTypes.js";
import type { ClientEmit } from "./economyUiTypes.js";

type DeedAction = Parameters<PropertyDeedModel["onAction"]>[0];
type DeedControls = NonNullable<PropertyDeedModel["controls"]>;
type SellControl = DeedControls["sell"];
interface DeedResult { readonly success?: boolean; readonly error?: string }
interface DeedHooks {
  readonly emitServer: ClientEmit<"manage-property", { readonly tileIndex: number; readonly action: ManagePropertyAction }, DeedResult>;
  readonly say: (text: string) => void;
  readonly renderAll: () => void;
  readonly captureActionStatusNode: (trigger?: Element | null) => HTMLElement | null;
  readonly announceActionStatus: (message: string, node?: HTMLElement | null) => void;
}
const state = roomState as unknown as DeedState;
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);

let host: DeedHooks = { emitServer: noop, say: noop, renderAll: noop, captureActionStatusNode: () => null, announceActionStatus: noop };

let deedNotice: { readonly tileIndex: number; readonly text: string } | null = null;

function noop() {}

function manageProperty(tileIndex: number, action: ManagePropertyAction, trigger: Element | null = document.activeElement) {
  const triggerId = trigger?.id;
  // Do not append a legacy status node inside a React root. This renderer
  // presents the same refusal inline, while the shared announcer speaks it.
  const projected = hasClientRenderer("propertyDeed") && TILES[tileIndex]?.kind === "property";
  const statusNode = projected ? null : host.captureActionStatusNode(trigger);
  const payload = { tileIndex, action };
  host.emitServer("manage-property", payload, (response) => {
    if (response?.success === false) {
      const message = response.error || "Property action could not be completed.";
      if (projected && state.deedDetail === tileIndex) deedNotice = { tileIndex, text: friendlyActionError(message) };
      host.announceActionStatus(message, statusNode);
    } else if (projected && deedNotice?.tileIndex === tileIndex) deedNotice = null;
    const restoreFocus = document.activeElement === trigger || document.activeElement === document.body;
    host.renderAll();
    if (restoreFocus && state.deedDetail === tileIndex && !$("#deed-modal")?.classList.contains("is-hidden")) {
      const target = triggerId && (document.getElementById(triggerId) as HTMLButtonElement | null);
      const nextSell = action === "sell-house" ? $<HTMLButtonElement>("#deed-detail-trade-deed") : null;
      const focusTarget = target && !target.disabled ? target : nextSell && !nextSell.disabled ? nextSell : $("#deed-detail-close");
      focusTarget?.focus();
    }
  });
}

export function configureDeedDetail(hooks: Partial<DeedHooks>) {
  host = { ...host, ...hooks };
}

export function tradeDeedActionHTML({ mine, action, label = "SELL DEED" }: { mine: boolean; action?: DeedAffordance; label?: string }) {
  if (!mine) return "";
  const reason = action?.reason || "Property trade is unavailable right now.";
  return `<button class="btn-dark deed-detail-context-sell" id="deed-detail-trade-deed" ${!action?.enabled ? "disabled" : ""} aria-describedby="deed-detail-trade-deed-note">
      <span class="t-label">${label}</span>
    </button>
    <p class="deed-detail-context-note" id="deed-detail-trade-deed-note">${action?.enabled ? "Offer this deed in a trade and agree on the price." : esc(reason)}</p>`;
}

export function deedManagementActionsHTML(mortgageBtn: string, sellBtn: string) {
  return `<div class="deed-detail-actions">${mortgageBtn}${sellBtn}</div>`;
}

export function authoritativeBuildingLevel(serverTile?: Pick<DeedProjection, "houseCount"> | null, fallbackLevel = 0) {
  const level = Number(serverTile?.houseCount);
  return Number.isInteger(level) && level >= 0 ? level : (Number(fallbackLevel) || 0);
}

export function contextualSellMode(level: number) {
  return Number(level) > 0 ? "sell-house" : "sell-deed";
}

/** Mirror of canBuildEvenly for selling: no deed may fall 2+ below another. */
function canSellEvenly(tile: DeedTile, targetLevel: number) {
  return groupEvenOk(tile, targetLevel, true);
}

function violatesEvenRule(lvl: number, targetLevel: number, selling: boolean) {
  if (!selling) return lvl + 1 < targetLevel;
  return lvl > targetLevel + 1;
}

function groupEvenOk(tile: DeedTile, targetLevel: number, selling: boolean) {
  if (!tile.group) return true;
  for (const t of TILES as readonly DeedTile[]) {
    if (t.group !== tile.group) continue;
    if (t.i === tile.i) continue;
    if (violatesEvenRule(state.houses[t.i] || 0, targetLevel, selling)) return false;
  }
  return true;
}

function openDeedDetail(tileIdx: number, trigger: HTMLElement | null = null) {
  deedNotice = null;
  state.deedDetail = tileIdx;
  renderDeedDetail();
  openSurface("#deed-modal", "#deed-detail-close", { trigger });
}

function closeDeedDetail() {
  deedNotice = null;
  state.deedDetail = null;
  closeSurface("#deed-modal");
}

function propertyBuildingControls(tile: DeedTile, mine: boolean, level: number, isMortgaged: boolean, projectedActions: DeedProjection["propertyActions"] | null, houseCost: number): DeedControls | null {
  if (tile.kind !== "property" || !mine) return null;
  const maxed = level >= HOTEL_LEVEL;
  const canAfford = (state.players[0]?.cash ?? 0) >= houseCost;
  const nextLevel = level + 1;
  let reason = "";
  if (projectedActions?.buildHouse && !projectedActions.buildHouse.enabled) reason = projectedActions.buildHouse.reason ?? "";
  else if (isMortgaged) reason = "Unmortgage this deed before building on it.";
  else if (!ownsFullGroup("p1", tile.group)) reason = `You need every ${tile.group?.toUpperCase() ?? ""} deed to build here.`;
  else if (maxed) reason = "Fully developed: hotel already built.";
  else if (!canBuildEvenly(tile, nextLevel)) reason = "Build evenly: raise the lower deeds in this set first.";
  else if (!canAfford) reason = `You need $${houseCost} to build here.`;
  const trade = projectedActions?.tradeDeed;
  const sellingBuilding = contextualSellMode(level) === "sell-house";
  const evenSale = sellingBuilding && canSellEvenly(tile, level - 1);
  const canSell = sellingBuilding ? (projectedActions?.sellHouse ? projectedActions.sellHouse.enabled : evenSale) : Boolean(trade?.enabled);
  const sellReason = sellingBuilding ? projectedActions?.sellHouse?.reason || (!evenSale ? "Sell evenly: sell from the tallest deeds in this set first." : "You cannot sell here right now.")
    : trade?.reason || "Property trade is unavailable right now.";
  return {
    build: { enabled: projectedActions?.buildHouse ? projectedActions.buildHouse.enabled : !reason,
      label: maxed ? "HOTEL BUILT" : nextLevel === HOTEL_LEVEL ? "BUY HOTEL" : "BUY HOUSE", cost: houseCost, reason },
    sell: { enabled: canSell, kind: sellingBuilding ? "building" : "deed",
      label: sellingBuilding ? (level === HOTEL_LEVEL ? "SELL HOTEL" : "SELL HOUSE") : "SELL DEED",
      credit: projectedActions?.sellHouse?.cost ?? Math.floor(houseCost / 2),
      note: sellingBuilding ? (canSell ? "" : sellReason) : (canSell ? "Offer this deed in a trade and agree on the price." : sellReason) }
  };
}

function sellControlHTML(sell: SellControl | null, trade?: DeedAffordance) {
  if (!sell) return "";
  if (sell.kind === "deed") return tradeDeedActionHTML({ mine: true, action: trade, label: sell.label });
  return `<button class="btn-dark deed-detail-context-sell" id="deed-detail-sell" ${sell.enabled ? "" : "disabled"} ${sell.note ? 'aria-describedby="deed-detail-sell-note"' : ''}>
          <span class="t-label">${sell.label}</span><span class="t-micro">+$${sell.credit}</span>
        </button>${sell.note ? `<span class="deed-detail-context-note" id="deed-detail-sell-note">${esc(sell.note)}</span>` : ''}`;
}

function onDeedAction(tile: DeedTile, action: DeedAction, trigger: Element | null) {
  if (action === "close") return closeDeedDetail();
  if (action === "build") return manageProperty(tile.i, "build-house", trigger);
  if (action === "sell") return manageProperty(tile.i, "sell-house", trigger);
  if (action === "trade") {
    closeDeedDetail();
    const returnTrigger = document.activeElement === document.body ? null : document.activeElement as HTMLElement | null;
    return openTradeModalForDeed(tile.i, returnTrigger);
  }
  if (action === "mortgage") return manageProperty(tile.i, state.mortgaged[tile.i] ? "unmortgage" : "mortgage", trigger);
}

function renderDeedDetail() {
  if (state.deedDetail == null) return;
  const tile: DeedTile | undefined = TILES[state.deedDetail];
  if (!tile) return;
  const serverTile = state.serverTiles.find(entry => Number(entry.index) === Number(tile.i)) || null;
  const projectedActions = serverTile?.propertyActions || null;
  const mine = state.owners[tile.i] === "p1";
  const isProperty = tile.kind === "property";
  const level = authoritativeBuildingLevel(serverTile, state.houses[tile.i] || 0);
  const isMortgaged = !!state.mortgaged[tile.i];
  const trade = projectedActions?.tradeDeed;
  const table = isProperty ? deedRentSchedule(tile) : null;
  const houseCost = isProperty ? Number(serverTile?.houseCost) || (table?.housePrice ?? 0) : 0;
  const controls = propertyBuildingControls(tile, mine, level, isMortgaged, projectedActions, houseCost);

  const mortgageAction = isMortgaged ? projectedActions?.unmortgage : projectedActions?.mortgage;
  const colorSetHasBuildings = isProperty && TILES.some((candidate: DeedTile) => candidate.group === tile.group
    && authoritativeBuildingLevel(state.serverTiles.find(entry => Number(entry.index) === Number(candidate.i)), state.houses[candidate.i] || 0) > 0);
  const mortgageReason = mine
    ? mortgageAction?.reason
      ? (!isMortgaged && colorSetHasBuildings && mortgageAction.reason === "You cannot mortgage this property right now."
        ? "Sell all buildings in this color set before mortgaging." : mortgageAction.reason)
      : (!isMortgaged && !mortgageAction && colorSetHasBuildings ? "Sell all buildings in this color set before mortgaging." : "")
    : "";
  const mortgageDisabled = mortgageAction ? !mortgageAction.enabled : (!isMortgaged && colorSetHasBuildings);
  const mortgageLabel = isMortgaged ? `UNMORTGAGE $${mortgageAction?.cost ?? unmortgageCost(tile)}` : `MORTGAGE +$${mortgageAction?.cost ?? mortgageValue(tile)}`;
  const card = $("#deed-card-detail");
  if (!card) return;
  if (hasClientRenderer("propertyDeed")) {
    if (isProperty) {
      const model: PropertyDeedModel = {
        name: tile.name, caption: `${tile.group?.toUpperCase() ?? ""} SET · $${Number(tile.price).toLocaleString()}${isMortgaged ? " · MORTGAGED" : ""}`,
        accent: accentOf(tile), mortgaged: isMortgaged, currentRent: deedCurrentRentLabel(tile, level),
        steps: table ? propertyRentSteps(table, level) : [], house: boardBuildingFaceView(false), hotel: boardBuildingFaceView(true),
        actionNotice: deedNotice?.tileIndex === tile.i ? deedNotice.text : "",
        controls, mortgage: mine ? { enabled: !mortgageDisabled, label: mortgageLabel, reason: mortgageReason } : null,
        onAction: (action, trigger) => onDeedAction(tile, action, trigger),
      };
      renderClientSlot("propertyDeed", card, model);
      return;
    }
    // A railroad or utility reuses the same physical card. Give its existing
    // renderer exclusive ownership before it writes into that node.
    if (card.dataset.clientRenderer === "react") {
      renderClientSlot("propertyDeed", card, null);
      delete card.dataset.clientRenderer;
    }
  }
  const mortgageBtn = mine
    ? `<button class="btn-dark deed-detail-close${isMortgaged ? " deed-detail-redeem" : ""}" id="deed-detail-mortgage" ${mortgageDisabled ? "disabled" : ""} ${mortgageReason ? 'aria-describedby="deed-detail-mortgage-reason"' : ""}>
        <span class="t-label f11">${mortgageLabel}</span>
      </button>`
    : "";
  const sellButton = controls ? sellControlHTML(controls.sell, trade) : tradeDeedActionHTML({ mine, action: trade });

  card.innerHTML = `
    <div class="deed-detail-rail" style="background:${accentOf(tile)}"></div>
    <div class="deed-detail-body${isMortgaged ? " deed-detail-is-mortgaged" : ""}">
      <div class="deed-detail-head">
        <div class="deed-detail-icon">${popIconHTML(tile)}</div>
        <div class="pop-headtext">
          <div class="t-micro g400">${isProperty ? `${tile.group?.toUpperCase() ?? ""} SET` : tile.kind === 'utility' ? 'UTILITY DEED' : kindLabel(tile)} · $${Number(tile.price).toLocaleString()}${isMortgaged ? " · MORTGAGED" : ""}</div>
          <h3 class="t-section deed-detail-title" id="deed-card-title">${tile.name}</h3>
        </div>
        ${closeButtonHTML({ id: "deed-detail-close", label: "Close deed details", className: "deed-detail-close" })}
      </div>

      ${isMortgaged ? `<div class="deed-detail-mortgage-status"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 8V5a4 4 0 0 1 8 0v3M3 8h12v9H3z"/><path d="M9 11v3"/></svg><span class="t-label f11">MORTGAGED · RENT PAUSED</span></div>` : ""}
      <div class="deed-detail-stats">
        ${popRow(isProperty ? "CURRENT RENT" : (tile.kind === "utility" ? "RENT MULTIPLIER" : "CURRENT RENT"), deedCurrentRentLabel(tile, level), "green")}
      </div>

      <div class="deed-detail-ladder" role="group" aria-label="Rent schedule">${deedLadderHTML(tile, level)}</div>

      <div class="deed-detail-primary-build">${controls ? `<button class="${controls.build.enabled ? "cta-red" : "btn-dark deed-detail-buy-blocked"} deed-detail-build-btn" id="deed-detail-buy" ${controls.build.enabled ? "" : "disabled"}>
        <span class="t-label">${controls.build.label}</span><span class="t-micro">$${houseCost}</span>
      </button>${!controls.build.enabled && controls.build.reason ? `<p class="deed-detail-build-msg">${esc(controls.build.reason)}</p>` : ""}` : ""}</div>

      ${tile.kind === "railroad" && /AIRPORT/i.test(tile.name) ? `<details class="deed-detail-airport-details"><summary>Airport fees</summary>${airportFeesHTML(tile, mine)}</details>` : airportFeesHTML(tile, mine)}

      ${deedManagementActionsHTML(mortgageBtn, sellButton)}
      ${mortgageReason ? `<p class="t-body ink-2" id="deed-detail-mortgage-reason">${esc(mortgageReason)}</p>` : ""}
    </div>`;

  if (mine) bindAirportFees(card, tile);
  const actions: Readonly<Record<string, DeedAction>> = { "deed-detail-close": "close", "deed-detail-buy": "build", "deed-detail-sell": "sell",
    "deed-detail-trade-deed": "trade", "deed-detail-mortgage": "mortgage" };
  for (const [id, action] of Object.entries(actions)) {
    $(`#${id}`)?.addEventListener("click", event => onDeedAction(tile, action, event.currentTarget as Element | null));
  }
}

/** Monopoly rule: you can only add a house to a property if doing so keeps
 *  the +1 step in step with every other deed in the group. */
function canBuildEvenly(tile: DeedTile, targetLevel: number) {
  return groupEvenOk(tile, targetLevel, false);
}

function onRailDeedClick(e: Event) {
  const target = e.target as Element | null;
  if (target?.closest("[data-buy]")) return;
  if (target?.closest("[data-trade]")) return;
  const card = target?.closest<HTMLElement>("[data-deed-open]");
  if (card) openDeedDetail(Number(card.dataset.deedOpen), card);
}

export function bindDeedDetail() {
  // open the deed / house manager from a MY DEEDS card
  $("#right-rail-body")?.addEventListener("click", onRailDeedClick);
  $("#deed-scrim")?.addEventListener("click", closeDeedDetail);
}

export { openDeedDetail, closeDeedDetail, renderDeedDetail };
