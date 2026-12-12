import { esc } from "./clientDom.js";
import { state } from "./clientState.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { collateralCreditSummary } from "./clientFinanceRules.js";
import { emitWithTimeout as emitWithTimeoutJS } from "./clientRequestController.js";

import type { BankLoanOfferModel } from "../client-v2/src/BankLoanOffer";
import type { EmitWithTimeout } from "./economyUiTypes.js";

const emitWithTimeout: EmitWithTimeout = emitWithTimeoutJS;

type CurrencyValue = number | string | null | undefined;
type RoundValue = number | string | null;
interface BankLoanOffer {
  available?: boolean;
  principal?: CurrencyValue;
  premium?: CurrencyValue;
  totalDue?: CurrencyValue;
  collateralName?: string | null;
  dueRound?: RoundValue;
  cureRound?: RoundValue;
  collateralCreditVersion?: number;
  collateralCreditQuotes?: readonly { name?: string; value?: CurrencyValue }[];
  collateralCreditApplied?: number;
  residualDebt?: number;
  severity?: string;
  reason?: string;
}

interface BankLoanResponse {
  success?: boolean;
  error?: string;
}

interface BankLoanHost {
  getOffer(): BankLoanOffer | null | undefined;
  openSurface(selector: string, focusSelector: string, options: { trigger?: HTMLElement | null }): void;
  closeSurface(selector: string): void;
  emitServer(event: "take-bank-loan", payload: { requestId: string }, callback: (response?: BankLoanResponse) => void): void;
  createRequestId(event: "take-bank-loan"): string;
  announceActionStatus(message: string, statusNode: HTMLElement | null): void;
  captureActionStatusNode(button: HTMLButtonElement): HTMLElement | null;
  refreshEconomySnapshot(): void;
}

let host: BankLoanHost = {
  getOffer: () => null,
  openSurface: () => {},
  closeSurface: () => {},
  emitServer: () => {},
  createRequestId: () => "",
  announceActionStatus: () => {},
  captureActionStatusNode: () => null,
  refreshEconomySnapshot: () => {},
};

function money(value: CurrencyValue) {
  return `$${Number(value || 0).toLocaleString()}`;
}

function defaultConsequence(offer: BankLoanOffer) {
  const credit = collateralCreditSummary(offer);
  if (credit) return `Final deadline: round ${String(offer.cureRound ?? "-")}. Default transfers pledged deeds. ${credit}`;
  const deadline = `Final deadline: round ${String(offer.cureRound ?? "-")}.`;
  return offer.collateralName && offer.collateralName !== "NONE"
    ? `${deadline} If the loan is still unpaid, the bank seizes ${offer.collateralName}.`
    : `${deadline} Remaining debt enters settlement.`;
}

export function bankLoanConfirmationView(offer?: BankLoanOffer | null): BankLoanOfferModel | null {
  if (!offer?.available) return null;
  const collateral = offer.collateralName && offer.collateralName !== "NONE" ? offer.collateralName : "None";
  const interestRate = Number(offer.principal) > 0
    ? `${(Number(offer.premium || 0) / Number(offer.principal) * 100).toFixed(0)}%`
    : "-";
  return {
    principal: money(offer.principal), total: money(offer.totalDue), premium: money(offer.premium), interestRate,
    collateral, due: String(offer.dueRound ?? "-"), consequence: defaultConsequence(offer),
  };
}

export function bankLoanConfirmationHTML(offer?: BankLoanOffer | null): string {
  const view = bankLoanConfirmationView(offer);
  if (!view) return "";
  return `<div class="bank-offer-content">
    <header class="bank-offer-head">
      <h2 class="t-section g100" id="bank-loan-title">Emergency bank loan</h2>
      <button class="btn-dark bank-offer-close" type="button" data-bank-loan-close aria-label="Close emergency bank loan">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="4" y1="4" x2="12" y2="12"/><line x1="12" y1="4" x2="4" y2="12"/></svg>
      </button>
    </header>
    <p class="t-body ink-2" id="bank-loan-description">You receive <strong class="g100">${view.principal}</strong> now.</p>
    <dl class="bank-offer-terms">
      <div><dt class="t-body ink-2">Repay</dt><dd class="t-label g100"><strong>${view.total}</strong><span class="bank-offer-interest t-body ink-2">${view.premium} interest · ${view.interestRate}</span></dd></div>
      <div><dt class="t-body ink-2">Due</dt><dd class="t-label g100">Round ${esc(view.due)}</dd></div>
      <div class="bank-offer-collateral"><dt class="t-body ink-2">Collateral</dt><dd class="t-label g100">${esc(view.collateral)}</dd></div>
    </dl>
    <p class="t-body ink-2 bank-offer-consequence">${esc(view.consequence)}</p>
    <p class="t-body bank-offer-status" data-bank-offer-status role="status" aria-live="off" aria-atomic="true"></p>
  </div>
  <div class="bank-offer-actions">
    <button class="btn-dark" type="button" data-bank-offer-cancel><span class="t-label f13">Cancel</span></button>
    <button class="cta-red" type="button" data-bank-offer-confirm><span class="cta-text cta-text-sm">Borrow ${view.principal}</span></button>
  </div>`;
}

