// The optional "Market Complexity" layers on top of plain index trading: margin longs, short sales and options.
// Each action is deterministic and fully collateralized (cash is reserved up front), so there is no naked exposure.
// This file holds the rules and the cash/collateral arithmetic; marketLogic.js is the basic buy/sell book, and
// economyApi.js is the GameState layer that validates socket requests and calls in here.
import { MARKET_FEE_RATE, tableObligationPending, type MarketPlayer } from './marketLogic.js';

type Instrument = { id: string; name: string; price: number };
type Complexity = keyof typeof COMPLEXITY_RANK;
type PositionOperation = 'open' | 'manage';
type Inventory = Record<string, number>;
type MarginPosition = { quantity: number; averageCost: number };
type SpotPosition = MarginPosition & { realizedPnl: number };
type ShortPosition = { quantity: number; entryQuote: number; collateral: number; borrowFee: number };
type OptionSide = 'call' | 'put';
type OptionRole = 'buyer' | 'writer';
type OptionState = 'open' | 'exercised' | 'closed' | 'expired';
interface OptionPosition {
  id: string;
  instrumentId: string;
  side: OptionSide;
  role: OptionRole;
  quantity: number;
  strike: number;
  premium: number;
  createdRound?: number | null;
  expiryRound: number;
  collateral: number;
  reserveHeld: number;
  maxPayout: number;
  status: OptionState;
  exercised: boolean;
}

export interface MarketInventoryState {
  marginBalance?: number;
  marginMaintenance?: number;
  marginCollateral?: number;
  marginPositions?: Record<string, MarginPosition>;
  shortPositions?: Record<string, ShortPosition>;
  shortOpeningFees?: Record<string, number>;
  shortDefaultDebt?: number;
  optionPositions?: OptionPosition[];
  reservedCash?: number;
  marketPositions?: Record<string, SpotPosition>;
}

type InitializedMarketState = Required<Omit<MarketInventoryState, 'marketPositions'>>;
interface ExpansionPlayer extends MarketPlayer, MarketInventoryState {
  nickname?: string;
}
type ReadyPlayer = ExpansionPlayer & InitializedMarketState;

interface ExpansionGame {
  settings?: { market?: boolean; marketComplexity?: string };
  started?: boolean;
  currentPlayerId?: string | number | null;
  roundNumber: number;
  marketQuotes?: Record<string, number>;
  marketOptionReserve?: number;
  marketInstruments?: readonly Instrument[];
  optionPricingPolicy?: unknown;
  pendingPayment?: unknown;
  auction?: unknown;
  pendingPurchaseOffer?: unknown;
  pendingSponsoredPurchase?: unknown;
  pendingTrade?: unknown;
  pendingPlayerContract?: unknown;
  activeEventEffects?(): { tradingEnabled?: boolean };
  hasLoanBackedCash?(player: ExpansionPlayer): boolean;
  spendableCash?(player: ExpansionPlayer): number;
  feedMessage?(message: string): void;
}

type NullablePlayer = ExpansionPlayer | null | undefined;
type MarginReader = Pick<MarketInventoryState, 'marginBalance' | 'marginMaintenance' | 'marginCollateral' | 'marginPositions'> & Partial<Pick<MarketPlayer, 'id'>>;
type Order = { instrument: Instrument; amount: number; inventory: Inventory };
type ShortDisposition = { id: string; position: ShortPosition; inventory: Inventory };
type OptionRequest = { quantity?: unknown; side?: unknown; role?: unknown; strike?: unknown; premium?: unknown; expiryRounds?: unknown };
interface OptionTerms {
  quantity: number;
  side: OptionSide;
  role: OptionRole;
  strike: number;
  premium: number;
  totalPremium: number;
  id: string;
  expiryRound: number;
}
type OrderFailure = { success: false; error: string };
type OrderSuccess = { success: true; action: string; amount?: number; [field: string]: unknown };
type OrderResult = OrderFailure | OrderSuccess;
type Candidate = { id: string; kind: string; score: number; optionId?: string };

const COMPLEXITY_RANK = Object.freeze({ basic: 0, margin: 1, shorting: 2, derivatives: 3 });
const MARGIN_MAINTENANCE_RATE = 0.25;
// Initial margin is the same disclosed cash percentage as the maintenance requirement. It is held apart from free cash until the
// position is reduced or liquidated, so opening margin cannot create uncollateralized exposure.
const MARGIN_COLLATERAL_RATE = MARGIN_MAINTENANCE_RATE;
const SHORT_COLLATERAL_RATE = 0.5;
// Financing carries zero time cost (owner-approved): margin debt is not interest-bearing, and maintenance moves only with the quote.
// A short's borrow fee is one charge at open (SHORT_BORROW_FEE_RATE of the notional), collected prorated when the short is covered.
// No round step accrues either. server/margin-carry-rule.test.js pins this; a per-round charge is a rule change, not a fix.
const SHORT_BORROW_FEE_RATE = 0.01;
// Options (only bought, never written; see optionTerms) are underwritten by a house reserve of dollars. The premium
// buys the right to be paid out of that reserve, so a winning option can never create more cash than the reserve holds.
const OPTION_EXPIRY_MAX_ROUNDS = 20;
const OPTION_EXPIRY_DEFAULT_ROUNDS = 3;
const OPTION_MAX_QUANTITY = 100;
const OPTION_DEFAULT_PREMIUM_RATE = 0.05; // of the strike, per unit
// Closing an option early pays only this share of its intrinsic value, so holding to exercise is always better.
const OPTION_EARLY_CLOSE_PAYOUT_RATE = 0.8;
const OPTION_RESERVE_INITIAL = 100_000;
// How many units of each instrument the bank can lend to short sellers when a match starts.
const STARTING_SHORT_INVENTORY = 50;
// A forced margin sale only recovers this share of the quote, the cost of liquidating in a hurry.
const MARGIN_LIQUIDATION_RECOVERY_RATE = 0.98;
// A short is bought back by force once the quote climbs past this multiple of its entry quote.
const FORCED_SHORT_BUY_IN_MULTIPLE = 1.5;
const MAX_ORDER_QUANTITY = 1000;
const MIN_QUOTE = 10;
// Minimum free cash before the bot candidate list advertises opening each kind of position (the real cost is checked on submit).
const MIN_CASH_TO_ADVERTISE_MARGIN_OR_OPTION = 100;
const MIN_CASH_TO_ADVERTISE_SHORT = 200;

