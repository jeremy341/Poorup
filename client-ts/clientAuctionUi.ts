// AUCTION: the forced-buy/auction bidding UI. Renders the auction card and its live countdown,
// and owns the interval that drives it. Socket-bound calls (emitServer, say, renderChat) arrive
// via configureAuctionUi. renderAuction's markup must match the main.js template.
import { esc } from "./clientDom.js";
import { state as roomState } from "./clientState.js";
import { TILES } from "./clientBoardData.js";
import { avatarHTML, avatarFaceView } from "./clientSprites.js";
import { AUCTION_MS } from "./clientStateSync.js";
import { accentOf, popIconHTML, kindLabel } from "./clientPopupUi.js";
import { closeSurface } from "./clientSurfaces.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { emitIntent } from "./clientRequestController.js";

import type { LiveAuctionModel } from "../client-v2/src/LiveAuction";
import type { ClientEmit, EmitIntent } from "./economyUiTypes.js";

type Tile = (typeof TILES)[number];
type AuctionEvent = "decline-property" | "auction-bid";
type AuctionPayload = { readonly tileIndex: number } | { readonly amount: number };
interface AuctionAck { readonly success?: boolean; readonly error?: string }
interface AuctionPlayer {
  readonly id: string;
  readonly name: string;
  readonly color?: string;
  readonly textColor: string;
  readonly cash: number;
}
interface AuctionSnapshot {
  readonly id?: string;
  readonly tileIndex: number;
  readonly bid: number;
  readonly leaderId?: string | null;
  readonly deadline?: number | null;
}
interface AuctionState {
  readonly players: readonly AuctionPlayer[];
  readonly auction: AuctionSnapshot | null;
  readonly serverTimeOffset: number;
}
interface AuctionHooks {
  readonly emitServer: ClientEmit<AuctionEvent, AuctionPayload, AuctionAck>;
  readonly say: (text: string, who?: AuctionPlayer) => void;
  readonly renderChat: () => void;
  readonly captureActionStatusNode: (control?: EventTarget | null) => HTMLElement | null;
  readonly announceActionStatus: (message: string, node?: HTMLElement | null) => void;
}
interface AuctionViewState {
  readonly id: string;
  readonly key: string;
  readonly announcement: string;
  readonly auction: AuctionSnapshot;
  readonly people: readonly AuctionPlayer[];
  readonly pending: boolean;
}

// This is the shared projection updated by the room controller, not an
// independent source for a bid or a deadline.
const state = roomState as unknown as AuctionState;
const emitAuctionIntent = emitIntent as EmitIntent;
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);

let host: AuctionHooks = { emitServer: noop, say: noop, renderChat: noop, captureActionStatusNode: () => null, announceActionStatus: noop };

function noop() {}

export function configureAuctionUi(hooks: Partial<AuctionHooks>) {
  host = { ...host, ...hooks };
}

const BID_STEPS = [1, 20, 100] as const;
// Single clock for auction deadlines. Matches the server's frame
// once a snapshot has arrived (offset 0 before the first one).
function serverNow() { return Date.now() + (state.serverTimeOffset || 0); }
let auctionTimer: ReturnType<typeof setInterval> | null = null;
let lastAuctionAnnouncementKey: string | null = null;
let auctionActionPending = false;
let auctionActionTimer: ReturnType<typeof setTimeout> | null = null;
let auctionActionStatusNode: HTMLElement | null = null;

// The room controller is the only owner of the timer, command and ACK. React
// reads a clock subscription; its deadline cannot change the room or sell a deed.
const clockListeners = new Set<() => void>();
let clockRemaining: number | null = null;
const clock: LiveAuctionModel["clock"] = {
  durationMs: AUCTION_MS,
  read: () => clockRemaining,
  subscribe(listener) { clockListeners.add(listener); return () => clockListeners.delete(listener); },
};
function publishClock(deadline?: number | null) {
  const next = deadline == null ? null : Math.max(0, deadline - serverNow());
  if (next === clockRemaining) return;
  clockRemaining = next;
  for (const listener of clockListeners) listener();
}

