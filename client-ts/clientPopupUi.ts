// TILE POPUP: the inspected-deed popup and the pure render helpers (accent, kind label, icon,
// effect copy, rent schedule) that the deed, choice and auction cards also reuse. Templates match
// the main.js markup byte for byte. Game-bound calls (buyTile, record) arrive via configurePopup hooks.
import { esc } from "./clientDom.js";
import { closeButtonHTML } from "./clientCloseButton.js";
import { state as roomState } from "./clientState.js";
import { GROUP_COLOR, RENT_TABLE, HOTEL_LEVEL } from "./clientBoardData.js";
import { spriteHTML } from "./clientSprites.js";
import { renderBoardState } from "./clientBoardRender.js";
import { openSurface, closeSurface } from "./clientSurfaces.js";
import { deedCurrentRentLabel, deedLadderHTML, tileRentExplanation } from "./clientDeedsRender.js";
import { tileSupportsInspection } from "./clientTileInteraction.js";
import { airportFeesHTML, mountAirportFees } from "./clientFlightUi.js";

import type { DeedTile } from "./clientDeedTypes.js";

type TileLabel = Pick<DeedTile,"kind" | "name" | "group">;
interface PopupOwner {
  readonly id: string;
  readonly name: string;
  readonly color?: string;
}
interface PopupPlayer extends PopupOwner {
  readonly cash: number;
  readonly bankrupt?: boolean;
  readonly spectating?: boolean;
}
interface PopupState {
  selectedTile: DeedTile | null;
  highlight: number | null;
  readonly owners: Readonly<Partial<Record<number,string>>>;
  readonly houses: Readonly<Partial<Record<number,number>>>;
  readonly players: readonly PopupPlayer[];
  readonly settings: { readonly auction?: boolean };
  readonly pendingBuyTile: number | null;
  readonly phase: string;
  readonly turnIndex: number;
  readonly busy: boolean;
}
interface PopupHooks {
  buyTile(tile: DeedTile): void;
  record(copy: string): void;
  openDeedDetail(index: number, trigger: Element | null): void;
}
interface PopupCardView {
  readonly tile: DeedTile;
  readonly owner?: PopupOwner | null;
  readonly buyable: boolean;
  readonly unowned: boolean;
  readonly level: number;
}

// The current room and static board remain the only sources for these values.
const state = roomState as unknown as PopupState;
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);
let host: PopupHooks = { buyTile: noop, record: noop, openDeedDetail: noop };

function noop() {}

export function configurePopup(hooks: Partial<PopupHooks>) {
  host = { ...host, ...hooks };
}

const KIND_LABEL: Readonly<Partial<Record<string,string>>> = {
  property: "PROPERTY DEED",
  railroad: "RAILROAD DEED",
  utility: "UTILITY DEED",
  chance: "CHANCE TILE",
  chest: "CHEST TILE",
  tax: "TAX TILE",
};

const ACCENT_COLOR: Readonly<Partial<Record<string,string>>> = {
  chance: "#d74438",
  chest: "#cfa75f",
  utility: "#3e7d7b",
  railroad: "#9b783d",
  "corner-vacation": "#78894f",
  "corner-go": "#d74438",
  "corner-go-jail": "#d74438",
};

const EFFECT_COPY: Readonly<Partial<Record<string,string | ((tile: DeedTile) => string)>>> = {
  property: "If this deed is unowned, you may buy it from the bank. If another player owns it, you pay the listed rent.",
  railroad: "Transit deed. In this parlor ruleset, landing here charges the listed rent when owned by another player.",
  utility: "Utility deed. If unowned, it can be purchased. If owned by another player, landing here charges the listed rent.",
  chance: "Draw a Chance card and resolve it immediately.",
  chest: "Draw a Chest card and resolve it immediately.",
  tax: (tile) => `Pay $${tile.price ?? 200} into the vacation pool.`,
  "corner-go": "Collect $200 when you pass or land on GO.",
  "corner-jail": "Just visiting. No penalty is applied on this square.",
  "corner-go-jail": "Move directly to Prison. Do not pass Start or collect $200.",
  "corner-parking": "Collect the full vacation pool jackpot if any cash has built up there.",
  "corner-vacation": "Vacation is a resting space. Collect the vacation pool when enabled.",
};

function popIconRailroad(tile: TileLabel) {
  if (tile.name.includes("AIRPORT")) {
    return `<img class="airport-mark airport-mark-popup" src="/assets/airport-plane.svg" alt="Airport">`;
  }
  return spriteHTML("train", 4);
}

function popIconUtility(tile: TileLabel) {
  if (tile.name === "ELECTRIC COMPANY") return spriteHTML("bulb", 4);
  return spriteHTML("faucet", 4);
}

