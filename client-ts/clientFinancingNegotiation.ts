// FINANCING: counter-offer negotiation draft, preview and submission.
import { state as roomState } from "./clientState.js";
import { TILES } from "./clientBoardData.js";
import { boundedInteger, financingActiveContracts, financingCollateralDeedEligible, financingLoanTermError, financingPropertyTile, financingState, financingTileShares, isFinanceDeed } from "./clientFinancingState.js";
import { $, esc } from "./clientDom.js";
import { collateralPickerHTML, financingCollateralCreditCopy, updateCollateralPickerLabel } from "./clientFinancingPreview.js";
import { contractLabel, playerFinanceEnabled, playerLoanInterest, rentShareDisclosure } from "./clientFinanceRules.js";
import { financingMyServerId, host } from "./clientDealHost.js";
import { equityTransferControlValues, equityTransferControlsHTML } from "./clientFinancingTransfer.js";
import type { ContractCollateral, FinanceDeed, FinanceKind, FinanceNumber, FinanceSession, FinanceSnapshot, PendingFinanceContract } from "./clientFinanceTypes.js";
import type { Option, Pair, Slip } from "../client-v2/src/FinanceControls";

const state = roomState as unknown as FinanceSnapshot;
type NegotiationInputValue = string | boolean;
type NegotiationPainter = () => boolean | void;
const NEGOTIATION_AMOUNT_LIMIT = 100_000;
const INVALID_LOAN_TERMS = "Enter valid loan terms to preview and send the counteroffer.";
type NumericField = "amount" | "durationRounds" | "premiumRate" | "equityShare" | "transferSharePct" | "transferPrice";

interface NegotiationPayload {
  contractId: string;
  kind: FinanceKind;
  amount?: number;
  premiumRate?: number;
  durationRounds?: number;
  requestId?: string;
  collateralTileIndices?: number[];
  propertyIndex?: FinanceSession["negotiationDraft"]["propertyIndex"];
  equityShare?: number;
  equityControl?: "passive";
  permanent?: false;
  sharePct?: number;
  price?: number;
}

interface CounterPreview {
  readonly title: string;
  readonly focal: Pair;
  readonly rows: readonly Pair[];
  readonly risk?: string;
}
export function negotiationOwnedPropertyOptions(contract?: Pick<PendingFinanceContract, "toPlayerId"> | null) {
  const borrowerId = contract?.toPlayerId;
  if (!borrowerId) return [];
  const borrower = state.players.find((player) => player.serverId === borrowerId || player.id === borrowerId);
  if (!borrower) return [];
  return TILES.filter((tile): tile is typeof tile & FinanceDeed => isFinanceDeed(tile) && state.owners[tile.i] === borrower.id && !state.mortgaged[tile.i] && !financingTileShares(tile.i).length);
}

export function negotiationSelectHTML(id: string, label: string, value: FinanceNumber | undefined, options: readonly Option[]) {
  return `<label class="financing-field"><span class="t-label f11 g-muted">${esc(label)}</span><select class="field" id="${esc(id)}" data-negotiation-field="${esc(id)}">${options.map((option) => `<option value="${esc(option.value)}"${String(option.value) === String(value) ? " selected" : ""}>${esc(option.label)}</option>`).join("")}</select></label>`;
}

export function negotiationPropertySelectHTML(id: string, label: string, value: FinanceNumber, options: readonly FinanceDeed[]) {
  if (!options.length) return `<div class="financing-field"><span class="t-label f11 g-muted">${esc(label)}</span><span class="t-micro red">NO ELIGIBLE DEEDS</span></div>`;
  return negotiationSelectHTML(id, label, value ?? options[0]?.i, options.map((tile) => ({ value: tile.i, label: `${tile.name} · $${tile.price}` })));
}

export function negotiationCollateralAccordionHTML(contract: PendingFinanceContract) {
  const deeds = negotiationOwnedPropertyOptions(contract).filter(financingCollateralDeedEligible);
  const selected = new Set(financingState.negotiationDraft.collateralTileIndices || []);
  return collateralPickerHTML({
    id: "negotiation-collateral",
    deeds,
    selected,
    checkboxAttribute: 'data-negotiation-field="negotiation-collateral"'
  });
}