const tilePainters = new WeakMap<Tile, (node: HTMLDivElement) => void>();
function fixedDeedArt(tile: Tile) {
  const existing = tilePainters.get(tile);
  if (existing) return existing;
  // popIconHTML only selects the game's bundled, fixed graphics.
  const markup = popIconHTML(tile);
  const paint = (node: HTMLDivElement) => { node.innerHTML = markup; };
  tilePainters.set(tile, paint);
  return paint;
}
let shown: AuctionViewState | null = null;
function releaseReactAuction(card: HTMLElement | null) {
  if (!shown) return;
  if (card) renderClientSlot("liveAuction", card, null);
  shown = null;
}
function auctionAnnouncement(a: AuctionSnapshot, leader: AuctionPlayer | null, previous: AuctionViewState | null, key: string) {
  if (previous?.key === key) return previous.announcement;
  if (leader) return `Auction update: ${leader.name} leads with $${a.bid}.`;
  return previous ? "Auction update: no bids remain." : "Auction update: no bids yet.";
}

function auctionRaises(a: AuctionSnapshot, cash: number): LiveAuctionModel["raises"] {
  const awaitingClock = a.deadline == null;
  return BID_STEPS.map(step => {
    const amount = (a.bid + step).toLocaleString();
    return { step, amount, disabled: awaitingClock ? undefined : auctionActionPending || cash < a.bid + step,
      title: awaitingClock ? "" : `Raise to $${amount} · you hold $${Number(cash).toLocaleString()}` };
  });
}

function auctionRoster(a: AuctionSnapshot): LiveAuctionModel["people"] {
  if (a.deadline == null) return [];
  return state.players.map((p, index) => {
    const { status, cls } = auctionPlayerStatus(p, a);
    return { id: p.id, name: p.name, color: p.textColor, leading: p.id === a.leaderId, status, tone: cls, avatar: avatarFaceView(p, 2, index) };
  });
}

function auctionSlotIsCurrent(auction: AuctionSnapshot) {
  return shown?.auction === auction && shown.people === state.players && shown.pending === auctionActionPending;
}

function auctionSlotModel(a: AuctionSnapshot, tile: Tile, leader: ReturnType<typeof findAuctionLeader>, announcement: string): LiveAuctionModel {
  const cash = state.players[0]?.cash ?? 0;
  return {
    name: tile.name, kind: kindLabel(tile), accent: accentOf(tile), paintDeedIcon: fixedDeedArt(tile),
    bid: a.bid, clock, leader: leader ? { name: leader.name, color: leader.textColor } : null, announcement,
    raises: auctionRaises(a, cash), people: auctionRoster(a),
    onRaise: humanBid, onClose: () => closeSurface("#auction-modal"),
  };
}

function showReactAuction(card: HTMLElement, a: AuctionSnapshot, tile: Tile) {
  const id = a.id ?? String(a.tileIndex);
  publishClock(a.deadline);
  if (auctionSlotIsCurrent(a)) return;
  const leader = findAuctionLeader(a);
  const key = String(a.bid) + ":" + (a.leaderId || "");
  const previous = shown?.id === id ? shown : null;
  const announcement = auctionAnnouncement(a, leader, previous, key);
  shown = { id, key, announcement, auction: a, people: state.players, pending: auctionActionPending };
  renderClientSlot("liveAuction", card, auctionSlotModel(a, tile, leader, announcement));
  card.dataset.auctionTile = String(a.tileIndex);
}
function clearAuctionActionTimer() {
  clearTimeout(auctionActionTimer ?? undefined);
  auctionActionTimer = null;
}

function beginAuctionAction(control: EventTarget | null = document.activeElement) {
  if (auctionActionPending) return false;
  auctionActionPending = true;
  auctionActionStatusNode = host.captureActionStatusNode(control);
  clearAuctionActionTimer();
  auctionActionTimer = setTimeout(() => {
    auctionActionPending = false;
    auctionActionTimer = null;
    host.announceActionStatus("Auction response timed out. The table state will refresh when the connection returns.", auctionActionStatusNode);
    updateAuctionLive();
  }, 8000);
  return true;
}

