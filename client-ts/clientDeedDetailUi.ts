// DEED DETAIL / HOUSE MANAGER: the deed modal (renderDeedDetail, open and close), the even-build
// and even-sell rule mirrors, and the build, sell and mortgage emitters. The MY DEEDS card click
// that opens it is here too. emitServer is injected; markup and payloads must match main.js.
import { esc } from "./clientDom.js";
import { friendlyActionError } from "./clientActionErrorCopy.js";
import { closeButtonHTML } from "./clientCloseButton.js";
import { state as roomState } from "./clientState.js";
import { HOTEL_LEVEL, TILES, mortgageValue, unmortgageCost } from "./clientBoardData.js";
import { deedRentSchedule, ownsFullGroup } from "./clientDeedRules.js";
import { deedCurrentRentLabel, deedLadderHTML, groupRentSteps, propertyRentSteps } from "./clientDeedsRender.js";
import { closeSurface, openSurface } from "./clientSurfaces.js";
import { accentOf, kindLabel, popIconHTML, popRow } from "./clientPopupUi.js";
import { airportFeesHTML, airportFeesModel, mountAirportFees } from "./clientFlightUi.js";
import { boardBuildingFaceView, deedSpriteView } from "./clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { openTradeModalForDeed } from "./clientTradeUi.js";

import type { DeedAirportFees, DeedMark, PropertyDeedModel } from "../client-v2/src/PropertyDeed";
import type { DeedAffordance, DeedProjection, DeedState, DeedTile, ManagePropertyAction } from "./clientDeedTypes.js";
import type { ClientEmit } from "./economyUiTypes.js";

type DeedAction = Parameters<PropertyDeedModel["onAction"]>[0];
type DeedControls = NonNullable<PropertyDeedModel["controls"]>;
type SellControl = DeedControls["sell"];
interface DeedResult { readonly success?: boolean; readonly error?: string }
interface ManagePropertyContext {
  readonly visitId: number;
  readonly tileIndex: number;
  readonly action: ManagePropertyAction;
  readonly trigger: Element | null;
  readonly triggerId?: string;
  readonly projected: boolean;
  readonly statusNode: HTMLElement | null;
}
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

let deedVisitId = 0;
let deedNotice: { readonly tileIndex: number; readonly text: string } | null = null;

function noop() {}

function isCurrentDeedVisit({ visitId, tileIndex }: ManagePropertyContext) {
  return visitId === deedVisitId && state.deedDetail === tileIndex;
}

function updateManagePropertyNotice({ tileIndex, projected }: ManagePropertyContext, message: string | null) {
  if (!projected) return;
  if (message !== null) deedNotice = { tileIndex, text: friendlyActionError(message) };
  else if (deedNotice?.tileIndex === tileIndex) deedNotice = null;
}

function announceManagePropertyResult(context: ManagePropertyContext, response?: DeedResult) {
  const currentVisit = isCurrentDeedVisit(context);
  const message = response?.success === false ? response.error || "Property action could not be completed." : null;
  if (currentVisit) updateManagePropertyNotice(context, message);
  if (message !== null) host.announceActionStatus(message, currentVisit ? context.statusNode : null);
}

function enabledDeedButton(id?: string) {
  const button = id ? document.getElementById(id) as HTMLButtonElement | null : null;
  return button && !button.disabled ? button : null;
}

function restoreManagePropertyFocus(context: ManagePropertyContext) {
  if (!isCurrentDeedVisit(context) || $("#deed-modal")?.classList.contains("is-hidden")) return;
  const fallbackId = context.action === "sell-house" ? "deed-detail-trade-deed" : undefined;
  (enabledDeedButton(context.triggerId) ?? enabledDeedButton(fallbackId) ?? $("#deed-detail-close"))?.focus();
}

function completeManageProperty(context: ManagePropertyContext, response?: DeedResult) {
  announceManagePropertyResult(context, response);
  const shouldRestoreFocus = document.activeElement === context.trigger || document.activeElement === document.body;
  host.renderAll();
  if (shouldRestoreFocus) restoreManagePropertyFocus(context);
}

