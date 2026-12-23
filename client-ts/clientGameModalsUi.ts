// GAME MODAL SURFACES: forced-buy choice, bot trade offers, bankruptcy and round-over cards,
// and the Chance/Chest reveal, gallery and ?preview= hook. The entry module injects emitServer,
// say, renderChat, renderAll, buyTile and startGame. Markup and socket payloads must match main.js.
import { esc } from "./clientDom.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { closeButtonHTML } from "./clientCloseButton.js";
import { state as roomState } from "./clientState.js";
import { playerFinanceEnabled } from "./clientFinanceRules.js";
import { TILES, CHANCE_EVENTS, CHEST_EVENTS } from "./clientBoardData.js";
import { cardFaceHTML, cardFaceView } from "./clientCardsRender.js";
import { closeSurface, focusSurface, hideSurfaceResolved, openConfirmModal, openSurface, syncSurfaceA11y } from "./clientSurfaces.js";
import { emitIntent } from "./clientRequestController.js";
import { accentOf, kindLabel, popIconHTML, popRow } from "./clientPopupUi.js";
import { startAuction } from "./clientAuctionUi.js";
import { goHome } from "./clientLobbyUi.js";
import { dismissTradeOffer, isTradeOfferDismissed } from "./clientTradeOfferDismissal.js";
import { tradeReviewSideHTML, tradeReviewSideView } from "./clientTradeUi.js";
import { debtClaimKey, debtDecisionView } from "./clientDebtDecision.js";
import * as roundResults from "./clientGameResults.js";

import type { PurchaseChoiceModel } from "../client-v2/src/contracts";
import type { VoluntaryExitModel } from "../client-v2/src/CardDialogs";
import type { RoundResultsModel } from "../client-v2/src/RoundResults";
import type { DebtDecisionModel } from "../client-v2/src/DebtDecision";
import type { TradeOfferReviewModel } from "../client-v2/src/TradeOfferReview";
import type { CardPresentation, DebtClaim, GameModalState, ModalPlayer, ModalTile, OfferReview, TableAmount } from "./clientGameModalTypes.js";
import type { EmitIntent } from "./economyUiTypes.js";

type ModalAcknowledgement = { readonly success?: boolean; readonly error?: string };
interface ModalActions {
  "decline-property": { readonly tileIndex: number };
  "respond-trade": { readonly tradeId: string; readonly accept: boolean };
  "declare-bankruptcy": Record<string, never>;
}
type ModalAction = keyof ModalActions;
type ModalReply = (result?: ModalAcknowledgement) => void;

interface ModalHooks {
  readonly emitServer: <Action extends ModalAction>(event: Action, payload: ModalActions[Action], ack: ModalReply) => void;
  readonly say: (text: string) => void;
  readonly renderChat: () => void;
  readonly renderAll: () => void;
  readonly buyTile: (tile: ModalTile, status: HTMLElement | null, onSuccess: () => void) => void;
  readonly openHoldings: () => void;
  readonly openTradeForDebt: () => void;
  readonly openFinancingForDebt: () => void;
  readonly openTradeNegotiation: (offer: OfferReview) => void;
  readonly openSponsorshipRequest: (tileIndex: number | null) => void;
  readonly startGame: () => void;
  readonly captureActionStatusNode: (trigger?: EventTarget | null) => HTMLElement | null;
  readonly announceActionStatus: (message: string, node?: HTMLElement | null) => void;
  readonly recordActivity: (text: string) => void;
}

interface DebtDecision {
  readonly room: string | null;
  key: string | null;
  confirming: boolean;
  signature: string | null;
}

interface CardSurfaceOptions {
  readonly allowHome?: boolean;
  readonly trigger?: HTMLElement | null;
}

type RoundStanding = ModalPlayer & { readonly placement: number | null; readonly isWinner: boolean };
type DebtCopy = ReturnType<typeof debtDecisionView>;
type ChoiceAction = Parameters<PurchaseChoiceModel["onChoice"]>[0];
type DebtConfirmEvent = Parameters<DebtDecisionModel["onConfirm"]>[0];

const state = roomState as unknown as GameModalState;
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);
// The public standings adapter re-exports these checked functions.
const { rankGameOverPlayers, gameOverScore, resultStandingRows, gameOverHighlights } =
  roundResults as typeof import("../client-v2/src/gameplay/results.js");
const sendIntent = emitIntent as EmitIntent;

let host: ModalHooks = {
  emitServer: noop,
  say: noop,
  renderChat: noop,
  renderAll: noop,
  buyTile: noop,
  openHoldings: noop,
  openTradeForDebt: noop,
  openFinancingForDebt: noop,
  openTradeNegotiation: noop,
  openSponsorshipRequest: noop,
  startGame: noop,
  captureActionStatusNode: () => null,
  announceActionStatus: noop,
  recordActivity: noop,
};
let activeOffer: OfferReview | null = null;
let inlineChoiceTile: ModalTile | null = null;

function noop() {}

export function configureGameModals(hooks: Partial<ModalHooks>) {
  host = { ...host, ...hooks };
}

/** Human landed on a vacant lot: auto-show choice modal.
 *  - Auction mode: locked, BUY or AUCTION only.
 *  - Normal mode: dismissible, BUY or PASS.
 */
function openChoiceModal(tile: ModalTile) {
  const me = state.players[0];
  const card = $("#choice-card");
  if (!me || !card) return;
  const price = tile.price ?? 0;
  const canAfford = me.cash >= price;
  const auctionMode = state.settings.auction;

  card.innerHTML = choiceModalHTML(tile, me, price, canAfford, auctionMode);
  openSurface("#choice-modal", "#choice-buy");
  bindChoiceModal(tile, auctionMode);
}

