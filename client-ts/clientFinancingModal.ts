// FINANCING: modal lifecycle, action submission and event wiring for the deal screens.
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { financeSurfaceModel } from "./clientFinancePresentation.js";
import { clampCollateralToRecipient, clampPropertyToRecipient, defaultRecipientId, financingActiveContracts, financingRecipientValid, financingSelectedContract, financingSendBlocked, financingSendPayload, financingState, otherPlayers, recipientPlayer } from "./clientFinancingState.js";

import { financingMyServerId, host } from "./clientDealHost.js";
import type { DealAck } from "./clientDealHost.js";
import { contractLabel, playerFinanceEnabled } from "./clientFinanceRules.js";
import { state as roomState } from "./clientState.js";
import { equityTransferFormValid, equityTransferPayload, equityTransferRequestId, setNodeDisabled } from "./clientFinancingTransfer.js";
import { canNegotiateContract, currentNegotiationContract, findNegotiationContract, financingNegotiationHTML, loadNegotiationDraft, negotiationActionFor, negotiationFieldChanged, negotiationPayload, negotiationValidationCopy } from "./clientFinancingNegotiation.js";
import { financingDealViewHTML, financingMissingContractHTML } from "./clientFinancingDeal.js";
import { bindCollateralPicker, financingBuilderHTML, onFinancingChange, onFinancingInput, refreshFinancingPreview, syncFinancingRanges } from "./clientFinancingPreview.js";
import { emitIntent } from "./clientRequestController.js";
import { bindDropdowns } from "./clientParlorDropdown.js";
import { spriteHTML } from "./clientSprites.js";
import { closeButtonHTML } from "./clientCloseButton.js";
import { TILES } from "./clientBoardData.js";
import { closeSurface, openSurface } from "./clientSurfaces.js";
import type { FinanceContract, FinanceNumber, FinanceSnapshot, PendingFinanceContract } from "./clientFinanceTypes.js";
import type { EmitIntent } from "./economyUiTypes.js";

const state = roomState as unknown as FinanceSnapshot;
const emitFinanceIntent = emitIntent as EmitIntent;
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);

// A new open owns its own dialog, even when it shows the same loan draft.
let financingSession = 0;
function openFinancingSurface(trigger: HTMLElement | null) {
  financingSession += 1;
  openSurface("#financing-modal", "#financing-close", { trigger });
}

function closestFinanceNode<T extends HTMLElement>(event: Event, selector: string) {
  return (event.target as Element | null)?.closest<T>(selector) || null;
}
export function onFinancingRecipientSet(value: string) {
  if (!financingRecipientValid(value)) return;
  financingState.previewDraft.recipientId = value;
  clampPropertyToRecipient();
  clampCollateralToRecipient();
  renderFinancingModal();
  $("#finance-recipient-trigger")?.focus({ preventScroll: true });
}
export function sendFinancingContract(control: EventTarget | null = document.activeElement) {
  const statusNode = host.captureActionStatusNode(control);
  const error = financingSendBlocked();
  if (error) {
    host.announceActionStatus(error, statusNode);
    return;
  }
  const recipient = recipientPlayer();
  if (!recipient) return;
  const submittingSession = financingSession;
  host.emitServer("propose-player-contract", financingSendPayload(recipient), (response) => {
    if (response?.success === false) {
      host.announceActionStatus(response.error || "The player contract could not be sent.", statusNode);
      return;
    }
    host.renderRightRail();
    if (submittingSession === financingSession && $("#financing-modal")?.classList.contains("is-hidden") === false) {
      closeFinancingModal();
    }
  });
}
export function onEquityTransferSubmit(event: Event) {
  if (!playerFinanceEnabled(state.settings)) return;
  const form = closestFinanceNode<HTMLFormElement>(event, "[data-equity-transfer-form]");
  if (!form) return;
  event.preventDefault();
  const shareInput = form.elements.namedItem("sharePct") as HTMLInputElement | null;
  const priceInput = form.elements.namedItem("price") as HTMLInputElement | null;
  const buyerInput = form.elements.namedItem("toPlayerId") as HTMLSelectElement | null;
  if (!shareInput || !priceInput || !buyerInput) return;
  const sharePct = Number(shareInput.value);
  const maxShare = Number(shareInput.max);
  const price = Number(priceInput.value);
  if (!equityTransferFormValid(form, sharePct, maxShare, price)) return;
  const payload = equityTransferPayload({
    fromPlayerId: financingMyServerId(),
    toPlayerId: buyerInput.value,
    contractId: form.dataset.contractId,
    sharePct,
    price,
    requestId: equityTransferRequestId(),
  });
  const submit = form.querySelector<HTMLButtonElement | HTMLInputElement>('[type="submit"]');
  setNodeDisabled(submit, true);
  const statusNode = host.captureActionStatusNode(submit || form);
  host.emitServer("propose-equity-share-transfer", payload, response => {
    if (response?.success === false) {
      setNodeDisabled(submit, false);
      host.announceActionStatus(response.error || "The equity transfer offer could not be sent.", statusNode);
      return;
    }
    host.recordActivity("Equity transfer offer sent. Cash and shares move only if it is accepted.");
    host.renderRightRail();
    renderFinancingModal();
  });
}
export function financingViewBodyHTML() {
  if (financingState.view === "negotiate") {
    const contract = currentNegotiationContract();
    return contract ? financingNegotiationHTML(contract) : financingMissingContractHTML();
  }
  if (financingState.view === "deal") return financingDealViewHTML();
  return financingBuilderHTML();
}
interface NegotiationSubmission {
  readonly contract: PendingFinanceContract;
  readonly session: number;
}

