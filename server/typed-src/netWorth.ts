// One net-worth definition for the whole server. The round-limit winner
// (gameLogic.endForRoundLimit), the per-round net-worth chart series and the
// bot table brain all call netWorth() so a player is ranked, charted and read
// by bots on the same number. Pure functions over the live game object; every
// field is optional so unit-test stubs keep working. Whole dollars throughout.
//
// What counts (all marked to the current market quote where one applies):
//   cash                      free cash only. Margin and short collateral is
//                             deducted from cash by the engine, so it is added
//                             back below as an asset held against its debt.
//   deeds                     face value; a mortgaged deed counts at half face
//                             (face minus the mortgage it carries).
//   houses                    resale value (building sale multiplier x cost).
//   spot units                quantity x quote (average cost if unquoted).
//   margin                    units at quote + held collateral - margin balance.
//   shorts                    held collateral - units owed x quote - the borrow
//                             fee still to be charged at cover. Opening a short
//                             therefore changes net worth only by its fees.
//   options                   open, unexpired holder options at intrinsic value.
//   bank loan / short default debt   owed, negative.
//   pending payments          rent, tax and defaulted-loan balances still parked
//                             in the payment queue (head or queued), negative.
//   loan and hybrid contracts owed (borrower, negative) or receivable (lender,
//                             positive only while the borrower is solvent).
//                             Equity contracts carry no principal and are not
//                             valued.
//   default claims            open defaulted-loan principal still owed
//                             (borrower, negative) or collectable (lender, as
//                             above). The defaulted contract itself is left out
//                             so its remaining principal is never counted twice.

import { inventoryValue, type InventoryGame, type InventoryPlayer } from '../itemApi.js';
import { finiteNumber } from './numberUtils.js';

type SeatId = string | number;
type ClaimParty = SeatId | null | undefined;
type OptionalRows<T> = readonly (T | null | undefined)[] | null;

interface ValuationTile {
  houseCount?: unknown;
  mortgaged?: unknown;
  price?: unknown;
}

interface Position {
  quantity?: unknown;
  averageCost?: unknown;
  entryQuote?: unknown;
  collateral?: unknown;
  borrowFee?: unknown;
}

interface OptionPosition {
  status?: string;
  role?: string;
  expiryRound?: unknown;
  instrumentId: string;
  strike?: unknown;
  side?: string;
  quantity?: unknown;
  reserveHeld?: unknown;
}

interface Claim {
  status: string;
  remaining?: unknown;
}

interface PlayerContract extends Claim {
  kind: string;
  toPlayerId?: ClaimParty;
  fromPlayerId?: ClaimParty;
}

interface DefaultClaim extends Claim {
  borrowerId?: ClaimParty;
  lenderId?: ClaimParty;
}

interface PendingPayment {
  playerId: ClaimParty;
  amountRemaining?: unknown;
}

export interface ValuationPlayer extends InventoryPlayer {
  id: SeatId;
  cash?: unknown;
  properties?: readonly number[] | null;
  bankrupt?: boolean;
  inDebt?: boolean;
  marketPositions?: Record<string, Position | null | undefined> | null;
  marginPositions?: Record<string, Position | null | undefined> | null;
  shortPositions?: Record<string, Position | null | undefined> | null;
  marginCollateral?: unknown;
  marginBalance?: unknown;
  optionPositions?: OptionalRows<OptionPosition>;
  bankLoan?: Claim | null;
  shortDefaultDebt?: unknown;
}

export interface ValuationGame<TPlayer extends ValuationPlayer = ValuationPlayer> extends InventoryGame<TPlayer> {
  getPropertyHouseCost?(tile: ValuationTile): unknown;
  buildingSaleMultiplier?(): unknown;
  getTile?(index: number): ValuationTile | null | undefined;
  marketQuotes?: Record<string, unknown> | null;
  pendingPayment?: PendingPayment | null;
  pendingPaymentQueue?: OptionalRows<{ payment?: PendingPayment | null }>;
  getPlayerById?(id: ClaimParty): TPlayer | null | undefined;
  playerContracts?: OptionalRows<PlayerContract>;
  defaultClaims?: OptionalRows<DefaultClaim>;
}