function auctionFocusKey(active: Element | null) {
  const card = $("#auction-card");
  if (!active || !card?.contains(active)) return "";
  const bid = active.closest?.<HTMLElement>("[data-bid]");
  if (bid) return `bid:${bid.dataset.bid}`;
  return active.id ? `id:${active.id}` : "";
}

function restoreAuctionFocus(key: string) {
  if (!key) return;
  const card = $("#auction-card");
  if (!card) return;
  const target = key.startsWith("bid:")
    ? card.querySelector<HTMLElement>(`[data-bid="${key.slice(4)}"]`)
    : card.querySelector<HTMLElement>(`#${key.slice(3)}`);
  target?.focus({ preventScroll: true });
}

export function startAuctionTimer() {
  clearInterval(auctionTimer ?? undefined);
  auctionTimer = setInterval(tickAuction, 60);
}

export function stopAuctionTimer() {
  clearInterval(auctionTimer ?? undefined);
  auctionTimer = null;
  if (!state.auction && shown) releaseReactAuction($("#auction-card"));
}

export function startAuction(tile: { readonly i: number }, control: EventTarget | null = document.activeElement, onFailure: () => HTMLElement | null | void = noop) {
  const statusNode = host.captureActionStatusNode(control);
  emitAuctionIntent(host.emitServer, `decline-property:${tile.i}`, "decline-property", { tileIndex: tile.i }, {
    onResponse: (response) => {
      if (response?.success === false) {
        const retryStatusNode = onFailure();
        host.announceActionStatus(response.error || "The auction could not be opened.", retryStatusNode || statusNode);
      }
    },
    onTimeout: () => {
      const retryStatusNode = onFailure();
      host.announceActionStatus("The auction could not be confirmed. Try again.", retryStatusNode || statusNode);
    },
  });
}

function humanBid(inc: number, control: EventTarget | null) {
  const a = state.auction;
  if (!a) return;
  if (auctionActionPending) return;
  const me = state.players[0];
  if (!me) return;
  if (me.cash < a.bid + inc) {
    host.announceActionStatus(`That raise costs $${(a.bid + inc).toLocaleString()} and you hold $${Number(me.cash || 0).toLocaleString()}.`, host.captureActionStatusNode(control));
    return;
  }
  if (!beginAuctionAction(control)) return;
  updateAuctionLive();
  host.emitServer("auction-bid", { amount: a.bid + inc }, (response) => {
    clearAuctionActionTimer();
    auctionActionPending = false;
    if (response?.success === false) {
      host.announceActionStatus(response.error || "Bid rejected.", auctionActionStatusNode);
    }
    updateAuctionLive();
  });
}

function tickAuction() {
  const a = state.auction;
  if (!a) return;
  const remaining = Number(a.deadline) - serverNow();

  // Live auctions are finalized by the server. The client only keeps the
  // countdown visually current until the authoritative update arrives.
  updateAuctionLive();
  if (remaining <= 0) stopAuctionTimer();
}