function finishAcceptedFinancingNegotiation({ contract, session }: NegotiationSubmission) {
  const editingThisContract = $("#financing-modal")?.classList.contains("is-hidden") === false
    && financingState.view === "negotiate"
    && financingState.negotiationContractId === contract.id;
  const ownsEditor = editingThisContract && session === financingSession;
  // A newer offer can reuse the same contract ID. Clear only the exact
  // notice we submitted, and leave it alone if a reopened editor needs it.
  if (state.playerContractOffer === contract && (ownsEditor || !editingThisContract)) {
    state.playerContractOffer = null;
  }
  host.renderRightRail();
  if (ownsEditor) closeFinancingModal();
}

export function sendFinancingNegotiation(control: EventTarget | null = document.activeElement) {
  const statusNode = host.captureActionStatusNode(control);
  const contract = currentNegotiationContract();
  if (!canNegotiateContract(contract) || contract.id !== financingState.negotiationContractId || negotiationActionFor(contract) !== financingState.negotiationAction) return;
  const payload = negotiationPayload(contract);
  if (!payload) {
    host.announceActionStatus(negotiationValidationCopy(contract), statusNode);
    return;
  }
  const event = financingState.negotiationAction === "adjust" ? "adjust-player-contract" : "counter-player-contract";
  const submission: NegotiationSubmission = { contract, session: financingSession };
  host.emitServer(event, payload, (response) => {
    if (response?.success === false) {
      host.announceActionStatus(response.error || "The contract counteroffer could not be sent.", statusNode);
      return;
    }
    finishAcceptedFinancingNegotiation(submission);
  });
}
export function repaymentAmountForContract(contract: FinanceContract | null, rawAmount: FinanceNumber | undefined) {
  const remaining = Math.max(0, Math.floor(Number(contract?.remaining) || 0));
  const requested = Math.floor(Number(rawAmount));
  if (remaining <= 0) return 0;
  if (!Number.isFinite(requested)) return 0;
  if (requested <= 0) return 0;
  return Math.min(requested, remaining);
}

export function repayInputValue(contractId: string) {
  return $<HTMLInputElement>("#financing-repay-" + contractId)?.value;
}

export function contractRemainingAmount(contract: FinanceContract) {
  return Math.max(0, Math.floor(Number(contract.remaining) || 0));
}

export function settledRepayment(response: DealAck | undefined, amount: number, remainingBefore: number) {
  const remainingAfter = Number(response?.contract?.remaining);
  if (!Number.isFinite(remainingAfter)) return amount;
  return Math.max(0, Math.min(amount, remainingBefore - remainingAfter));
}