function complexityAllows(game: ExpansionGame | null | undefined, required: string): boolean {
  const current = String(game?.settings?.marketComplexity || 'basic').toLowerCase();
  return (COMPLEXITY_RANK[current as Complexity] || 0) >= (COMPLEXITY_RANK[required as Complexity] || 0);
}

function integerAmount(value: unknown, max = MAX_ORDER_QUANTITY): number {
  const amount = Math.floor(Number(value));
  return Number.isInteger(amount) && amount >= 1 && amount <= max ? amount : 0;
}

function nonNegativeNumber(value: unknown): number {
  return Math.max(0, Number(value) || 0);
}

function quoteFor(game: ExpansionGame, instrument: Instrument): number {
  return Math.max(MIN_QUOTE, Number(game.marketQuotes?.[instrument.id]) || Number(instrument.price) || 100);
}

// The trade fee every margin, short and forced order pays on its gross value: at least $1.
function tradeFee(gross: number): number {
  return Math.max(1, Math.ceil(gross * MARKET_FEE_RATE));
}

function marketInstrument(instruments: readonly Instrument[], id: unknown): Instrument | null {
  return instruments.find(instrument => instrument.id === String(id || '').trim().toLowerCase()) || null;
}

function ensureOptionReserve(game: ExpansionGame): number {
  const current = Number(game?.marketOptionReserve);
  if (!Number.isFinite(current) || current < 0) game.marketOptionReserve = OPTION_RESERVE_INITIAL;
  return game.marketOptionReserve!;
}

function maintenanceDue(game: ExpansionGame, player: MarginReader | null | undefined): boolean {
  ensurePlayerMarketState(player || {});
  if (!maintenanceRequired(player)) return false;
  return marginEquity(game, player!) < Number(player!.marginMaintenance);
}

function maintenanceRequired(player: MarginReader | null | undefined): boolean {
  if (!player) return false;
  return Number(player.marginMaintenance) > 0;
}

function marginMarketValue(game: ExpansionGame, player: MarginReader): number {
  return Object.entries(player.marginPositions || {}).reduce((sum, [id, position]) => sum + (Number(game.marketQuotes?.[id]) || 0) * (Number(position?.quantity) || 0), 0);
}

function marginEquity(game: ExpansionGame, player: MarginReader): number {
  return marginMarketValue(game, player)
    + nonNegativeNumber(player.marginCollateral)
    - nonNegativeNumber(player.marginBalance);
}

function unavailableMarketSeat(game: ExpansionGame, player: NullablePlayer) {
  return !game.started || !player || player.bankrupt || player.disconnected;
}

function expansionSessionRejection(game: ExpansionGame, player: NullablePlayer, required: string): string | null {
  if (!game?.settings?.market) return 'Market access is off for this room.';
  if (!complexityAllows(game, required)) return `Market complexity ${required.toUpperCase()} is not enabled.`;
  if (unavailableMarketSeat(game, player)) return 'Market access is unavailable right now.';
  return null;
}

function expansionTurnRejection(game: ExpansionGame, player: ExpansionPlayer): string | null {
  if (player.id !== game.currentPlayerId) return 'Market actions are available during your turn.';
  if (tableObligationPending(game)) return 'Resolve the table obligation before trading.';
  if (game.activeEventEffects?.().tradingEnabled === false) return 'Market trading is paused by the active global event.';
  return null;
}

function positionOrderRejection(player: ExpansionPlayer, operation: PositionOperation): string | null {
  if (['open', 'manage'].includes(operation) && Number(player.marketActionsThisTurn) >= 1) return 'You have already placed a market order this turn.';
  return null;
}

function positionDebtRejection(player: ExpansionPlayer, operation: PositionOperation): string | null {
  // The unpaid buy-in debt blocks new exposure only. Covering a short, reducing margin and closing a position are how a levered seat
  // raises the cash that repays the debt, so the 'manage' ladder stays open. Refusing them would trap the seat inside the obligation.
  if (operation === 'open' && Number(player.shortDefaultDebt) > 0) return 'Settle your short buy-in debt before opening another market position.';
  return null;
}

function positionMarginRejection(player: ExpansionPlayer, operation: PositionOperation): string | null {
  if (operation === 'open' && marginNeedsReduction(player)) return 'Reduce your remaining margin balance before opening another position.';
  return null;
}

function marginNeedsReduction(player: ExpansionPlayer): boolean {
  return Number(player.marginBalance) > 0 && !Object.keys(player.marginPositions || {}).length;
}