export function configureBankLoanUi(hooks: Partial<BankLoanHost>) {
  host = { ...host, ...hooks };
}

function closeBankOffer() {
  host.closeSurface("#bank-loan-modal");
}

function restoreConfirmButton(button: HTMLButtonElement) {
  button.disabled = false;
  button.removeAttribute("aria-busy");
}

function showBankOfferFailure(button: HTMLButtonElement, statusNode: HTMLElement | null, message: string) {
  restoreConfirmButton(button);
  if (statusNode) statusNode.textContent = message;
  host.announceActionStatus(message, statusNode);
}

function handleBankOfferResponse(button: HTMLButtonElement, statusNode: HTMLElement | null, response?: BankLoanResponse) {
  if (response?.success === false) {
    const message = response.error || "The bank transaction could not be completed.";
    showBankOfferFailure(button, statusNode, message);
    return;
  }
  host.refreshEconomySnapshot();
  closeBankOffer();
}

function confirmBankOffer(button: HTMLButtonElement | null) {
  if (!button || button.disabled || state.settings.bankLoans !== true) return;
  const card = button.closest("#bank-loan-card");
  const statusNode = card?.querySelector<HTMLElement>("[data-bank-offer-status]") || host.captureActionStatusNode(button);
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  emitWithTimeout(host.emitServer, "take-bank-loan", { requestId: host.createRequestId("take-bank-loan") }, {
    onResponse: (response?: BankLoanResponse) => handleBankOfferResponse(button, statusNode, response),
    onTimeout: () => {
      showBankOfferFailure(button, statusNode, "Bank response timed out. Your wallet will refresh when the connection returns.");
      host.refreshEconomySnapshot();
    },
  });
}

export function openBankLoanOffer(trigger?: HTMLElement | null) {
  const offer = host.getOffer();
  if (!offer?.available || state.settings.bankLoans !== true) return false;
  const card = document.querySelector<HTMLElement>("#bank-loan-card");
  if (!card) return false;
  if (hasClientRenderer("bankLoanOffer")) {
    // Each legacy opening creates fresh controls, dropping stale rejection,
    // busy and focus state. Preserve that boundary without another listener.
    if (card.dataset.clientRenderer === "react") renderClientSlot("bankLoanOffer", card, null);
    renderClientSlot("bankLoanOffer", card, bankLoanConfirmationView(offer));
  } else {
    card.innerHTML = bankLoanConfirmationHTML(offer);
  }
  host.openSurface("#bank-loan-modal", "[data-bank-offer-cancel]", { trigger });
  return true;
}

export function bindBankLoanUi() {
  const card = document.querySelector<HTMLElement>("#bank-loan-card");
  if (!card) return;
  const surface = document.querySelector<HTMLElement>("#bank-loan-modal");
  if (!surface) return;
  if (card.dataset.bankLoanUiBound) return;
  card.dataset.bankLoanUiBound = "true";
  const onClick = (event: MouseEvent) => {
    const cancel = (event.target as Element).closest("[data-bank-offer-cancel]");
    if (cancel) {
      closeBankOffer();
      return;
    }
    const confirm = (event.target as Element).closest<HTMLButtonElement>("[data-bank-offer-confirm]");
    if (confirm) confirmBankOffer(confirm);
  };
  card.addEventListener("click", onClick);
  surface.addEventListener("click", event => {
    if ((event.target as Element).closest("[data-bank-loan-close]")) closeBankOffer();
  });
  surface.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    closeBankOffer();
  });
}