export function equityTransferShareLimit(contract: Pick<PendingFinanceContract, "propertyIndex" | "sourceContractId" | "fromPlayerId">) {
  // Public tile shares omit contract IDs, and a buyer may not see the source contract's terms.
  const source = financingActiveContracts().find(entry => entry.id === contract.sourceContractId
    && entry.fromPlayerId === contract.fromPlayerId && entry.propertyIndex === contract.propertyIndex);
  return boundedInteger(source?.equityShare || source?.conversionShare || 100, 100, 5, 100);
}

export function negotiationFieldsHTML(contract: PendingFinanceContract) {
  const kind = contract.kind;
  if (kind === "equity-transfer") {
    const controls = equityTransferControlsHTML(equityTransferShareLimit(contract), {
      sharePct: financingState.negotiationDraft.transferSharePct,
      price: financingState.negotiationDraft.transferPrice,
      fieldPrefix: "negotiation-transfer",
    });
    return `<div class="financing-field-grid">${controls}</div>`;
  }
  const deeds = negotiationOwnedPropertyOptions(contract);
  const common = `<div class="financing-field-grid"><label class="financing-field"><span class="t-label f11 g-muted">Cash advanced / contributed</span><input class="field" id="negotiation-amount" data-negotiation-field="negotiation-amount" type="number" min="1" step="1" value="${esc(financingState.negotiationDraft.amount)}" /></label><label class="financing-field"><span class="t-label f11 g-muted">Duration in rounds</span><input class="field" id="negotiation-duration" data-negotiation-field="negotiation-duration" type="number" min="1" max="20" step="1" value="${esc(financingState.negotiationDraft.durationRounds)}" /></label></div>`;
  if (kind === "equity") {
    return `${common}<label class="financing-field"><span class="t-label f11 g-muted">Share of collected rent %</span><input class="field" id="negotiation-equity-share" data-negotiation-field="negotiation-equity-share" type="number" min="5" max="100" step="5" value="${financingState.negotiationDraft.equityShare}" /></label>${negotiationPropertySelectHTML("negotiation-property", "Recipient deed", financingState.negotiationDraft.propertyIndex, deeds)}<p class="t-micro ink-3">${esc(rentShareDisclosure())}</p>`;
  }

  return `${common}<label class="financing-field"><span class="t-label f11 g-muted">Total interest %</span><input class="field" id="negotiation-premium" data-negotiation-field="negotiation-premium" type="number" min="0" max="100" step="1" value="${esc(financingState.negotiationDraft.premiumRate)}" /></label>${negotiationCollateralAccordionHTML(contract)}`;
}

export function negotiationCollateralTiles(contract: PendingFinanceContract) {
  if (contract.kind !== "loan") return [];
  const eligible = new Set(negotiationOwnedPropertyOptions(contract).filter(financingCollateralDeedEligible).map(tile => tile.i));
  return (financingState.negotiationDraft.collateralTileIndices || []).filter(index => eligible.has(Number(index))).map(financingPropertyTile).filter(tile => tile !== null);
}

export function negotiationLoanTerms() {
  const { amount, premiumRate, durationRounds } = financingState.negotiationDraft;
  if (financingLoanTermError(amount, 1, NEGOTIATION_AMOUNT_LIMIT)
    || financingLoanTermError(premiumRate, 0, 100)
    || financingLoanTermError(durationRounds, 1, 20)) return null;
  return { amount: Number(amount), premiumRate: Number(premiumRate), durationRounds: Number(durationRounds) };
}

function negotiationTermsInvalid(contract: PendingFinanceContract) {
  return contract.kind === "loan" && !negotiationLoanTerms();
}