function positionMaintenanceRejection(game: ExpansionGame, player: ExpansionPlayer, operation: PositionOperation): string | null {
  if (operation === 'open' && maintenanceDue(game, player)) return 'Settle your margin maintenance before opening a new market position.';
  return null;
}

function expansionPositionRejection(game: ExpansionGame, player: ExpansionPlayer, operation: PositionOperation): string | null {
  return positionOrderRejection(player, operation)
    || positionDebtRejection(player, operation)
    || positionMarginRejection(player, operation)
    || positionMaintenanceRejection(game, player, operation);
}

function expansionGuard(game: ExpansionGame, player: NullablePlayer, required: string, operation: PositionOperation = 'open'): string | null {
  // loanLogic.hasLoanBackedCash documents its scope as "casino, contract, and market guards". The expansion ladder routes through this
  // one guard, so a loan-backed borrower cannot fund margin, short or option exposure. The taint applies to new exposure only: reducing,
  // covering, exercising or closing is risk-reducing and often funds the repayment, so those stay open to a borrower.
  if (operation === 'open' && player && game.hasLoanBackedCash?.(player)) {
    return 'Loan-backed cash cannot fund margin, short, or option positions.';
  }
  return expansionSessionRejection(game, player, required)
    || (player ? expansionTurnRejection(game, player) : null)
    || (player ? expansionPositionRejection(game, player, operation) : null);
}

function ensurePlayerMarketState<T extends MarketInventoryState>(player: T): asserts player is T & InitializedMarketState;
function ensurePlayerMarketState(player: MarketInventoryState) {
  player.marginBalance ||= 0;
  player.marginMaintenance ||= 0;
  player.marginCollateral ||= 0;
  player.marginPositions ||= {};
  player.shortPositions ||= {};
  // The open-time trade fee a short paid, kept OUT of the position object: the
  // position shape is published in the market snapshot, and the fee is the
  // seat's own cost, not part of the position the table sees.
  player.shortOpeningFees ||= {};
  player.shortDefaultDebt ||= 0;
  player.optionPositions ||= [];
  player.reservedCash ||= 0;
  return player;
}

function openMargin(game: ExpansionGame, player: ExpansionPlayer, instrument: Instrument, amount: number): OrderResult {
  ensurePlayerMarketState(player);
  const quote = quoteFor(game, instrument);
  const gross = quote * amount;
  const fee = tradeFee(gross);
  const collateral = Math.ceil(gross * MARGIN_COLLATERAL_RATE);
  if (player.cash < fee + collateral) {
    return {
      success: false,
      error: `You need $${fee + collateral} cash for this margin position ($${fee} fee + $${collateral} collateral).`
    };
  }
  player.cash -= fee + collateral;
  player.marginCollateral += collateral;
  player.reservedCash += collateral;
  const position = player.marginPositions[instrument.id] || { quantity: 0, averageCost: 0 };
  // The opening fee is part of what the position cost the seat: capitalising
  // it keeps it in the basis, so a sale (or a forced liquidation) reports it
  // as realized P&L instead of losing it on the way out.
  position.averageCost = ((position.averageCost * position.quantity) + gross + fee) / (position.quantity + amount);
  position.quantity += amount;
  player.marginPositions[instrument.id] = position;
  player.marginBalance += gross;
  player.marginMaintenance += gross * MARGIN_MAINTENANCE_RATE;
  return { success: true, action: 'open-margin', instrumentId: instrument.id, quantity: amount, quote, fee, collateral, marginBalance: player.marginBalance, maintenance: player.marginMaintenance, marginCollateral: player.marginCollateral };
}

// A fully repaid margin position is owned outright, so its units move to spot
// inventory where the ordinary market sell path can close them.
function convertRepaidMarginToSpot(player: ReadyPlayer): void {
  const book = player.marketPositions ||= {};
  Object.entries(player.marginPositions || {}).forEach(([id, position]) => {
    const quantity = Math.max(0, Number(position?.quantity) || 0);
    if (!quantity) return;
    const spot = book[id] || { quantity: 0, averageCost: 0, realizedPnl: 0 };
    const cost = (Number(spot.averageCost) || 0) * (Number(spot.quantity) || 0) + (Number(position.averageCost) || 0) * quantity;
    spot.quantity = (Number(spot.quantity) || 0) + quantity;
    spot.averageCost = cost / spot.quantity;
    book[id] = spot;
  });
  player.marginPositions = {};
}

function reduceMargin(player: ExpansionPlayer, amount: number): OrderResult {
  ensurePlayerMarketState(player);
  const repayment = Math.min(player.marginBalance, amount);
  if (repayment <= 0) return { success: false, error: 'There is no margin balance to reduce.' };
  if (player.cash < repayment) return { success: false, error: 'You do not have enough cash to reduce margin.' };
  const balanceBefore = player.marginBalance;
  const collateralReleased = repayment >= balanceBefore
    ? player.marginCollateral
    : Math.min(player.marginCollateral, Math.ceil(player.marginCollateral * (repayment / balanceBefore)));
  player.cash -= repayment;
  player.cash += collateralReleased;
  player.marginCollateral = Math.max(0, player.marginCollateral - collateralReleased);
  player.reservedCash = Math.max(0, player.reservedCash - collateralReleased);
  const ratio = balanceBefore ? repayment / balanceBefore : 1;
  player.marginBalance -= repayment;
  player.marginMaintenance = Math.max(0, player.marginMaintenance * (1 - ratio));
  if (player.marginBalance <= 0) convertRepaidMarginToSpot(player);
  return { success: true, action: 'reduce-margin', amount: repayment, collateralReleased, marginBalance: player.marginBalance, maintenance: player.marginMaintenance, marginCollateral: player.marginCollateral };
}

