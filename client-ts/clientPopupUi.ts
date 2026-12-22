// TILE POPUP: the inspected-deed popup and the pure render helpers (accent, kind label, icon,
// effect copy, rent schedule) that the deed, choice and auction cards also reuse. Templates match
// the main.js markup byte for byte. Game-bound calls (buyTile, record) arrive via configurePopup hooks.
import { esc } from "./clientDom.js";
import { closeButtonHTML } from "./clientCloseButton.js";
import { state as roomState } from "./clientState.js";
import { GROUP_COLOR, RENT_TABLE, HOTEL_LEVEL } from "./clientBoardData.js";
import { spriteHTML, deedSpriteView, boardBuildingFaceView } from "./clientSprites.js";
import { renderBoardState } from "./clientBoardRender.js";
import { openSurface, closeSurface } from "./clientSurfaces.js";
import { deedCurrentRentLabel, deedLadderHTML, tileRentExplanation, propertyRentSteps, groupRentSteps } from "./clientDeedsRender.js";
import { deedRentSchedule } from "./clientDeedRules.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { tileSupportsInspection } from "./clientTileInteraction.js";
import { airportFeesHTML, airportFeesModel, mountAirportFees } from "./clientFlightUi.js";

import type { DeedTile } from "./clientDeedTypes.js";
import type { DeedMark } from "../client-v2/src/PropertyDeed";
import type { TilePopupIcon, TilePopupView } from "../client-v2/src/TilePopup";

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
  if (level === HOTEL_LEVEL) return "- HOTEL";
  const plural = level === 1 ? "" : "S";
  return `- ${level} HOUSE${plural}`;
}

function popStats({ tile, owner, buyable }: PopupCardView): TilePopupView["stats"] {
  const stats: TilePopupView["stats"][number][] = [];
  if (tile.kind === "tax") stats.push({ label: "TAX", value: popRentLabel(tile), tone: "green" });
  if (["property", "railroad", "utility"].includes(tile.kind)) {
    stats.push({ label: "OWNER", value: popOwnerLabel(owner, buyable), tone: owner ? "ink" : "g-muted" });
  }
  if (tile.group) stats.push({ label: "HOUSE COST", value: `$${RENT_TABLE[tile.group as keyof typeof RENT_TABLE].housePrice}`, tone: "g300" });
  return stats;
}

// Each of the three stat slots keeps its own line, filled or not.
function popStatsHTML(stats: TilePopupView["stats"]) {
  return ["TAX", "OWNER", "HOUSE COST"].map((label) => {
    const row = stats.find(stat => stat.label === label);
    return row ? popRow(row.label, row.value, row.tone) : "";
  }).join("\n        ");
}

function popRentSectionHTML(tile: DeedTile, buyable: boolean) {
  if (!buyable) return "";
  return `<div class="pop-effect-head">${spriteHTML("diamond", 3)}<span class="t-label f12 g300">RENT SCHEDULE</span></div><div class="deed-detail-ladder">${deedLadderHTML(tile)}</div>`;
}

function popEffectHeading(tile: TileLabel) {
  return ["railroad", "utility"].includes(tile.kind) ? "RENT RULE" : "SPECIAL EFFECT";
}