function choiceModalHTML(tile: ModalTile, me: ModalPlayer, price: number, canAfford: boolean, auctionMode: boolean) {
  const sponsorship = !auctionMode && tile.canSeekSponsorship && playerFinanceEnabled(state.settings);
  const decisionButtons = auctionMode
    ? `<button class="btn-dark choice-btn" id="choice-auction">
        <span class="t-label">AUCTION</span>
        <span class="t-micro">OPEN BIDDING</span>
      </button>`
    : `<button class="btn-dark choice-btn" id="choice-pass">
        <span class="t-label">PASS</span>
        <span class="t-micro">DECLINE</span>
      </button>${sponsorship ? '<button class="btn-dark choice-btn" id="choice-sponsor"><span class="t-label">PURCHASE FUNDING</span><span class="t-micro">GIFT OR RENT SHARE</span></button>' : ""}`;
  const copy = auctionMode
    ? "You landed on an unowned lot. Buy it at the listed price, or send it to auction."
    : "You landed on an unowned lot. Buy it or pass.";
  const cashColor = canAfford ? "green" : "red";
  const buyLabel = auctionMode ? "BUY DEED" : `$${price}`;
  const note = auctionMode
    ? canAfford ? "YOU MUST CHOOSE ONE TO CONTINUE" : "TOO POOR TO BUY · MUST AUCTION"
    : "Close this card to revisit the choice; PASS is the explicit decline.";
  return `
    <div class="pop-rail" style="background:${accentOf(tile)}"></div>
    <div class="choice-body">
      <div class="choice-head">
        <div class="choice-icon">${popIconHTML(tile)}</div>
        <div class="pop-headtext">
          <div class="t-micro g400">${kindLabel(tile)}</div>
          <h3 class="t-section choice-title" id="choice-card-title">${tile.name}</h3>
        </div>
        <button class="btn-dark choice-dismiss" id="choice-dismiss" type="button" aria-label="Close choice; the decision stays pending"><span class="t-label f11">X</span></button>
      </div>
      <p class="t-body ink-2 choice-copy">${copy}</p>
      <div class="choice-rows">
        ${popRow("PRICE", `$${price}`, "g300")}
        ${popRow("YOUR CASH", `$${me.cash.toLocaleString()}`, cashColor)}
      </div>
      <div class="choice-actions">
        ${decisionButtons}
        <button class="cta-red choice-btn choice-buy" id="choice-buy" ${canAfford ? "" : "disabled"}>
          <span class="t-label">BUY</span>
          <span class="t-micro">${buyLabel}</span>
        </button>
      </div>
      <p class="t-micro ink-3 choice-note">${note}</p>
    </div>`;
}

function bindChoiceModal(tile: ModalTile, auctionMode: boolean) {
  const scrim = $("#choice-scrim");
  if (scrim) {
    scrim.classList.toggle("popup-scrim-locked", auctionMode);
    // A locked auction choice can still be dismissed once the shared controller
    // confirms the required decision is pending.
    scrim.onclick = closeChoiceModalWithoutAction;
  }
  $("#choice-dismiss")?.addEventListener("click", closeChoiceModalWithoutAction);
  bindChoiceBuy(tile);
  if (auctionMode) bindChoiceAuction(tile);
  else bindChoicePassAndSponsor();
}

function bindChoiceBuy(tile: ModalTile) {
  const buyBtn = $("#choice-buy");
  if (buyBtn) buyBtn.addEventListener("click", event => {
    const statusNode = host.captureActionStatusNode(event.currentTarget);
    host.buyTile(tile, statusNode, () => {
      state.pendingBuyTile = null;
      closeSurface("#choice-modal");
      afterLandingResolved();
    });
  });
}

function bindChoiceAuction(tile: ModalTile) {
  $("#choice-auction")?.addEventListener("click", event => {
    state.pendingBuyTile = null;
    closeSurface("#choice-modal");
    startAuction(tile, event.currentTarget, () => {
      state.pendingBuyTile = tile.i;
      openChoiceModal(tile);
      return host.captureActionStatusNode($("#choice-buy"));
    });
  });
}

function bindChoicePassAndSponsor() {
  $("#choice-pass")?.addEventListener("click", closeChoiceModalAsPass);
  $("#choice-sponsor")?.addEventListener("click", () => {
    const tileIndex = state.pendingBuyTile;
    closeSurface("#choice-modal");
    host.openSponsorshipRequest(tileIndex);
  });
}

/* ---- inline purchase choice -------------------------------------------
   Live play resolves a vacant-lot landing from a button row in the board
   centre (BUY | AUCTION or PASS) instead of a dimming modal. The modal
   above stays for the design-capture fixtures. */
function pendingChoiceTile() {
  if (state.pendingBuyTile == null) return null;
  if (inlineChoiceTile?.i === state.pendingBuyTile) return inlineChoiceTile;
  return TILES[state.pendingBuyTile] || null;
}

export function presentPurchaseChoice(tile: ModalTile) {
  inlineChoiceTile = tile;
  host.renderAll();
  $("#hud-choice-buy")?.focus({ preventScroll: true });
}

// What the buyer needs before deciding: base rent, progress in the set and cash after paying.
function purchaseFacts(tile: ModalTile, price: number): string {
  const me = state.players[0];
  const set = tile.group ? (TILES as readonly ModalTile[]).filter(other => other.group === tile.group) : [];
  const held = set.filter(other => (state.owners || {})[other.i] === me?.id).length;
  const left = Number(me?.cash ?? 0) - price;
  return [
    tile.rent ? `Base rent $${tile.rent.toLocaleString()}` : "",
    set.length ? `You own ${held} of ${set.length} in this set` : "",
    left >= 0 ? `$${left.toLocaleString()} left after buying` : `$${Math.abs(left).toLocaleString()} short`,
  ].filter(Boolean).join(" · ");
}

function purchaseChoiceView(tile: ModalTile): PurchaseChoiceModel {
  const price = tile.price ?? 0;
  const canAfford = Number(state.players[0]?.cash ?? 0) >= price;
  const auction = Boolean(state.settings?.auction);
  return {
    title: tile.name + (canAfford || !auction ? "" : " · TOO POOR TO BUY"),
    price: "$" + price.toLocaleString(),
    facts: purchaseFacts(tile, price),
    canAfford,
    auction,
    funding: !auction && Boolean(tile.canSeekSponsorship) && playerFinanceEnabled(state.settings),
    onChoice: runInlineChoice,
  };
}

function choiceRowHTML({ title, price, facts, canAfford, auction, funding }: PurchaseChoiceModel) {
  const buy = `<button class="cta-red hud-choice-btn" id="hud-choice-buy" type="button" data-choice="buy" ${canAfford ? "" : "disabled"}><span class="t-label">BUY ${price}</span></button>`;
  const second = auction
    ? '<button class="btn-dark hud-choice-btn" id="hud-choice-auction" type="button" data-choice="auction"><span class="t-label">AUCTION</span></button>'
    : '<button class="btn-dark hud-choice-btn" id="hud-choice-pass" type="button" data-choice="pass"><span class="t-label">PASS</span></button>';
  const sponsor = funding
    ? '<button class="btn-dark hud-choice-btn" id="hud-choice-sponsor" type="button" data-choice="sponsor"><span class="t-label">FUNDING</span></button>'
    : "";
  const label = `<p class="hud-choice-title t-label">${esc(title)}</p><p class="hud-choice-facts t-micro">${esc(facts)}</p>`;
  return label + '<div class="hud-choice-buttons">' + buy + second + sponsor + '</div>';
}

