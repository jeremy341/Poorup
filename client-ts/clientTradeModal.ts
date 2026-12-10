// TRADE: the player-to-player trade proposer modal (deeds and cash both ways) and trade negotiation.
import { $, esc, clamp } from "./clientDom.js";
import { closeButtonHTML } from "./clientCloseButton.js";
import { state as legacyState } from "./clientState.js";
import { TILES, GROUP_COLOR } from "./clientBoardData.js";
import { spriteHTML, avatarHTML, avatarFaceView } from "./clientSprites.js";
import { openSurface, closeSurface } from "./clientSurfaces.js";
import { host as legacyHost, financingMyServerId, tradeBuildingBlockReason } from "./clientDealHost.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { dropdownHTML, bindDropdowns } from "./clientParlorDropdown.js";

import type { TradeColumnsModel, TradeSideId, TradeSideView, TradeTotalsModel } from "../client-v2/src/TradeComposer";
import type { TradeOfferReviewModel } from "../client-v2/src/TradeOfferReview";
import type { ClientEmit } from "./economyUiTypes.js";

type CashKey = "tradeMyCash" | "tradeTheirCash";
type DeedIndex = number | string;
type ReviewSide = TradeOfferReviewModel["receive"];
type TradeEvent = "propose-trade" | "counter-trade" | "adjust-trade";
interface SeatProfile {
  readonly name: string;
  readonly color?: string;
  readonly avatarGrid?: readonly (readonly (string | null)[])[] | null;
}

interface TradeSeat extends SeatProfile {
  readonly id: string;
  readonly serverId?: string;
  readonly textColor: string;
  readonly cash: number;
}

interface TradeTile {
  readonly i: DeedIndex;
  readonly name: string;
  readonly kind?: string;
  readonly group?: string;
  readonly price?: number;
}

interface BoardTradeTile extends TradeTile { readonly i: number }

interface TradeReviewInput {
  readonly player: SeatProfile;
  readonly seed: number;
  readonly heading: ReviewSide["heading"];
  readonly cash?: number | string | null;
  readonly deedIndexes?: readonly DeedIndex[];
}

interface TradeOffer {
  readonly id: string;
  readonly fromPlayerId?: string | null;
  readonly toPlayerId?: string | null;
  readonly givePropertyIndexes?: readonly number[];
  readonly requestPropertyIndexes?: readonly number[];
  readonly giveCash?: number | string | null;
  readonly requestCash?: number | string | null;
}

interface TradeState {
  readonly phase: string;
  readonly settings: { readonly trading: boolean };
  readonly players: readonly TradeSeat[];
  readonly owners: Readonly<Record<DeedIndex, string>>;
  readonly mortgaged: Readonly<Record<DeedIndex, boolean>>;
  readonly serverTiles: readonly { readonly index: DeedIndex; readonly propertyActions?: { tradeDeed?: { enabled: boolean; reason?: string } } }[];
  offers: TradeOffer[];
  tradeWith: string | null;
  tradeCounterId: string | null;
  tradeAdjustId: string | null;
  tradeMyDeeds: Set<number>;
  tradeTheirDeeds: Set<number>;
  tradeMyCash: number;
  tradeTheirCash: number;
}

interface TradeDraftSide {
  readonly player: TradeSeat;
  readonly seed: number;
  readonly side: TradeSideId;
  readonly deeds: readonly BoardTradeTile[];
  readonly selectedSet: ReadonlySet<number>;
  readonly cashValue: number;
  readonly cashMax: number;
  readonly inputId: string;
  readonly cashLabel: string;
  readonly emptyText: string;
}

interface TradeDraftCard {
  readonly me: TradeSeat;
  readonly other: TradeSeat;
  readonly otherSeed: number;
  readonly myDeeds: readonly BoardTradeTile[];
  readonly theirDeeds: readonly BoardTradeTile[];
}

interface TradeCashTerms {
  readonly giveCash: number;
  readonly requestCash: number;
}

interface TradePayload {
  tradeId?: string;
  requestId?: string;
  toPlayerId: string;
  givePropertyIndexes: number[];
  requestPropertyIndexes: number[];
  giveCash: number;
  requestCash: number;
}
interface TradeResponse { success?: boolean; error?: string }