export function negotiationSlip(contract: PendingFinanceContract): CounterPreview | null {
  const d = financingState.negotiationDraft;
  const rounds = `${d.durationRounds} ROUNDS`;
  if (contract.kind === "equity-transfer") {
    const values = equityTransferControlValues(equityTransferShareLimit(contract), d.transferSharePct, d.transferPrice);
    const property = TILES[Number(contract.propertyIndex)]?.name || "UNKNOWN PROPERTY";
    const expiry = contract.expiresRound == null
      ? "PERMANENT"
      : `ENDS AT START OF ROUND ${Number(contract.expiresRound)}`;
    return {
      title: "EQUITY TRANSFER COUNTER",
      focal: ["TRANSFER PRICE", `$${values.price.toLocaleString()}`],
      rows: [["SHARE", `${values.sharePct}%`], ["PROPERTY", property], ["EXPIRY", expiry]],
    };
  }
  if (contract.kind === "equity") {
    return {
      title: "RENT SHARE COUNTER",
      focal: ["SHARE", `${d.equityShare}%`],
      rows: [["CONTRIBUTION", `$${Math.max(1, Math.floor(Number(d.amount) || 0))}`], ["DURATION", rounds]],
    };
  }

  const terms = negotiationLoanTerms();
  if (!terms) return null;
  const { amount, premiumRate: premium } = terms;
  const total = amount + playerLoanInterest(amount, premium);
  const collateral = negotiationCollateralTiles(contract);
  return {
    title: collateral.length ? "SECURED LOAN COUNTER" : "UNSECURED LOAN COUNTER",
    focal: ["TOTAL DUE", `$${total}`],
    rows: [["ADVANCE", `$${amount}`], ["INTEREST", `$${total - amount} · ${premium}%`], ["TERM", rounds]],
    risk: collateral.length ? `Default transfers pledged deeds. ${financingCollateralCreditCopy(collateral, total)}` : "No deed is pledged.",
  };
}

/** The counteroffer preview both renderers print. */
export function negotiationPreviewSlip(contract: PendingFinanceContract): Slip {
  const slip = negotiationSlip(contract);
  if (!slip) return { copy: negotiationValidationCopy(contract) };
  return {
    kicker: `COUNTER PREVIEW · TO ${(financingState.negotiationAction === "adjust" ? contract.toPlayerName : contract.fromPlayerName) || "PLAYER"}`,
    title: slip.title,
    focal: slip.focal,
    metrics: slip.rows,
    copy: `${slip.risk ? `${slip.risk} ` : ""}No cash moves until they accept.`,
    note: "Negotiation is capped at two counters.",
  };
}

export function negotiationPreviewHTML(contract: PendingFinanceContract) {
  const { kicker, title, focal, metrics, copy, note } = negotiationPreviewSlip(contract);
  if (!focal || !metrics) return `<p class="t-body ink-2 financing-preview-copy">${esc(copy)}</p>`;
  const rows = metrics.map(([label, value]) => `<div><span class="t-micro ink-3">${label}</span><strong class="t-label f13 g100">${esc(value)}</strong></div>`).join("");
  return `<div class="financing-preview-head"><span class="t-micro g400">${esc(kicker)}</span><span class="t-label f12 g100">${title}</span></div><div class="financing-focal"><span class="t-micro ink-3">${focal[0]}</span><strong class="slip-amount g050">${esc(focal[1])}</strong></div><div class="financing-metrics">${rows}</div><p class="t-body ink-2 financing-preview-copy">${esc(copy)}</p><p class="t-micro ink-3 financing-preview-note">${note}</p>`;
}

export function negotiationValidationCopy(contract: PendingFinanceContract) {
  return negotiationTermsInvalid(contract) ? INVALID_LOAN_TERMS : "";
}

export function financingNegotiationHTML(contract: PendingFinanceContract) {
  const adjusting = financingState.negotiationAction === "adjust";
  const label = contract.kind === "equity-transfer" ? "Equity transfer" : contractLabel(contract);
  return `<section class="financing-surface-body financing-builder" aria-labelledby="financing-negotiate-heading"><h3 class="sr-only" id="financing-negotiate-heading">${adjusting ? "Adjust" : "Counter"} the ${esc(label)} deal</h3><div class="financing-form" tabindex="0" role="region" aria-label="Financing terms">${negotiationFieldsHTML(contract)}</div><section class="financing-preview" id="negotiation-preview" tabindex="0" aria-label="Counteroffer preview" aria-live="polite">${negotiationPreviewHTML(contract)}</section><div class="financing-actions is-solo"><button class="cta-red" id="financing-negotiate-send" type="button"${negotiationTermsInvalid(contract) ? " disabled" : ""}><span class="cta-text cta-text-sm">${adjusting ? "SEND ADJUSTMENT" : "SEND COUNTER"}</span></button></div></section>`;
}