function settleInlineChoice() {
  state.pendingBuyTile = null;
  inlineChoiceTile = null;
  closeSurface("#choice-modal");
  renderInlineChoice();
  afterLandingResolved();
}

function onInlineChoiceClick(event: Event) {
  const button = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-choice]");
  if (button) runInlineChoice(button.dataset.choice, button);
}

function runInlineChoice(kind: ChoiceAction | string | undefined, button: HTMLButtonElement) {
  const tile = pendingChoiceTile();
  if (!tile || button.disabled) return;
  if (kind === "buy") {
    const statusNode = host.captureActionStatusNode(button);
    host.buyTile(tile, statusNode, settleInlineChoice);
  } else if (kind === "auction") {
    state.pendingBuyTile = null;
    renderInlineChoice();
    startAuction(tile, button, () => {
      state.pendingBuyTile = tile.i;
      presentPurchaseChoice(tile);
      return host.captureActionStatusNode($("#hud-choice-buy"));
    });
  } else if (kind === "pass") {
    closeChoiceModalAsPass();
  } else if (kind === "sponsor") {
    host.openSponsorshipRequest(state.pendingBuyTile);
  }
}

let renderedChoiceSignature = "";
let choiceRowBound = false;

export function renderInlineChoice() {
  const row = $("#hud-choice-row");
  const roll = $("#roll-btn");
  if (!row) return;
  const tile = pendingChoiceTile();
  const show = Boolean(tile) && state.phase === "playing" && !state.auction && !state.sponsorship;
  syncInlineChoiceVisibility(row, roll, show);
  bindInlineChoiceRow(row);
  if (!show || !tile) {
    clearInlineChoice(row);
    return;
  }
  renderChoiceRow(row, tile);
}

function syncInlineChoiceVisibility(row: HTMLElement, roll: HTMLElement | null, show: boolean) {
  row.hidden = !show;
  if (roll) roll.hidden = show;
}

function bindInlineChoiceRow(row: HTMLElement) {
  if (choiceRowBound || hasClientRenderer("purchaseChoice")) return;
  choiceRowBound = true;
  row.addEventListener("click", onInlineChoiceClick);
}

function clearInlineChoice(row: HTMLElement) {
  if (renderedChoiceSignature) renderClientSlot("purchaseChoice", row, null);
  renderedChoiceSignature = "";
}

function renderChoiceRow(row: HTMLElement, tile: ModalTile) {
  const view = purchaseChoiceView(tile);
  const signature = [tile.i, view.title, view.price, view.canAfford, view.auction, view.funding].join("|");
  if (signature === renderedChoiceSignature) return;
  renderedChoiceSignature = signature;
  if (!renderClientSlot("purchaseChoice", row, view)) row.innerHTML = choiceRowHTML(view);
}

/** After a buy/auction decision the human's turn continues normally. */
function afterLandingResolved() {
  host.renderAll();
}

function closeChoiceModalAsPass() {
  if (state.settings.auction) return;
  const statusNode = host.captureActionStatusNode(document.activeElement);
  const tile = state.pendingBuyTile != null ? TILES[state.pendingBuyTile] : null;
  if (tile) {
    // One PASS per intent: a double click / Enter repeat must not send a second
    // decline whose failure would reopen a card for an already-resolved deed.
    sendIntent<"decline-property", ModalActions["decline-property"], ModalAcknowledgement>(host.emitServer, `decline-property:${tile.i}`, "decline-property", { tileIndex: tile.i }, {
      onResponse: (response) => {
        if (response?.success === false) {
          // Only reopen while the purchase is still genuinely pending.
          if (state.pendingBuyTile !== tile.i) return;
          presentPurchaseChoice(tile);
          host.announceActionStatus(response.error || "The deed could not be declined.", host.captureActionStatusNode($("#choice-pass") || document.activeElement) || statusNode);
          return;
        }
        state.pendingBuyTile = null;
        inlineChoiceTile = null;
        closeSurface("#choice-modal");
        afterLandingResolved();
      },
      onTimeout: () => host.announceActionStatus("The pass could not be confirmed. Try again.", statusNode),
    });
    return;
  }
  state.pendingBuyTile = null;
  closeSurface("#choice-modal");
  afterLandingResolved();
}

function closeChoiceModalWithoutAction() {
  // Dismissal is neutral: it leaves the pending purchase in place, so only
  // the explicit PASS control can decline the deed.
  closeSurface("#choice-modal");
}

function setOfferAcceptPending(button: HTMLButtonElement) {
  button.disabled = true;
  button.querySelector(".cta-text")?.replaceChildren(document.createTextNode("PROCESSING…"));
  const counter = $("#offer-counter") as HTMLButtonElement | null;
  const decline = $("#offer-decline") as HTMLButtonElement | null;
  if (counter) counter.disabled = true;
  if (decline) decline.disabled = true;
}

function restoreOfferAfterAcceptFailure(offer: OfferReview, message: string, statusNode: HTMLElement | null) {
  state.offers = [offer, ...(state.offers || []).filter((x) => x?.id !== offer.id)];
  openOfferModal(offer);
  showOfferFailure(message, statusNode);
}

function finishAcceptOffer(response: ModalAcknowledgement | undefined, offer: OfferReview, statusNode: HTMLElement | null) {
  if (response?.success === false) {
    restoreOfferAfterAcceptFailure(offer, response.error || "Trade could not be accepted.", statusNode);
    return;
  }
  activeOffer = null;
  closeSurface("#offer-modal");
}

function acceptTradeOffer(offer: OfferReview) {
  const button = $<HTMLButtonElement>("#offer-accept");
  if (!button) return;
  const statusNode = host.captureActionStatusNode(button);
  setOfferAcceptPending(button);
  state.offers = (state.offers || []).filter((x) => x?.id !== offer.id);
  sendIntent<"respond-trade", ModalActions["respond-trade"], ModalAcknowledgement>(host.emitServer, `respond-trade:${offer.id}`, "respond-trade", { tradeId: offer.id, accept: true }, {
    onResponse: response => finishAcceptOffer(response, offer, statusNode),
    onTimeout: () => restoreOfferAfterAcceptFailure(offer, "The trade could not be confirmed. Try again.", statusNode),
  });
}

function showOfferFailure(message: string, fallbackStatusNode: HTMLElement | null) {
  const statusNode = $("#offer-card")?.querySelector<HTMLElement>("[data-offer-review-status]") || fallbackStatusNode;
  if (statusNode) statusNode.textContent = message;
  host.announceActionStatus(message, statusNode);
}

