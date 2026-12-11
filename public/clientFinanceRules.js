// Generated from client-ts/clientFinanceRules.ts. Run npm run build:shared-browser.
/** UI reads the server's effective settings. The server still validates every action. */
export function playerFinanceEnabled(settings) {
    return settings?.playerFinance === true;
}
/** New player-loan interest; existing contracts use their stored balances. */
export function playerLoanInterest(amount, ratePercent) {
    // Multiply before dividing for whole rates so exact premiums stay exact.
    // Non-integer rates from older clients keep their historical calculation.
    return Math.ceil(Number.isInteger(ratePercent)
        ? (amount * ratePercent) / 100
        : amount * (ratePercent / 100));
}
export function isRentShare(contract) {
    return contract?.kind === "equity" && Number(contract.rentShareVersion) === 1;
}
export function contractLabel(contract) {
    if (isRentShare(contract))
        return "Rent share";
    if (contract?.kind === "equity")
        return "Legacy equity";
    if (contract?.kind === "hybrid")
        return "Legacy convertible note";
    return "Loan";
}
export function rentShareDisclosure() {
    return "Collected rent only. Deed sale/mortgage locked. No capital refund.";
}
const displayAmount = (value) => Math.max(0, Number(value) || 0);
const isSettledAmount = (value) => typeof value === "number" && Number.isFinite(value);
function collateralDebtCopy(contract, quotedTotal) {
    const { collateralCreditApplied: credited, residualDebt: remaining } = contract;
    if (isSettledAmount(credited) && isSettledAmount(remaining)) {
        return ` Applied: $${displayAmount(credited).toLocaleString()}. Residual debt: $${displayAmount(remaining).toLocaleString()}.`;
    }
    const balance = displayAmount(contract.remaining ?? contract.totalDue);
    const residual = Math.max(0, balance - quotedTotal);
    return ` Residual debt: $${residual.toLocaleString()}.`;
}
export function collateralCreditSummary(contract) {
    if (!contract || Number(contract.collateralCreditVersion) !== 1)
        return "";
    const quotes = Array.isArray(contract.collateralCreditQuotes) ? contract.collateralCreditQuotes : [];
    if (!quotes.length)
        return "";
    const total = quotes.reduce((sum, quote) => sum + displayAmount(quote.value), 0);
    const names = quotes.map(quote => `${quote.name || "Deed"} $${displayAmount(quote.value).toLocaleString()}`).join("; ");
    return `Printed-price credit: ${names}. Capped at unpaid debt; no surplus cash.${collateralDebtCopy(contract, total)}`;
}