export function renderAuction() {
  const a = state.auction;
  if (!a) {
    clearAuctionActionTimer();
    auctionActionPending = false;
    if (shown) releaseReactAuction($("#auction-card"));
    return;
  }
  const tile = TILES[a.tileIndex];
  const card = $("#auction-card");
  if (!card) return;
  // Stale/variant-mismatched tile reference: never render a phantom auction.
  if (!tile) {
    releaseReactAuction(card);
    card.innerHTML = "";
    return;
  }
  if (hasClientRenderer("liveAuction")) {
    showReactAuction(card, a, tile);
    return;
  }
  const focusKey = auctionFocusKey(document.activeElement);
  const sameAuction = card.dataset.auctionTile === String(a.tileIndex) && card.querySelector("#auction-close");
  if (sameAuction) {
    updateAuctionLive();
    restoreAuctionFocus(focusKey);
    return;
  }
  lastAuctionAnnouncementKey = null;
  card.innerHTML = `
    <div class="auction-rail" style="background:${accentOf(tile)}"></div>
    <div class="auction-body">
      <div class="auction-head">
        <div class="auction-icon">${popIconHTML(tile)}</div>
        <div class="pop-headtext">
          <div class="t-micro g400">AUCTION · ${kindLabel(tile)}</div>
          <h3 class="t-section auction-title" id="auction-card-title">${tile.name}</h3>
        </div>
        <button class="btn-dark auction-close" type="button" id="auction-close"><span class="t-label f11">CLOSE</span></button>
      </div>

      <div class="auction-bid-box">
        <div>
          <div class="t-micro ink-3">HIGH BID</div>
          <div class="auction-bid-val" id="auction-bid">$0</div>
        </div>
        <div class="auction-leader">
          <div class="t-micro ink-3">LEADER</div>
          <div class="t-label auction-leader-name" id="auction-leader">NO BIDS YET</div>
        </div>
      </div>

      <div class="auction-timer-wrap">
        <div class="auction-timer-top">
          <span class="t-micro g400">TIME LEFT</span>
          <span class="t-label f12 g-muted" id="auction-timer">5.0s</span>
        </div>
        <div class="auction-bar-track"><div class="auction-bar-fill" id="auction-bar"></div></div>
      </div>

      <div class="auction-bids">
        ${BID_STEPS.map((inc) => `
          <button class="btn-dark auction-bid-btn" data-bid="${inc}">
            <span class="t-label">BID</span>
            <span class="t-micro">+${inc} RAISE</span>
          </button>`).join("")}
      </div>

      <div class="auction-players" id="auction-players"></div>

      <p class="sr-only" id="auction-status" aria-live="polite" aria-atomic="true"></p>
      <p class="t-micro ink-3 auction-foot">EACH BID RESETS THE 5s CLOCK · LAST BIDDER WINS</p>
    </div>`;
  card.dataset.auctionTile = String(a.tileIndex);

  card.querySelectorAll<HTMLButtonElement>("[data-bid]").forEach((btn) => {
    btn.addEventListener("click", () => humanBid(Number(btn.dataset.bid), btn));
  });
  // closeSurface confirms, then snoozes this auction (Esc takes the same path).
  $("#auction-close")?.addEventListener("click", () => closeSurface("#auction-modal"));
  updateAuctionLive();
  restoreAuctionFocus(focusKey);
}

function renderAuctionBar(remaining: number, pct: number) {
  const bar = $("#auction-bar");
  if (!bar) return;
  bar.style.transform = `scaleX(${pct / 100})`;
  bar.classList.toggle("is-low", remaining <= 2000);
}

function renderAuctionTimer(remaining: number) {
  const timerEl = $("#auction-timer");
  if (timerEl) timerEl.textContent = `${(remaining / 1000).toFixed(1)}s`;
}

function renderAuctionBid(a: AuctionSnapshot) {
  const bidEl = $("#auction-bid");
  if (bidEl) bidEl.textContent = `${a.bid}`;
  // Each raise button names the resulting bid, not just the increment.
  $("#auction-card")?.querySelectorAll("[data-bid] .t-label").forEach((label) => {
    const inc = Number(label.closest<HTMLElement>("[data-bid]")?.dataset.bid);
    label.textContent = `BID $${(a.bid + inc).toLocaleString()}`;
  });
}

function findAuctionLeader(a: AuctionSnapshot) {
  if (!a.leaderId) return null;
  return state.players.find((p) => p.id === a.leaderId) ?? null;
}

function renderAuctionLeader(a: AuctionSnapshot) {
  const leaderEl = $("#auction-leader");
  if (!leaderEl) return;
  const leader = findAuctionLeader(a);
  leaderEl.textContent = leader ? leader.name : "NO BIDS YET";
  leaderEl.style.color = leader ? leader.textColor : "var(--text-muted)";
}