function offerPlayer(id: string | null | undefined) {
  return state.players.find(player => player.id === id || player.serverId === id);
}

function reviewSides(offer: OfferReview, sender: ModalPlayer, recipient: ModalPlayer) {
  const receive = {
    player: sender, seed: state.players.indexOf(sender), heading: "You receive" as const,
    cash: offer.giveCash, deedIndexes: offer.giveDeeds || offer.givePropertyIndexes,
  };
  const give = {
    player: recipient, seed: state.players.indexOf(recipient), heading: "You give" as const,
    cash: offer.wantCash ?? offer.requestCash, deedIndexes: offer.wantDeeds || offer.requestPropertyIndexes,
  };
  return { receive, give };
}

type OfferReviewSides = ReturnType<typeof reviewSides>;

interface OfferModalContext {
  readonly card: HTMLElement;
  readonly sender: ModalPlayer;
  readonly sides: OfferReviewSides;
}

function offerModalContext(offer: OfferReview): OfferModalContext | null {
  const sender = offerPlayer(offer.from);
  if (!sender) return null;
  const recipient = offerPlayer(offer.to || offer.toPlayerId) || state.players[0];
  if (!recipient) return null;
  const sides = reviewSides(offer, sender, recipient);
  const card = $("#offer-card");
  if (!card) return null;
  return { card, sender, sides };
}

function renderLegacyOfferReview(card: HTMLElement, sender: string, { receive, give }: OfferReviewSides) {
  card.innerHTML = `
    <div class="trade-body offer-review">
      <div class="trade-head">
        <div class="section-title"><img src="/assets/negotiation.svg" width="28" height="28" alt=""/><h2 class="t-section g300" id="offer-card-title">Trade offer</h2></div>
        ${closeButtonHTML({ id: "offer-close", label: "Close offer and keep it pending" })}
      </div>
      <p class="t-body ink-2 trade-copy">${esc(sender)} sent this offer. Review both sides before accepting.</p>
      <div class="trade-cols offer-columns">${tradeReviewSideHTML(receive)}${tradeReviewSideHTML(give)}</div>
      <p class="t-body ink-2 offer-note">Accept transfers the cash and deeds listed on both sides. Negotiate opens this offer in the trade builder.</p>
      <p class="t-body red offer-review-status" data-offer-review-status role="status" aria-live="off"></p>
    </div>
    <div class="trade-actions offer-review-actions">
      <button class="btn-dark offer-btn" id="offer-decline" type="button"><span class="t-label f12">Decline</span></button>
      <button class="btn-dark offer-btn" id="offer-counter" type="button"><span class="t-label f12">Negotiate</span></button>
      <button class="cta-red offer-btn" id="offer-accept" type="button"><span class="cta-text cta-text-sm">Accept trade</span></button>
    </div>`;
}

function renderOfferReview(card: HTMLElement, sender: string, sides: OfferReviewSides) {
  if (!hasClientRenderer("tradeOfferReview")) return renderLegacyOfferReview(card, sender, sides);
  // Like the legacy innerHTML replacement, release the previous buttons so
  // retries and new offers never retain the previous controller's listeners.
  if (card.dataset.clientRenderer === "react") renderClientSlot("tradeOfferReview", card, null);
  const model: TradeOfferReviewModel = { sender, receive: tradeReviewSideView(sides.receive), give: tradeReviewSideView(sides.give) };
  renderClientSlot("tradeOfferReview", card, model);
}

function negotiateOffer(offer: OfferReview) {
  activeOffer = null;
  closeSurface("#offer-modal");
  host.openTradeNegotiation(offer);
}

function declineOffer(offer: OfferReview) {
  const statusNode = host.captureActionStatusNode($("#offer-decline"));
  sendIntent<"respond-trade", ModalActions["respond-trade"], ModalAcknowledgement>(host.emitServer, `respond-trade:${offer.id}`, "respond-trade", { tradeId: offer.id, accept: false }, {
    onResponse: (response) => {
      if (response?.success === false) {
        showOfferFailure(response.error || "Trade could not be declined.", statusNode);
        return;
      }
      activeOffer = null;
      closeSurface("#offer-modal");
    },
    onTimeout: () => showOfferFailure("The decline could not be confirmed. Try again.", statusNode),
  });
}

function bindOfferReview(offer: OfferReview) {
  $("#offer-close")?.addEventListener("click", closeOfferWithoutResponse);
  $("#offer-accept")?.addEventListener("click", () => acceptTradeOffer(offer));
  $("#offer-counter")?.addEventListener("click", () => negotiateOffer(offer));
  $("#offer-decline")?.addEventListener("click", () => declineOffer(offer));
}

function openOfferModal(offer?: OfferReview | null) {
  if (!offer?.id || isTradeOfferDismissed(state.roomCode, offer.id)) return;
  activeOffer = offer;
  const context = offerModalContext(offer);
  if (!context) return;
  renderOfferReview(context.card, context.sender.name, context.sides);
  openSurface("#offer-modal", "#offer-close");
  bindOfferReview(offer);
}

/** Close the offer card once the offer is gone (proposer cancelled, expired,
 *  or answered elsewhere); otherwise Accept/Decline are dead and just error. */
const OFFER_WITHDRAWAL_GRACE_MS = 2000;
function offerRemainsActionable(offer: OfferReview) {
  const listed = (state.offers || []).some((candidate) => candidate?.id === offer.id);
  const withinGrace = Date.now() - (Number(offer.receivedAt) || 0) <= OFFER_WITHDRAWAL_GRACE_MS;
  const stillPending = state.pendingTrade?.id === offer.id;
  return listed && (stillPending || withinGrace);
}

export function closeOfferIfWithdrawn() {
  const offer = activeOffer;
  if (!offer?.id || $("#offer-modal")?.classList.contains("is-hidden") || offerRemainsActionable(offer)) return;
  activeOffer = null;
  closeSurface("#offer-modal");
}

function closeOfferWithoutResponse() {
  if (activeOffer?.id) dismissTradeOffer(state.roomCode, activeOffer.id);
  activeOffer = null;
  closeSurface("#offer-modal");
}

function bankruptPlayer(_idx: number, _creditorId: string | null | undefined, statusNode = host.captureActionStatusNode(document.activeElement),
  closeWhenAccepted: () => void = () => { closeSurface("#bankruptcy-modal", { force: true }); }) {
  sendIntent<"declare-bankruptcy", ModalActions["declare-bankruptcy"], ModalAcknowledgement>(host.emitServer, "declare-bankruptcy", "declare-bankruptcy", {}, {
    onResponse: (response) => {
      if (response?.success === false) {
        host.announceActionStatus(response.error || "Bankruptcy could not be declared.", statusNode);
        return;
      }
      closeWhenAccepted();
    },
    onTimeout: () => host.announceActionStatus("Bankruptcy could not be confirmed. Try again.", statusNode),
  });
}