function openShort(game: ExpansionGame, player: ExpansionPlayer, { instrument, amount, inventory }: Order): OrderResult {
  ensurePlayerMarketState(player);
  inventory[instrument.id] = Math.max(0, Math.floor(Number(inventory[instrument.id]) || 0));
  if (inventory[instrument.id] < amount) return { success: false, error: 'There is not enough borrowable inventory for that short.' };
  const quote = quoteFor(game, instrument);
  const gross = quote * amount;
  const fee = tradeFee(gross);
  const collateral = Math.ceil(gross * SHORT_COLLATERAL_RATE);
  if (player.cash < collateral) return { success: false, error: 'Short positions require disclosed cash collateral.' };
  inventory[instrument.id] -= amount;
  player.cash -= collateral;
  player.cash += Math.max(0, gross - fee);
  player.reservedCash += collateral;
  const position = player.shortPositions[instrument.id] || { quantity: 0, entryQuote: 0, collateral: 0, borrowFee: 0 };
  position.entryQuote = ((position.entryQuote * position.quantity) + gross) / (position.quantity + amount);
  position.quantity += amount;
  position.collateral += collateral;
  position.borrowFee += Math.max(1, Math.ceil(gross * SHORT_BORROW_FEE_RATE));
  // The open-time trade fee is netted out of the proceeds the seat received,
  // so it stays on the seat until the short is covered: without it the
  // realized P&L of the closed short would not match the cash it lost.
  player.shortOpeningFees[instrument.id] = (Number(player.shortOpeningFees[instrument.id]) || 0) + fee;
  player.shortPositions[instrument.id] = position;
  return { success: true, action: 'open-short', instrumentId: instrument.id, quantity: amount, quote, fee, collateral, position: { ...position } };
}

type ShortCoverSettlement = {
  player: ReadyPlayer;
  instrument: Instrument;
  position: ShortPosition;
  inventory: Inventory;
  amount: number;
  quote: number;
  fee: number;
  collateralRelease: number;
  cashAvailable: number;
  feePortion: number;
  openingFeePortion: number;
  total: number;
  openingFees: Record<string, number>;
};

function proratedShortFee(fee: unknown, amount: number, positionQuantity: number): number {
  return Math.ceil(Number(fee || 0) * (amount / Math.max(1, Number(positionQuantity) || 0)));
}

function applyShortCoverSettlement({ player, instrument, position, inventory, amount, quote, fee, collateralRelease, cashAvailable, feePortion, openingFeePortion, total, openingFees }: ShortCoverSettlement): number {
  const cashRequired = Math.max(0, total - collateralRelease);
  player.cash = cashAvailable - cashRequired + Math.max(0, collateralRelease - total);
  player.reservedCash = Math.max(0, player.reservedCash - collateralRelease);
  inventory[instrument.id] = (inventory[instrument.id] || 0) + amount;
  position.quantity -= amount;
  position.collateral = Math.max(0, position.collateral - collateralRelease);
  position.borrowFee = Math.max(0, Number(position.borrowFee || 0) - feePortion);
  openingFees[instrument.id] = Math.max(0, Number(openingFees[instrument.id] || 0) - openingFeePortion);
  const pnl = (position.entryQuote - quote) * amount - fee - feePortion - openingFeePortion;
  if (!position.quantity) {
    delete player.shortPositions[instrument.id];
    delete openingFees[instrument.id];
  }
  return pnl;
}

function coverShort(game: ExpansionGame, player: ExpansionPlayer, { instrument, amount, inventory }: Order): OrderResult {
  ensurePlayerMarketState(player);
  const position = player.shortPositions[instrument.id];
  if (!position || position.quantity < amount) return { success: false, error: 'You do not hold enough short inventory to cover.' };
  const quote = quoteFor(game, instrument);
  const gross = quote * amount;
  const fee = tradeFee(gross);
  const collateralRelease = Math.ceil((position.collateral / position.quantity) * amount);
  const cashAvailable = Math.max(0, Number(player.cash) || 0);
  const feePortion = proratedShortFee(position.borrowFee, amount, position.quantity);
  const openingFees = player.shortOpeningFees || (player.shortOpeningFees = {});
  const openingFeePortion = proratedShortFee(openingFees[instrument.id], amount, position.quantity);
  const total = gross + fee + feePortion;
  if (cashAvailable + collateralRelease < total) return { success: false, error: 'You cannot cover this short at the current quote.' };
  const realizedPnl = applyShortCoverSettlement({ player, instrument, position, inventory, amount, quote, fee, collateralRelease, cashAvailable, feePortion, openingFeePortion, total, openingFees });
  return { success: true, action: 'cover-short', instrumentId: instrument.id, quantity: amount, quote, fee, collateralReleased: collateralRelease, realizedPnl };
}

function optionExpiry(round: number, requested: unknown): number {
  const duration = Math.max(1, Math.min(OPTION_EXPIRY_MAX_ROUNDS, Math.floor(Number(requested) || OPTION_EXPIRY_DEFAULT_ROUNDS)));
  return round + duration;
}

