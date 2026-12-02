import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
// DEAL DETAIL SURFACE: one read-only view for pending trades and player
// contracts. Editing is delegated to the existing trade/finance editors;
// it owns only role-aware actions and focus-safe presentation.
import { $, esc } from "./clientDom.js";
import { closeButtonHTML } from "./clientCloseButton.js";
import { state as legacyState } from "./clientState.js";
import { playerFinanceEnabled, isRentShare, contractLabel, rentShareDisclosure, collateralCreditSummary } from "./clientFinanceRules.js";
import { emitIntent as emitIntentJS } from "./clientRequestController.js";
import { TILES } from "./clientBoardData.js";
import { closeSurface, openSurface } from "./clientSurfaces.js";

import type { ContractAction, PlayerContractOfferModel } from "../client-v2/src/PlayerContractOffer";
import type { ClientEmit, EmitIntent } from "./economyUiTypes.js";

type TermValue = number | string | null;
type DealKind = "trade" | "contract";
type DealEvent = "respond-trade" | "cancel-trade" | "respond-player-contract" | "cancel-player-contract";
type DealPayload = { tradeId: string; accept?: boolean } | { contractId: string; accept?: boolean; requestId?: string };

interface DealIdentity {
  readonly id: string;
  readonly fromPlayerId?: string | null;
  readonly toPlayerId?: string | null;
  readonly fromPlayerName?: string;
  readonly toPlayerName?: string;
  readonly counterDepth?: TermValue;
}

interface TradeDeal extends DealIdentity {
  readonly giveCash?: TermValue;
  readonly requestCash?: TermValue;
  readonly givePropertyIndexes?: readonly TermValue[];
  readonly requestPropertyIndexes?: readonly TermValue[];
}

interface ContractDeal extends DealIdentity {
  readonly kind?: "loan" | "equity" | "hybrid";
  readonly status?: string;
  readonly amount?: TermValue;
  readonly durationRounds?: TermValue;
  readonly premiumRate?: TermValue;
  readonly remaining?: TermValue;
  readonly totalDue?: TermValue;
  readonly collateralTileIndices?: readonly TermValue[];
  readonly collateralTileIndex?: TermValue;
  readonly collateralCreditVersion?: TermValue;
  readonly collateralCreditQuotes?: readonly { name?: string; value?: TermValue }[];
  readonly collateralCreditApplied?: number | null;
  readonly residualDebt?: number | null;
  readonly equityShare?: TermValue;
  readonly expiresRound?: TermValue;
  readonly conversionShare?: TermValue;
  readonly propertyIndex?: TermValue;
  readonly lastProposerId?: string;
  readonly rulesVersion?: TermValue;
  readonly rentShareVersion?: TermValue;
}

type FoundDeal = { kind: "trade"; deal: TradeDeal } | { kind: "contract"; deal: ContractDeal };
interface DealState {
  readonly players: readonly { readonly clientId?: string; readonly serverId?: string }[];
  readonly clientId: string;
  readonly settings: { readonly playerFinance?: boolean };
  readonly pendingTrade?: TradeDeal | null;
  readonly offers: readonly TradeDeal[];
  readonly playerContractOffer?: ContractDeal | null;
  readonly playerContracts?: { readonly pending?: ContractDeal | null };
}
interface DealResponse { success?: boolean; error?: string }
interface DealHost {
  emitServer: ClientEmit<DealEvent, DealPayload, DealResponse>;
  say(message: string): void;
  renderChat(): void;
  renderRightRail(): void;
  openTradeNegotiation(deal: TradeDeal, trigger: HTMLElement | null): void;
  openFinancingNegotiation(id: string, trigger: HTMLElement | null): void;
  openConfirmModal(options: { title: string; message: string; confirmLabel: string; onConfirm(): void }): void;
  captureActionStatusNode(button: HTMLButtonElement): HTMLElement | null;
  announceActionStatus(message: string, node: HTMLElement | null): void;
}

const state: DealState = legacyState;
const emitIntent: EmitIntent = emitIntentJS;

let host: DealHost = { emitServer: noop, say: noop, renderChat: noop, renderRightRail: noop, openTradeNegotiation: noop, openFinancingNegotiation: noop, openConfirmModal: noop, captureActionStatusNode: () => null, announceActionStatus: noop };
let activeDealKey: string | null = null;
let activeDealTrigger: HTMLElement | null = null;
function noop() {}