/** The server only lets the host start a game; offering Rematch to anyone else
 *  closes the card and then fails with "Only the host can start the game." */
function canStartRematch() {
  const me = state.players[0];
  if (!me) return false;
  return Boolean(me.isHost) || Boolean(me.serverId && me.serverId === state.hostId);
}

function gameOverRecap(highlights: RoundResultsModel["highlights"]) {
  if (!highlights.length) return "";
  return `<dl class="go-recap">${highlights.map(({ label, detail }) => `<div><dt class="t-micro ink-3">${label}</dt><dd class="t-label f12">${esc(detail)}</dd></div>`).join("")}</dl>`;
}

const PLACE_WORDS = ["", "1st", "2nd", "3rd"];

function placeWord(place: number) {
  return PLACE_WORDS[place] || `${place}th`;
}

function dollars(value: number) {
  return `$${value.toLocaleString()}`;
}

function winnerVerdict(score: ReturnType<typeof gameOverScore>, roundLimit: boolean) {
  if (score.value === null) return "The table is yours.";
  return roundLimit
    ? `You close the night first on net worth: ${dollars(score.value)}.`
    : `You close the night holding ${dollars(score.value)}.`;
}

function bankruptVerdict(rounds: number) {
  const played = rounds > 0 ? `, and the table played on to round ${rounds}` : "";
  return `You went out${played}. Going out is part of the game.`;
}

function ownedDeedCount(me: Pick<ModalPlayer, "id">) {
  return Object.values(state.owners || {}).filter((ownerId) => ownerId === me.id).length;
}

function finisherVerdict(row: RoundStanding, ranking: readonly RoundStanding[], score: ReturnType<typeof gameOverScore>, me: ModalPlayer) {
  const deeds = ownedDeedCount(me);
  const facts = [
    row.placement ? `${placeWord(row.placement)} of ${ranking.length}` : "",
    score.value === null ? "" : `${dollars(score.value)} ${score.label.toLowerCase()}`,
    deeds > 0 ? `${deeds} ${deeds === 1 ? "deed" : "deeds"} held` : "",
  ].filter(Boolean);
  if (!facts.length) return "You played it to the end.";
  return `You finished ${facts.join(", ")}. You played it to the end.`;
}

// Talks to the local player: a winner gets the win plainly, anyone else gets one line about their own
// game drawn from what the table already knows (placement, score, deeds, whether they went out).
function gameOverVerdict(winnerName: string, ranking: readonly RoundStanding[], endReason: string | null) {
  const me = state.players[0];
  const row = me ? ranking.find((player) => player.id === me.id) : null;
  if (!row || !me) return { title: `${winnerName} wins.`, line: "" };
  const roundLimit = endReason === "round-limit";
  const score = gameOverScore(row, endReason);
  if (row.isWinner) return { title: `You win, ${winnerName}.`, line: winnerVerdict(score, roundLimit) };
  const title = `${winnerName} took this one.`;
  if (row.bankrupt) return { title, line: bankruptVerdict(Number(state.roundNumber) || 0) };
  if (row.disconnected) return { title, line: "You were away when the table closed." };
  return { title, line: finisherVerdict(row, ranking, score, me) };
}


function startResultRematch() {
  if (!canStartRematch()) return;
  closeSurface("#gameover-modal");
  state.gameOver = null;
  host.startGame();
}

function leaveResultTable() {
  closeSurface("#gameover-modal");
  state.gameOver = null;
  goHome();
}

function showGameOver(winnerName: string, winnerId: string | null, endReason: string | null = null) {
  state.gameOver = { winnerName, winnerId, endReason };
  const ranking = rankGameOverPlayers(state.players, state.finalPlacements, winnerId);
  const canRematch = canStartRematch();
  const verdict = gameOverVerdict(winnerName, ranking, endReason);
  const reason = endReason === "round-limit" ? "Round limit reached. Ranked by net worth." : "Last active player. Everyone else is out.";
  const scoreMetric = endReason === "round-limit" ? "FINAL NET WORTH" : "FINAL CASH";
  const highlights = gameOverHighlights(state.players);
  const rows = resultStandingRows(ranking, endReason);
  const primary = canRematch ? "#go-rematch" : "#go-home";
  const card = $("#gameover-card");
  if (!card) return;
  if (hasClientRenderer("roundResults")) {
    const view: RoundResultsModel = { title: verdict.title, verdict: verdict.line, endReason: reason,
      scoreMetric, rows, highlights, canRematch, onLeave: leaveResultTable,
      onRematch: startResultRematch,
    };
    renderClientSlot("roundResults", card, view);
    openSurface("#gameover-modal", primary);
    return;
  }
  const summary = rows.map(row => `<div class="go-summary-row${row.winner ? " is-winner" : ""}">
        <span class="go-kicker">${row.place}</span>
        <span class="go-player"><span class="t-label f13" style="color:${row.color}">${esc(row.name)}</span></span>
        <span class="t-label f13 ${row.winner ? 'green' : 'ink-2'}">${row.status}</span>
      </div>`).join("");
  const scoreRows = rows.map(row => `<div><dt class="t-label f11">${esc(row.name)}</dt><dd class="t-label f12">${row.score}</dd></div>`).join("");
  card.innerHTML = `
    <div class="bank-body">
      <div class="bank-head" style="justify-content:center;text-align:center">
        <div>
          <div class="go-kicker g400">Game over</div>
          <h3 class="go-name" id="gameover-card-title">${esc(verdict.title)}</h3>
          ${verdict.line ? `<p class="t-body go-verdict" id="go-verdict">${esc(verdict.line)}</p>` : ""}
          <p class="t-body ink-2" id="go-end-reason">${reason}</p>
        </div>
      </div>
      <div class="go-summary">${summary}</div>
      ${gameOverRecap(highlights)}
      <details class="go-score-details"><summary>Final scores</summary><div class="go-score-heading t-micro ink-3">${scoreMetric}</div><dl class="go-final-scores">${scoreRows}</dl></details>
      <div class="go-actions">
        <button class="cta-red bank-btn" id="go-rematch" ${canRematch ? '' : 'disabled aria-describedby="go-rematch-note"'}><span class="cta-text cta-text-sm">Rematch</span></button>
        <button class="btn-dark bank-btn" id="go-home"><span class="t-label f13">Back to Lobby</span></button>
        <p class="t-micro ink-3" id="go-rematch-note">${canRematch ? '' : 'The host starts the rematch.'}</p>
      </div>
    </div>`;
  openSurface("#gameover-modal", primary);
  $("#go-rematch")?.addEventListener("click", startResultRematch);
  $("#go-home")?.addEventListener("click", leaveResultTable);
}