function renderAuctionStatus(a: AuctionSnapshot) {
  const statusEl = $("#auction-status");
  if (!statusEl) return;
  const leader = findAuctionLeader(a);
  const key = `${a.bid}:${a.leaderId || ""}`;
  if (lastAuctionAnnouncementKey === null) {
    // First render still announces so screen-reader users get the table,
    // not silence, when the modal opens mid-auction.
    lastAuctionAnnouncementKey = key;
    statusEl.textContent = leader
      ? `Auction update: ${leader.name} leads with $${a.bid}.`
      : `Auction update: no bids yet.`;
    return;
  }
  if (lastAuctionAnnouncementKey === key) return;
  lastAuctionAnnouncementKey = key;
  statusEl.textContent = leader
    ? `Auction update: ${leader.name} leads with $${a.bid}.`
    : `Auction update: no bids remain.`;
}

function disableAuctionBids(me: AuctionPlayer, a: AuctionSnapshot) {
  $("#auction-card")?.querySelectorAll<HTMLButtonElement>("[data-bid]").forEach((btn) => {
    const inc = Number(btn.dataset.bid);
    // aria-disabled (not disabled) keeps keyboard focus on the pressed bid
    // button while its request is pending; clicks are ignored in humanBid.
    btn.setAttribute("aria-disabled", String(auctionActionPending || me.cash < a.bid + inc));
    btn.title = `Raise to $${(a.bid + inc).toLocaleString()} · you hold $${Number(me.cash || 0).toLocaleString()}`;
  });
}

function auctionPlayerBroke(p: AuctionPlayer, a: AuctionSnapshot) {
  if (p.cash < BID_STEPS[0]) return true;
  if (p.id === "p1") return false;
  return p.cash < a.bid + BID_STEPS[0];
}

function auctionPlayerStatus(p: AuctionPlayer, a: AuctionSnapshot) {
  if (p.id === a.leaderId) return { status: "LEADING", cls: "g300" };
  if (auctionPlayerBroke(p, a)) return { status: "BROKE", cls: "red" };
  return { status: "CAN BID", cls: "green" };
}

function auctionPlayerRow(p: AuctionPlayer, a: AuctionSnapshot) {
  const { status, cls } = auctionPlayerStatus(p, a);
  const leading = p.id === a.leaderId ? " is-leading" : "";
  return `<div class="auction-player${leading}">
        <span class="auction-player-avatar">${avatarHTML(p, 2, state.players.indexOf(p))}</span>
        <span class="t-label auction-player-name" style="color:${p.textColor}">${esc(p.name)}</span>
        <span class="t-micro auction-player-status ${cls}">${status}</span>
      </div>`;
}

const renderedPlayerLists = new WeakMap<HTMLElement, string>();

function renderAuctionPlayers(a: AuctionSnapshot) {
  const listEl = $("#auction-players");
  if (!listEl) return;
  // The countdown ticks ~16x/s; only rebuild (and re-hydrate avatars) on change.
  const html = state.players.map((p) => auctionPlayerRow(p, a)).join("");
  if (renderedPlayerLists.get(listEl) === html) return;
  renderedPlayerLists.set(listEl, html);
  listEl.innerHTML = html;
}

function updateReactAuction(a: AuctionSnapshot) {
  const card = $("#auction-card");
  const tile = TILES[a.tileIndex];
  if (!card || !tile) return;
  showReactAuction(card, a, tile);
}

function renderAuctionStanding(a: AuctionSnapshot) {
  renderAuctionBid(a);
  renderAuctionLeader(a);
  renderAuctionStatus(a);
}

function renderSyncingAuction(a: AuctionSnapshot) {
  const timer = $("#auction-timer");
  if (timer) timer.textContent = "SYNCING";
  renderAuctionStanding(a);
}

function updateLegacyAuction(a: AuctionSnapshot) {
  if (a.deadline == null) return renderSyncingAuction(a);
  const me = state.players[0];
  const remaining = Math.max(0, a.deadline - serverNow());
  const pct = Math.max(0, Math.min(100, (remaining / AUCTION_MS) * 100));
  renderAuctionBar(remaining, pct);
  renderAuctionTimer(remaining);
  renderAuctionStanding(a);
  if (me) disableAuctionBids(me, a);
  renderAuctionPlayers(a);
}

function updateAuctionLive() {
  const a = state.auction;
  if (!a) return;
  if (hasClientRenderer("liveAuction")) return updateReactAuction(a);
  updateLegacyAuction(a);
}