export function configureDealUi(hooks: Partial<DealHost>) {
  host = { ...host, ...hooks };
}

function localServerId() {
  const self = state.players.find((candidate) => candidate.clientId === state.clientId);
  return self?.serverId || null;
}

function deedNames(indexes: readonly TermValue[] = []) {
  return indexes.map(index => TILES[Number(index)]?.name || `DEED ${index}`).join(", ") || "NONE";
}

function dealActionButton(action: string, label: string, primary = false, disabledReason = "") {
  const disabled = disabledReason ? ` disabled aria-describedby="deal-unavailable-reason" title="${esc(disabledReason)}"` : "";
  return `<button class="${primary ? "cta-red" : "btn-dark"}" type="button" data-deal-action="${action}"${disabled}>${primary ? `<span class="cta-text cta-text-sm">${label}</span>` : `<span class="t-label f11">${label}</span>`}</button>`;
}

function tradeDetailHTML(trade: TradeDeal) {
  const self = localServerId();
  const participant = Boolean(self && (self === trade.fromPlayerId || self === trade.toPlayerId));
  const mine = trade.toPlayerId === self;
  const sender = trade.fromPlayerName || "PLAYER";
  const receiver = trade.toPlayerName || "PLAYER";
  const limitReason = Number(trade.counterDepth || 0) >= 2 ? "This offer has reached the negotiation limit." : "";
  const actions = !participant ? "" : mine
    ? `${dealActionButton("decline", "DECLINE")}${dealActionButton("negotiate", "NEGOTIATE", false, limitReason)}${dealActionButton("accept", "ACCEPT", true)}`
    : limitReason ? `${dealActionButton("adjust", "ADJUST", false, limitReason)}${dealActionButton("cancel", "CANCEL TRADE", true)}`
      : `${dealActionButton("cancel", "CANCEL TRADE")}${dealActionButton("adjust", "ADJUST", true)}`;
  return `<div class="deal-detail-body"><div class="deal-detail-head"><div class="deal-detail-title-wrap"><img class="deal-detail-mark" src="/assets/negotiation.svg" alt="" aria-hidden="true"/><div><span class="t-micro g400">TRADE · ${participant ? (mine ? "NEEDS YOU" : "AWAITING REVIEW") : "OFFER DETAILS"}</span><h2 class="t-section g100" id="deal-detail-title">${esc(sender)} ⇄ ${esc(receiver)}</h2></div></div>${closeButtonHTML({ id: "deal-detail-close", label: "Close deal details" })}</div><div class="deal-detail-grid"><div><span class="t-micro ink-3">SENDER GIVES</span><strong class="t-label f12 g100">$${Number(trade.giveCash || 0).toLocaleString()}</strong><span class="t-micro ink-3">${esc(deedNames(trade.givePropertyIndexes))}</span></div><div><span class="t-micro ink-3">RECEIVER GIVES</span><strong class="t-label f12 green">$${Number(trade.requestCash || 0).toLocaleString()}</strong><span class="t-micro ink-3">${esc(deedNames(trade.requestPropertyIndexes))}</span></div></div><p class="t-body ink-2 deal-detail-copy"><span id="deal-unavailable-reason">${esc(limitReason)}</span> Assets move only when accepted.</p><div class="deal-detail-actions">${actions}</div></div>`;
}

function contractTerms(contract: ContractDeal) {
  const terms = [`$${Number(contract.amount || 0).toLocaleString()} ADVANCE`];
  if (!isRentShare(contract)) terms.push(`${Number(contract.durationRounds || 0)} ROUNDS`);
  if (["loan", "hybrid"].includes(contract.kind || "loan")) terms.splice(1, 0, `${Number(contract.premiumRate || 0)}% TOTAL INTEREST`);
  const collateralIndices = Array.isArray(contract.collateralTileIndices) ? contract.collateralTileIndices : contract.collateralTileIndex == null ? [] : [contract.collateralTileIndex];
  const collateral = contract.kind === "loan" && collateralIndices.length ? `COLLATERAL · ${deedNames(collateralIndices)}` : null;
  const equity = contract.kind === "equity" ? `${Number(contract.equityShare || 0)}% ${isRentShare(contract) ? "RENT SHARE" : "LEGACY EQUITY"}` : null;
  const duration = isRentShare(contract) ? (contract.status === "pending" ? `${Number(contract.durationRounds || 3)} ROUNDS FROM ACCEPTANCE` : contract.expiresRound == null ? "FIXED TERM" : `EXPIRES AT START OF ROUND ${Number(contract.expiresRound)}`) : contract.kind === "equity" ? (contract.expiresRound == null ? "LEGACY PERMANENT" : "LEGACY TERM-LIMITED") : null;
  const hybrid = contract.kind === "hybrid" ? `${Number(contract.conversionShare || 0)}% CONVERSION` : null;
  const property = contract.kind === "hybrid" ? TILES[Number(contract.propertyIndex)]?.name || "PROPERTY" : null;
  return terms.concat([collateral, equity, duration, hybrid, property].filter((term): term is string => Boolean(term)));
}

