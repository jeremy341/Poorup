import type { DebtClaim, ModalPlayer } from "./clientGameModalTypes.js";
import type { DebtDecisionModel } from "../client-v2/src/DebtDecision";

// Identity from the live head claim, not from the render object (which is
// replaced with each snapshot). Keep amount separate so a balance update on
// the same claim does not itself disarm confirmation.
export function debtClaimKey(debt?: DebtClaim | null) {
  if (!debt) return null;
  return JSON.stringify([debt.playerId, debt.creditorId ?? null, debt.reason ?? null,
    debt.equityTileIndex ?? null, debt.equityOwnerId ?? null]);
}

function cashAmount(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

// Cards display the projection. They never calculate rent, approve a sale,
// dispatch a payment, or take ownership of the debt/turn lifecycle.
type DebtCopy = Pick<DebtDecisionModel, "amount" | "shortfall" | "reason" | "creditor">;
interface DebtSnapshot {
  readonly debt: DebtClaim;
  readonly debtor?: Pick<ModalPlayer, "cash"> | null;
  readonly players: readonly Pick<ModalPlayer, "id" | "name">[];
}

export function debtDecisionView({ debt, debtor, players }: DebtSnapshot): DebtCopy {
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