let activeDebtDecision: DebtDecision | null = null;

function openHoldingsForDebt() {
  dismissBankruptcyModal();
  host.openHoldings();
  host.recordActivity("Holdings is open. Sell houses or mortgage deeds, then return here to settle the debt.");
}

function debtDecisionFor(debt: DebtClaim) {
  return debtDecisionView({ debt, debtor: state.players[0], players: state.players });
}

function activeDebtSurface(decision: DebtDecision) {
  const modal = $("#bankruptcy-modal");
  return activeDebtDecision === decision && Boolean(modal && !modal.classList.contains("is-hidden"));
}

function decisionStillDue(decision: DebtDecision) {
  return activeDebtSurface(decision) && decision.room === state.roomCode
    && isMyOwnDebt(state.pendingDebt) && decision.key === debtClaimKey(state.pendingDebt);
}

function showDebtDecision(decision: DebtDecision, view: DebtCopy) {
  const { confirming } = decision;
  const signature = JSON.stringify([confirming, view]);
  if (decision.signature === signature) return;
  decision.signature = signature;
  const withLiveClaim = <Args extends unknown[]>(action: (...args: Args) => void) => (...args: Args) => { if (decisionStillDue(decision)) action(...args); };
  const closeAnd = (action: () => void) => withLiveClaim(() => { dismissBankruptcyModal(); action(); });
  const focusSafeChoice = () => focusSurface("#bankruptcy-modal", "#bank-declare-cancel");
  const model: DebtDecisionModel = {
    ...view, confirming,
    onClose: dismissBankruptcyModal,
    onHoldings: withLiveClaim(openHoldingsForDebt),
    onTrade: closeAnd(host.openTradeForDebt),
    onFinancing: closeAnd(host.openFinancingForDebt),
    onArm: withLiveClaim(() => {
      decision.confirming = true;
      showDebtDecision(decision, view);
      focusSafeChoice();
    }),
    onCancel: () => closeSurface("#bankruptcy-modal", { force: true }),
    onConfirm: withLiveClaim((event: DebtConfirmEvent) => {
      if (!decision.confirming) return;
      bankruptPlayer(0, state.pendingDebt?.creditorId, host.captureActionStatusNode(event.currentTarget), () => {
        if (decisionStillDue(decision)) closeSurface("#bankruptcy-modal", { force: true });
      });
    }),
  };
  renderClientSlot("debtDecision", $("#bankruptcy-card"), model);
}

// Snapshots remain the source of truth. Refresh only a visible React payment
// card, never re-open a dismissed card or affect voluntary retirement.
export function refreshDebtDecision() {
  const decision = activeDebtDecision;
  if (!decision || !activeDebtSurface(decision)) return;
  const debt = state.pendingDebt;
  if (!isMyOwnDebt(debt) || decision.room !== state.roomCode) {
    hideSurfaceResolved("#bankruptcy-modal");
    return;
  }
  const key = debtClaimKey(debt);
  const changed = key !== decision.key;
  if (changed) {
    decision.key = key;
    decision.confirming = false;
  }
  // Preserve focus and the original no-repaint behavior on the same claim.
  if (changed) {
    const card = $("#bankruptcy-card");
    const hadFocus = card?.contains(document.activeElement);
    showDebtDecision(decision, debtDecisionFor(debt));
    if (hadFocus && !card?.contains(document.activeElement)) {
      focusSurface("#bankruptcy-modal", "#bank-liquidate");
    }
  }
}

function openReactDebtDecision(debt: DebtClaim) {
  const decision: DebtDecision = { room: state.roomCode, key: debtClaimKey(debt), confirming: false, signature: null };
  activeDebtDecision = decision;
  showDebtDecision(decision, debtDecisionFor(debt));
  openSurface("#bankruptcy-modal", "#bank-liquidate");
}

function prepareBankruptcyCard(card: HTMLElement) {
  if (card.dataset.clientRenderer === "react" && !activeDebtDecision) {
    renderClientSlot("voluntaryExit", card, null);
  }
  state.debtRescueDismissed = false;
}

function openPendingDebtDecision() {
  if (!hasClientRenderer("debtDecision") || !isMyOwnDebt(state.pendingDebt)) return false;
  openReactDebtDecision(state.pendingDebt);
  return true;
}

function bankruptcyPaymentCopy(idx: number, amount: TableAmount, creditorId: string | null | undefined, label: string) {
  const p = state.players[idx];
  const creditor = creditorId ? state.players.find((x) => x.id === creditorId) : null;
  // "Can't cover it" is only true when cash really falls short of the bill.
  const shortfall = Math.max(0, (Number(amount) || 0) - Number(p?.cash || 0));
  const creditorName = creditor ? esc(creditor.name) : "the bank";
  const bankCopy = shortfall > 0
    ? `${esc(label)}. You’re $<span class="numeric">${shortfall.toLocaleString()}</span> short. Review your holdings, trades, and financing before deciding whether to leave the table. Creditor: ${creditorName}.`
    : `${esc(label)}. Your cash covers this payment. Creditor: ${creditorName}.`;
  return { shortfall, bankCopy };
}

function renderBankruptcyPayment(card: HTMLElement, idx: number, amount: TableAmount, creditorId: string | null | undefined, label: string) {
  const { shortfall, bankCopy } = bankruptcyPaymentCopy(idx, amount, creditorId, label);
  card.innerHTML = `
    <div class="bank-body">
      <div class="bank-head">
        <span class="bank-icon">!</span>
        <div>
          <div class="t-micro red">${shortfall > 0 ? "CAN'T COVER IT" : "PAYMENT DUE"}</div>
          <h3 class="t-section bank-title" id="bankruptcy-card-title">$<span class="numeric">${Number(amount || 0).toLocaleString()}</span> due</h3>
        </div>
      </div>
      <button class="btn-dark bank-dismiss" id="bank-dismiss" type="button" aria-label="CLOSE: return to the table">CLOSE</button>
      <p class="t-body ink-2 bank-copy">${bankCopy}</p>
      <div class="bank-actions">
        <button class="btn-dark bank-btn" id="bank-liquidate" type="button"><span class="t-label f12">Holdings</span></button>
        <button class="btn-dark bank-btn" id="bank-trade" type="button"><span class="t-label f12">Trade</span></button>
        <button class="btn-dark bank-btn" id="bank-financing" type="button"><span class="t-label f12">Financing</span></button>
        <button class="cta-red bank-btn" id="bank-declare" type="button"><span class="t-label f12">Declare Bankruptcy</span></button>
      </div>
    </div>`;
}