function optionTerms(game: ExpansionGame, player: ReadyPlayer, instrument: Instrument, payload: OptionRequest): OptionTerms | { error: string } {
  const quantity = integerAmount(payload.quantity, OPTION_MAX_QUANTITY);
  if (!quantity) return { error: `Option quantity must be between 1 and ${OPTION_MAX_QUANTITY}.` };
  const side = payload.side === 'put' ? 'put' : 'call';
  const role = payload.role === 'writer' ? 'writer' : 'buyer';
  // Writing is not offered yet. The writer branches in the settle functions below only exist so a record that
  // somehow carries role 'writer' still settles cleanly.
  if (role === 'writer') return { error: 'Option writing requires an assigned counterparty.' };
  const strike = Math.max(MIN_QUOTE, Math.floor(Number(payload.strike) || quoteFor(game, instrument)));
  const premium = Math.max(1, Math.floor(Number(payload.premium) || Math.ceil(strike * OPTION_DEFAULT_PREMIUM_RATE)));
  return {
    quantity,
    side,
    role,
    strike,
    premium,
    totalPremium: premium * quantity,
    id: `opt_${game.roundNumber}_${(player.id as string).slice(0, 8)}_${player.optionPositions.length + 1}`,
    expiryRound: optionExpiry(game.roundNumber, payload.expiryRounds)
  };
}

function optionReserveRejection(game: ExpansionGame, player: ReadyPlayer, terms: OptionTerms): string | null {
  const maxPayout = terms.strike * terms.quantity;
  const reserve = ensureOptionReserve(game);
  if (reserve < maxPayout) return 'The option reserve cannot collateralize that position.';
  if (player.cash < terms.totalPremium) return 'You need premium cash for that option.';
  return null;
}

function openOption(game: ExpansionGame, player: ExpansionPlayer, instrument: Instrument, payload: OptionRequest): OrderResult {
  ensurePlayerMarketState(player);
  // Pricing bands and quote-age policy are owner decisions. Until one is
  // configured, accepting client strike/premium/expiry terms is unsafe; fail
  // closed before touching cash, reserve, or option state.
  if (!game.optionPricingPolicy) return { success: false, error: 'OPTION_TERMS_SERVER_REQUIRED' };
  const terms = optionTerms(game, player, instrument, payload);
  if ('error' in terms) return { success: false, error: terms.error };
  // The first release is house-underwritten but bounded. The reserve is
  // explicitly debited at open and can only return through exercise, close,
  // or expiry, so a winning option cannot mint player cash.
  const reserveError = optionReserveRejection(game, player, terms);
  if (reserveError) return { success: false, error: reserveError };
  const maxPayout = terms.strike * terms.quantity;
  player.cash -= terms.totalPremium;
  game.marketOptionReserve! -= maxPayout;
  const option: OptionPosition = { id: terms.id, instrumentId: instrument.id, side: terms.side, role: terms.role, quantity: terms.quantity, strike: terms.strike, premium: terms.premium, createdRound: game.roundNumber, expiryRound: terms.expiryRound, collateral: 0, reserveHeld: maxPayout, maxPayout, status: 'open', exercised: false };
  player.optionPositions.push(option);
  return { success: true, action: terms.role === 'writer' ? 'write-option' : 'buy-option', option: { ...option } };
}

function openOptionForPlayer(player: ReadyPlayer, optionId: string): OptionPosition | null {
  return player.optionPositions.find(entry => entry.id === optionId && entry.status === 'open') || null;
}

function optionQuote(game: ExpansionGame, option: OptionPosition): number {
  return Number(game.marketQuotes?.[option.instrumentId]) || option.strike;
}

function optionIntrinsic(option: OptionPosition, quote: number): number {
  return option.side === 'call'
    ? Math.max(0, quote - option.strike)
    : Math.max(0, option.strike - quote);
}

function exerciseStateError(game: ExpansionGame, option: OptionPosition | null): string | null {
  if (!option) return 'That option is no longer open.';
  if (game.roundNumber > option.expiryRound) return 'That option has expired.';
  if (option.createdRound == null || game.roundNumber <= Number(option.createdRound)) return 'OPTION_TERMS_SERVER_REQUIRED';
  return null;
}

function exerciseValueError(option: OptionPosition, intrinsic: number): string | null {
  if (intrinsic <= 0) return 'This option has no exercise value at the current quote.';
  if (option.role === 'writer') return 'Writers cannot exercise their own option.';
  return null;
}

function exerciseOption(game: ExpansionGame, player: ExpansionPlayer, optionId: string): OrderResult {
  ensurePlayerMarketState(player);
  const option = openOptionForPlayer(player, optionId);
  const stateError = exerciseStateError(game, option);
  if (stateError) return { success: false, error: stateError };
  // A successful state check guarantees an open option.
  const held = option!;
  const quote = optionQuote(game, held);
  const intrinsic = optionIntrinsic(held, quote);
  const valueError = exerciseValueError(held, intrinsic);
  if (valueError) return { success: false, error: valueError };
  const reserveHeld = Math.max(0, Number(held.reserveHeld) || 0);
  const payout = Math.min(intrinsic * held.quantity, reserveHeld);
  ensureOptionReserve(game);
  player.cash += payout;
  game.marketOptionReserve! += reserveHeld - payout;
  held.reserveHeld = 0;
  held.collateral = 0;
  held.status = 'exercised';
  held.exercised = true;
  return { success: true, action: 'exercise-option', optionId, payout, quote };
}

