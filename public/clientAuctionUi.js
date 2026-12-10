// AUCTION: the forced-buy/auction bidding UI. Renders the auction card and its live countdown,
// Generated from client-ts/clientAuctionUi.ts. Do not edit directly.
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
// This is the shared projection updated by the room controller, not an
// independent source for a bid or a deadline.
const state = roomState;
const emitAuctionIntent = emitIntent;
const $ = (selector) => document.querySelector(selector);
let host = { emitServer: noop, say: noop, renderChat: noop, captureActionStatusNode: () => null, announceActionStatus: noop };
function noop() { }
export function configureAuctionUi(hooks) {
    host = { ...host, ...hooks };
}
const BID_STEPS = [1, 20, 100];
// Single clock for auction deadlines. Matches the server's frame
// once a snapshot has arrived (offset 0 before the first one).
function serverNow() { return Date.now() + (state.serverTimeOffset || 0); }
let auctionTimer = null;
let lastAuctionAnnouncementKey = null;
let auctionActionPending = false;
let auctionActionTimer = null;
let auctionActionStatusNode = null;
// The room controller is the only owner of the timer, command and ACK. React
// reads a clock subscription; its deadline cannot change the room or sell a deed.
const clockListeners = new Set();
let clockRemaining = null;
const clock = {
    durationMs: AUCTION_MS,
    read: () => clockRemaining,
    subscribe(listener) { clockListeners.add(listener); return () => clockListeners.delete(listener); },
};
function publishClock(deadline) {
    const next = deadline == null ? null : Math.max(0, deadline - serverNow());
    if (next === clockRemaining)
        return;
    clockRemaining = next;
    for (const listener of clockListeners)
        listener();
}
const tilePainters = new WeakMap();
function fixedDeedArt(tile) {
    const existing = tilePainters.get(tile);
    if (existing)
        return existing;
    // popIconHTML only selects the game's bundled, fixed graphics.
    const markup = popIconHTML(tile);
    const paint = (node) => { node.innerHTML = markup; };
    tilePainters.set(tile, paint);
    return paint;
}
let shown = null;
function releaseReactAuction(card) {
    if (!shown)
        return;
    if (card)
        renderClientSlot("liveAuction", card, null);
    shown = null;
}
function auctionAnnouncement(a, leader, previous, key) {
    if (previous?.key === key)
        return previous.announcement;
    if (leader)
        return `Auction update: ${leader.name} leads with $${a.bid}.`;
    return previous ? "Auction update: no bids remain." : "Auction update: no bids yet.";
}
function auctionRaises(a, cash) {
    const awaitingClock = a.deadline == null;
    return BID_STEPS.map(step => {
        const amount = (a.bid + step).toLocaleString();
        return { step, amount, disabled: awaitingClock ? undefined : auctionActionPending || cash < a.bid + step,
            title: awaitingClock ? "" : `Raise to $${amount} · you hold $${Number(cash).toLocaleString()}` };
    });
}
function auctionRoster(a) {
    if (a.deadline == null)
        return [];
    return state.players.map((p, index) => {
        const { status, cls } = auctionPlayerStatus(p, a);
        return { id: p.id, name: p.name, color: p.textColor, leading: p.id === a.leaderId, status, tone: cls, avatar: avatarFaceView(p, 2, index) };
    });
}
function auctionSlotIsCurrent(auction) {
    return shown?.auction === auction && shown.people === state.players && shown.pending === auctionActionPending;
}
function auctionSlotModel(a, tile, leader, announcement) {
    const cash = state.players[0]?.cash ?? 0;
    return {
        name: tile.name, kind: kindLabel(tile), accent: accentOf(tile), paintDeedIcon: fixedDeedArt(tile),
        bid: a.bid, clock, leader: leader ? { name: leader.name, color: leader.textColor } : null, announcement,
        raises: auctionRaises(a, cash), people: auctionRoster(a),
        onRaise: humanBid, onClose: () => closeSurface("#auction-modal"),
    };
}
function showReactAuction(card, a, tile) {
    const id = a.id ?? String(a.tileIndex);
    publishClock(a.deadline);
    if (auctionSlotIsCurrent(a))
        return;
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
function beginAuctionAction(control = document.activeElement) {
    if (auctionActionPending)
        return false;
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
function auctionFocusKey(active) {
    const card = $("#auction-card");
    if (!active || !card?.contains(active))
        return "";
    const bid = active.closest?.("[data-bid]");
    if (bid)
        return `bid:${bid.dataset.bid}`;
    return active.id ? `id:${active.id}` : "";
}
function restoreAuctionFocus(key) {
    if (!key)
        return;
    const card = $("#auction-card");
    if (!card)
        return;
    const target = key.startsWith("bid:")
        ? card.querySelector(`[data-bid="${key.slice(4)}"]`)
        : card.querySelector(`#${key.slice(3)}`);
    target?.focus({ preventScroll: true });
}
export function startAuctionTimer() {
    clearInterval(auctionTimer ?? undefined);
    auctionTimer = setInterval(tickAuction, 60);
}
export function stopAuctionTimer() {
    clearInterval(auctionTimer ?? undefined);
    auctionTimer = null;
    if (!state.auction && shown)
        releaseReactAuction($("#auction-card"));
}
export function startAuction(tile, control = document.activeElement, onFailure = noop) {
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
function humanBid(inc, control) {
    const a = state.auction;
    if (!a)
        return;
    if (auctionActionPending)
        return;
    const me = state.players[0];
    if (!me)
        return;
    if (me.cash < a.bid + inc) {
        host.announceActionStatus(`That raise costs $${(a.bid + inc).toLocaleString()} and you hold $${Number(me.cash || 0).toLocaleString()}.`, host.captureActionStatusNode(control));
        return;
    }
    if (!beginAuctionAction(control))
        return;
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
    if (!a)
        return;
    const remaining = Number(a.deadline) - serverNow();
    // Live auctions are finalized by the server. The client only keeps the
    // countdown visually current until the authoritative update arrives.
    updateAuctionLive();
    if (remaining <= 0)
        stopAuctionTimer();
}
export function renderAuction() {
    const a = state.auction;
    if (!a) {
        clearAuctionActionTimer();
        auctionActionPending = false;
        if (shown)
            releaseReactAuction($("#auction-card"));
        return;
    }
    const tile = TILES[a.tileIndex];
    const card = $("#auction-card");
    if (!card)
        return;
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
    card.querySelectorAll("[data-bid]").forEach((btn) => {
        btn.addEventListener("click", () => humanBid(Number(btn.dataset.bid), btn));
    });
    // closeSurface confirms, then snoozes this auction (Esc takes the same path).
    $("#auction-close")?.addEventListener("click", () => closeSurface("#auction-modal"));
    updateAuctionLive();
    restoreAuctionFocus(focusKey);
}
function renderAuctionBar(remaining, pct) {
    const bar = $("#auction-bar");
    if (!bar)
        return;
    bar.style.transform = `scaleX(${pct / 100})`;
    bar.classList.toggle("is-low", remaining <= 2000);
}
function renderAuctionTimer(remaining) {
    const timerEl = $("#auction-timer");
    if (timerEl)
        timerEl.textContent = `${(remaining / 1000).toFixed(1)}s`;
}
function renderAuctionBid(a) {
    const bidEl = $("#auction-bid");
    if (bidEl)
        bidEl.textContent = `${a.bid}`;
    // Each raise button names the resulting bid, not just the increment.
    $("#auction-card")?.querySelectorAll("[data-bid] .t-label").forEach((label) => {
        const inc = Number(label.closest("[data-bid]")?.dataset.bid);
        label.textContent = `BID $${(a.bid + inc).toLocaleString()}`;
    });
}
function findAuctionLeader(a) {
    if (!a.leaderId)
        return null;
    return state.players.find((p) => p.id === a.leaderId) ?? null;
}
function renderAuctionLeader(a) {
    const leaderEl = $("#auction-leader");
    if (!leaderEl)
        return;
    const leader = findAuctionLeader(a);
    leaderEl.textContent = leader ? leader.name : "NO BIDS YET";
    leaderEl.style.color = leader ? leader.textColor : "var(--text-muted)";
}
function renderAuctionStatus(a) {
    const statusEl = $("#auction-status");
    if (!statusEl)
        return;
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
    if (lastAuctionAnnouncementKey === key)
        return;
    lastAuctionAnnouncementKey = key;
    statusEl.textContent = leader
        ? `Auction update: ${leader.name} leads with $${a.bid}.`
        : `Auction update: no bids remain.`;
}
function disableAuctionBids(me, a) {
    $("#auction-card")?.querySelectorAll("[data-bid]").forEach((btn) => {
        const inc = Number(btn.dataset.bid);
        // aria-disabled (not disabled) keeps keyboard focus on the pressed bid
        // button while its request is pending; clicks are ignored in humanBid.
        btn.setAttribute("aria-disabled", String(auctionActionPending || me.cash < a.bid + inc));
        btn.title = `Raise to $${(a.bid + inc).toLocaleString()} · you hold $${Number(me.cash || 0).toLocaleString()}`;
    });
}
function auctionPlayerBroke(p, a) {
    if (p.cash < BID_STEPS[0])
        return true;
    if (p.id === "p1")
        return false;
    return p.cash < a.bid + BID_STEPS[0];
}
function auctionPlayerStatus(p, a) {
    if (p.id === a.leaderId)
        return { status: "LEADING", cls: "g300" };
    if (auctionPlayerBroke(p, a))
        return { status: "BROKE", cls: "red" };
    return { status: "CAN BID", cls: "green" };
}
function auctionPlayerRow(p, a) {
    const { status, cls } = auctionPlayerStatus(p, a);
    const leading = p.id === a.leaderId ? " is-leading" : "";
    return `<div class="auction-player${leading}">
        <span class="auction-player-avatar">${avatarHTML(p, 2, state.players.indexOf(p))}</span>
        <span class="t-label auction-player-name" style="color:${p.textColor}">${esc(p.name)}</span>
        <span class="t-micro auction-player-status ${cls}">${status}</span>
      </div>`;
}
const renderedPlayerLists = new WeakMap();
function renderAuctionPlayers(a) {
    const listEl = $("#auction-players");
    if (!listEl)
        return;
    // The countdown ticks ~16x/s; only rebuild (and re-hydrate avatars) on change.
    const html = state.players.map((p) => auctionPlayerRow(p, a)).join("");
    if (renderedPlayerLists.get(listEl) === html)
        return;
    renderedPlayerLists.set(listEl, html);
    listEl.innerHTML = html;
}
function updateReactAuction(a) {
    const card = $("#auction-card");
    const tile = TILES[a.tileIndex];
    if (!card || !tile)
        return;
    showReactAuction(card, a, tile);
}
function renderAuctionStanding(a) {
    renderAuctionBid(a);
    renderAuctionLeader(a);
    renderAuctionStatus(a);
}
function renderSyncingAuction(a) {
    const timer = $("#auction-timer");
    if (timer)
        timer.textContent = "SYNCING";
    renderAuctionStanding(a);
}
function updateLegacyAuction(a) {
    if (a.deadline == null)
        return renderSyncingAuction(a);
    const me = state.players[0];
    const remaining = Math.max(0, a.deadline - serverNow());
    const pct = Math.max(0, Math.min(100, (remaining / AUCTION_MS) * 100));
    renderAuctionBar(remaining, pct);
    renderAuctionTimer(remaining);
    renderAuctionStanding(a);
    if (me)
        disableAuctionBids(me, a);
    renderAuctionPlayers(a);
}
function updateAuctionLive() {
    const a = state.auction;
    if (!a)
        return;
    if (hasClientRenderer("liveAuction"))
        return updateReactAuction(a);
    updateLegacyAuction(a);
}