export function sendFinancingRepay(contractId: string, control: EventTarget | null = document.activeElement) {
  const statusNode = host.captureActionStatusNode(control);
  const contract = financingActiveContracts().find((c) => c.id === contractId);
  if (!contract) return;
  const amount = repaymentAmountForContract(contract, repayInputValue(contractId));
  if (!amount) {
    host.announceActionStatus("Enter a positive repayment amount.", statusNode);
    return;
  }
  const remainingBefore = contractRemainingAmount(contract);
  // One request (one requestId) per repay intent: a double click before the
  // acknowledgement must not repay the same amount twice.
  const payload = { contractId, amount, requestId: host.createRequestId("contract-repay") };
  emitFinanceIntent(host.emitServer, `repay-player-contract:${contractId}`, "repay-player-contract", payload, {
    onResponse: (response) => {
      if (response?.success === false) {
        host.announceActionStatus(response.error || "The player loan could not be repaid.", statusNode);
        return;
      }
      const settled = settledRepayment(response, amount, remainingBefore);
      const status = `Repaid $${settled.toLocaleString()} on the player loan.`;
      financingState.repayStatus = { contractId, text: status };
      host.renderRightRail();
      // Update the visible balance for this debt, not a different unsent draft.
      if (financingState.view === "deal" && financingState.surfaceContractId === contractId
        && $("#financing-modal")?.classList.contains("is-hidden") === false) renderFinancingModal();
    },
    onTimeout: () => host.announceActionStatus("The repayment could not be confirmed. Check the loan before retrying.", statusNode),
  });
}

export function onFinancingRepayNode(event: Event) {
  const repay = closestFinanceNode<HTMLButtonElement>(event, "[data-financing-repay]");
  const contractId = repay?.dataset.financingRepay;
  if (!contractId) return false;
  sendFinancingRepay(contractId, repay);
  return true;
}

export function onFinancingPickNode(event: Event) {
  const pick = closestFinanceNode<HTMLButtonElement>(event, "[data-financing-pick]");
  if (!pick) return false;
  financingState.surfaceContractId = pick.dataset.financingPick ?? null;
  financingState.surfaceTileIndex = null;
  renderFinancingModal();
  return true;
}

export function onFinancingDeedNode(event: Event) {
  const deed = closestFinanceNode<HTMLButtonElement>(event, "[data-financing-deed]");
  if (!deed) return false;
  financingState.surfaceTileIndex = Number(deed.dataset.financingDeed);
  renderFinancingModal();
  return true;
}

export function financingViewRequested(value?: string) {
  if (value === "deal") return "deal";
  return "builder";
}

export function onFinancingViewNode(event: Event) {
  const button = closestFinanceNode<HTMLButtonElement>(event, "button[data-financing-view]");
  if (!button) return false;
  financingState.view = financingViewRequested(button.dataset.financingView);
  renderFinancingModal();
  return true;
}

export function onFinancingSurfaceClick(event: Event) {
  if (onFinancingRepayNode(event)) return;
  if (onFinancingPickNode(event)) return;
  if (onFinancingDeedNode(event)) return;
  if (onFinancingViewNode(event)) return;
}

export function onFinancingModeTab(event: Event) {
  const button = closestFinanceNode<HTMLButtonElement>(event, "[data-financing-mode]");
  const mode = button?.dataset.financingMode;
  if (mode === "loan" || mode === "equity") setFinancingMode(mode);
}

function setFinancingMode(mode: "loan" | "equity") {
  financingState.previewMode = mode;
  clampPropertyToRecipient();
  clampCollateralToRecipient();
  renderFinancingModal();
  $(`#financing-tab-${financingState.previewMode}`)?.focus({ preventScroll: true });
}