const POP_ICONS: Readonly<Partial<Record<string,(tile: TileLabel) => string>>> = {
  railroad: popIconRailroad,
  utility: popIconUtility,
  chance: () => `<img class="board-icon-mark board-icon-popup board-icon-surprise" src="/assets/board-icons/surprise.svg" alt="Surprise">`,
  chest: () => `<img class="board-icon-mark board-icon-popup board-icon-chest" src="/assets/board-icons/treasure-chest.svg" alt="Treasure">`,
  tax: () => "",
  "corner-go": () => `<span class="go-big" style="font-size:28px">GO</span>`,
  "corner-go-jail": () => `<svg class="pop-prison-mark" viewBox="0 0 16 10" shape-rendering="crispEdges" aria-hidden="true">${[1, 4, 7, 10, 13].map(x => `<rect x="${x}" y="0" width="1.4" height="10" fill="currentColor"/>`).join("")}<rect x="0" y="4" width="16" height="1.2" fill="currentColor"/></svg>`,
  "corner-parking": () => spriteHTML("car", 5),
  "corner-vacation": () => spriteHTML("palm", 5),
};

export function kindLabel(tile: TileLabel) {
  if (tile?.kind === "railroad" && tile.name?.includes("AIRPORT")) return "AIRPORT DEED";
  if (tile?.kind === "utility" && tile.name) return `${tile.name} DEED`;
  return KIND_LABEL[tile.kind] || "CORNER TILE";
}

export function accentOf(tile: TileLabel) {
  // Standard and Metro property groups come from the existing board catalog.
  if (tile.group) return GROUP_COLOR[tile.group as keyof typeof GROUP_COLOR];
  return ACCENT_COLOR[tile.kind] || "#5c5033";
}

export function effectText(tile: DeedTile) {
  if (tile?.kind === "railroad" && tile.name?.includes("AIRPORT")) {
    return "Airport rent increases with the number of airports you own.";
  }
  if (tile?.kind === "utility") return tileRentExplanation(tile);
  const entry = EFFECT_COPY[tile.kind] || "Board effect unavailable.";
  return typeof entry === "function" ? entry(tile) : entry;
}

export function popIconHTML(tile: TileLabel) {
  const builder = POP_ICONS[tile.kind];
  return builder ? builder(tile) : spriteHTML("diamond", 5);
}

export function popRow(label: string, value: string | number | undefined, cls = "ink") {
  return `<div class="pop-row"><span class="t-label f12 g-muted">${label}</span><span class="t-label f12 v ${cls}">${value}</span></div>`;
}

function popRentLabel(tile: DeedTile) {
  if (tile.kind === "utility") return deedCurrentRentLabel(tile);
  if (tile.rent != null) return `$${tile.rent}`;
  if (tile.kind === "tax") return `PAY $${tile.price ?? 200}`;
  return "-";
}

function popOwnerLabel(owner: PopupCardView["owner"], buyable: boolean) {
  if (owner) return owner.name;
  return buyable ? "UNOWNED" : "BANK";
}

function popBuildTag(buyable: boolean, level: number) {
  if (!buyable || level <= 0) return "";
  if (level === HOTEL_LEVEL) return ` <span class="t-label f11 g300">- HOTEL</span>`;
  const plural = level === 1 ? "" : "S";
  return ` <span class="t-label f11 g300">- ${level} HOUSE${plural}</span>`;
}

function popColorSetRows(tile: DeedTile) {
  if (!tile.group) return "";
  return popRow("HOUSE COST", `$${RENT_TABLE[tile.group as keyof typeof RENT_TABLE].housePrice}`, "g300");
}

function popRentSectionHTML(tile: DeedTile, buyable: boolean) {
  if (!buyable) return "";
  return `<div class="pop-effect-head">${spriteHTML("diamond", 3)}<span class="t-label f12 g300">RENT SCHEDULE</span></div><div class="deed-detail-ladder">${deedLadderHTML(tile)}</div>`;
}

function popEffectHeading(tile: TileLabel) {
  return ["railroad", "utility"].includes(tile.kind) ? "RENT RULE" : "SPECIAL EFFECT";
}

function popOwnerFootHTML(owner: PopupCardView["owner"]) {
  if (!owner) return "";
  return `<span class="t-label f12" style="color:${owner.color}">OWNED BY ${esc(owner.name)}</span>`;
}

function popAuctionHintHTML(unowned: boolean) {
  if (!unowned || !state.settings.auction) return "";
  return `<div class="pop-buy-row"><p class="t-micro ink-3" style="text-align:center">AUCTION RULES ON - BUY WHEN YOU LAND HERE</p></div>`;
}

function popCanBuyNow(tile: DeedTile) {
  const me = state.players[0];
  if (!me || me.bankrupt || me.spectating) return false;
  return state.pendingBuyTile === tile.i
    && me.cash >= (tile.price ?? 0)
    && state.phase === "playing"
    && state.turnIndex === 0
    && !state.busy;
}

function popBuyLabel(tile: DeedTile) {
  const me = state.players[0];
  if (me?.bankrupt || me?.spectating) return "SPECTATING";
  if (state.phase !== "playing") return "JOIN TO BUY";
  if (state.turnIndex !== 0) return "NOT YOUR TURN";
  if (state.pendingBuyTile !== tile.i) return "WAIT FOR LANDING";
  if (!me || me.cash < (tile.price ?? 0)) return "INSUFFICIENT FUNDS";
  return "BUY DEED";
}

