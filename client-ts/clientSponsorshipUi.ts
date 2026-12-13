import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
// SPONSORED PURCHASE SURFACE: a small, escrow-aware contribution flow for
// an open bank purchase. It never moves a player out of the current lobby or
// game surface; the server owns every reservation and forced purchase.
import { $, esc } from "./clientDom.js";
import { formatMoney } from "./clientMoney.js";
import { spriteHTML } from "./clientSprites.js";
import { state as legacyState } from "./clientState.js";
import { playerFinanceEnabled, rentShareDisclosure } from "./clientFinanceRules.js";
import { TILES } from "./clientBoardData.js";
import { closeSurface, openSurface, setSurfaceReturnFocus } from "./clientSurfaces.js";

import type { SponsorshipModel } from "../client-v2/src/Sponsorship";
import type { ClientEmit } from "./economyUiTypes.js";

type TermValue = number | string | null;
type FlowId = { readonly requestId?: string | null };
interface FundingIdentity extends FlowId {
  readonly id?: string;
  readonly mode?: "gift" | "equity";
}

interface FundingContribution {
  readonly sponsorId: string;
  readonly sponsorName: string;
  readonly amount: TermValue;
}

interface Sponsorship extends FundingIdentity {
  readonly buyerId: string;
  readonly buyerName: string;
  readonly tileIndex: number | string;
  readonly tileName: string;
  readonly price?: TermValue;
  readonly totalContributed?: TermValue;
  readonly amountNeeded?: TermValue;
  readonly sharePct?: TermValue;
  readonly durationRounds?: TermValue;
  readonly contributions?: readonly FundingContribution[];
}

interface FundingSeat {
  readonly id?: string;
  readonly serverId?: string;
  readonly name?: string;
  readonly nickname?: string;
  readonly displayName?: string;
  readonly bankrupt?: boolean;
  readonly online?: boolean;
  readonly disconnected?: boolean;
  readonly spectating?: boolean;
  readonly cash?: TermValue;
}

interface SponsorshipState {
  readonly players: readonly FundingSeat[];
  readonly settings: { readonly playerFinance?: boolean };
  sponsorship: Sponsorship | null;
}

type FundingAction = "accept" | "decline" | "withdraw";
type FundingActionEvent = "accept-sponsored-purchase" | "decline-sponsored-purchase" | "withdraw-sponsored-purchase";
type SponsorshipEvent = FundingActionEvent | "contribute-sponsored-purchase" | "request-sponsored-purchase";
type FundingRequest = { tileIndex: number } | { tileIndex: number; mode: "equity"; requestId: string | null; sharePct: number; durationRounds: number };
type FundingPayment = { amount: number; requestId?: string | null; contributionId?: string };
type SponsorshipPayload = FlowId | FundingRequest | FundingPayment;
interface SponsorshipResponse { success?: boolean; error?: string }

interface SponsorshipHost {
  emitServer: ClientEmit<SponsorshipEvent, SponsorshipPayload, SponsorshipResponse>;
  say(message: string): void;
  recordActivity(kind?: string): void;
  captureActionStatusNode(trigger: Element | null): HTMLElement | null;
  announceActionStatus(message: string, node: HTMLElement | null): void;
  renderChat(): void;
  createRequestId: ((kind: "sponsored-purchase") => string) | null;
}

type FundingForm = HTMLFormElement & {
  readonly elements: HTMLFormControlsCollection & {
    readonly mode: RadioNodeList;
    readonly sharePct: HTMLInputElement;
    readonly durationRounds?: HTMLInputElement;
  };
};
type ContributionForm = HTMLFormElement & { readonly amount?: HTMLInputElement };

const state: SponsorshipState = legacyState;

let host: SponsorshipHost = { emitServer: noop, say: noop, recordActivity: noop, captureActionStatusNode: () => null, announceActionStatus: noop, renderChat: noop, createRequestId: null };
let requestPending = false;
let sponsorshipRequestDraft: { tileIndex: number; requestId: string | null } | null = null;
function noop() {}

export function createSponsorshipActionGate() {
  const pending = new Set<string>();
  return {
    begin(requestId: string) {
      if (pending.has(requestId)) return false;
      pending.add(requestId);
      return true;
    },
    complete(requestId: string) { pending.delete(requestId); },
    clear() { pending.clear(); },
  };
}
const sponsorshipActionGate = createSponsorshipActionGate();