function popOwnerFootHTML(foot: TilePopupView["foot"]) {
  if (!foot) return "";
  return `<span class="t-label f12" style="color:${foot.color}">OWNED BY ${esc(foot.name)}</span>`;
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

function popBuyView(tile: DeedTile, unowned: boolean): TilePopupView["buy"] {
  if (!unowned) return null;
  if (state.settings.auction) return { auction: true };
  return { auction: false, enabled: popCanBuyNow(tile), label: popBuyLabel(tile) };
}

function popBuyRowHTML(buy: TilePopupView["buy"]) {
  if (!buy) return "";
  if (buy.auction) return `<div class="pop-buy-row"><p class="t-micro ink-3" style="text-align:center">AUCTION RULES ON - BUY WHEN YOU LAND HERE</p></div>`;
  return `<div class="pop-buy-row">
              <button class="cta-red pop-buy" id="pop-buy" ${buy.enabled ? "" : "disabled"}>
                <span class="cta-text cta-text-sm">${buy.label}</span>
              </button>
            </div>`;
}

// Your own deeds get a one-click way into the manager (build / sell / mortgage).
function popManageView(tile: DeedTile, owner: PopupCardView["owner"]): TilePopupView["manage"] {
  if (!owner || owner.id !== "p1") return null;
  if (!["property", "railroad", "utility"].includes(tile.kind)) return null;
  return { tileIndex: tile.i, label: tile.kind === "property" ? "MANAGE · BUILD / SELL / MORTGAGE" : "MANAGE · MORTGAGE" };
}

function popManageRowHTML(manage: TilePopupView["manage"]) {
  if (!manage) return "";
  return `<div class="pop-buy-row"><button class="btn-dark pop-manage" id="pop-manage" type="button" data-deed-open="${manage.tileIndex}"><span class="t-label f12">${manage.label}</span></button></div>`;
}

function popSpriteMark(name: Parameters<typeof deedSpriteView>[0], size: number): DeedMark {
  return { kind: "sprite", ...deedSpriteView(name, size) };
}

// A railroad or utility mark at the given size.
function popGroupMark(tile: TileLabel, size: number): DeedMark | null {
  if (tile.kind === "railroad") return tile.name.includes("AIRPORT") ? { kind: "airport" } : popSpriteMark("train", size);
  if (tile.kind !== "utility") return null;
  return popSpriteMark(tile.name === "ELECTRIC COMPANY" ? "bulb" : "faucet", size);
}

// The declarative twin of POP_ICONS.
const ICON_VIEWS: Readonly<Partial<Record<string, TilePopupIcon | null>>> = {
  chance: { kind: "image", name: "surprise", src: "/assets/board-icons/surprise.svg", alt: "Surprise" },
  chest: { kind: "image", name: "chest", src: "/assets/board-icons/treasure-chest.svg", alt: "Treasure" },
  tax: null,
  "corner-go": { kind: "go" },
  "corner-go-jail": { kind: "prison" },
};

function popIconView(tile: TileLabel): TilePopupIcon | null {
  const mark = popGroupMark(tile, 4);
  if (mark) return mark;
  const fixed = ICON_VIEWS[tile.kind];
  if (fixed !== undefined) return fixed;
  if (tile.kind === "corner-parking") return popSpriteMark("car", 5);
  if (tile.kind === "corner-vacation") return popSpriteMark("palm", 5);
  return popSpriteMark("diamond", 5);
}

function popLadderView(tile: DeedTile, buyable: boolean): TilePopupView["ladder"] {
  if (!buyable) return null;
  const table = deedRentSchedule(tile);
  const propertySteps = table ? propertyRentSteps(table, tile, state.houses[tile.i] || 0) : [];
  return {
    steps: tile.kind === "property" ? propertySteps : groupRentSteps(tile), pips: popGroupMark(tile, 2),
    house: boardBuildingFaceView(false), hotel: boardBuildingFaceView(true),
  };
}

// Everything the inspector card says, shared by the HTML and React renderers.
function popupTextView(card: PopupCardView) {
  const { tile, owner, buyable, unowned, level } = card;
  return {
    accent: accentOf(tile), caption: kindLabel(tile), name: tile.name, buildTag: popBuildTag(buyable, level),
    stats: popStats(card),
    effect: tile.kind === "railroad" ? null : { heading: popEffectHeading(tile), text: effectText(tile) },
    buy: popBuyView(tile, unowned),
    manage: popManageView(tile, owner),
    foot: owner ? { color: owner.color, name: owner.name } : null,
  };
}

// The React card also needs its pictures, which the HTML path paints as strings.
export function popupCardView(card: PopupCardView): TilePopupView {
  const { tile, buyable } = card;
  return {
    ...popupTextView(card),
    icon: popIconView(tile), diamond: popSpriteMark("diamond", 3),
    ladder: popLadderView(tile, buyable), airportFees: airportFeesModel(tile, false),
  };
}

export function popupCardHTML(card: PopupCardView) {
  const { tile, buyable } = card;
  const view = popupTextView(card);
  const buildTag = view.buildTag ? ` <span class="t-label f11 g300">${view.buildTag}</span>` : "";
  return `
    <div class="pop-rail deed-detail-rail" style="background:${view.accent}"></div>
    <div class="deed-detail-body">
      <div class="deed-detail-head">
        <div class="deed-detail-icon">${popIconHTML(tile)}</div>
        <div class="pop-headtext">
          <div class="t-micro g400">${view.caption}</div>
          <h3 class="t-section deed-detail-title" id="popup-card-title">${view.name}${buildTag}</h3>
        </div>
        ${closeButtonHTML({ id: "pop-close", label: "Close property details", className: "deed-detail-close" })}
      </div>
      <div class="deed-detail-stats">
        ${popStatsHTML(view.stats)}
      </div>
      ${popRentSectionHTML(tile, buyable)}
      ${airportFeesHTML(tile, false)}
      ${view.effect ? `<div class="pop-effect-head">${spriteHTML("diamond", 3)}<span class="t-label f12 g300">${view.effect.heading}</span></div>
      <div class="pop-effect"><p class="t-body ink-2">${view.effect.text}</p></div>` : ""}
      ${popBuyRowHTML(view.buy)}
      ${popManageRowHTML(view.manage)}
      <div class="pop-foot deed-detail-foot">
        ${popOwnerFootHTML(view.foot)}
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
  paintPopup(card, { tile, owner, buyable, unowned, level });
}

let popupRevision = 0;

function buyFromPopup(tile: DeedTile) {
  host.buyTile(tile);
  openPopup(tile);
}

function manageFromPopup(tile: DeedTile) {
  closePopup();
  import("./clientDeedDetailUi.js").then(module => module.openDeedDetail(tile.i));
}

function paintPopup(card: HTMLElement, view: PopupCardView) {
  const { tile } = view;
  if (hasClientRenderer("tilePopup")) {
    // A new revision remounts the card, as replacing its HTML does.
    renderClientSlot("tilePopup", card, {
      ...popupCardView(view), revision: ++popupRevision,
      onClose: closePopup, onBuy: () => buyFromPopup(tile), onManage: () => manageFromPopup(tile),
    });
    openSurface("#popup", "#pop-close");
    return;
  }
  card.innerHTML = popupCardHTML(view);
  mountAirportFees(card, tile, false);
  openSurface("#popup", "#pop-close");
  $("#pop-close")?.addEventListener("click", closePopup);
  $("#pop-manage")?.addEventListener("click", () => manageFromPopup(tile));
  $("#pop-buy")?.addEventListener("click", () => buyFromPopup(tile));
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