interface TradeHost {
  emitServer: ClientEmit<TradeEvent, TradePayload, TradeResponse>;
  captureActionStatusNode(trigger: EventTarget | null): HTMLElement | null;
  announceActionStatus(message: string, node: HTMLElement | null): void;
  createRequestId(kind: "trade"): string | undefined;
}

const state: TradeState = legacyState;

// configureTradeUi replaces the shared host; read its current live binding
// on each action and acknowledgement rather than retaining a stale host.
function tradeHost(): TradeHost {
  return legacyHost as unknown as TradeHost;
}

let tradeInitialDeedIndex: DeedIndex | null = null;

function deedGuard(tile: TradeTile, side: TradeSideId | "") {
  const building = tradeBuildingBlockReason(tile);
  const authority = side === "me" ? state.serverTiles.find(entry => Number(entry.index) === Number(tile.i))?.propertyActions?.tradeDeed : null;
  return building || (authority?.enabled === false ? (authority.reason || "This deed cannot be traded right now.") : "");
}

function deedRail(tile: TradeTile) {
  return tile.group ? GROUP_COLOR[tile.group as keyof typeof GROUP_COLOR] : tile.kind === "railroad" ? "#5c5033" : "#3e7d7b";
}

export function tradeDeedRowHTML(tile: TradeTile, side: TradeSideId | "", selected: boolean, readOnly = false) {
  const rail = deedRail(tile);
  const mortgaged = !!state.mortgaged[tile.i];
  if (readOnly) {
    const value = Number.isFinite(tile.price) ? `$${tile.price!.toLocaleString()}` : "-";
    return `<li class="trade-deed offer-deed"><span class="trade-deed-rail" style="background:${rail}"></span><span class="trade-deed-name">${esc(tile.name)}${mortgaged ? '<span class="t-micro red"> · MORTGAGED</span>' : ""}</span><span class="trade-deed-price">${value}</span></li>`;
  }
  const blockedReason = deedGuard(tile, side);
  return `<button type="button" class="trade-deed${selected ? " is-selected" : ""}${mortgaged ? " is-mortgaged" : ""}" data-side="${side}" data-deed="${tile.i}" ${blockedReason ? `disabled aria-label="${esc(tile.name)}. ${esc(blockedReason)}" title="${esc(blockedReason)}"` : ""}>
    <span class="trade-deed-rail" style="background:${rail}"></span>
    <span class="trade-deed-name">${esc(tile.name)}${blockedReason ? `<span class="trade-deed-block-reason">${esc(blockedReason)}</span>` : ""}</span>
    ${mortgaged ? '<span class="t-micro red trade-deed-mortgage-badge">MORTGAGED</span>' : ""}
    <span class="trade-deed-price">$${tile.price}</span>
    <span class="trade-deed-check"></span>
  </button>`;
}

function reviewDeeds(deedIndexes?: readonly DeedIndex[]): TradeTile[] {
  const values: readonly DeedIndex[] = Array.isArray(deedIndexes) ? deedIndexes : [];
  const indexes = [...new Set(values)];
  return indexes.map(index => TILES[Number(index)] || { i: index, name: `Deed ${index}` });
}

export function tradeReviewSideView({ player, seed, heading, cash, deedIndexes }: TradeReviewInput): ReviewSide {
  return {
    heading, name: player.name, face: avatarFaceView(player, 4, seed),
    cash: "$" + Math.max(0, Number(cash) || 0).toLocaleString(),
    deeds: reviewDeeds(deedIndexes).map((tile: TradeTile) => ({
      index: tile.i, name: tile.name, rail: deedRail(tile), mortgaged: !!state.mortgaged[tile.i],
      price: Number.isFinite(tile.price) ? "$" + tile.price!.toLocaleString() : "-",
    })),
  };
}