export function configureSponsorshipUi(hooks: Partial<SponsorshipHost>) {
  host = { ...host, ...hooks };
}

function newRequestId() {
  return typeof host.createRequestId === "function"
    ? host.createRequestId("sponsored-purchase")
    : `sponsored-purchase-${globalThis.crypto?.randomUUID?.() || Date.now().toString(36)}`;
}

export function sponsorshipRequestPayload(tileIndex: TermValue, mode: string = "gift", sharePct: TermValue = 10, id: string | null = newRequestId(), durationRounds: TermValue = 3): FundingRequest {
  if (mode !== "equity") return { tileIndex: Number(tileIndex) };
  return { tileIndex: Number(tileIndex), mode: "equity", sharePct: Math.max(5, Math.min(100, Math.floor(Number(sharePct) || 10))), requestId: id, durationRounds: Math.max(1, Math.min(20, Math.floor(Number(durationRounds) || 3))) };
}

export function sponsorshipFlowPayload(sponsorship: FundingIdentity | null | undefined): FlowId {
  return sponsorship?.mode === "equity" && sponsorship.requestId ? { requestId: sponsorship.requestId } : {};
}

export function sponsorshipContributionPayload(amount: TermValue, sponsorship: FundingIdentity | null | undefined, contributionId: string | null = null): FundingPayment {
  return {
    amount: Math.floor(Number(amount) || 0),
    ...sponsorshipFlowPayload(sponsorship),
    ...(contributionId ? { contributionId } : {}),
  };
}

// One id per contribution attempt. A resend of the same attempt (same sponsorship, same amount,
// no confirmed reply yet) reuses it, so the server replays instead of reserving twice. A confirmed
// contribution clears it, so the next top-up gets a fresh id.
export function createContributionAttemptTracker(makeId: () => string) {
  let attempt: { scope: string; id: string } | null = null;
  return {
    idFor(sponsorship: FundingIdentity | null | undefined, amount: TermValue) {
      const scope = `${sponsorship?.id ?? sponsorship?.requestId ?? ""}:${amount}`;
      if (!attempt || attempt.scope !== scope) attempt = { scope, id: makeId() };
      return attempt.id;
    },
    settle() { attempt = null; },
  };
}
const contributionAttempts = createContributionAttemptTracker(() => newRequestId());

function localServerId() {
  return state.players[0]?.serverId || null;
}

function eligibleSponsor(player: FundingSeat | null, buyerId: string | null): player is FundingSeat {
  if (!player || player.bankrupt || player.online === false) return false;
  if (player.disconnected || player.spectating) return false;
  return String(player.serverId || player.id || "") !== buyerId;
}

export function sponsorshipAudienceNames(players: readonly (FundingSeat | null)[] = state.players, buyerId: string | null = localServerId()) {
  const recipientId = buyerId == null ? null : String(buyerId);
  const candidates: readonly (FundingSeat | null)[] = Array.isArray(players) ? players : [];
  return candidates
    .filter(player => eligibleSponsor(player, recipientId))
    .map(player => String(player.name || player.nickname || player.displayName || "").trim())
    .filter(Boolean);
}

export function sponsorshipFundingSummary(mode: string | undefined, sharePct: TermValue = 10, durationRounds: TermValue = 3) {
  if (mode !== "equity") return "GIFT FUNDING · NO OWNERSHIP OR RENT SHARE";
  const share = Math.max(5, Math.min(100, Math.floor(Number(sharePct) || 10)));
  return `RENT SHARE · ${share}% OF COLLECTED RENT · ${Math.max(1, Math.min(20, Math.floor(Number(durationRounds) || 3)))} ROUNDS`;
}

function sponsorshipFundingTypeHTML(sponsorship: Sponsorship) {
  const equity = sponsorship.mode === "equity";
  const detail = equity ? "ONE INVESTOR · BUYER COVERS ANY REMAINDER" : "CONTRIBUTIONS STAY IN ESCROW UNTIL SETTLEMENT";
  return `<div class="sponsorship-funding-type${equity ? " is-equity" : " is-gift"}"><span class="t-micro ink-3">FUNDING TYPE</span><strong class="t-label f12 g100">${esc(sponsorshipFundingSummary(sponsorship.mode, sponsorship.sharePct, sponsorship.durationRounds))}</strong><span class="t-micro ink-3">${detail}</span></div>`;
}

