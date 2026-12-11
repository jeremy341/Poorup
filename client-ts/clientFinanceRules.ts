type FinanceNumber = number | string | null;
interface FinanceSettings { readonly playerFinance?: boolean }
export interface ContractKind {
  readonly kind?: string;
  readonly rentShareVersion?: FinanceNumber;
}

export interface CollateralCreditTerms {
  readonly collateralCreditVersion?: FinanceNumber;
  readonly collateralCreditQuotes?: readonly { readonly name?: string; readonly value?: FinanceNumber }[];
  readonly remaining?: FinanceNumber;
  readonly totalDue?: FinanceNumber;
  readonly collateralCreditApplied?: number | null;
  readonly residualDebt?: number | null;
}

/** UI reads the server's effective settings. The server still validates every action. */
export function playerFinanceEnabled(settings?: FinanceSettings | null) {
  return settings?.playerFinance === true;
}

/** New player-loan interest; existing contracts use their stored balances. */
export function playerLoanInterest(amount: number, ratePercent: number) {
  // Multiply before dividing for whole rates so exact premiums stay exact.
  // Non-integer rates from older clients keep their historical calculation.
  return Math.ceil(Number.isInteger(ratePercent)
    ? (amount * ratePercent) / 100
    : amount * (ratePercent / 100));
}

export function isRentShare(contract?: ContractKind | null) {
  return contract?.kind === "equity" && Number(contract.rentShareVersion) === 1;
}

export function contractLabel(contract?: ContractKind | null) {
  if (isRentShare(contract)) return "Rent share";
  if (contract?.kind === "equity") return "Legacy equity";
  if (contract?.kind === "hybrid") return "Legacy convertible note";
  return "Loan";
}

export function rentShareDisclosure() {
  return "Collected rent only. Deed sale/mortgage locked. No capital refund.";
}

const displayAmount = (value: FinanceNumber | undefined) => Math.max(0, Number(value) || 0);
const isSettledAmount = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

function collateralDebtCopy(contract: CollateralCreditTerms, quotedTotal: number) {
  const { collateralCreditApplied: credited, residualDebt: remaining } = contract;
  if (isSettledAmount(credited) && isSettledAmount(remaining)) {
    return ` Applied: $${displayAmount(credited).toLocaleString()}. Residual debt: $${displayAmount(remaining).toLocaleString()}.`;
  }
  const balance = displayAmount(contract.remaining ?? contract.totalDue);
  const residual = Math.max(0, balance - quotedTotal);
  return ` Residual debt: $${residual.toLocaleString()}.`;
}

export function collateralCreditSummary(contract?: CollateralCreditTerms | null) {
  if (!contract || Number(contract.collateralCreditVersion) !== 1) return "";
  const quotes: NonNullable<CollateralCreditTerms["collateralCreditQuotes"]> = Array.isArray(contract.collateralCreditQuotes) ? contract.collateralCreditQuotes : [];
  if (!quotes.length) return "";
  const total = quotes.reduce((sum, quote) => sum + displayAmount(quote.value), 0);
  const names = quotes.map(quote => `${quote.name || "Deed"} $${displayAmount(quote.value).toLocaleString()}`).join("; ");
  return `Printed-price credit: ${names}. Capped at unpaid debt; no surplus cash.${collateralDebtCopy(contract, total)}`;
}