function closeOption(game: ExpansionGame, player: ExpansionPlayer, optionId: string): OrderResult {
  ensurePlayerMarketState(player);
  const option = openOptionForPlayer(player, optionId);
  if (!option) return { success: false, error: 'That option is no longer open.' };
  // Expired options settle at zero through expiry, never through close:
  // without this, holding past expiry then closing extracts value.
  if (game.roundNumber > option.expiryRound) return { success: false, error: 'That option has expired.' };
  let payout = 0;
  if (option.role === 'writer') {
    player.cash += option.collateral;
    player.reservedCash = Math.max(0, player.reservedCash - option.collateral);
  } else {
    const intrinsic = optionIntrinsic(option, optionQuote(game, option));
    const reserveHeld = Math.max(0, Number(option.reserveHeld) || 0);
    // Capped by the reserve actually held for this option, not by its maxPayout.
    payout = Math.min(Math.floor(intrinsic * option.quantity * OPTION_EARLY_CLOSE_PAYOUT_RATE), reserveHeld);
    ensureOptionReserve(game);
    player.cash += payout;
    game.marketOptionReserve! += reserveHeld - payout;
  }
  option.reserveHeld = 0;
  option.collateral = 0;
  option.status = 'closed';
  return { success: true, action: 'close-position', optionId, payout };
}

function addCandidate(candidates: Candidate[], condition: boolean, candidate: Candidate): void {
  if (condition) candidates.push(candidate);
}

function hasShortInventory(player: ReadyPlayer): boolean {
  return Object.values(player.shortPositions).some(position => position.quantity > 0);
}

function openOptionPositions(player: ReadyPlayer): OptionPosition[] {
  return (player.optionPositions || []).filter(option => option.status === 'open');
}

function hasExercisableOption(options: OptionPosition[]): boolean {
  return options.some(option => option.role !== 'writer');
}

function canOpenMargin(game: ExpansionGame, player: ReadyPlayer, canOpen: boolean): boolean {
  return canOpen && complexityAllows(game, 'margin') && player.cash > MIN_CASH_TO_ADVERTISE_MARGIN_OR_OPTION;
}

function canReduceMargin(game: ExpansionGame, player: ReadyPlayer, canManage = true): boolean {
  return canManage && complexityAllows(game, 'margin') && player.marginBalance > 0 && player.cash > 0;
}

function canOpenShort(game: ExpansionGame, player: ReadyPlayer, canOpen: boolean): boolean {
  return canOpen && complexityAllows(game, 'shorting') && player.cash > MIN_CASH_TO_ADVERTISE_SHORT;
}

function canOpenOption(game: ExpansionGame, player: ReadyPlayer, canOpen: boolean): boolean {
  // Without a server pricing policy every option order fails closed
  // (OPTION_TERMS_SERVER_REQUIRED): never advertise a candidate that
  // cannot succeed.
  return canOpen && complexityAllows(game, 'derivatives') && Boolean(game.optionPricingPolicy) && player.cash > MIN_CASH_TO_ADVERTISE_MARGIN_OR_OPTION;
}

function forceShortBuyIn(game: ExpansionGame, player: ReadyPlayer, { id, position, quantity, inventory }: ShortDisposition & { quantity: number }): OrderSuccess {
  // Forced buy-in remains authoritative even when the player cannot fund the
  // quote. Consume available cash/collateral, record the shortfall, return
  // the borrowed units, and remove the position so it cannot be reused.
  const quote = Number(game.marketQuotes?.[id]) || Number(position.entryQuote) || 0;
  const gross = quote * quantity;
  const fee = tradeFee(gross);
  // The accrued borrow fee must not vanish with the position: charge the
  // prorated portion exactly as the voluntary cover path does.
  const feePortion = Math.ceil(Number(position.borrowFee || 0) * (quantity / Math.max(1, Number(position.quantity) || 0)));
  const total = gross + fee + feePortion;
  const collateral = Math.min(
    nonNegativeNumber(position.collateral),
    nonNegativeNumber(player.reservedCash)
  );
  const cashRequired = Math.max(0, total - collateral);
  const cashBefore = nonNegativeNumber(player.cash);
  const cashUsed = Math.min(cashBefore, cashRequired);
  player.cash = cashBefore - cashUsed + Math.max(0, collateral - total);
  player.reservedCash = nonNegativeNumber(player.reservedCash) - collateral;
  player.shortDefaultDebt = nonNegativeNumber(player.shortDefaultDebt) + Math.max(0, cashRequired - cashUsed);
  inventory[id] = nonNegativeNumber(inventory[id]) + quantity;
  delete player.shortPositions[id];
  // The forced close retires the position, so the open-time fee it carried is
  // spent with it and must not be charged again on a later cover.
  if (player.shortOpeningFees) delete player.shortOpeningFees[id];
  return { success: true, action: 'short-buy-in-default', shortfall: Math.max(0, cashRequired - cashUsed) };
}

function requestedShortDefaultAmount(requestedAmount: unknown, outstanding: number): number {
  if (requestedAmount === null || requestedAmount === undefined) return outstanding;
  return Number(requestedAmount);
}

function availableShortDefaultCash(game: ExpansionGame, player: ExpansionPlayer, cash: number): number {
  if (typeof game?.spendableCash !== 'function') return cash;
  const spendable = Math.max(0, Math.floor(Number(game.spendableCash(player)) || 0));
  return Math.min(cash, spendable);
}