function localContribution(sponsorship: Sponsorship) {
  return sponsorship?.contributions?.find(entry => entry.sponsorId === localServerId()) || null;
}

function sponsorshipCopy(sponsorship: Sponsorship, isBuyer: boolean, mine: FundingContribution | null) {
  if (sponsorship.mode === "equity") {
    if (isBuyer) return `Accept to buy now. You pay the remaining $${Math.max(0, Number(sponsorship.price || 0) - Number(sponsorship.totalContributed || 0)).toLocaleString()}.`;
    if (mine) return `Your $${Number(mine.amount || 0).toLocaleString()} stays in escrow until acceptance or cancellation.`;
    return `Reserve cash to fund ${sponsorship.buyerName}'s purchase.`;
  }
  if (isBuyer) return `Sponsors have reserved $${Number(sponsorship.totalContributed || 0).toLocaleString()} of the $${Number(sponsorship.price || 0).toLocaleString()} purchase. Accepting immediately buys ${sponsorship.tileName}.`;
  if (mine) return `Your $${Number(mine.amount || 0).toLocaleString()} is reserved until the buyer accepts or cancels.`;
  return `${sponsorship.buyerName} needs $${Number(sponsorship.amountNeeded || 0).toLocaleString()} more to buy ${sponsorship.tileName}. Contributions are gifts tied to this purchase.`;
}

function contributionsHTML(sponsorship: Sponsorship) {
  const rows = (sponsorship.contributions || []).map(entry => `<div class="sponsorship-row"><span class="t-label f11 g100">${esc(entry.sponsorName)}</span><strong class="t-label f12 green">$${Number(entry.amount || 0).toLocaleString()}</strong></div>`).join("");
  return rows || `<p class="t-micro ink-3">NO CONTRIBUTIONS YET.</p>`;
}

function buyerCanAcceptEquity(sponsorship: Sponsorship, buyerContribution: number, localCash: number) {
  return sponsorship.mode === "equity" && buyerContribution <= localCash;
}

function buyerCanAcceptGift(sponsorship: Sponsorship) {
  return Number(sponsorship.totalContributed || 0) > 0 && Number(sponsorship.amountNeeded || 0) <= 0;
}

function buyerActionsHTML(sponsorship: Sponsorship) {
  const buyerContribution = Math.max(0, Number(sponsorship.price || 0) - Number(sponsorship.totalContributed || 0));
  const localCash = Number(state.players[0]?.cash || 0);
  const enabled = playerFinanceEnabled(state.settings) && (buyerCanAcceptEquity(sponsorship, buyerContribution, localCash) || buyerCanAcceptGift(sponsorship));
  // A disabled Accept says why, visibly and to assistive tech, so it does not read as available.
  const reason = enabled ? ""
    : !playerFinanceEnabled(state.settings) ? "Player finance is off for this table, so this request cannot be accepted."
      : "Accept opens once the sponsors cover the price.";
  const describedBy = reason ? ' aria-describedby="sponsorship-accept-reason"' : "";
  return `<div class="sponsorship-actions"><button class="btn-dark" type="button" data-sponsorship-action="decline"><span class="t-label f11">CANCEL REQUEST</span></button><button class="cta-red" type="button" data-sponsorship-action="accept" ${enabled ? "" : "disabled"}${describedBy}><span class="cta-text cta-text-sm">ACCEPT &amp; BUY</span></button></div>${reason ? `<p class="t-micro ink-3 sponsorship-accept-reason" id="sponsorship-accept-reason">${reason}</p>` : ""}`;
}

function contributorWithdrawalHTML(mine: FundingContribution) {
  return `<div class="sponsorship-actions"><button class="btn-dark" type="button" data-sponsorship-action="withdraw"><span class="t-label f11">WITHDRAW ${formatMoney(mine.amount)}</span></button></div>`;
}

function investorReservationLocked(sponsorship: Sponsorship) {
  return sponsorship.mode === "equity" && (sponsorship.contributions || []).length > 0;
}