function popBuyRowHTML(tile: DeedTile, unowned: boolean) {
  const showBuy = unowned && !state.settings.auction;
  if (!showBuy) return popAuctionHintHTML(unowned);
  const canBuy = popCanBuyNow(tile);
  const label = popBuyLabel(tile);
  return `<div class="pop-buy-row">
              <button class="cta-red pop-buy" id="pop-buy" ${canBuy ? "" : "disabled"}>
                <span class="cta-text cta-text-sm">${label}</span>
              </button>
            </div>`;
}

// Your own deeds get a one-click way into the manager (build / sell / mortgage).
function popManageRowHTML(tile: DeedTile, owner: PopupCardView["owner"]) {
  if (!owner || owner.id !== "p1") return "";
  if (!["property", "railroad", "utility"].includes(tile.kind)) return "";
  const label = tile.kind === "property" ? "MANAGE · BUILD / SELL / MORTGAGE" : "MANAGE · MORTGAGE";
  return `<div class="pop-buy-row"><button class="btn-dark pop-manage" id="pop-manage" type="button" data-deed-open="${tile.i}"><span class="t-label f12">${label}</span></button></div>`;
}

export function popupCardHTML({ tile, owner, buyable, unowned, level }: PopupCardView) {
  const rent = popRentLabel(tile);
  const ownerLabel = popOwnerLabel(owner, buyable);
  const buildTag = popBuildTag(buyable, level);
  return `
    <div class="pop-rail deed-detail-rail" style="background:${accentOf(tile)}"></div>
    <div class="deed-detail-body">
      <div class="deed-detail-head">
        <div class="deed-detail-icon">${popIconHTML(tile)}</div>
        <div class="pop-headtext">
          <div class="t-micro g400">${kindLabel(tile)}</div>
          <h3 class="t-section deed-detail-title" id="popup-card-title">${tile.name}${buildTag}</h3>
        </div>
        ${closeButtonHTML({ id: "pop-close", label: "Close property details", className: "deed-detail-close" })}
      </div>
      <div class="deed-detail-stats">
        ${tile.kind === "tax" ? popRow("TAX", rent, "green") : ""}
        ${["property", "railroad", "utility"].includes(tile.kind) ? popRow("OWNER", ownerLabel, owner ? "ink" : "g-muted") : ""}
        ${popColorSetRows(tile)}
      </div>
      ${popRentSectionHTML(tile, buyable)}
      ${airportFeesHTML(tile, false)}
      ${tile.kind === "railroad" ? "" : `<div class="pop-effect-head">${spriteHTML("diamond", 3)}<span class="t-label f12 g300">${popEffectHeading(tile)}</span></div>
      <div class="pop-effect"><p class="t-body ink-2">${effectText(tile)}</p></div>`}
      ${popBuyRowHTML(tile, unowned)}
      ${popManageRowHTML(tile, owner)}
      <div class="pop-foot deed-detail-foot">
        ${popOwnerFootHTML(owner)}
      </div>
    </div>`;
}

export function openPopup(tile: DeedTile) {
  state.selectedTile = tile;
  const ownerId = state.owners[tile.i];
  const owner = state.players.find((p) => p.id === ownerId);
  const buyable = ["property", "railroad", "utility"].includes(tile.kind);
  const unowned = buyable && !owner;
  const level = state.houses[tile.i] || 0;
  const card = $("#popup-card");
  if (!card) return;
  card.innerHTML = popupCardHTML({ tile, owner, buyable, unowned, level });
  mountAirportFees(card, tile, false);
  openSurface("#popup", "#pop-close");
  $("#pop-close")?.addEventListener("click", closePopup);
  $("#pop-manage")?.addEventListener("click", () => {
    closePopup();
    import("./clientDeedDetailUi.js").then(module => module.openDeedDetail(tile.i));
  });
  const buyBtn = $("#pop-buy");
  if (buyBtn) buyBtn.addEventListener("click", () => { host.buyTile(tile); openPopup(tile); });
}

export function closePopup() {
  state.selectedTile = null;
  state.highlight = null;
  closeSurface("#popup");
  renderBoardState();
}

export function onTileClick(tile: DeedTile, trigger: Element | null = null) {
  if (!tileSupportsInspection(tile)) return;
  const owner = state.players.find((p) => p.id === state.owners[tile.i]);
  host.record(`INSPECTED ${tile.name}${tile.price ? `, $${tile.price}` : ""}${owner ? `, OWNED BY ${owner.name}` : ""}`);
  if (owner?.id === "p1" && ["property", "railroad", "utility"].includes(tile.kind)) {
    host.openDeedDetail(tile.i, trigger);
  } else {
    state.highlight = tile.i;
    openPopup(tile);
  }
  renderBoardState();
}