export function tradeReviewSideHTML({ player, seed, heading, cash, deedIndexes }: TradeReviewInput) {
  const deeds = reviewDeeds(deedIndexes);
  const rows = deeds.length
    ? `<ul class="trade-deed-list thin-scroll" tabindex="0" aria-label="${esc(heading)} deeds">${deeds.map(tile => tradeDeedRowHTML(tile, "", false, true)).join("")}</ul>`
    : '<p class="t-body trade-empty">No deeds</p>';
  return `<section class="trade-side offer-side" aria-label="${esc(heading)}"><div class="trade-side-head"><div class="trade-player-avatar">${avatarHTML(player, 4, seed)}</div><div><h3 class="t-label f13 g100">${esc(heading)}</h3><span class="t-micro ink-2">${esc(player.name)}</span></div></div><div class="offer-cash"><span class="t-label f11 ink-2">CASH</span><strong class="t-label f20 g100">$${Math.max(0, Number(cash) || 0).toLocaleString()}</strong></div><div class="offer-deeds"><span class="t-label f11 ink-2">DEEDS · ${deeds.length}</span>${rows}</div></section>`;
}

function tradeSummaryText(deedSet: ReadonlySet<number>, cash: number) {
  return `<span class="num">${deedSet.size}</span> deed${deedSet.size === 1 ? "" : "s"} + <span class="num">$${cash.toLocaleString()}</span>`;
}

function updateTradeSummary() {
  const sendEl = $("#trade-send-summary");
  const receiveEl = $("#trade-receive-summary");
  if (sendEl) sendEl.innerHTML = tradeSummaryText(state.tradeMyDeeds, state.tradeMyCash);
  if (receiveEl) receiveEl.innerHTML = tradeSummaryText(state.tradeTheirDeeds, state.tradeTheirCash);
}

function tradeSideHTML({ player, seed, side, deeds, selectedSet, cashValue, cashMax, inputId, cashLabel, emptyText }: TradeDraftSide) {
  const rows = deeds.length
    ? deeds.map((t) => tradeDeedRowHTML(t, side, selectedSet.has(t.i))).join("")
    : `<p class="t-body trade-empty">${emptyText}</p>`;
  return `
        <div class="trade-side">
          <div class="trade-side-head">
            <div class="trade-player-avatar">${avatarHTML(player, 4, seed)}</div>
            <div>
              <span class="t-label f13" style="color:${player.textColor}">${esc(player.name)}</span>
              <span class="t-micro ink-3 trade-cash-label">CASH ON HAND <span class="num">$${player.cash.toLocaleString()}</span>
            </div>
          </div>
          <div class="trade-deed-list thin-scroll" role="group" tabindex="0" aria-label="${side === "me" ? "Deeds to offer" : "Deeds to request"}">
            ${rows}
          </div>
          <label class="trade-cash-field">
            <span class="t-label f11 g-muted" id="${inputId}-label">${cashLabel} (max <span class="num">$${Number(cashMax) || 0}</span>)</span>
            <input type="number" min="0" max="${cashMax}" step="10" class="field" id="${inputId}" value="${cashValue}" aria-labelledby="${inputId}-label" />
          </label>
          <input type="range" class="trade-range" id="${inputId}-range" min="0" max="${Number(cashMax) || 0}" step="10" value="${cashValue}" aria-label="${cashLabel} slider" />
        </div>`;
}