function contributionFormHTML(sponsorship: Sponsorship) {
  const need = Math.max(1, Number(sponsorship.amountNeeded || 0));
  return `<form class="sponsorship-contribute" data-sponsorship-form><label class="t-label f11 g-muted" for="sponsorship-amount">${sponsorship.mode === "equity" ? "INVESTMENT AMOUNT" : "CONTRIBUTE"}</label><div class="sponsorship-contribute-row"><input class="field" id="sponsorship-amount" name="amount" type="number" min="1" max="${need}" step="1" value="${need}" inputmode="numeric"/><button class="cta-red" type="submit"><span class="cta-text cta-text-sm">${sponsorship.mode === "equity" ? "RESERVE INVESTMENT" : "RESERVE"}</span></button></div></form>`;
}

function actionsHTML(sponsorship: Sponsorship, isBuyer: boolean, mine: FundingContribution | null) {
  if (!playerFinanceEnabled(state.settings)) return '<p class="t-micro ink-3">Enable Player Finance in the lobby to request new funding.</p>' + (mine ? contributorWithdrawalHTML(mine) : (isBuyer ? buyerActionsHTML(sponsorship) : ""));
  if (isBuyer) return buyerActionsHTML(sponsorship);
  if (mine) return contributorWithdrawalHTML(mine);
  if (investorReservationLocked(sponsorship)) return `<p class="t-micro ink-3 sponsorship-investor-locked">ONE INVESTOR HAS RESERVED THIS RENT SHARE OFFER.</p>`;
  return contributionFormHTML(sponsorship);
}

let composerRevision = 0;

interface SponsorshipRenderContext {
  readonly isBuyer: boolean;
  readonly mine: FundingContribution | null;
  readonly tile: (typeof TILES)[number] | undefined;
  readonly reservedPct: number;
}

function sponsorshipRenderContext(sponsorship: Sponsorship): SponsorshipRenderContext {
  return {
    isBuyer: sponsorship.buyerId === localServerId(),
    mine: localContribution(sponsorship),
    tile: TILES[Number(sponsorship.tileIndex)] || TILES[0],
    reservedPct: Math.max(0, Math.min(100, Math.round((Number(sponsorship.totalContributed || 0) / Math.max(1, Number(sponsorship.price || 0))) * 100))),
  };
}

function sponsorshipPurchaseTotals(sponsorship: Sponsorship) {
  return { price: Number(sponsorship.price || 0), reserved: Number(sponsorship.totalContributed || 0) };
}

function sponsorshipModelId(sponsorship: Sponsorship, tile: SponsorshipRenderContext["tile"]) {
  return sponsorship.id || sponsorship.requestId || String(tile!.i);
}

function sponsorshipModelTitle(sponsorship: Sponsorship, tile: SponsorshipRenderContext["tile"]) {
  return tile?.name || sponsorship.tileName;
}

function sponsorshipModelContributors(sponsorship: Sponsorship) {
  return (sponsorship.contributions || []).map(entry => ({ name: entry.sponsorName, amount: Number(entry.amount || 0) }));
}

function sponsorshipAcceptanceReason(enabled: boolean, canAccept: boolean) {
  if (canAccept) return "";
  if (!enabled) return "Player finance is off for this table, so this request cannot be accepted.";
  return "Accept opens once the sponsors cover the price.";
}

function sponsorshipAcceptance(sponsorship: Sponsorship, price: number, reserved: number) {
  const enabled = playerFinanceEnabled(state.settings);
  const canAccept = enabled && (buyerCanAcceptEquity(sponsorship, Math.max(0, price - reserved), Number(state.players[0]?.cash || 0)) || buyerCanAcceptGift(sponsorship));
  return { enabled, acceptReason: sponsorshipAcceptanceReason(enabled, canAccept) };
}