function action(action: string, label: string, primary = false, reason = ""): ContractAction { return { action, label, primary, reason }; }
function dealActions(needsResponse: boolean) {
  return needsResponse
    ? [action("decline","DECLINE"),action("negotiate","NEGOTIATE"),action("accept","ACCEPT",true)]
    : [action("cancel","CANCEL OFFER"),action("adjust","ADJUST",true)];
}

function unavailableContractNotice(contract: ContractDeal) {
  if (!playerFinanceEnabled(state.settings)) return "Player Finance is off. Decline or cancel this offer.";
  if (contract.kind === "loan" && Number(contract.rulesVersion) !== 2 && Number(contract.counterDepth || 0) >= 2) return "This earlier-rules offer has reached the negotiation limit. Decline or cancel it.";
  return "This offer uses earlier rules or an unsupported type. Decline or cancel it, then create a new offer.";
}

export function playerContractOfferModel(contract: ContractDeal): Omit<PlayerContractOfferModel, "onAction" | "onClose"> {
  const contractDepth = Math.max(0, Math.floor(Number(contract.counterDepth) || 0));
  const proposerId = contract.lastProposerId || (contractDepth % 2 === 0 ? contract.fromPlayerId : contract.toPlayerId);
  const self = localServerId();
  const participant = Boolean(self && (self === contract.fromPlayerId || self === contract.toPlayerId));
  const needsResponse = proposerId !== self;
  const kind = contractLabel(contract).toUpperCase();
  const terms = contractTerms(contract);
  const supported = Number(contract.rulesVersion) === 2 && contract.kind !== "hybrid" && (contract.kind !== "equity" || isRentShare(contract));
  const enabled = playerFinanceEnabled(state.settings) && supported;
  const legacyLoan = playerFinanceEnabled(state.settings) && Number(contract.rulesVersion) !== 2 && contract.kind === "loan" && contractDepth < 2;
  const atLimit = contractDepth >= 2;
  const rulesNotice = !participant ? (!playerFinanceEnabled(state.settings) ? "Player Finance is off." : !supported ? "This offer uses earlier rules or an unsupported type." : atLimit ? "This offer has reached the negotiation limit." : "") : enabled && atLimit ? "This offer has reached the negotiation limit." : enabled ? "" : legacyLoan ? "This offer uses earlier rules. Update the terms before sending a new offer." : unavailableContractNotice(contract);
  const disabledCurrent = !playerFinanceEnabled(state.settings) && supported;
  const limited = needsResponse
    ? [action("decline","DECLINE"), action("negotiate","NEGOTIATE",false,rulesNotice), action("accept","ACCEPT",true)]
    : [action("adjust","ADJUST",false,rulesNotice), action("cancel","CANCEL OFFER",true)];
  const unavailable = disabledCurrent ? (needsResponse
    ? [action("accept","ACCEPT",false,rulesNotice),action("negotiate","NEGOTIATE",false,rulesNotice)]
    : [action("adjust","ADJUST",false,rulesNotice)])
    : legacyLoan ? [action(needsResponse?"negotiate":"adjust",needsResponse?"NEGOTIATE":"ADJUST",true)] : [];
  const dismiss = action(needsResponse ? "decline" : "cancel", needsResponse ? "DECLINE" : "CANCEL OFFER", !legacyLoan);
  const actions = !participant ? [] : enabled ? (atLimit ? limited : dealActions(needsResponse)) : legacyLoan ? [dismiss,...unavailable] : [...unavailable,dismiss];
  return { title:(contract.fromPlayerName || "PLAYER")+" → "+(contract.toPlayerName || "PLAYER"),
    status:kind+" · "+(participant?(needsResponse?"NEEDS YOU":"AWAITING REVIEW"):"OFFER DETAILS"),
    terms, notice:rulesNotice, disclosure:isRentShare(contract)?rentShareDisclosure():collateralCreditSummary(contract), actions };
}