function tradeModalHTML({ me, other, otherSeed, myDeeds, theirDeeds }: TradeDraftCard, useReact = false) {
  const negotiating = Boolean(state.tradeCounterId || state.tradeAdjustId);
  const adjustment = Boolean(state.tradeAdjustId);
  const recipientOptions = state.players.filter((p) => p.id !== "p1").map((p) => ({ value: p.id, label: p.name }));
  const mySide = useReact ? "" : tradeSideHTML({ player: me, seed: 0, side: "me", deeds: myDeeds, selectedSet: state.tradeMyDeeds, cashValue: state.tradeMyCash, cashMax: me.cash, inputId: "trade-my-cash", cashLabel: "CASH TO OFFER", emptyText: "NO DEEDS TO OFFER" });
  const theirSide = useReact ? "" : tradeSideHTML({ player: other, seed: otherSeed, side: "them", deeds: theirDeeds, selectedSet: state.tradeTheirDeeds, cashValue: state.tradeTheirCash, cashMax: other.cash, inputId: "trade-their-cash", cashLabel: "CASH TO REQUEST", emptyText: "NO DEEDS TO REQUEST" });
  return `
    <div class="trade-body">
      <div class="trade-head">
        <div class="section-title" style="margin-bottom:0">
          ${spriteHTML("diamond", 3)}
          <h2 class="t-section g300" id="trade-card-title">${adjustment ? "Adjust Trade" : negotiating ? "Negotiate Trade" : "Propose Trade"}</h2>
        </div>
        ${closeButtonHTML({ id: "trade-close", label: "Close trade dialog" })}
      </div>
      ${negotiating ? `<div class="trade-fixed-recipient"><span class="t-micro g400">${adjustment ? "ADJUSTING FOR" : "NEGOTIATING WITH"}</span><span class="t-label f12 g100">${esc(other.name)}</span></div>` : recipientOptions.length > 1 ? dropdownHTML({ id: "trade-recipient", label: "Send trade to", value: state.tradeWith, className: "trade-recipient-dropdown", options: recipientOptions }) : ""}

      <div class="trade-cols">
        ${mySide}

        ${theirSide}
      </div>

      <div class="trade-summary">${useReact ? "" : `
        <span class="t-micro ink-3">YOU SEND</span>
        <span class="t-label f12 g300" id="trade-send-summary">${tradeSummaryText(state.tradeMyDeeds, state.tradeMyCash)}</span>
        <span class="trade-arrow">⇄</span>
        <span class="t-micro ink-3">YOU RECEIVE</span>
        <span class="t-label f12 green" id="trade-receive-summary">${tradeSummaryText(state.tradeTheirDeeds, state.tradeTheirCash)}</span>`}
      </div>

      <div class="trade-actions">
        <button class="btn-dark trade-cancel" id="trade-cancel"><span class="t-label f12">Cancel</span></button>
        <button class="cta-red trade-send" id="trade-send"><span class="cta-text cta-text-sm">${adjustment ? "Send Adjustment" : negotiating ? "Send Counter" : "Send Trade"}</span></button>
      </div>
    </div>`;
}

function resetTradeSelection(playerId: string, initialDeedIndex: DeedIndex | null = null) {
  state.tradeWith = playerId;
  state.tradeCounterId = null;
  state.tradeAdjustId = null;
  state.tradeMyDeeds = new Set();
  state.tradeTheirDeeds = new Set();
  state.tradeMyCash = 0;
  state.tradeTheirCash = 0;
  if (initialDeedIndex != null && Number.isInteger(Number(initialDeedIndex)) && state.owners[initialDeedIndex] === "p1") {
    state.tradeMyDeeds.add(Number(initialDeedIndex));
  }
}

function tradeRecipientValid(value: string) {
  return state.players.some((p) => p.id === value && p.id !== "p1");
}

function onTradeRecipientSelect(id: string, value: string) {
  if (id !== "trade-recipient") return;
  if (!tradeRecipientValid(value)) return;
  resetTradeSelection(value, tradeInitialDeedIndex);
  renderTradeModal();
  document.querySelector<HTMLElement>("#trade-recipient-trigger")?.focus({ preventScroll: true });
}

function tradeCashInput(player: TradeSeat, key: CashKey) {
  return (event: Event) => {
    const input = event.target as HTMLInputElement;
    let v = Math.round(Number(input.value) || 0);
    v = clamp(v, 0, player.cash);
    if (String(v) !== input.value) input.value = String(v);
    const slider = document.getElementById(`${input.id}-range`) as HTMLInputElement | null;
    if (slider) {
      slider.value = String(v);
      paintSlider(slider);
    }
    state[key] = v;
    updateTradeSummary();
  };
}

function toggleTradeDeed(event: Event) {
  const btn = event.currentTarget as HTMLButtonElement;
  const set = btn.dataset.side === "me" ? state.tradeMyDeeds : state.tradeTheirDeeds;
  const idx = Number(btn.dataset.deed);
  if (set.has(idx)) set.delete(idx);
  else set.add(idx);
  btn.classList.toggle("is-selected");
  updateTradeSummary();
}