function sponsorshipClientModel(sponsorship: Sponsorship, context: SponsorshipRenderContext): SponsorshipModel {
  const { price, reserved } = sponsorshipPurchaseTotals(sponsorship);
  const acceptance = sponsorshipAcceptance(sponsorship, price, reserved);
  return {
    kind: "funding", id: sponsorshipModelId(sponsorship, context.tile),
    title: sponsorshipModelTitle(sponsorship, context.tile), onClose: closeSponsorshipModal, price, reserved,
    needed: Number(sponsorship.amountNeeded || 0), percent: context.reservedPct, equity: sponsorship.mode === "equity",
    share: Number(sponsorship.sharePct || 0), copy: sponsorshipCopy(sponsorship, context.isBuyer, context.mine),
    disclosure: rentShareDisclosure(), summary: sponsorshipFundingSummary(sponsorship.mode, sponsorship.sharePct, sponsorship.durationRounds),
    contributors: sponsorshipModelContributors(sponsorship),
    financeEnabled: acceptance.enabled, buyer: context.isBuyer, mine: context.mine ? formatMoney(context.mine.amount) : null, locked: investorReservationLocked(sponsorship),
    acceptReason: acceptance.acceptReason,
  };
}

function sponsorshipFundingKicker(sponsorship: Sponsorship) {
  return sponsorship.mode === "equity" ? "RENT SHARE PURCHASE · ESCROWED" : "COMMUNITY FINANCE · ESCROWED";
}

function sponsorshipMeterHTML(sponsorship: Sponsorship) {
  const needed = Number(sponsorship.amountNeeded || 0);
  const neededTone = sponsorship.amountNeeded ? "red" : "green";
  return `<div class="sponsorship-meter"><div><span class="t-micro ink-3">PURCHASE PRICE</span><strong class="t-money g100">$${Number(sponsorship.price || 0).toLocaleString()}</strong></div><div><span class="t-micro ink-3">RESERVED</span><strong class="t-money green">$${Number(sponsorship.totalContributed || 0).toLocaleString()}</strong></div><div><span class="t-micro ink-3">STILL NEEDED</span><strong class="t-money ${neededTone}">$${needed.toLocaleString()}</strong></div></div>`;
}

function sponsorshipEquityTermsHTML(sponsorship: Sponsorship) {
  if (sponsorship.mode !== "equity") return "";
  const buyerContribution = Math.max(0, Number(sponsorship.price || 0) - Number(sponsorship.totalContributed || 0));
  return `<div class="sponsorship-equity-terms"><span class="t-micro ink-3">INVESTOR RENT SHARE</span><strong class="t-label f13 g100">${Number(sponsorship.sharePct || 0)}%</strong><span class="t-micro ink-3">BUYER CONTRIBUTION AT ACCEPTANCE</span><strong class="t-label f13 g100">$${buyerContribution.toLocaleString()}</strong></div>`;
}

function sponsorshipDisclosureHTML(sponsorship: Sponsorship) {
  return sponsorship.mode === "equity" ? `<p class="t-micro ink-3">${esc(rentShareDisclosure())}</p>` : "";
}

function sponsorshipReservationsHTML(sponsorship: Sponsorship) {
  const label = sponsorship.mode === "equity" ? "INVESTOR RESERVATION" : "RESERVATIONS";
  return `<div class="sponsorship-list"><span class="t-micro g400">${label}</span>${contributionsHTML(sponsorship)}</div>`;
}

function sponsorshipModalHTML(sponsorship: Sponsorship, context: SponsorshipRenderContext) {
  const title = esc(sponsorshipModelTitle(sponsorship, context.tile));
  const copy = esc(sponsorshipCopy(sponsorship, context.isBuyer, context.mine));
  return `<div class="slip-rail slip-rail-gold"></div><div class="sponsorship-body"><div class="sponsorship-head"><div class="slip-head"><span class="slip-icon" aria-hidden="true">${spriteHTML("chest", 5)}</span><div><span class="t-micro g400">${sponsorshipFundingKicker(sponsorship)}</span><h2 class="t-section g100" id="sponsorship-card-title">${title}</h2></div></div><button class="btn-dark" type="button" id="sponsorship-close"><span class="t-label f11">CLOSE</span></button></div><div class="sponsorship-bar" role="img" aria-label="${context.reservedPct}% of the price reserved" style="--fill:${context.reservedPct}%"><span></span></div>${sponsorshipMeterHTML(sponsorship)}${sponsorshipEquityTermsHTML(sponsorship)}<p class="t-body ink-2 sponsorship-copy">${copy}</p>${sponsorshipDisclosureHTML(sponsorship)}${sponsorshipReservationsHTML(sponsorship)}${actionsHTML(sponsorship, context.isBuyer, context.mine)}</div>`;
}

