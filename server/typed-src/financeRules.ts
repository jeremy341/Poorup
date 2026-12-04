// New player financing follows the table's own finance flag. Repayment and accepted legacy contract settlement
// do not use this proposal and acceptance gate.
export const PLAYER_FINANCE_DISABLED_REASON = 'Player finance is disabled for this table.';

export interface FinanceGame { settings?: { playerFinance?: unknown } | null }

export function playerFinanceEnabled(game: FinanceGame | null | undefined): boolean {
  const settings = game?.settings || {};
  return settings.playerFinance === true;
}