function bindBankruptcyNavigationAction(selector: string, action: () => void) {
  $(selector)?.addEventListener("click", () => {
    dismissBankruptcyModal();
    action();
  });
}

function armBankruptcyConfirmation(idx: number, creditorId: string | null | undefined) {
  const actions = $("#bankruptcy-modal .bank-actions");
  if (!actions || actions.dataset.armed) return false;
  actions.dataset.armed = "1";
  // Name the consequence before the irreversible confirm (sweepCashToCreditor, forfeitOrReleaseProperties, clearQuitObligations).
  const copy = $("#bankruptcy-modal .bank-copy");
  if (copy) copy.textContent = "Declaring ends your round now. Your cash and properties pass to the creditor or the bank, your items are sold, and open trades and contracts are cancelled. This cannot be undone.";
  actions.innerHTML = `<button class="cta-red bank-btn" id="bank-declare-confirm"><span class="cta-text cta-text-sm">Confirm Bankruptcy</span></button>
    <button class="btn-dark bank-btn" id="bank-declare-cancel"><span class="t-label f12">Keep Playing</span></button>`;
  // The focused Declare button was just replaced: move focus to the safe
  // default so an irreversible decision never drops focus to <body>.
  focusSurface("#bankruptcy-modal", "#bank-declare-cancel");
  $("#bank-declare-cancel")?.addEventListener("click", () => closeSurface("#bankruptcy-modal", { force: true }));
  $("#bank-declare-confirm")?.addEventListener("click", event => bankruptPlayer(idx, creditorId, host.captureActionStatusNode(event.currentTarget)));
  return true;
}

function bindBankruptcyPaymentActions(idx: number, creditorId: string | null | undefined) {
  $("#bank-dismiss")?.addEventListener("click", dismissBankruptcyModal);
  bindBankruptcyNavigationAction("#bank-liquidate", () => {
    host.openHoldings();
    host.recordActivity("Holdings is open. Sell houses or mortgage deeds, then return here to settle the debt.");
  });
  bindBankruptcyNavigationAction("#bank-trade", () => host.openTradeForDebt());
  bindBankruptcyNavigationAction("#bank-financing", () => host.openFinancingForDebt());
  $("#bank-declare")?.addEventListener("click", event => {
    // Debt bankruptcy is irreversible: require an explicit second tap,
    // mirroring the voluntary-exit confirm. No accidental eliminations.
    if (armBankruptcyConfirmation(idx, creditorId)) return;
    bankruptPlayer(idx, creditorId, host.captureActionStatusNode(event.currentTarget));
  });
}

function openBankruptcyModal(idx: number, amount: TableAmount, creditorId: string | null | undefined, label: string) {
  const card = $("#bankruptcy-card");
  if (!card) return;
  card.dataset.bankruptcyMode = "payment";
  prepareBankruptcyCard(card);
  if (openPendingDebtDecision()) return;
  renderBankruptcyPayment(card, idx, amount, creditorId, label);
  openSurface("#bankruptcy-modal", "#bank-liquidate");
  bindBankruptcyPaymentActions(idx, creditorId);
}

export function dismissBankruptcyModal() {
  state.debtRescueDismissed = true;
  const actions = $("#bankruptcy-modal .bank-actions");
  if (actions) delete actions.dataset.armed;
  closeSurface("#bankruptcy-modal", { force: true });
}

function clearActiveDebtDecision(card: HTMLElement) {
  if (!activeDebtDecision) return;
  activeDebtDecision = null;
  renderClientSlot("debtDecision", card, null);
}

function voluntaryExitCopy(me: ModalPlayer, deedLabel: string) {
  return `You hold ${deedLabel} and $${me.cash.toLocaleString()}. Retiring hands everything back to the market unencumbered and ends your round. It cannot be undone. You can still raise funds instead by selling, mortgaging, trading, or taking a loan.`;
}

function openReactVoluntaryExit(card: HTMLElement, me: ModalPlayer, deedLabel: string) {
  const modal = "#bankruptcy-modal";
  const copy = voluntaryExitCopy(me, deedLabel);
  let armed = false;
  let sent = false;
  const onCancel = () => closeSurface(modal, { force: true });
  const onConfirm: VoluntaryExitModel["onConfirm"] = button => {
    if (sent) return;
    if (!armed) {
      armed = true;
      paint();
      focusSurface(modal, "#bank-retire-cancel");
      return;
    }
    sent = true;
    const status = host.captureActionStatusNode(button);
    onCancel();
    bankruptPlayer(0, null, status);
  };
  const paint = () => renderClientSlot("voluntaryExit", card, { copy, armed, onCancel, onConfirm } satisfies VoluntaryExitModel);
  paint();
  openSurface(modal, "#bank-retire-cancel");
}

function confirmLegacyVoluntaryExit(event: Event) {
  const statusNode = host.captureActionStatusNode(event.currentTarget);
  closeSurface("#bankruptcy-modal", { force: true });
  bankruptPlayer(0, null, statusNode);
}

function armLegacyVoluntaryExit() {
  const actions = $("#bankruptcy-modal .bank-actions");
  if (!actions || actions.dataset.armed) return false;
  actions.dataset.armed = "1";
  actions.innerHTML = `<button class="cta-red bank-btn" id="bank-retire-confirm"><span class="cta-text cta-text-sm">Confirm Retire</span></button>
    <button class="btn-dark bank-btn" id="bank-retire-cancel"><span class="t-label f12">Keep Playing</span></button>`;
  focusSurface("#bankruptcy-modal", "#bank-retire-cancel");
  $("#bank-retire-cancel")?.addEventListener("click", () => closeSurface("#bankruptcy-modal", { force: true }));
  $("#bank-retire-confirm")?.addEventListener("click", confirmLegacyVoluntaryExit);
  return true;
}