function renderSponsorshipWithClientRenderer(card: HTMLElement, sponsorship: Sponsorship, context: SponsorshipRenderContext) {
  renderClientSlot("sponsorship", card, sponsorshipClientModel(sponsorship, context));
}

function renderSponsorshipFallback(card: HTMLElement, sponsorship: Sponsorship, context: SponsorshipRenderContext) {
  card.innerHTML = sponsorshipModalHTML(sponsorship, context);
  card.querySelector(".sponsorship-head")?.insertAdjacentHTML("afterend", sponsorshipFundingTypeHTML(sponsorship));
  $("#sponsorship-close")?.addEventListener("click", closeSponsorshipModal);
}

function renderSponsorshipModal(sponsorship: Sponsorship) {
  const card = document.querySelector<HTMLElement>("#sponsorship-card");
  if (!card || !sponsorship) return;
  const context = sponsorshipRenderContext(sponsorship);
  if (hasClientRenderer("sponsorship")) {
    renderSponsorshipWithClientRenderer(card, sponsorship, context);
    return;
  }
  renderSponsorshipFallback(card, sponsorship, context);
}

function renderSponsorshipRequestComposer(tileIndex: TermValue) {
  const card = document.querySelector<HTMLElement>("#sponsorship-card");
  const tile: { i: number; name: string; price?: number } | undefined = TILES[Number(tileIndex)] || TILES[0];
  if (!card || !tile) return;
  sponsorshipRequestDraft = { tileIndex: Number(tileIndex), requestId: null };
  const model: SponsorshipModel = { kind:"request", revision: ++composerRevision, title:tile.name,
    price:Number(tile.price || 0), disclosure:rentShareDisclosure(), summary:sponsorshipFundingSummary, onClose:closeSponsorshipModal };
  if (renderClientSlot("sponsorship", card, model)) return;
  card.innerHTML = `<div class="slip-rail slip-rail-gold"></div><div class="sponsorship-body"><div class="sponsorship-head"><div class="slip-head"><span class="slip-icon" aria-hidden="true">${spriteHTML("chest", 5)}</span><div><span class="t-micro g400">PURCHASE FUNDING</span><h2 class="t-section g100" id="sponsorship-card-title">${esc(tile.name)}</h2></div></div><button class="btn-dark" type="button" id="sponsorship-close"><span class="t-label f11">CLOSE</span></button></div><p class="t-body ink-2">Price <strong>$${Number(tile.price || 0).toLocaleString()}</strong>. Ask the table to chip in.</p><form class="sponsorship-request-form" data-sponsorship-request-form><fieldset class="sponsorship-mode-options"><legend class="t-label f11 g-muted">FUNDING MODE</legend><label><input type="radio" name="mode" value="gift" checked><span><strong class="t-label f11 g100">GIFT</strong><small class="t-micro ink-3">No ownership or rent share.</small></span></label><label><input type="radio" name="mode" value="equity"><span><strong class="t-label f11 g100">RENT SHARE</strong><small class="t-micro ink-3">One investor reserves cash for a passive rent share.</small></span></label></fieldset><label class="financing-field sponsorship-share-field" data-equity-share-field hidden><span class="t-label f11 g-muted">Investor share of collected rent <output id="sponsorship-share-output">10%</output></span><input class="field" type="range" name="sharePct" min="5" max="100" step="5" value="10" disabled></label><label class="financing-field sponsorship-share-field" data-equity-duration-field hidden><span class="t-label f11 g-muted">Duration in rounds</span><input class="field" name="durationRounds" type="number" min="1" max="20" step="1" value="3" disabled></label><p class="t-micro ink-3" data-sponsorship-rent-terms hidden>${esc(rentShareDisclosure())}</p><p class="t-micro ink-3">Cash stays in escrow until you accept. You pay any remainder.</p><div class="sponsorship-actions"><button class="cta-red" type="submit"><span class="cta-text cta-text-sm">REQUEST FUNDING</span></button></div></form></div>`;
  card.querySelector('[name="durationRounds"]')?.addEventListener("input", event => updateSponsorshipModePreview((event.currentTarget as HTMLInputElement).closest<FundingForm>("form")));
  const requestForm = card.querySelector(".sponsorship-request-form");
  requestForm?.insertAdjacentHTML("afterbegin", `<div class="sponsorship-mode-preview" aria-live="polite"><span class="t-micro ink-3">FUNDING SUMMARY</span><strong class="t-label f12 g100" data-sponsorship-mode-summary>${esc(sponsorshipFundingSummary("gift"))}</strong></div>`);
  $("#sponsorship-close")?.addEventListener("click", closeSponsorshipModal);
  card.querySelectorAll('[name="mode"]').forEach(input => input.addEventListener("change", updateSponsorshipComposer));
  card.querySelector('[name="sharePct"]')?.addEventListener("input", event => {
    const output = card.querySelector("#sponsorship-share-output");
    if (output) output.textContent = `${(event.target as HTMLInputElement).value}%`;
    updateSponsorshipModePreview((event.currentTarget as HTMLInputElement).closest<FundingForm>("form"));
  });
}