function manageProperty(tileIndex: number, action: ManagePropertyAction, trigger: Element | null = document.activeElement) {
  const triggerId = trigger?.id;
  // Do not append a legacy status node inside a React root. This renderer
  // presents the same refusal inline, while the shared announcer speaks it.
  const projected = hasClientRenderer("propertyDeed");
  const statusNode = projected ? null : host.captureActionStatusNode(trigger);
  const context = { visitId: deedVisitId, tileIndex, action, trigger, triggerId, projected, statusNode };
  const payload = { tileIndex, action };
  host.emitServer("manage-property", payload, response => {
    completeManageProperty(context, response);
  });
}

export function configureDeedDetail(hooks: Partial<DeedHooks>) {
  host = { ...host, ...hooks };
}

const TRADE_DEED_LABEL = "SELL DEED";
type TradeDeedAffordance = Pick<SellControl, "enabled" | "note">;

function tradeDeedAffordance(action?: DeedAffordance): TradeDeedAffordance {
  const enabled = Boolean(action?.enabled);
  const note = enabled ? "Offer this deed in a trade and agree on the price." : action?.reason || "Property trade is unavailable right now.";
  return { enabled, note };
}

function tradeDeedButtonHTML({ enabled, label, note }: TradeDeedAffordance & Pick<SellControl, "label">) {
  return `<button class="btn-dark deed-detail-context-sell" id="deed-detail-trade-deed" ${enabled ? "" : "disabled"} aria-describedby="deed-detail-trade-deed-note">
      <span class="t-label">${label}</span>
    </button>
    <p class="deed-detail-context-note" id="deed-detail-trade-deed-note">${esc(note)}</p>`;
}