/* The slider drives the number field, which owns clamping and the summary. */
function paintSlider(slider: HTMLInputElement) {
  const max = Number(slider.max) || 0;
  const share = max > 0 ? Math.min(100, Math.max(0, (Number(slider.value) / max) * 100)) : 0;
  slider.style.setProperty("--fill", `${share}%`);
}

function bindCashSlider(inputId: string) {
  const number = document.getElementById(inputId) as HTMLInputElement | null;
  const slider = document.getElementById(`${inputId}-range`) as HTMLInputElement | null;
  if (!number || !slider) return;
  paintSlider(slider);
  slider.addEventListener("input", () => {
    number.value = slider.value;
    paintSlider(slider);
    number.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function wireTradeModal(me: TradeSeat, other: TradeSeat) {
  $("#trade-close").addEventListener("click", closeTradeModal);
  $("#trade-cancel").addEventListener("click", closeTradeModal);
  $("#trade-send").addEventListener("click", sendTrade);
  bindDropdowns($("#trade-card"), onTradeRecipientSelect);
  if ($("#trade-card").dataset.tradeRenderer === "react") return;
  $("#trade-my-cash").addEventListener("input", tradeCashInput(me, "tradeMyCash"));
  $("#trade-their-cash").addEventListener("input", tradeCashInput(other, "tradeTheirCash"));
  for (const id of ["trade-my-cash", "trade-their-cash"]) bindCashSlider(id);
  document.querySelectorAll<HTMLButtonElement>("#trade-card .trade-deed").forEach(btn => btn.addEventListener("click", toggleTradeDeed));
}

function reactTradeDraft(card: HTMLElement, me: TradeSeat, other: TradeSeat) {
  function side(player: TradeSeat, id: TradeSideId, selected: ReadonlySet<number>, cash: number): TradeSideView {
    return {
      side: id, name: player.name, textColor: player.textColor, avatar: avatarFaceView(player, 4, state.players.indexOf(player)),
      max: Math.max(0, Number(player.cash) || 0), balance: "$" + player.cash.toLocaleString(), cash,
      deeds: TILES.filter(tile => state.owners[tile.i] === player.id).map((tile: BoardTradeTile) => ({
        index: tile.i, name: tile.name, rail: deedRail(tile), price: "$" + tile.price,
        mortgaged: Boolean(state.mortgaged[tile.i]), selected: selected.has(tile.i), reason: deedGuard(tile, id),
      })),
    };
  }
  const columns: TradeColumnsModel = {
    sides: [side(me, "me", state.tradeMyDeeds, state.tradeMyCash), side(other, "them", state.tradeTheirDeeds, state.tradeTheirCash)],
    onCash(id, input) {
      const amount = clamp(Math.round(Number(input.value) || 0), 0, id === "me" ? me.cash : other.cash);
      if (input.type === "number" && String(amount) !== input.value) input.value = String(amount);
      state[id === "me" ? "tradeMyCash" : "tradeTheirCash"] = amount;
      reactTradeDraft(card, me, other);
    },
    onDeed(id, index) {
      const picked = id === "me" ? state.tradeMyDeeds : state.tradeTheirDeeds;
      if (picked.has(index)) picked.delete(index); else picked.add(index);
      reactTradeDraft(card, me, other);
    },
  };
  renderClientSlot("tradeColumns", card.querySelector(".trade-cols"), columns);
  const totals: TradeTotalsModel = {
    sentCount: state.tradeMyDeeds.size, receivedCount: state.tradeTheirDeeds.size,
    sentCash: "$" + state.tradeMyCash.toLocaleString(), receivedCash: "$" + state.tradeTheirCash.toLocaleString(),
  };
  renderClientSlot("tradeTotals", card.querySelector(".trade-summary"), totals);
}

export function renderTradeModal() {
  if (!state.tradeWith) return;
  const me = state.players[0];
  const other = state.players.find((p) => p.id === state.tradeWith);
  if (!me || !other) { closeTradeModal(); return; }
  const myDeeds = TILES.filter((t) => state.owners[t.i] === "p1");
  const theirDeeds = TILES.filter((t) => state.owners[t.i] === other.id);
  const otherSeed = state.players.indexOf(other);
  const card = document.querySelector<HTMLElement>("#trade-card")!;
  const react = hasClientRenderer("tradeColumns") && hasClientRenderer("tradeTotals");
  if (card.dataset.tradeRenderer === "react") {
    renderClientSlot("tradeColumns", card.querySelector(".trade-cols"), null);
    renderClientSlot("tradeTotals", card.querySelector(".trade-summary"), null);
  }
  card.dataset.tradeRenderer = react ? "react" : "legacy";
  card.innerHTML = tradeModalHTML({ me, other, otherSeed, myDeeds, theirDeeds }, react);
  if (react) reactTradeDraft(card, me, other);
  wireTradeModal(me, other);
}

export function openTradeModal(playerId: string, trigger: HTMLElement | null = null) {
  if (state.phase !== "playing") return;
  if (!state.settings.trading) {
    const host = tradeHost();
    host.announceActionStatus("Trading is disabled for this round.", host.captureActionStatusNode(trigger || document.activeElement));
    return;
  }
  const other = state.players.find((p) => p.id === playerId);
  if (!other) return;
  tradeInitialDeedIndex = null;
  resetTradeSelection(playerId);
  renderTradeModal();
  openSurface("#trade-modal", "#trade-close", { trigger });
}

export function beginTradeFromDeed(tileIndex: DeedIndex) {
  const recipient = state.players.find(player => player.id !== "p1");
  const index = Number(tileIndex);
  if (!recipient || !Number.isInteger(index) || state.owners[index] !== "p1") return false;
  const tile = TILES[index];
  const authority = state.serverTiles.find(entry => Number(entry.index) === index)?.propertyActions?.tradeDeed;
  if (!tile || tradeBuildingBlockReason(tile) || authority?.enabled === false) return false;
  tradeInitialDeedIndex = index;
  resetTradeSelection(recipient.id, index);
  return recipient;
}

export function openTradeModalForDeed(tileIndex: DeedIndex, trigger: HTMLElement | null = null) {
  if (state.phase !== "playing") return;
  if (!state.settings.trading) {
    const host = tradeHost();
    host.announceActionStatus("Trading is disabled for this round.", host.captureActionStatusNode(trigger || document.activeElement));
    return;
  }
  const recipient = beginTradeFromDeed(tileIndex);
  if (!recipient) return;
  renderTradeModal();
  openSurface("#trade-modal", "#trade-close", { trigger });
}

export function closeTradeModal() {
  state.tradeWith = null;
  state.tradeCounterId = null;
  state.tradeAdjustId = null;
  tradeInitialDeedIndex = null;
  closeSurface("#trade-modal");
}

function blockTrade(message: string, control = document.activeElement) {
  const host = tradeHost();
  host.announceActionStatus(message, host.captureActionStatusNode(control));
}

function tradeIsBlank({ giveCash, requestCash }: TradeCashTerms) {
  if (state.tradeMyDeeds.size > 0) return false;
  if (state.tradeTheirDeeds.size > 0) return false;
  if (giveCash > 0) return false;
  return requestCash === 0;
}

function tradeMyDeedBlocked(i: number) {
  const tile = TILES[i];
  const buildingReason = tile && tradeBuildingBlockReason(tile);
  if (buildingReason) {
    blockTrade(buildingReason);
    return true;
  }
  const authority = state.serverTiles.find(entry => Number(entry.index) === Number(i))?.propertyActions?.tradeDeed;
  if (authority?.enabled === false) {
    blockTrade(authority.reason || "This deed cannot be traded right now.");
    return true;
  }
  return false;
}

function tradeTheirDeedBlocked(i: number) {
  const tile = TILES[i];
  const reason = tile && tradeBuildingBlockReason(tile);
  if (!reason) return false;
  blockTrade(reason);
  return true;
}

function myDeedsValidationBlocked() {
  for (const i of state.tradeMyDeeds) {
    if (tradeMyDeedBlocked(i)) return true;
  }
  return false;
}

function theirDeedsValidationBlocked() {
  for (const i of state.tradeTheirDeeds) {
    if (tradeTheirDeedBlocked(i)) return true;
  }
  return false;
}

function tradeValidationBlocked() {
  if (myDeedsValidationBlocked()) return true;
  return theirDeedsValidationBlocked();
}

function tradeRejected(response?: TradeResponse): response is TradeResponse & { success: false } {
  return response?.success === false;
}

function tradeIndexes(trade: TradeOffer, key: "givePropertyIndexes" | "requestPropertyIndexes") {
  return trade[key] || [];
}

function tradeCashOf(trade: TradeOffer, key: "giveCash" | "requestCash") {
  return Number(trade[key] || 0);
}

function tradeCounterpart(trade: TradeOffer, sender: boolean) {
  const serverId = sender ? trade.toPlayerId : trade.fromPlayerId;
  return state.players.find(player => player.serverId === serverId);
}

function applyNegotiatedTrade(trade: TradeOffer, sender: boolean, other: TradeSeat) {
  state.tradeWith = other.id;
  state.tradeCounterId = sender ? null : trade.id;
  state.tradeAdjustId = sender ? trade.id : null;
  state.tradeMyDeeds = new Set(sender ? tradeIndexes(trade, "givePropertyIndexes") : tradeIndexes(trade, "requestPropertyIndexes"));
  state.tradeTheirDeeds = new Set(sender ? tradeIndexes(trade, "requestPropertyIndexes") : tradeIndexes(trade, "givePropertyIndexes"));
  state.tradeMyCash = sender ? tradeCashOf(trade, "giveCash") : tradeCashOf(trade, "requestCash");
  state.tradeTheirCash = sender ? tradeCashOf(trade, "requestCash") : tradeCashOf(trade, "giveCash");
}

function tradeEventName(): TradeEvent {
  if (state.tradeCounterId) return "counter-trade";
  if (state.tradeAdjustId) return "adjust-trade";
  return "propose-trade";
}

function emitTradeOffer(other: TradeSeat, cash: TradeCashTerms, statusNode: HTMLElement | null) {
  const host = tradeHost();
  const tradeId = state.tradeCounterId || state.tradeAdjustId;
  const giveDeeds = [...state.tradeMyDeeds];
  const wantDeeds = [...state.tradeTheirDeeds];
  const eventName = tradeEventName();
  const payload: TradePayload = {
    ...(tradeId ? { tradeId } : {}),
    requestId: host.createRequestId("trade"),
    toPlayerId: other.serverId || other.id,
    givePropertyIndexes: giveDeeds,
    requestPropertyIndexes: wantDeeds,
    ...cash,
  };
  const complete = (response?: TradeResponse) => {
    if (tradeRejected(response)) {
      const host = tradeHost();
      host.announceActionStatus(response.error || "Trade could not be sent.", statusNode);
      return;
    }
    state.tradeCounterId = null;
    closeTradeModal();
  };
  host.emitServer(eventName, payload, complete);
}

export function openTradeNegotiation(trade: TradeOffer | null, trigger: HTMLElement | null = null) {
  if (!trade) return;
  state.offers = (state.offers || []).filter(offer => offer.id !== trade.id);
  const sender = trade.fromPlayerId === financingMyServerId();
  const other = tradeCounterpart(trade, sender);
  if (!other) return;
  applyNegotiatedTrade(trade, sender, other);
  renderTradeModal();
  openSurface("#trade-modal", "#trade-close", { trigger });
}

function sendTrade(event?: Event) {
  if (!state.tradeWith) return;
  const me = state.players[0];
  const other = state.players.find((p) => p.id === state.tradeWith);
  if (!me || !other) return;
  const host = tradeHost();
  const statusNode = host.captureActionStatusNode(event?.currentTarget || document.activeElement);
  const cash: TradeCashTerms = {
    giveCash: clamp(state.tradeMyCash, 0, me.cash),
    requestCash: clamp(state.tradeTheirCash, 0, other.cash),
  };
  if (tradeIsBlank(cash)) {
    host.announceActionStatus("Add at least one deed or cash amount before sending a trade.", statusNode);
    return;
  }
  if (tradeValidationBlocked()) return;
  emitTradeOffer(other, cash, statusNode);
}