function updateSponsorshipModeField(form: FundingForm | null, inputSelector: string, fieldSelector: string, equity: boolean) {
  const input = form?.querySelector<HTMLInputElement>(inputSelector);
  if (input) input.disabled = !equity;
  const field = form?.querySelector<HTMLElement>(fieldSelector);
  if (field) field.hidden = !equity;
}

function updateSponsorshipRentTerms(form: FundingForm | null, equity: boolean) {
  const terms = form?.querySelector<HTMLElement>("[data-sponsorship-rent-terms]");
  if (terms) terms.hidden = !equity;
}

function updateSponsorshipComposer(event: Event) {
  const form = (event.currentTarget as HTMLInputElement).closest<FundingForm>("form");
  const equity = form?.elements?.mode?.value === "equity";
  updateSponsorshipModeField(form, '[name="sharePct"]', "[data-equity-share-field]", equity);
  updateSponsorshipModeField(form, '[name="durationRounds"]', "[data-equity-duration-field]", equity);
  updateSponsorshipRentTerms(form, equity);
  updateSponsorshipModePreview(form);
}

function updateSponsorshipModePreview(form: FundingForm | null) {
  const preview = form?.querySelector("[data-sponsorship-mode-summary]");
  if (!form || !preview) return;
  preview.textContent = sponsorshipFundingSummary(form.elements.mode?.value, form.elements.sharePct?.value, form.elements.durationRounds?.value);
  const terms = form.querySelector("[data-sponsorship-rent-terms]");
  if (terms) terms.textContent = rentShareDisclosure();
}

function handleSponsorshipActionResponse(response: SponsorshipResponse | undefined, actionKey: string, button: HTMLButtonElement | null, statusNode: HTMLElement | null) {
  if (response?.success !== false) return;
  sponsorshipActionGate.complete(actionKey);
  if (button) button.disabled = false;
  host.announceActionStatus(response.error || "The sponsorship could not be updated.", statusNode);
}

function sendSponsorshipAction(action: string, button: HTMLButtonElement | null = null) {
  const events: Record<FundingAction, FundingActionEvent> = { accept: "accept-sponsored-purchase", decline: "decline-sponsored-purchase", withdraw: "withdraw-sponsored-purchase" };
  const eventName = events[action as FundingAction];
  if (!eventName || (action === "accept" && !playerFinanceEnabled(state.settings))) return;
  const payload = sponsorshipFlowPayload(state.sponsorship);
  const actionKey = payload.requestId || "gift-action";
  if (!sponsorshipActionGate.begin(actionKey)) return;
  const statusNode = host.captureActionStatusNode(button || document.activeElement);
  if (button) button.disabled = true;
  host.emitServer(eventName, payload, response => handleSponsorshipActionResponse(response, actionKey, button, statusNode));
}

function onSponsorshipClick(event: Event) {
  const button = (event.target as Element).closest<HTMLButtonElement>("[data-sponsorship-action]");
  const action = button?.dataset.sponsorshipAction;
  if (!action) return;
  sendSponsorshipAction(action, button);
}

function handleSponsorshipRequestResponse(response: SponsorshipResponse | undefined, submit: HTMLButtonElement | null, statusNode: HTMLElement | null) {
  if (response?.success === false) {
    requestPending = false;
    if (submit) submit.disabled = false;
    host.announceActionStatus(response.error || "Sponsorship is unavailable.", statusNode);
    return;
  }
  sponsorshipRequestDraft = null;
  closeSponsorshipModal();
}