export function currentNegotiationContract() {
  const id = financingState.negotiationContractId;
  if (!id) return null;
  if (state.playerContractOffer?.id === id) return state.playerContractOffer;
  if (state.playerContracts?.pending?.id === id) return state.playerContracts.pending;
  return null;
}
type NegotiationFieldSetter = (event: Event, value: NegotiationInputValue) => void;

type NumericNegotiationEdit = {
  readonly fallback: number;
  readonly min: number;
  readonly max: number;
} & (
  | { readonly key: "amount" | "durationRounds" | "premiumRate"; readonly preserveLoanInput: true }
  | { readonly key: NumericField; readonly preserveLoanInput?: false }
);

function numericNegotiationEdit({ key, fallback, min, max, preserveLoanInput }: NumericNegotiationEdit): NegotiationFieldSetter {
  return (_event, value) => {
    const draft = financingState.negotiationDraft;
    // Keep unfinished loan input verbatim so the preview cannot invent terms.
    if (preserveLoanInput && draft.kind === "loan") draft[key] = String(value);
    else draft[key] = boundedInteger(value, fallback, min, max);
  };
}

function editNegotiationTransferShare(_event: Event, value: NegotiationInputValue) {
  const contract = currentNegotiationContract();
  const available = contract?.kind === "equity-transfer" ? equityTransferShareLimit(contract) : 100;
  financingState.negotiationDraft.transferSharePct = boundedInteger(value, 5, 5, Math.max(5, available));
}

const negotiationFieldSetters: ReadonlyMap<string, NegotiationFieldSetter> = new Map([
  ["negotiation-amount", numericNegotiationEdit({ key: "amount", fallback: 1, min: 1, max: NEGOTIATION_AMOUNT_LIMIT, preserveLoanInput: true })],
  ["negotiation-duration", numericNegotiationEdit({ key: "durationRounds", fallback: 3, min: 1, max: 20, preserveLoanInput: true })],
  ["negotiation-premium", numericNegotiationEdit({ key: "premiumRate", fallback: 0, min: 0, max: 100, preserveLoanInput: true })],
  ["negotiation-equity-share", numericNegotiationEdit({ key: "equityShare", fallback: 10, min: 5, max: 100 })],
  // The transfer composer has no upper price bound; the server limits it by buyer cash.
  ["negotiation-transfer-price", numericNegotiationEdit({ key: "transferPrice", fallback: 1, min: 1, max: Number.POSITIVE_INFINITY })],
  ["negotiation-transfer-share", editNegotiationTransferShare],
  ["negotiation-property", (_event, value) => { financingState.negotiationDraft.propertyIndex = Number(value); }],
  ["negotiation-collateral", negotiationCollateralChanged],
]);

export function negotiationCollateralChanged(event: Event) {
  const target = event.target as HTMLInputElement | null;
  if (!target) return;
  const index = Number(target.value);
  const contract = currentNegotiationContract();
  if (!contract || !negotiationOwnedPropertyOptions(contract).filter(financingCollateralDeedEligible).some(tile => tile.i === index)) return;
  const selected = new Set(financingState.negotiationDraft.collateralTileIndices || []);
  if (target.checked) selected.add(index);
  else selected.delete(index);
  financingState.negotiationDraft.collateralTileIndices = [...selected].sort((a, b) => a - b);
  updateCollateralPickerLabel(target.closest("[data-collateral-root]"));
}

export function applyNegotiationField(field: string, event: Event, value: NegotiationInputValue) {
  negotiationFieldSetters.get(field)?.(event, value);
}

export function refreshNegotiationPreview(paintReact?: NegotiationPainter) {
  if (paintReact?.()) return;
  const contract = currentNegotiationContract();
  const preview = $("#negotiation-preview");
  if (!contract) return;
  if (preview) preview.innerHTML = negotiationPreviewHTML(contract);
  const send = document.querySelector<HTMLButtonElement>("#financing-negotiate-send");
  if (send) send.disabled = negotiationTermsInvalid(contract);
}

export function negotiationFieldChanged(event: Event, paintReact?: NegotiationPainter) {
  const target = event.target as HTMLInputElement | null;
  const field = target?.dataset?.negotiationField;
  if (!target || !field) return false;
  const value = target.type === "checkbox" ? target.checked : target.value;
  applyNegotiationField(field, event, value);
  refreshNegotiationPreview(paintReact);
  return true;
}