// A forced buy-in can leave a bounded cash shortfall. Keep it collectible as
// an explicit obligation; callers may invoke this path on a later turn or
// before opening another market position.
function settleShortDefault(game: ExpansionGame, player: ExpansionPlayer, requestedAmount: unknown = null): OrderResult {
  ensurePlayerMarketState(player);
  const outstanding = Math.max(0, Math.floor(Number(player.shortDefaultDebt) || 0));
  const parsedRequested = requestedShortDefaultAmount(requestedAmount, outstanding);
  if (!Number.isInteger(parsedRequested) || parsedRequested <= 0) return { success: false, error: 'Short-default repayment must be a positive whole amount.' };
  const due = Math.min(outstanding, Math.floor(parsedRequested));
  // A leading auction bid is reserved cash: repaying the buy-in must not void it.
  const cash = Math.max(0, Math.floor(Number(player.cash) || 0));
  const available = availableShortDefaultCash(game, player, cash);
  const paid = Math.min(available, due);
  player.cash = cash - paid;
  player.shortDefaultDebt = outstanding - paid;
  const remaining = player.shortDefaultDebt;
  if (paid > 0) game?.feedMessage?.(`${player.nickname || 'Player'} paid $${paid} toward short buy-in debt.`);
  return { success: true, action: remaining ? 'short-default-payment' : 'short-default-settled', paid, remaining };
}

function settleShortPosition(game: ExpansionGame, player: ReadyPlayer, { id, position, inventory }: ShortDisposition): OrderResult {
  const quantity = Math.max(0, Number(position?.quantity) || 0);
  if (!quantity) return { success: true, action: 'short-empty' };
  const instrument = game.marketInstruments?.find(entry => entry.id === id);
  const settlement = { id, position, quantity, inventory };
  if (!instrument) return forceShortBuyIn(game, player, settlement);
  const covered = coverShort(game, player, { instrument, amount: quantity, inventory });
  return covered.success ? covered : forceShortBuyIn(game, player, settlement);
}

function marginLiquidationProceeds(game: ExpansionGame, player: ReadyPlayer): number {
  return Object.entries(player.marginPositions || {}).reduce((sum, [id, position]) => {
    const value = (Number(game.marketQuotes?.[id]) || 0) * (Number(position.quantity) || 0);
    return sum + Math.max(0, Math.floor(value * MARGIN_LIQUIDATION_RECOVERY_RATE));
  }, 0);
}

function hasMarginExposure(player: ReadyPlayer): boolean {
  return Object.keys(player.marginPositions || {}).length > 0 || Number(player.marginBalance) > 0;
}

// A forced margin sale is a realized trade, not a silent write-off: the
// proceeds sit against the cost basis of the units that were sold, and the
// difference is reported on the instrument's spot position.
function recordForcedMarginPnl(game: ExpansionGame, player: ReadyPlayer): void {
  Object.entries(player.marginPositions || {}).forEach(([id, position]) => {
    const quantity = Math.max(0, Number(position?.quantity) || 0);
    if (!quantity) return;
    const quote = Math.max(0, Number(game.marketQuotes?.[id]) || 0);
    const proceeds = Math.max(0, Math.floor(quote * quantity * MARGIN_LIQUIDATION_RECOVERY_RATE));
    const cost = (Number(position.averageCost) || 0) * quantity;
    player.marketPositions ||= {};
    const spot = player.marketPositions[id] || { quantity: 0, averageCost: 0, realizedPnl: 0 };
    spot.realizedPnl = (Number(spot.realizedPnl) || 0) + (proceeds - cost);
    player.marketPositions[id] = spot;
  });
}

function settleMarginPositions(game: ExpansionGame, player: ReadyPlayer): OrderSuccess | null {
  if (!hasMarginExposure(player)) return null;
  const proceeds = marginLiquidationProceeds(game, player);
  const debt = Math.max(0, Number(player.marginBalance) || 0);
  const collateral = Math.max(0, Number(player.marginCollateral) || 0);
  const available = proceeds + collateral;
  const repayment = Math.min(debt, available);
  player.cash = Math.max(0, Number(player.cash) || 0) + Math.max(0, available - repayment);
  const unpaid = Math.max(0, debt - repayment);
  // The liquidation closes the position, so no margin debt may survive it. Whatever the collateral and sale could not cover stays owed
  // to the house as an explicit obligation; dropping it would hand the seat money it never earned.
  player.shortDefaultDebt = nonNegativeNumber(player.shortDefaultDebt) + unpaid;
  player.marginBalance = 0;
  player.marginMaintenance = 0;
  player.marginCollateral = 0;
  player.reservedCash = Math.max(0, Number(player.reservedCash) - collateral);
  recordForcedMarginPnl(game, player);
  player.marginPositions = {};
  return { success: true, action: 'margin-liquidation', proceeds, collateral, repayment, remaining: unpaid };
}