export function tradeDeedActionHTML({ mine, action, label = TRADE_DEED_LABEL }: { mine: boolean; action?: DeedAffordance; label?: string }) {
  if (!mine) return "";
  return tradeDeedButtonHTML({ ...tradeDeedAffordance(action), label });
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

interface PropertyActionContext {
  readonly tile: DeedTile;
  readonly mine: boolean;
  readonly level: number;
  readonly isMortgaged: boolean;
  readonly rules: DeedProjection["propertyActions"] | null;
  readonly houseCost: number;
}

interface MortgageReasonContext {
  readonly mine: boolean;
  readonly mortgaged: boolean;
  readonly hasBuildings: boolean;
  readonly rule?: DeedAffordance;
}

function openDeedDetail(tileIdx: number, trigger: HTMLElement | null = null) {
  deedVisitId += 1;
  deedNotice = null;
  state.deedDetail = tileIdx;
  renderDeedDetail();
  openSurface("#deed-modal", "#deed-detail-close", { trigger });
}

function closeDeedDetail() {
  deedVisitId += 1;
  deedNotice = null;
  state.deedDetail = null;
  closeSurface("#deed-modal");
}

function buildBlockReason(context: PropertyActionContext) {
  const { rules } = context;
  const rule = rules?.buildHouse;
  if (rule && !rule.enabled) return rule.reason ?? "";
  return fallbackBuildBlockReason(context);
}

function fallbackBuildBlockReason({ tile, level, isMortgaged, houseCost }: PropertyActionContext) {
  if (isMortgaged) return "Unmortgage this deed before building on it.";
  if (!ownsFullGroup("p1", tile.group)) return `You need every ${tile.group?.toUpperCase() ?? ""} deed to build here.`;
  if (level >= HOTEL_LEVEL) return "Fully developed: hotel already built.";
  if (!canBuildEvenly(tile, level + 1)) return "Build evenly: raise the lower deeds in this set first.";
  return (state.players[0]?.cash ?? 0) >= houseCost ? "" : `You need $${houseCost} to build here.`;
}

function buildControl(context: PropertyActionContext): DeedControls["build"] {
  const { level, houseCost, rules } = context;
  const reason = buildBlockReason(context);
  const rule = rules?.buildHouse;
  const label = level >= HOTEL_LEVEL ? "HOTEL BUILT" : level + 1 === HOTEL_LEVEL ? "BUY HOTEL" : "BUY HOUSE";
  return { enabled: rule ? rule.enabled : !reason, label, cost: houseCost, reason };
}

function buildingSaleControl({ tile, level, rules, houseCost }: PropertyActionContext): SellControl {
  const rule = rules?.sellHouse;
  const credit = rule?.cost ?? Math.floor(houseCost / 2);
  const evenSale = canSellEvenly(tile, level - 1);
  const enabled = rule ? rule.enabled : evenSale;
  const fallback = evenSale ? "You cannot sell here right now." : "Sell evenly: sell from the tallest deeds in this set first.";
  return { enabled, kind: "building", label: level === HOTEL_LEVEL ? "SELL HOTEL" : "SELL HOUSE",
    credit, note: enabled ? "" : rule?.reason || fallback };
}

function propertySaleControl(context: PropertyActionContext): SellControl {
  const { level, rules } = context;
  if (contextualSellMode(level) === "sell-house") return buildingSaleControl(context);
  const credit = rules?.sellHouse?.cost ?? Math.floor(context.houseCost / 2);
  return { ...tradeDeedAffordance(rules?.tradeDeed), kind: "deed", label: TRADE_DEED_LABEL, credit };
}

function propertyBuildingControls(context: PropertyActionContext): DeedControls | null {
  const { tile, mine } = context;
  if (tile.kind !== "property" || !mine) return null;
  return {
    build: buildControl(context),
    sell: propertySaleControl(context),
  };
}

function sellControlHTML(sell: SellControl) {
  if (sell.kind === "deed") return tradeDeedButtonHTML(sell);
  return `<button class="btn-dark deed-detail-context-sell" id="deed-detail-sell" ${sell.enabled ? "" : "disabled"} ${sell.note ? 'aria-describedby="deed-detail-sell-note"' : ''}>
          <span class="t-label">${sell.label}</span><span class="t-micro">+$${sell.credit}</span>
        </button>${sell.note ? `<span class="deed-detail-context-note" id="deed-detail-sell-note">${esc(sell.note)}</span>` : ''}`;
}

const deedActionHandlers: Readonly<Record<DeedAction, (tile: DeedTile, trigger: Element | null) => void>> = {
  close: () => closeDeedDetail(),
  build: (tile, trigger) => manageProperty(tile.i, "build-house", trigger),
  sell: (tile, trigger) => manageProperty(tile.i, "sell-house", trigger),
  trade: tile => {
    closeDeedDetail();
    const returnTrigger = document.activeElement === document.body ? null : document.activeElement as HTMLElement | null;
    openTradeModalForDeed(tile.i, returnTrigger);
  },
  mortgage: (tile, trigger) => manageProperty(tile.i, state.mortgaged[tile.i] ? "unmortgage" : "mortgage", trigger),
};

function onDeedAction(tile: DeedTile, action: DeedAction, trigger: Element | null) {
  if (Object.hasOwn(deedActionHandlers, action)) deedActionHandlers[action](tile, trigger);
}

function serverDeed(tile: DeedTile) {
  return state.serverTiles.find(entry => Number(entry.index) === Number(tile.i)) || null;
}

function buildingLevel(tile: DeedTile, projection = serverDeed(tile)) {
  return authoritativeBuildingLevel(projection, state.houses[tile.i] || 0);
}

function hasBuildingsInColorSet(tile: DeedTile) {
  if (tile.kind !== "property") return false;
  return TILES.some((candidate: DeedTile) => candidate.group === tile.group && buildingLevel(candidate) > 0);
}

function mortgageBlockReason({ mine, mortgaged, hasBuildings, rule }: MortgageReasonContext) {
  if (!mine) return "";
  const reason = rule?.reason || "";
  if (mortgaged || !hasBuildings) return reason;
  if (rule && reason !== "You cannot mortgage this property right now.") return reason;
  return "Sell all buildings in this color set before mortgaging.";
}

function mortgageControl({ tile, mine, isMortgaged, rules }: PropertyActionContext) {
  const mortgaged = isMortgaged;
  const rule = mortgaged ? rules?.unmortgage : rules?.mortgage;
  const hasBuildings = hasBuildingsInColorSet(tile);
  const enabled = rule ? Boolean(rule.enabled) : (mortgaged || !hasBuildings);
  const label = mortgaged ? `UNMORTGAGE $${rule?.cost ?? unmortgageCost(tile)}` : `MORTGAGE +$${rule?.cost ?? mortgageValue(tile)}`;
  return { enabled, label, reason: mortgageBlockReason({ mine, mortgaged, hasBuildings, rule }) };
}

function deedDetailProjection(tile: DeedTile) {
  const serverTile = serverDeed(tile);
  const rules = serverTile?.propertyActions || null;
  const mine = state.owners[tile.i] === "p1";
  const level = buildingLevel(tile, serverTile);
  const isMortgaged = !!state.mortgaged[tile.i];
  const table = tile.kind === "property" ? deedRentSchedule(tile) : null;
  const houseCost = tile.kind === "property" ? Number(serverTile?.houseCost) || (table?.housePrice ?? 0) : 0;
  const actionContext = { tile, mine, level, isMortgaged, rules, houseCost };
  return { mine, level, isMortgaged, table, trade: rules?.tradeDeed,
    controls: propertyBuildingControls(actionContext),
    mortgage: mortgageControl(actionContext) };
}

type DeedDetailProjection = ReturnType<typeof deedDetailProjection>;

interface DeedDetailRenderContext {
  readonly card: HTMLElement;
  readonly tile: DeedTile;
  readonly view: DeedDetailProjection;
}

function deedHeading(tile: DeedTile) {
  if (tile.kind === "property") return `${tile.group?.toUpperCase() ?? ""} SET`;
  return tile.kind === "utility" ? "UTILITY DEED" : kindLabel(tile);
}

function deedCaption(tile: DeedTile, isMortgaged: boolean) {
  return `${deedHeading(tile)} · $${Number(tile.price).toLocaleString()}${isMortgaged ? " · MORTGAGED" : ""}`;
}

/** The railroad or utility mark at the given sprite size; colour properties use the card's own art. */
function groupMark(tile: DeedTile, size: number): DeedMark | null {
  if (tile.kind === "railroad") {
    if (tile.name.includes("AIRPORT")) return { kind: "airport" };
    return { kind: "sprite", ...deedSpriteView("train", size) };
  }
  if (tile.kind !== "utility") return null;
  return { kind: "sprite", ...deedSpriteView(tile.name === "ELECTRIC COMPANY" ? "bulb" : "faucet", size) };
}

function rentStatLabel(tile: DeedTile) {
  return tile.kind === "utility" ? "RENT MULTIPLIER" : "CURRENT RENT";
}

// A fee edit publishes a new room snapshot and redraws the same card.
// Keep the player's disclosure open only within that same deed visit.
function airportDisclosureOpen(tile: DeedTile) {
  const existing = $("#deed-card-detail")?.querySelector(`.deed-detail-airport-details[open][data-deed-index="${tile.i}"]`);
  return Boolean(existing && $("#deed-modal")?.classList.contains("is-hidden") === false);
}

function deedAirportFees(tile: DeedTile, mine: boolean): DeedAirportFees | null {
  const block = airportFeesModel(tile, mine);
  if (!block) return null;
  const disclosure = /AIRPORT/i.test(tile.name) ? { open: airportDisclosureOpen(tile) } : null;
  return { tileIndex: tile.i, disclosure, block };
}

function propertyDeedModel(tile: DeedTile, view: DeedDetailProjection): PropertyDeedModel {
  const { mine, isMortgaged, level, table, mortgage, controls } = view;
  const isProperty = tile.kind === "property";
  const propertySteps = table ? propertyRentSteps(table, tile, level) : [];
  return {
    name: tile.name, caption: deedCaption(tile, isMortgaged), accent: accentOf(tile), mortgaged: isMortgaged,
    statLabel: rentStatLabel(tile), currentRent: deedCurrentRentLabel(tile, level),
    icon: groupMark(tile, 4), pips: groupMark(tile, 2), steps: isProperty ? propertySteps : groupRentSteps(tile),
    house: boardBuildingFaceView(false), hotel: boardBuildingFaceView(true),
    actionNotice: deedNotice?.tileIndex === tile.i ? deedNotice.text : "",
    controls, mortgage: mine ? mortgage : null,
    trade: mine && !controls ? { ...tradeDeedAffordance(view.trade), kind: "deed", label: TRADE_DEED_LABEL } : null,
    airportFees: deedAirportFees(tile, mine),
    onAction: (action, trigger) => onDeedAction(tile, action, trigger),
  };
}

function buildControlHTML(build?: DeedControls["build"]) {
  if (!build) return "";
  const note = !build.enabled && build.reason ? `<p class="deed-detail-build-msg">${esc(build.reason)}</p>` : "";
  return `<button class="${build.enabled ? "cta-red" : "btn-dark deed-detail-buy-blocked"} deed-detail-build-btn" id="deed-detail-buy" ${build.enabled ? "" : "disabled"}>
        <span class="t-label">${build.label}</span><span class="t-micro">$${build.cost}</span>
      </button>${note}`;
}

function mortgageControlHTML(mortgage: DeedDetailProjection["mortgage"], isMortgaged: boolean) {
  return `<button class="btn-dark deed-detail-close${isMortgaged ? " deed-detail-redeem" : ""}" id="deed-detail-mortgage" ${mortgage.enabled ? "" : "disabled"} ${mortgage.reason ? 'aria-describedby="deed-detail-mortgage-reason"' : ""}>
        <span class="t-label f11">${mortgage.label}</span>
      </button>`;
}

function deedAirportFeesHTML({ card, tile, view }: DeedDetailRenderContext) {
  const fees = airportFeesHTML(tile, view.mine);
  if (!fees || !/AIRPORT/i.test(tile.name)) return fees;
  // A fee edit publishes a new room snapshot and redraws this same card.
  // Keep the player's disclosure open only within that same deed visit.
  const deedIndex = String(tile.i);
  const existing = card.querySelector(`.deed-detail-airport-details[open][data-deed-index="${deedIndex}"]`);
  const stillOpen = existing && $("#deed-modal")?.classList.contains("is-hidden") === false;
  return `<details class="deed-detail-airport-details" data-deed-index="${deedIndex}"${stillOpen ? " open" : ""}><summary>Airport fees</summary>${fees}</details>`;
}

function renderLegacyDeed(context: DeedDetailRenderContext) {
  const { card, tile, view } = context;
  const { mine, isMortgaged, level, trade, controls, mortgage } = view;
  const mortgageBtn = mine ? mortgageControlHTML(mortgage, isMortgaged) : "";
  const sellButton = controls ? sellControlHTML(controls.sell) : tradeDeedActionHTML({ mine, action: trade });
  const rentLabel = rentStatLabel(tile);
  card.innerHTML = `
    <div class="deed-detail-rail" style="background:${accentOf(tile)}"></div>
    <div class="deed-detail-body${isMortgaged ? " deed-detail-is-mortgaged" : ""}">
      <div class="deed-detail-head">
        <div class="deed-detail-icon">${popIconHTML(tile)}</div>
        <div class="pop-headtext">
          <div class="t-micro g400">${deedCaption(tile, isMortgaged)}</div>
          <h3 class="t-section deed-detail-title" id="deed-card-title">${tile.name}</h3>
        </div>
        ${closeButtonHTML({ id: "deed-detail-close", label: "Close deed details", className: "deed-detail-close" })}
      </div>

      ${isMortgaged ? `<div class="deed-detail-mortgage-status"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 8V5a4 4 0 0 1 8 0v3M3 8h12v9H3z"/><path d="M9 11v3"/></svg><span class="t-label f11">MORTGAGED · RENT PAUSED</span></div>` : ""}
      <div class="deed-detail-stats">
        ${popRow(rentLabel, deedCurrentRentLabel(tile, level), "green")}
      </div>

      <div class="deed-detail-ladder" role="group" aria-label="Rent schedule">${deedLadderHTML(tile, level)}</div>

      <div class="deed-detail-primary-build">${buildControlHTML(controls?.build)}</div>

      ${deedAirportFeesHTML(context)}

      ${deedManagementActionsHTML(mortgageBtn, sellButton)}
      ${mortgage.reason ? `<p class="t-body ink-2" id="deed-detail-mortgage-reason">${esc(mortgage.reason)}</p>` : ""}
    </div>`;


  mountAirportFees(card, tile, mine);
  const actions: Readonly<Record<string, DeedAction>> = { "deed-detail-close": "close", "deed-detail-buy": "build", "deed-detail-sell": "sell",
    "deed-detail-trade-deed": "trade", "deed-detail-mortgage": "mortgage" };
  for (const [id, action] of Object.entries(actions)) {
    $(`#${id}`)?.addEventListener("click", event => onDeedAction(tile, action, event.currentTarget as Element | null));
  }
}

function resolveDeedDetailRenderContext(): DeedDetailRenderContext | null {
  if (state.deedDetail == null) return null;
  const tile = TILES[state.deedDetail];
  if (!tile) return null;
  const view = deedDetailProjection(tile);
  const card = $("#deed-card-detail");
  if (!card) return null;
  return { card, tile, view };
}

function renderDeedCard(context: DeedDetailRenderContext) {
  const { card, tile, view } = context;
  if (!hasClientRenderer("propertyDeed")) return renderLegacyDeed(context);
  renderClientSlot("propertyDeed", card, propertyDeedModel(tile, view));
}

function renderDeedDetail() {
  const context = resolveDeedDetailRenderContext();
  if (!context) return;
  renderDeedCard(context);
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