export function contractDetailHTML(contract: ContractDeal) {
  const m = playerContractOfferModel(contract);
  const actions = m.actions.map(a => dealActionButton(a.action,a.label,a.primary,a.reason)).join("");
  return `<div class="deal-detail-body"><div class="deal-detail-head"><div class="deal-detail-title-wrap"><img class="deal-detail-mark" src="/assets/negotiation.svg" alt="" aria-hidden="true"/><div><span class="t-micro g400">${esc(m.status)}</span><h2 class="t-section g100" id="deal-detail-title">${esc(m.title)}</h2></div></div>${closeButtonHTML({ id:"deal-detail-close",label:"Close deal details" })}</div><div class="deal-detail-terms">${m.terms.map(term => `<span class="deal-term t-label f11 g100">${esc(term)}</span>`).join("")}</div><p class="t-body ink-2 deal-detail-copy"><span id="deal-unavailable-reason">${esc(m.notice)}</span> ${esc(m.disclosure)} No cash moves until acceptance.</p><div class="deal-detail-actions">${actions}</div></div>`;
}

function findDeal(): FoundDeal | null {
  if (!activeDealKey) return null;
  const [kind, id] = activeDealKey.split(":");
  if (kind === "trade") {
    const deal = state.pendingTrade?.id === id ? state.pendingTrade : state.offers.find(offer => offer.id === id);
    return deal ? { kind, deal } : null;
  }
  const pending = state.playerContracts?.pending;
  const deal = state.playerContractOffer?.id === id ? state.playerContractOffer : pending?.id === id ? pending : null;
  return deal ? { kind: "contract", deal } : null;
}

function renderDealDetails() {
  const card = document.querySelector<HTMLElement>("#deal-detail-card");
  const found = findDeal();
  if (!card || !found?.deal) return false;
  if (hasClientRenderer("playerContractOffer")) {
    if (found.kind === "contract") {
      const model: PlayerContractOfferModel = { ...playerContractOfferModel(found.deal), onClose:closeDealDetails,
        onAction: (action, button) => handleDealAction(action, "contract", found.deal, button) };
      renderClientSlot("playerContractOffer", card, model);
      return true;
    }
    renderClientSlot("playerContractOffer", card, null); // the legacy trade view reuses this card
  }
  card.innerHTML = found.kind === "trade" ? tradeDetailHTML(found.deal) : contractDetailHTML(found.deal);
  $("#deal-detail-close")?.addEventListener("click", closeDealDetails);
  card.querySelectorAll<HTMLButtonElement>("[data-deal-action]").forEach(button => button.addEventListener("click", () => handleDealAction(button.dataset.dealAction, found.kind, found.deal, button)));
  return true;
}

function openDealEditor(found: FoundDeal) {
  const trigger = activeDealTrigger;
  closeDealDetails();
  if (found.kind === "trade") host.openTradeNegotiation(found.deal, trigger);
  else host.openFinancingNegotiation(found.deal.id, trigger);
}

function dealEvent(kind: DealKind, action: string) {
  const events: Partial<Record<string, DealEvent>> = kind === "trade"
    ? { accept: "respond-trade", decline: "respond-trade", cancel: "cancel-trade" }
    : { accept: "respond-player-contract", decline: "respond-player-contract", cancel: "cancel-player-contract" };
  return events[action] || null;
}

function dealPayload(kind: DealKind, action: string, deal: DealIdentity): DealPayload {
  if (kind === "trade") return action === "cancel"
    ? { tradeId: deal.id }
    : { tradeId: deal.id, accept: action === "accept" };
  return action === "cancel"
    ? { contractId: deal.id }
    : { contractId: deal.id, accept: action === "accept", requestId: `${action}-${deal.id}` };
}

function sendDealAction(kind: DealKind, action: string, deal: DealIdentity, statusNode: HTMLElement | null) {
  const event = dealEvent(kind, action);
  if (!event) return;
  const payload = dealPayload(kind, action, deal);
  emitIntent(host.emitServer, `deal:${event}:${deal?.id ?? ""}`, event, payload, {
    onResponse: (response?: DealResponse) => {
      if (response?.success === false) {
        host.announceActionStatus(response.error || "The deal could not be updated.", statusNode);
        return;
      }
      closeDealDetails();
      host.renderRightRail();
    },
    onTimeout: () => host.announceActionStatus("The deal update could not be confirmed. Try again.", statusNode),
  });
}

