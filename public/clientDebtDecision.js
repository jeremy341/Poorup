// Identity from the live head claim, not from the render object (which is
// Generated from client-ts/clientDebtDecision.ts. Do not edit directly.
// replaced with each snapshot). Keep amount separate so a balance update on
// the same claim does not itself disarm confirmation.
export function debtClaimKey(debt) {
    if (!debt)
        return null;
    return JSON.stringify([debt.playerId, debt.creditorId ?? null, debt.reason ?? null,
        debt.equityTileIndex ?? null, debt.equityOwnerId ?? null]);
}
function cashAmount(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}
export function debtDecisionView({ debt, debtor, players }) {
    const due = cashAmount(debt.amountRemaining);
    const cash = cashAmount(debtor?.cash);
    const shortfall = Math.max(0, due - cash);
    const creditor = debt.creditorId ? players.find(p => p.id === debt.creditorId) : null;
    return {
        amount: due.toLocaleString(), shortfall: shortfall ? shortfall.toLocaleString() : null,
        reason: debt.reason || 'This payment is due.',
        creditor: creditor?.name || 'the bank',
    };
}