export function applyNegotiationTerms(payload: NegotiationPayload, contract: PendingFinanceContract) {
  if (contract.kind === "equity-transfer") return;
  if (contract.kind === "loan") {
    payload.collateralTileIndices = negotiationCollateralTiles(contract).map(tile => tile.i);
    return;
  }
  payload.propertyIndex = financingState.negotiationDraft.propertyIndex;
  if (contract.kind === "equity") {
    payload.equityShare = boundedInteger(financingState.negotiationDraft.equityShare, 10, 5, 100);
    payload.equityControl = "passive";
    payload.permanent = false;
    return;
  }
}

export function negotiationPayload(contract: PendingFinanceContract) {
  const loan = contract.kind === "loan" ? negotiationLoanTerms() : null;
  if (contract.kind === "loan" && !loan) return null;
  const requestId = host.createRequestId("contract-counter");
  if (contract.kind === "equity-transfer") {
    const values = equityTransferControlValues(equityTransferShareLimit(contract), financingState.negotiationDraft.transferSharePct, financingState.negotiationDraft.transferPrice);
    return {
      contractId: contract.id,
      kind: contract.kind,
      sharePct: values.sharePct,
      price: values.price,
      requestId,
    };
  }
  const payload: NegotiationPayload = {
    contractId: contract.id,
    kind: contract.kind,
    ...(loan ?? {
      amount: boundedInteger(financingState.negotiationDraft.amount, 1, 1),
      premiumRate: boundedInteger(financingState.negotiationDraft.premiumRate, 0, 0, 100),
      durationRounds: boundedInteger(financingState.negotiationDraft.durationRounds, 3, 1, 20),
    }),
    requestId,
  };
  applyNegotiationTerms(payload, contract);
  return payload;
}
export function negotiationNumber(value: FinanceNumber | undefined, fallback: number, min: number, max = Number.POSITIVE_INFINITY) {
  return Math.max(min, Math.min(max, Number(value) || fallback));
}

export function negotiationCollateralIndices(contract: ContractCollateral) {
  if (Array.isArray(contract.collateralTileIndices)) return contract.collateralTileIndices.map(Number);
  if (contract.collateralTileIndex == null) return [];
  return [Number(contract.collateralTileIndex)];
}

export function loadNegotiationDraft(contract: PendingFinanceContract) {
  financingState.negotiationDraft.kind = contract.kind || "loan";
  financingState.negotiationDraft.amount = negotiationNumber(contract.amount, 1, 1);
  financingState.negotiationDraft.premiumRate = negotiationNumber(contract.premiumRate, 0, 0, 100);
  financingState.negotiationDraft.durationRounds = negotiationNumber(contract.durationRounds, 3, 1, 20);
  financingState.negotiationDraft.propertyIndex = contract.propertyIndex ?? null;
  financingState.negotiationDraft.collateralTileIndices = negotiationCollateralIndices(contract);
  financingState.negotiationDraft.equityShare = negotiationNumber(contract.equityShare, 10, 5, 100);
  const transfer = equityTransferControlValues(equityTransferShareLimit(contract), contract.transferSharePct ?? contract.equityShare, contract.transferPrice ?? contract.amount);
  financingState.negotiationDraft.transferSharePct = transfer.sharePct;
  financingState.negotiationDraft.transferPrice = transfer.price;
}

export function findNegotiationContract(contractId: string) {
  if (state.playerContractOffer?.id === contractId) return state.playerContractOffer;
  if (state.playerContracts?.pending?.id === contractId) return state.playerContracts.pending;
  return null;
}

export function negotiationActionFor(contract: PendingFinanceContract) {
  const depth = Math.max(0, Math.floor(Number(contract.counterDepth) || 0));
  const lastProposerId = contract.lastProposerId || (depth % 2 === 0 ? contract.fromPlayerId : contract.toPlayerId);
  if (lastProposerId === financingMyServerId()) return "adjust";
  return "counter";
}

export function canNegotiateContract(contract: PendingFinanceContract | null): contract is PendingFinanceContract {
  const self = financingMyServerId();
  return Boolean(contract && playerFinanceEnabled(state.settings)
    && (self === contract.fromPlayerId || self === contract.toPlayerId)
    && Number(contract.counterDepth || 0) < 2
    && (Number(contract.rulesVersion) === 2 ? contract.kind !== "hybrid" : contract.kind === "loan"));
}