function contractProposer(contract: ContractDeal) {
  const depth = Math.max(0, Math.floor(Number(contract.counterDepth) || 0));
  return contract.lastProposerId || (depth % 2 === 0 ? contract.fromPlayerId : contract.toPlayerId);
}

function handleDealAction(action: string | undefined, kind: DealKind, selectedDeal: DealIdentity, control: HTMLButtonElement) {
  const current = findDeal();
  if (!action || !current?.deal || current.kind !== kind || current.deal.id !== selectedDeal.id) return;
  const { deal } = current;
  const self = localServerId();
  const proposer = current.kind === "trade" ? current.deal.fromPlayerId : contractProposer(current.deal);
  const participant = self && (self === deal.fromPlayerId || self === deal.toPlayerId);
  const allowed = participant && (proposer === self ? ["adjust", "cancel"] : ["accept", "negotiate", "decline"]).includes(action);
  if (!allowed) return;
  const statusNode = host.captureActionStatusNode(control);
  const contract = current.kind === "contract" ? current.deal : null;
  const legacyLoanNegotiation = contract && ["negotiate", "adjust"].includes(action) && contract.kind === "loan" && Number(contract.rulesVersion) !== 2 && Number(contract.counterDepth || 0) < 2;
  const negotiationLimited = ["negotiate", "adjust"].includes(action) && Number(deal.counterDepth || 0) >= 2;
  if (kind === "trade" && negotiationLimited) {
    host.announceActionStatus("This offer has reached the negotiation limit.", statusNode);
    return;
  }
  if (contract && ["accept", "negotiate", "adjust"].includes(action) && (!playerFinanceEnabled(state.settings) || (Number(contract.rulesVersion) !== 2 && !legacyLoanNegotiation) || contract.kind === "hybrid" || (contract.kind === "equity" && !isRentShare(contract)) || negotiationLimited)) {
    host.announceActionStatus(negotiationLimited && playerFinanceEnabled(state.settings) ? "This offer has reached the negotiation limit." : unavailableContractNotice(contract), statusNode);
    return;
  }
  if (["negotiate", "adjust"].includes(action)) return openDealEditor(current);
  if (!dealEvent(kind, action)) return;
  if (["decline", "cancel"].includes(action)) {
    host.openConfirmModal({
      title: action === "cancel" ? "Cancel this deal?" : "Decline this deal?",
      message: action === "cancel"
        ? "The other player will see that this offer was canceled."
        : "Declining closes the current offer and cannot be undone.",
      confirmLabel: action === "cancel" ? "CANCEL DEAL" : "DECLINE DEAL",
      onConfirm: () => {
        const currentDeal = findDeal();
        const currentSelf = localServerId();
        if (!currentDeal?.deal || currentDeal.kind !== kind || currentDeal.deal.id !== deal.id || !currentSelf) return;
        const latest = currentDeal.deal;
        const latestProposer = currentDeal.kind === "trade" ? latest.fromPlayerId : contractProposer(currentDeal.deal);
        if (![latest.fromPlayerId, latest.toPlayerId].includes(currentSelf) || (action === "cancel") !== (latestProposer === currentSelf)) return;
        sendDealAction(kind, action, latest, statusNode);
      },
    });
    return;
  }
  sendDealAction(kind, action, deal, statusNode);
}

export function openDealDetails(kind: DealKind, id: string, trigger: HTMLElement | null = null) {
  activeDealKey = `${kind}:${id}`;
  activeDealTrigger = trigger;
  if (!renderDealDetails()) {
    activeDealTrigger = null;
    return;
  }
  openSurface("#deal-detail-modal", "#deal-detail-close", { trigger });
}

export function closeDealDetails() {
  activeDealKey = null;
  activeDealTrigger = null;
  closeSurface("#deal-detail-modal");
}

export function renderDealDetailsIfOpen() {
  const modal = $("#deal-detail-modal");
  if (!modal || modal.classList.contains("is-hidden")) return;
  if (!renderDealDetails()) closeDealDetails();
}

export function bindDealUi() {
  $("#deal-detail-scrim")?.addEventListener("click", closeDealDetails);
}