function settleOptionOnExit(game: ExpansionGame, player: ReadyPlayer, option: OptionPosition): string {
  if (option.role === 'writer') {
    const collateral = Math.max(0, Number(option.collateral) || 0);
    player.cash = Math.max(0, Number(player.cash) || 0) + collateral;
    player.reservedCash = Math.max(0, Number(player.reservedCash) - collateral);
  } else {
    ensureOptionReserve(game);
    const reserveHeld = Math.max(0, Number(option.reserveHeld) || 0);
    // A buyer option still worth its intrinsic value is paid out of the
    // reserve it already holds; the unused part returns to the house. An
    // option past its expiry is worthless, exactly as expiry settles it.
    const expired = Number(game.roundNumber) > Number(option.expiryRound);
    const intrinsic = expired ? 0 : optionIntrinsic(option, optionQuote(game, option));
    const payout = Math.min(intrinsic * (Number(option.quantity) || 0), reserveHeld);
    player.cash = Math.max(0, Number(player.cash) || 0) + payout;
    game.marketOptionReserve! += reserveHeld - payout;
  }
  option.reserveHeld = 0;
  option.collateral = 0;
  option.status = 'closed';
  return 'option-close';
}

function liquidateAllMarketPositions(game: ExpansionGame, player: ExpansionPlayer, inventory: Inventory = {}) {
  ensurePlayerMarketState(player);
  const actions: string[] = [];
  player.optionPositions.forEach(option => {
    if (option.status !== 'open') return;
    actions.push(settleOptionOnExit(game, player, option));
  });
  const margin = settleMarginPositions(game, player);
  if (margin) actions.push(margin.action);
  Object.entries({ ...(player.shortPositions || {}) }).forEach(([id, position]) => {
    const result = settleShortPosition(game, player, { id, position, inventory });
    if (result.success && result.action !== 'short-empty') actions.push(result.action);
  });
  return { success: true, actions };
}

function expireOption(game: ExpansionGame, player: ReadyPlayer, option: OptionPosition): string {
  if (option.role === 'writer') {
    player.cash += Math.max(0, Number(option.collateral) || 0);
    player.reservedCash = Math.max(0, player.reservedCash - (Number(option.collateral) || 0));
  } else {
    ensureOptionReserve(game);
    game.marketOptionReserve! += Math.max(0, Number(option.reserveHeld) || 0);
  }
  option.reserveHeld = 0;
  option.collateral = 0;
  option.status = 'expired';
  return 'option-expiry';
}

function expiredOptionActions(game: ExpansionGame, player: ReadyPlayer): string[] {
  return player.optionPositions
    .filter(option => option.status === 'open' && game.roundNumber > option.expiryRound)
    .map(option => expireOption(game, player, option));
}

function marginForceLiquidation(game: ExpansionGame, player: ReadyPlayer): string[] {
  if (!(player.marginBalance > 0 && player.marginMaintenance > 0)) return [];
  if (marginEquity(game, player) >= player.marginMaintenance) return [];
  settleMarginPositions(game, player);
  return ['margin-liquidation'];
}

function forcedShortActions(game: ExpansionGame, player: ReadyPlayer, inventory: Inventory): string[] {
  const actions: string[] = [];
  Object.entries(player.shortPositions).forEach(([id, position]) => {
    const quote = Number(game.marketQuotes?.[id]) || position.entryQuote;
    if (quote <= position.entryQuote * FORCED_SHORT_BUY_IN_MULTIPLE) return;
    const result = settleShortPosition(game, player, { id, position, inventory });
    if (result.success && result.action !== 'short-empty') actions.push(result.action);
  });
  return actions;
}

function forceLiquidate(game: ExpansionGame, player: ExpansionPlayer, inventory: Inventory): string[] {
  ensurePlayerMarketState(player);
  const actions = expiredOptionActions(game, player);
  actions.push(...marginForceLiquidation(game, player));
  actions.push(...forcedShortActions(game, player, inventory));
  return actions;
}

function expansionCandidates(game: ExpansionGame, player: ExpansionPlayer): Candidate[] {
  ensurePlayerMarketState(player);
  const candidates: Candidate[] = [];
  const canOpen = Number(player.marketActionsThisTurn) < 1;
  addCandidate(candidates, canOpenMargin(game, player, canOpen), { id: 'market:open-margin', kind: 'open-margin', score: 4 });
  addCandidate(candidates, canReduceMargin(game, player, canOpen), { id: 'market:reduce-margin', kind: 'reduce-margin', score: 9 });
  addCandidate(candidates, canOpenShort(game, player, canOpen), { id: 'market:open-short', kind: 'open-short', score: 3 });
  addCandidate(candidates, canOpen && hasShortInventory(player), { id: 'market:cover-short', kind: 'cover-short', score: 10 });
  addCandidate(candidates, canOpenOption(game, player, canOpen), { id: 'market:open-option', kind: 'open-option', score: 2 });
  const openOptions = openOptionPositions(player);
  addCandidate(candidates, canOpen && hasExercisableOption(openOptions), { id: 'market:exercise-option', kind: 'exercise-option', score: 8 });
  const option = openOptions[0];
  addCandidate(candidates, canOpen && Boolean(option), { id: 'market:close-position:' + option?.id, kind: 'close-position', optionId: option?.id, score: 7 });
  return candidates;
}

export {
  COMPLEXITY_RANK,
  MARGIN_COLLATERAL_RATE,
  MARGIN_MAINTENANCE_RATE,
  OPTION_RESERVE_INITIAL,
  SHORT_BORROW_FEE_RATE,
  SHORT_COLLATERAL_RATE,
  STARTING_SHORT_INVENTORY,
  complexityAllows,
  coverShort,
  closeOption,
  expansionCandidates,
  expansionGuard,
  exerciseOption,
  forceLiquidate,
  integerAmount,
  liquidateAllMarketPositions,
  maintenanceDue,
  marketInstrument,
  openMargin,
  openOption,
  openShort,
  reduceMargin,
  settleShortDefault
};