function whole(value: unknown): number {
  return Math.floor(finiteNumber(value));
}

function nonNegative(value: unknown): number {
  return Math.max(0, whole(value));
}

function safeHouseCost<T extends ValuationPlayer>(game: ValuationGame<T>, tile: ValuationTile): unknown {
  try {
    return game.getPropertyHouseCost!(tile);
  } catch {
    return 100;
  }
}

function houseSaleRate<T extends ValuationPlayer>(game: ValuationGame<T>): number {
  if (typeof game?.buildingSaleMultiplier !== 'function') return 0.5;
  try {
    const rate = Number(game.buildingSaleMultiplier());
    return Number.isFinite(rate) && rate >= 0 ? rate : 0.5;
  } catch {
    return 0.5;
  }
}

function houseValueOf<T extends ValuationPlayer>(game: ValuationGame<T>, tile: ValuationTile, rate: number): number {
  const count = Math.max(0, Math.min(5, whole(tile.houseCount)));
  if (count <= 0) return 0;
  const unit = typeof game?.getPropertyHouseCost === 'function' ? nonNegative(safeHouseCost(game, tile)) : 100;
  return Math.floor(count * unit * rate);
}

function deedAndHouseValue<T extends ValuationPlayer>(game: ValuationGame<T>, player: T) {
  let deeds = 0;
  let houses = 0;
  const rate = houseSaleRate(game);
  for (const index of player.properties || []) {
    const tile = typeof game?.getTile === 'function' ? game.getTile(index) : null;
    if (!tile) continue;
    const face = nonNegative(tile.price);
    if (tile.mortgaged) {
      deeds += Math.floor(face / 2);
      continue;
    }
    deeds += face;
    houses += houseValueOf(game, tile, rate);
  }
  return { deeds, houses };
}

function quoteOf<T extends ValuationPlayer>(game: ValuationGame<T>, instrumentId: string, fallback: unknown): number {
  const quote = Number(game?.marketQuotes?.[instrumentId]);
  if (Number.isFinite(quote) && quote > 0) return quote;
  const spare = Number(fallback);
  return Number.isFinite(spare) && spare > 0 ? spare : 0;
}

function spotValue<T extends ValuationPlayer>(game: ValuationGame<T>, player: T): number {
  return Object.entries(player.marketPositions || {}).reduce((sum, [id, position]) => (
    sum + nonNegative(position?.quantity) * quoteOf(game, id, position?.averageCost)
  ), 0);
}

function marginEquity<T extends ValuationPlayer>(game: ValuationGame<T>, player: T): number {
  const units = Object.entries(player.marginPositions || {}).reduce((sum, [id, position]) => (
    sum + nonNegative(position?.quantity) * quoteOf(game, id, position?.averageCost)
  ), 0);
  return units + nonNegative(player.marginCollateral) - nonNegative(player.marginBalance);
}

function shortEquity<T extends ValuationPlayer>(game: ValuationGame<T>, player: T): number {
  return Object.entries(player.shortPositions || {}).reduce((sum, [id, position]) => {
    const owed = nonNegative(position?.quantity) * quoteOf(game, id, position?.entryQuote);
    return sum + nonNegative(position?.collateral) - owed - nonNegative(position?.borrowFee);
  }, 0);
}

function optionValue<T extends ValuationPlayer>(game: ValuationGame<T>, player: T): number {
  const round = finiteNumber(game?.roundNumber, 0);
  return (player.optionPositions || []).reduce((sum, option) => {
    if (!option || option.status !== 'open' || option.role === 'writer') return sum;
    if (Number.isFinite(Number(option.expiryRound)) && round > Number(option.expiryRound)) return sum;
    const quote = quoteOf(game, option.instrumentId, option.strike);
    const strike = finiteNumber(option.strike);
    const intrinsic = option.side === 'put' ? Math.max(0, strike - quote) : Math.max(0, quote - strike);
    return sum + Math.min(Math.floor(intrinsic * nonNegative(option.quantity)), nonNegative(option.reserveHeld));
  }, 0);
}