function submitSponsorshipRequest(event: Event, requestForm: FundingForm) {
  event.preventDefault();
  if (requestPending || !playerFinanceEnabled(state.settings)) return;
  if (!sponsorshipRequestDraft) return;
  const mode = requestForm.elements.mode.value;
  const sharePct = Number(requestForm.elements.sharePct.value) || 10;
  if (mode === "equity" && !sponsorshipRequestDraft.requestId) sponsorshipRequestDraft.requestId = newRequestId();
  const payload = sponsorshipRequestPayload(sponsorshipRequestDraft.tileIndex, mode, sharePct, sponsorshipRequestDraft.requestId, requestForm.elements.durationRounds?.value);
  requestPending = true;
  const submit = requestForm.querySelector<HTMLButtonElement>('[type="submit"]');
  if (submit) submit.disabled = true;
  const statusNode = host.captureActionStatusNode(submit || requestForm);
  host.emitServer("request-sponsored-purchase", payload, response => handleSponsorshipRequestResponse(response, submit, statusNode));
}

function handleContributionResponse(response: SponsorshipResponse | undefined, actionKey: string, submit: HTMLButtonElement | null, statusNode: HTMLElement | null) {
  if (response?.success === true) contributionAttempts.settle();
  if (response?.success !== false) return;
  sponsorshipActionGate.complete(actionKey);
  if (submit) submit.disabled = false;
  host.announceActionStatus(response.error || "The contribution could not be reserved.", statusNode);
}

function submitSponsorshipContribution(event: Event, form: ContributionForm) {
  event.preventDefault();
  if (!playerFinanceEnabled(state.settings)) return;
  const amount = Math.floor(Number(form.amount?.value) || 0);
  const payload = sponsorshipContributionPayload(amount, state.sponsorship, contributionAttempts.idFor(state.sponsorship, amount));
  const actionKey = payload.requestId || "gift-action";
  if (!sponsorshipActionGate.begin(actionKey)) return;
  const submit = form.querySelector<HTMLButtonElement>('[type="submit"]');
  if (submit) submit.disabled = true;
  const statusNode = host.captureActionStatusNode(submit || form);
  host.emitServer("contribute-sponsored-purchase", payload, response => handleContributionResponse(response, actionKey, submit, statusNode));
}

function onSponsorshipSubmit(event: Event) {
  const requestForm = (event.target as Element).closest<FundingForm>("[data-sponsorship-request-form]");
  if (requestForm) return submitSponsorshipRequest(event, requestForm);
  const form = (event.target as Element).closest<ContributionForm>("[data-sponsorship-form]");
  if (!form) return;
  submitSponsorshipContribution(event, form);
}

export function requestSponsorship(tileIndex: TermValue, trigger: HTMLElement | null = null) {
  if (tileIndex == null || !playerFinanceEnabled(state.settings)) return;
  if (requestPending) return;
  renderSponsorshipRequestComposer(tileIndex);
  openSurface("#sponsorship-modal", "#sponsorship-close");
  if (trigger instanceof HTMLElement) setSurfaceReturnFocus(trigger);
}

export function openSponsorshipModal(sponsorship: Sponsorship | null = state.sponsorship, trigger: HTMLElement | null = null) {
  if (!sponsorship) return;
  renderSponsorshipModal(sponsorship);
  openSurface("#sponsorship-modal", "#sponsorship-close");
  if (trigger instanceof HTMLElement) setSurfaceReturnFocus(trigger);
}

export function closeSponsorshipModal() {
  closeSurface("#sponsorship-modal");
}

export function onSponsorshipUpdate(sponsorship: Sponsorship | null | undefined) {
  requestPending = false;
  sponsorshipActionGate.clear();
  state.sponsorship = sponsorship || null;
  if (!sponsorship) {
    closeSponsorshipModal();
    return;
  }
  const modal = $("#sponsorship-modal");
  if (modal?.classList.contains("is-hidden")) openSponsorshipModal(sponsorship);
  else renderSponsorshipModal(sponsorship);
}

export function bindSponsorshipUi() {
  $("#sponsorship-card")?.addEventListener("click", onSponsorshipClick);
  $("#sponsorship-card")?.addEventListener("submit", onSponsorshipSubmit);
  $("#sponsorship-scrim")?.addEventListener("click", closeSponsorshipModal);
}