function renderLegacyVoluntaryExit(card: HTMLElement, me: ModalPlayer, deedLabel: string) {
  card.innerHTML = `
    <div class="bank-body">
      <div class="bank-head">
        <span class="bank-icon">!</span>
        <div>
          <div class="t-micro red">VOLUNTARY EXIT</div>
          <h3 class="t-section bank-title" id="bankruptcy-card-title">Leave the table?</h3>
        </div>
      </div>
      <p class="t-body ink-2 bank-copy">${voluntaryExitCopy(me, deedLabel)}</p>
      <div class="bank-actions">
        <button class="cta-red bank-btn" id="bank-retire-confirm"><span class="cta-text cta-text-sm">Retire / Hand Over Assets</span></button>
        <button class="btn-dark bank-btn" id="bank-retire-cancel"><span class="t-label f12">Keep Playing</span></button>
      </div>
    </div>`;
  openSurface("#bankruptcy-modal", "#bank-retire-cancel");
  $("#bank-retire-cancel")?.addEventListener("click", () => closeSurface("#bankruptcy-modal", { force: true }));
  $("#bank-retire-confirm")?.addEventListener("click", event => {
    // Retiring is irreversible: the first tap arms it, the second confirms, as with bankruptcy.
    if (armLegacyVoluntaryExit()) return;
    confirmLegacyVoluntaryExit(event);
  });
}

export function openVoluntaryExitModal() {
  const me = state.players[0];
  const card = $("#bankruptcy-card");
  if (!me || !card) return;
  clearActiveDebtDecision(card);
  card.dataset.bankruptcyMode = "retirement";
  const heldDeeds = TILES.filter((tile) => (state.owners || {})[tile.i] === me.id).length;
  const deedLabel = `${heldDeeds} deed${heldDeeds === 1 ? "" : "s"}`;
  if (hasClientRenderer("voluntaryExit")) {
    openReactVoluntaryExit(card, me, deedLabel);
    return;
  }
  renderLegacyVoluntaryExit(card, me, deedLabel);
}

function openCardReveal(tile: ModalTile, ev: CardPresentation, options: CardSurfaceOptions = {}) {
  const reveal = $("#card-reveal");
  if (!reveal) return;
  if (hasClientRenderer("cardReveal")) {
    renderClientSlot("cardReveal", reveal, { ...cardFaceView(tile, ev), dismiss: closeCardModalFromScrim });
    openSurface("#card-modal", "#card-reveal-ok", options);
    return;
  }
  reveal.innerHTML = cardFaceHTML(tile, ev, { buttonId: "card-reveal-ok" });
  openSurface("#card-modal", "#card-reveal-ok", options);
  const dismiss = () => {
    state.card = null;
    closeSurface("#card-modal");
  };
  // The whole card is the dismiss target; #card-reveal-ok stays a real button for keyboards and screen readers.
  $("#card-reveal-ok")?.addEventListener("click", dismiss);
  $("#card-reveal .card-reveal-card")?.addEventListener("click", dismiss);
}

function closeCardGallery() {
  const gallery = $("#card-gallery");
  if (!gallery) return;
  gallery.classList.add("is-hidden");
  gallery.setAttribute("aria-hidden", "true");
  syncSurfaceA11y();
}

function openCardGallery() {
  const gallery = $("#card-gallery");
  const grid = $("#card-gallery-grid");
  if (!gallery || !grid) return;
  const surprise = TILES.find((entry) => entry.kind === "chance");
  const treasure = TILES.find((entry) => entry.kind === "chest");
  if (!surprise || !treasure) return;
  const cards = [
    ...CHANCE_EVENTS.map((event) => ({ tile: surprise, event, kind: "chance" })),
    ...CHEST_EVENTS.map((event) => ({ tile: treasure, event, kind: "chest" })),
  ];
  if (hasClientRenderer("cardGallery")) {
    renderClientSlot("cardGallery", grid, cards.map(({ tile, event }, index) => cardFaceView(tile, event, { index, total: cards.length })));
  } else {
    grid.innerHTML = cards.map(({ tile, event }, index) => cardFaceHTML(tile, event, { index, total: cards.length })).join("");
  }
  gallery.classList.remove("is-hidden");
  gallery.setAttribute("aria-hidden", "false");
  syncSurfaceA11y();
  requestAnimationFrame(() => $("#card-gallery-close")?.focus({ preventScroll: true }));
}

const CARD_PREVIEW_KINDS: Readonly<Partial<Record<string, "chance" | "chest">>> = { surprise: "chance", treasure: "chest" };

function openCardPreviewFromUrl() {
  const preview = new URLSearchParams(window.location.search).get("preview");
  if (preview === "cards") {
    requestAnimationFrame(openCardGallery);
    return;
  }
  const kind = CARD_PREVIEW_KINDS[preview ?? ""];
  if (!kind) return;
  openCardPreviewCard(kind);
}

function openCardPreviewCard(kind: "chance" | "chest") {
  const tile = TILES.find((entry) => entry.kind === kind);
  if (!tile) return;
  const deck = kind === "chance" ? CHANCE_EVENTS : CHEST_EVENTS;
  const event = deck.find((entry) => entry.action === "moveTo") || deck[0];
  if (!event) return;
  const cash = Number(event.cash) || 0;
  requestAnimationFrame(() => openCardReveal(tile, { ...event, cash }, { allowHome: true }));
}

function isMyOwnDebt(debt?: DebtClaim | null): debt is DebtClaim {
  if (!debt) return false;
  return debt.playerId === state.players[0]?.serverId;
}

function onRetireClick() {
  const me = state.players[0];
  if (me?.spectating) {
    const confirmation = {
      title: "Leave this table?",
      message: "Leaving releases your spectator seat and returns you to the homescreen.",
      confirmLabel: "LEAVE TABLE",
      onConfirm: () => goHome(),
    };
    openConfirmModal(confirmation);
    return;
  }
  if (me?.bankrupt) {
    goHome();
    return;
  }
  const debt = state.pendingDebt;
  if (isMyOwnDebt(debt)) {
    openBankruptcyModal(0, Number(debt.amountRemaining) || 0, debt.creditorId, debt.reason || "This payment is due.");
    return;
  }
  openVoluntaryExitModal();
}

function closeCardModalFromScrim() {
  state.card = null;
  closeSurface("#card-modal");
}

export function bindGameModalSurfaces() {
  // trade offer inbox
  $("#offer-scrim")?.addEventListener("click", closeOfferWithoutResponse);

  $("#game-retire-btn")?.addEventListener("click", onRetireClick);

  $("#card-scrim")?.addEventListener("click", closeCardModalFromScrim);
  $("#card-gallery-close")?.addEventListener("click", closeCardGallery);
  $("#card-gallery .card-gallery-scrim")?.addEventListener("click", closeCardGallery);
}

export { openChoiceModal, openCardReveal, openOfferModal, openBankruptcyModal, showGameOver, closeChoiceModalAsPass, closeChoiceModalWithoutAction, closeOfferWithoutResponse, openCardGallery, closeCardGallery, openCardPreviewFromUrl };