// Debts a seat still owes in the payment queue: the head claim and every queued one.
function pendingDebtOf<T extends ValuationPlayer>(game: ValuationGame<T>, player: T): number {
  let owed = game?.pendingPayment?.playerId === player.id ? nonNegative(game.pendingPayment.amountRemaining) : 0;
  (Array.isArray(game?.pendingPaymentQueue) ? game.pendingPaymentQueue : []).forEach(entry => {
    if (entry?.payment?.playerId === player.id) owed += nonNegative(entry.payment.amountRemaining);
  });
  return owed;
}

function counterpartySolvent<T extends ValuationPlayer>(game: ValuationGame<T>, id: ClaimParty): boolean {
  const other = typeof game?.getPlayerById === 'function' ? game.getPlayerById(id) : null;
  if (!other) return false;
  return !other.bankrupt && !other.inDebt && pendingDebtOf(game, other) === 0;
}

// A claim owed by the debtor is negative for them; the creditor holds it as a receivable only while the debtor is solvent.
function claimValueFor<T extends ValuationPlayer>(game: ValuationGame<T>, player: T, remaining: number, debtorId: ClaimParty, creditorId: ClaimParty): number {
  if (!remaining) return 0;
  if (debtorId === player.id) return -remaining;
  if (creditorId === player.id && counterpartySolvent(game, debtorId)) return remaining;
  return 0;
}

function contractValue<T extends ValuationPlayer>(game: ValuationGame<T>, player: T): number {
  return (Array.isArray(game?.playerContracts) ? game.playerContracts : []).reduce((sum, contract) => {
    if (!contract || !['loan', 'hybrid'].includes(contract.kind)) return sum;
    if (!['active', 'due'].includes(contract.status)) return sum;
    return sum + claimValueFor(game, player, nonNegative(contract.remaining), contract.toPlayerId, contract.fromPlayerId);
  }, 0);
}

function bankLoanDebt(player: ValuationPlayer): number {
  // Default moves the remaining balance into pending payments; the loan record
  // mirrors that claim until its payment hook closes the ledger balance.
  if (!player.bankLoan || ['paid', 'defaulted'].includes(player.bankLoan.status)) return 0;
  return nonNegative(player.bankLoan.remaining);
}

// Defaulted contracts leave contractValue (their status is terminal), but the claim ledger keeps the unpaid principal collectable
// through bankruptcyLogic.settleDefaultClaim. Each open claim is counted once, on the side that moves cash: the borrower owes it,
// and the lender holds it only while the borrower can still be made to pay.
function defaultClaimValue<T extends ValuationPlayer>(game: ValuationGame<T>, player: T): number {
  return (Array.isArray(game?.defaultClaims) ? game.defaultClaims : []).reduce((sum, claim) => {
    if (!claim || claim.status !== 'open') return sum;
    return sum + claimValueFor(game, player, nonNegative(claim.remaining), claim.borrowerId, claim.lenderId);
  }, 0);
}

// Itemised net worth, unclamped. Exposed for tests and diagnostics.
export function netWorthBreakdown<T extends ValuationPlayer>(game: ValuationGame<T>, player: T | null | undefined) {
  if (!player) return null;
  const { deeds, houses } = deedAndHouseValue(game, player);
  const parts = {
    cash: nonNegative(player.cash),
    deeds,
    houses,
    spot: Math.floor(spotValue(game, player)),
    margin: Math.floor(marginEquity(game, player)),
    shorts: Math.floor(shortEquity(game, player)),
    options: optionValue(game, player),
    items: inventoryValue(game, player),
    bankLoan: -bankLoanDebt(player),
    shortDefaultDebt: -nonNegative(player.shortDefaultDebt),
    pendingDebt: -pendingDebtOf(game, player),
    contracts: contractValue(game, player),
    defaultClaims: defaultClaimValue(game, player)
  };
  return { ...parts, total: Object.values(parts).reduce((sum, value) => sum + value, 0) };
}

export function netWorth<T extends ValuationPlayer>(game: ValuationGame<T>, player: T | null | undefined): number {
  if (!player) return 0;
  return Math.max(0, netWorthBreakdown(game, player)?.total ?? 0);
}
