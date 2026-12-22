// TILE POPUP: the inspected-deed popup and the pure render helpers (accent, kind label, icon,
// Generated from client-ts/clientPopupUi.ts. Do not edit directly.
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
// The current room and static board remain the only sources for these values.
const state = roomState;
const $ = (selector) => document.querySelector(selector);
let host = { buyTile: noop, record: noop, openDeedDetail: noop };
function noop() { }
export function configurePopup(hooks) {
    host = { ...host, ...hooks };
}
const KIND_LABEL = {
    property: "PROPERTY DEED",
    railroad: "RAILROAD DEED",
    utility: "UTILITY DEED",
    chance: "CHANCE TILE",
    chest: "CHEST TILE",
    tax: "TAX TILE",
};
const ACCENT_COLOR = {
    chance: "#d74438",
    chest: "#cfa75f",
    utility: "#3e7d7b",
    railroad: "#9b783d",
    "corner-vacation": "#78894f",
    "corner-go": "#d74438",
    "corner-go-jail": "#d74438",
};
const EFFECT_COPY = {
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
function popIconRailroad(tile) {
    if (tile.name.includes("AIRPORT")) {
        return `<img class="airport-mark airport-mark-popup" src="/assets/airport-plane.svg" alt="Airport">`;
    }
    return spriteHTML("train", 4);
}
function popIconUtility(tile) {
    if (tile.name === "ELECTRIC COMPANY")
        return spriteHTML("bulb", 4);
    return spriteHTML("faucet", 4);
}
const POP_ICONS = {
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
export function kindLabel(tile) {
    if (tile?.kind === "railroad" && tile.name?.includes("AIRPORT"))
        return "AIRPORT DEED";
    if (tile?.kind === "utility" && tile.name)
        return `${tile.name} DEED`;
    return KIND_LABEL[tile.kind] || "CORNER TILE";
}
export function accentOf(tile) {
    // Standard and Metro property groups come from the existing board catalog.
    if (tile.group)
        return GROUP_COLOR[tile.group];
    return ACCENT_COLOR[tile.kind] || "#5c5033";
}
export function effectText(tile) {
    if (tile?.kind === "railroad" && tile.name?.includes("AIRPORT")) {
        return "Airport rent increases with the number of airports you own.";
    }
    if (tile?.kind === "utility")
        return tileRentExplanation(tile);
    const entry = EFFECT_COPY[tile.kind] || "Board effect unavailable.";
    return typeof entry === "function" ? entry(tile) : entry;
}
export function popIconHTML(tile) {
    const builder = POP_ICONS[tile.kind];
    return builder ? builder(tile) : spriteHTML("diamond", 5);
}
export function popRow(label, value, cls = "ink") {
    return `<div class="pop-row"><span class="t-label f12 g-muted">${label}</span><span class="t-label f12 v ${cls}">${value}</span></div>`;
}
function popRentLabel(tile) {
    if (tile.kind === "utility")
        return deedCurrentRentLabel(tile);
    if (tile.rent != null)
        return `$${tile.rent}`;
    if (tile.kind === "tax")
        return `PAY $${tile.price ?? 200}`;
    return "-";
}
function popOwnerLabel(owner, buyable) {
    if (owner)
        return owner.name;
    return buyable ? "UNOWNED" : "BANK";
}
function popBuildTag(buyable, level) {
    if (!buyable || level <= 0)
        return "";
    if (level === HOTEL_LEVEL)
        return "- HOTEL";
    const plural = level === 1 ? "" : "S";
    return `- ${level} HOUSE${plural}`;
}
function popStats({ tile, owner, buyable }) {
    const stats = [];
    if (tile.kind === "tax")
        stats.push({ label: "TAX", value: popRentLabel(tile), tone: "green" });
    if (["property", "railroad", "utility"].includes(tile.kind)) {
        stats.push({ label: "OWNER", value: popOwnerLabel(owner, buyable), tone: owner ? "ink" : "g-muted" });
    }
    if (tile.group)
        stats.push({ label: "HOUSE COST", value: `$${RENT_TABLE[tile.group].housePrice}`, tone: "g300" });
    return stats;
}
// Each of the three stat slots keeps its own line, filled or not.
function popStatsHTML(stats) {
    return ["TAX", "OWNER", "HOUSE COST"].map((label) => {
        const row = stats.find(stat => stat.label === label);
        return row ? popRow(row.label, row.value, row.tone) : "";
    }).join("\n        ");
}
function popRentSectionHTML(tile, buyable) {
    if (!buyable)
        return "";
    return `<div class="pop-effect-head">${spriteHTML("diamond", 3)}<span class="t-label f12 g300">RENT SCHEDULE</span></div><div class="deed-detail-ladder">${deedLadderHTML(tile)}</div>`;
}
function popEffectHeading(tile) {
    return ["railroad", "utility"].includes(tile.kind) ? "RENT RULE" : "SPECIAL EFFECT";
}
function popOwnerFootHTML(foot) {
    if (!foot)
        return "";
    return `<span class="t-label f12" style="color:${foot.color}">OWNED BY ${esc(foot.name)}</span>`;
}
function popCanBuyNow(tile) {
    const me = state.players[0];
    if (!me || me.bankrupt || me.spectating)
        return false;
    return state.pendingBuyTile === tile.i
        && me.cash >= (tile.price ?? 0)
        && state.phase === "playing"
        && state.turnIndex === 0
        && !state.busy;
}
function popBuyLabel(tile) {
    const me = state.players[0];
    if (me?.bankrupt || me?.spectating)
        return "SPECTATING";
    if (state.phase !== "playing")
        return "JOIN TO BUY";
    if (state.turnIndex !== 0)
        return "NOT YOUR TURN";
    if (state.pendingBuyTile !== tile.i)
        return "WAIT FOR LANDING";
    if (!me || me.cash < (tile.price ?? 0))
        return "INSUFFICIENT FUNDS";
    return "BUY DEED";
}
function popBuyView(tile, unowned) {
    if (!unowned)
        return null;
    if (state.settings.auction)
        return { auction: true };
    return { auction: false, enabled: popCanBuyNow(tile), label: popBuyLabel(tile) };
}
function popBuyRowHTML(buy) {
    if (!buy)
        return "";
    if (buy.auction)
        return `<div class="pop-buy-row"><p class="t-micro ink-3" style="text-align:center">AUCTION RULES ON - BUY WHEN YOU LAND HERE</p></div>`;
    return `<div class="pop-buy-row">
              <button class="cta-red pop-buy" id="pop-buy" ${buy.enabled ? "" : "disabled"}>
                <span class="cta-text cta-text-sm">${buy.label}</span>
              </button>
            </div>`;
}
// Your own deeds get a one-click way into the manager (build / sell / mortgage).
function popManageView(tile, owner) {
    if (!owner || owner.id !== "p1")
        return null;
    if (!["property", "railroad", "utility"].includes(tile.kind))
        return null;
    return { tileIndex: tile.i, label: tile.kind === "property" ? "MANAGE · BUILD / SELL / MORTGAGE" : "MANAGE · MORTGAGE" };
}
function popManageRowHTML(manage) {
    if (!manage)
        return "";
    return `<div class="pop-buy-row"><button class="btn-dark pop-manage" id="pop-manage" type="button" data-deed-open="${manage.tileIndex}"><span class="t-label f12">${manage.label}</span></button></div>`;
}
function popSpriteMark(name, size) {
    return { kind: "sprite", ...deedSpriteView(name, size) };
}
// A railroad or utility mark at the given size.
function popGroupMark(tile, size) {
    if (tile.kind === "railroad")
        return tile.name.includes("AIRPORT") ? { kind: "airport" } : popSpriteMark("train", size);
    if (tile.kind !== "utility")
        return null;
    return popSpriteMark(tile.name === "ELECTRIC COMPANY" ? "bulb" : "faucet", size);
}
// The declarative twin of POP_ICONS.
const ICON_VIEWS = {
    chance: { kind: "image", name: "surprise", src: "/assets/board-icons/surprise.svg", alt: "Surprise" },
    chest: { kind: "image", name: "chest", src: "/assets/board-icons/treasure-chest.svg", alt: "Treasure" },
    tax: null,
    "corner-go": { kind: "go" },
    "corner-go-jail": { kind: "prison" },
};
function popIconView(tile) {
    const mark = popGroupMark(tile, 4);
    if (mark)
        return mark;
    const fixed = ICON_VIEWS[tile.kind];
    if (fixed !== undefined)
        return fixed;
    if (tile.kind === "corner-parking")
        return popSpriteMark("car", 5);
    if (tile.kind === "corner-vacation")
        return popSpriteMark("palm", 5);
    return popSpriteMark("diamond", 5);
}
function popLadderView(tile, buyable) {
    if (!buyable)
        return null;
    const table = deedRentSchedule(tile);
    const propertySteps = table ? propertyRentSteps(table, tile, state.houses[tile.i] || 0) : [];
    return {
        steps: tile.kind === "property" ? propertySteps : groupRentSteps(tile), pips: popGroupMark(tile, 2),
        house: boardBuildingFaceView(false), hotel: boardBuildingFaceView(true),
    };
}
// Everything the inspector card says, shared by the HTML and React renderers.
function popupTextView(card) {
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
export function popupCardView(card) {
    const { tile, buyable } = card;
    return {
        ...popupTextView(card),
        icon: popIconView(tile), diamond: popSpriteMark("diamond", 3),
        ladder: popLadderView(tile, buyable), airportFees: airportFeesModel(tile, false),
    };
}
export function popupCardHTML(card) {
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
export function openPopup(tile) {
    state.selectedTile = tile;
    const ownerId = state.owners[tile.i];
    const owner = state.players.find((p) => p.id === ownerId);
    const buyable = ["property", "railroad", "utility"].includes(tile.kind);
    const unowned = buyable && !owner;
    const level = state.houses[tile.i] || 0;
    const card = $("#popup-card");
    if (!card)
        return;
    paintPopup(card, { tile, owner, buyable, unowned, level });
}
let popupRevision = 0;
function buyFromPopup(tile) {
    host.buyTile(tile);
    openPopup(tile);
}
function manageFromPopup(tile) {
    closePopup();
    import("./clientDeedDetailUi.js").then(module => module.openDeedDetail(tile.i));
}
function paintPopup(card, view) {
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
export function onTileClick(tile, trigger = null) {
    if (!tileSupportsInspection(tile))
        return;
    const owner = state.players.find((p) => p.id === state.owners[tile.i]);
    host.record(`INSPECTED ${tile.name}${tile.price ? `, $${tile.price}` : ""}${owner ? `, OWNED BY ${owner.name}` : ""}`);
    if (owner?.id === "p1" && ["property", "railroad", "utility"].includes(tile.kind)) {
        host.openDeedDetail(tile.i, trigger);
    }
    else {
        state.highlight = tile.i;
        openPopup(tile);
    }
    renderBoardState();
}