export function onFinancingModeKeydown(event: KeyboardEvent) {
  const button = closestFinanceNode<HTMLButtonElement>(event, "[data-financing-mode]");
  if (!button || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const mode = event.key === "Home" ? "loan" : event.key === "End" ? "equity" : button.dataset.financingMode === "loan" ? "equity" : "loan";
  setFinancingMode(mode);
}

export function onFinancingDropdownSelect(id: string, value: string) {
  if (id === "finance-recipient") {
    onFinancingRecipientSet(value);
    return;
  }
  if (id === "finance-property") financingState.previewDraft.propertyIndex = Number(value);
  refreshFinancingPreview(refreshReactFinance);
}

export function bindFinancingOfferSurface(card: HTMLElement) {
  bindCollateralPicker(card);
  $("#financing-mode-tabs")?.addEventListener("click", onFinancingModeTab);
  $("#financing-mode-tabs")?.addEventListener("keydown", onFinancingModeKeydown);
  if (!card.dataset.financingInputBound) {
    card.addEventListener("input", (event) => onFinancingInput(card, event, refreshReactFinance));
    card.addEventListener("change", (event) => onFinancingChange(card, event, refreshReactFinance));
    card.dataset.financingInputBound = "true";
  }
  bindDropdowns(card, onFinancingDropdownSelect);
}

export function wireFinancingChrome() {
  $("#financing-close")?.addEventListener("click", closeFinancingModal);
  $("#financing-send")?.addEventListener("click", event => sendFinancingContract(event.currentTarget));
  $("#financing-negotiate-send")?.addEventListener("click", event => sendFinancingNegotiation(event.currentTarget));
  const card = $("#financing-card");
  if (card) bindCollateralPicker(card);
  if (card && !card.dataset.negotiationInputBound) {
    card.addEventListener("input", event => negotiationFieldChanged(event, refreshReactFinance));
    card.addEventListener("change", event => negotiationFieldChanged(event, refreshReactFinance));
    card.dataset.negotiationInputBound = "true";
  }
}

export function financingIsBuilderView() {
  return financingState.view !== "deal";
}

let financeRevision = 0;
// Only a full view transition remounts controls, just like the original card.
// A live preview paint retains the edited field, caret, dropdown and focus.
export function refreshReactFinance() {
  const card = $("#financing-card");
  if (!card || !hasClientRenderer("financingPanel")) return false;
  return renderClientSlot("financingPanel", card, financeSurfaceModel(financeRevision));
}

export function renderFinancingModal() {
  const card = $("#financing-card");
  if (!card) return;
  const modeLabels = { loan: "LOAN", equity: "RENT SHARE", hybrid: "LEGACY CONVERTIBLE NOTE", "equity-transfer": "EQUITY TRANSFER" };
  const negotiating = financingState.view === "negotiate";
  const viewingContract = financingState.view === "deal";
  const activeContract = viewingContract ? financingSelectedContract() : null;
  card.dataset.financingView = financingState.view;
  card.dataset.financingMode = financingState.previewMode;
  const activeMode = activeContract ? contractLabel(activeContract).toUpperCase() : "CONTRACT";
  const headerKicker = negotiating ? "DEAL NEGOTIATION · COUNTER TERMS" : "PARLOR DEAL BUILDER · LIVE TERMS";
  const headerTitle = negotiating
    ? `Negotiate a ${modeLabels[financingState.previewMode] || "CONTRACT"} deal`
    : viewingContract ? `${activeMode} contract` : `Shape a ${modeLabels[financingState.previewMode] || "LOAN"} deal`;
  const headerDescription = negotiating
    ? "No cash moves until the original proposer accepts your revised terms."
    : "";
  const header = `<div class="financing-head${viewingContract ? " financing-head-contract" : ""}">${viewingContract ? `<h2 class="t-section g100" id="financing-card-title">${activeMode} contract</h2>` : `<div class="slip-head"><span class="slip-icon" aria-hidden="true">${spriteHTML("note", 5)}</span><div><div class="t-micro g400">${headerKicker}</div><h2 class="t-section g100" id="financing-card-title">${headerTitle}</h2></div></div>`}${negotiating ? '<span class="t-micro financing-badge">COUNTEROFFER</span>' : ""}${closeButtonHTML({ id: "financing-close", label: "Close financing dialog", className: "financing-close" })}</div>${headerDescription ? `<p class="t-body ink-2 financing-description" id="financing-card-description">${headerDescription}</p>` : ""}`;
  financeRevision += 1;
  if (!refreshReactFinance()) card.innerHTML = `<div class="slip-rail slip-rail-gold"></div><div class="financing-body${viewingContract ? " financing-body-contract" : ""}"${viewingContract ? ' tabindex="0" role="region" aria-label="Active contract terms and repayment"' : ""}>${header}${financingViewBodyHTML()}</div>`;
  syncFinancingRanges(card);
  wireFinancingChrome();
  if (!card.dataset.financingSurfaceBound) {
    card.addEventListener("click", onFinancingSurfaceClick);
    card.addEventListener("submit", onEquityTransferSubmit);
    card.dataset.financingSurfaceBound = "true";
  }
  if (financingIsBuilderView()) bindFinancingOfferSurface(card);
}

export function ensureFinancingRecipient() {
  if (financingRecipientValid(financingState.previewDraft.recipientId)) return;
  financingState.previewDraft.recipientId = defaultRecipientId();
}

export function ensureFinancingDraft(propertyIndex: FinanceNumber) {
  ensureFinancingRecipient();
  if (propertyIndex != null && TILES[Number(propertyIndex)]?.kind === "property") financingState.previewDraft.propertyIndex = Number(propertyIndex);
  clampPropertyToRecipient();
  clampCollateralToRecipient();
}

export function openFinancingContract(contractId: string, trigger: HTMLElement | null = null) {
  const contract = financingActiveContracts().find((c) => c.id === contractId);
  if (!contract) {
    host.announceActionStatus("That contract is no longer live.", host.captureActionStatusNode(trigger || document.activeElement));
    return;
  }
  financingState.surfaceContractId = contractId;
  financingState.surfaceTileIndex = null;
  financingState.view = "deal";
  renderFinancingModal();
  openFinancingSurface(trigger);
}

export function financingPreviewModeFor(mode: string) {
  if (mode === "equity") return "equity";
  // Convertible notes are not offered; existing ones still display.
  return "loan";
}

export function openFinancingModal(mode = "loan", propertyIndex: FinanceNumber = null, trigger: HTMLElement | null = null) {
  if (!playerFinanceEnabled(state.settings)) {
    host.announceActionStatus("Player Finance is disabled for this table.", host.captureActionStatusNode(trigger || document.activeElement));
    return;
  }
  if (!otherPlayers().length) {
    host.announceActionStatus("No other players at the table.", host.captureActionStatusNode(trigger || document.activeElement));
    return;
  }
  financingState.previewMode = financingPreviewModeFor(mode);
  financingState.view = "builder";
  ensureFinancingDraft(propertyIndex);
  renderFinancingModal();
  openFinancingSurface(trigger);
  if (financingIsBuilderView()) $("#finance-recipient-trigger")?.focus({ preventScroll: true });
}
export function closeFinancingModal() {
  financingState.negotiationContractId = null;
  financingState.negotiationAction = "counter";
  state.negotiationContractId = null;
  closeSurface("#financing-modal");
}
export function openFinancingNegotiation(contractId: string, trigger: HTMLElement | null = null) {
  const contract = findNegotiationContract(contractId);
  if (!canNegotiateContract(contract)) {
    host.announceActionStatus("Enable Player Finance and rebuild this offer with the current contract terms.", host.captureActionStatusNode(trigger || document.activeElement));
    return;
  }
  if (!contract || contract.id !== contractId) {
    host.announceActionStatus("That contract offer is no longer live.", host.captureActionStatusNode(trigger || document.activeElement));
    return;
  }
  financingState.negotiationContractId = contractId;
  state.negotiationContractId = contractId;
  financingState.negotiationAction = negotiationActionFor(contract);
  loadNegotiationDraft(contract);
  financingState.previewMode = contract.kind || "loan";
  financingState.view = "negotiate";
  renderFinancingModal();
  openFinancingSurface(trigger);
}
