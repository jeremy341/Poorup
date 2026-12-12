import { playerFinanceEnabled } from './financeRules.js';
// Contract terms a bot will sign (as borrower or equity seller) or lend on (as lender). One module keeps the
// borrower gate, lender gate, AI candidate list, counter builder and proposal templates reading the same numbers.
// Gates keep lending bounded and protect construction plans. Accepted legacy debts still repay normally; new agreements need the Advanced finance module, current rule metadata and supported terms.
import { deedValue, ownedInGroup, MONOPOLY_PREMIUM_NUM, MONOPOLY_PREMIUM_DEN } from './botTradeValuation.js';
import { finiteNumber } from './numberUtils.js';
import { isLivePlayer } from './playerPresence.js';


import type { FinanceGame } from './financeRules.js';

type SeatId = string | number;
type ValuationGame = NonNullable<Parameters<typeof deedValue>[0]>;
type PolicyTile = NonNullable<Parameters<typeof deedValue>[1]>;
type MaybeTile = PolicyTile | null | undefined;
type PolicySeat = { id: SeatId; cash?: unknown; bankrupt?: boolean; disconnected?: boolean };
type MaybeSeat = PolicySeat | null | undefined;
type ReserveGame = { settings?: { startingCash?: unknown } | null };
export type TableObligations = {
  auction?: unknown; pendingPurchaseOffer?: unknown; pendingSponsoredPurchase?: unknown; pendingTrade?: unknown;
};
type PolicyGame = FinanceGame & ReserveGame & Omit<ValuationGame, 'getPlayerById'> & {
  getPlayerById?(playerId: SeatId): MaybeSeat;
  spendableCash?(player: PolicySeat): unknown;
  hasLoanBackedCash?(player: PolicySeat): unknown;
};
type MaybeGame = PolicyGame | null | undefined;
type PolicyOffer = {
  toPlayerId?: SeatId;
  kind?: unknown;
  rulesVersion?: unknown;
  amount?: unknown;
  totalDue?: unknown;
  premiumRate?: unknown;
  durationRounds?: unknown;
  collateralTileIndices?: unknown;
  collateralTileIndex?: unknown;
  propertyIndex?: unknown;
  equityShare?: unknown;
  permanent?: unknown;
  equityControl?: unknown;
};
type MaybeOffer = PolicyOffer | null | undefined;
type LenderContext = { lender?: MaybeSeat; game?: MaybeGame };

// A borrower must be able to clear what it owes from the cash it holds.
export const CONTRACT_REPAY_RATIO = 0.8;

// As a borrower a bot has no use for expensive money: it signs only interest-free
// loans, so nobody can earn interest by lending to a bot, and it wants enough
// rounds to schedule the repayment.
export const BORROW_MAX_PREMIUM_PERCENT = 0;
export const BORROW_MIN_ROUNDS = 3;
// Pledged deeds may be worth at most this multiple of the money received.
export const COLLATERAL_MAX_COVER = 1.5;

// As a lender a bot keeps its own proposals' shape: a priced, short, bounded loan.
export const LEND_MIN_PREMIUM_PERCENT = 20;
export const LEND_MAX_ROUNDS = 5;
export const LEND_MAX_PRINCIPAL = 300;

// Cash a lending bot keeps back after funding a contract.
export function contractReserve(game?: ReserveGame | null) {
  return Math.max(180, Number(game?.settings?.startingCash || 1500) * 0.2);
}

// The table obligations the engine refuses to work around: an open auction, purchase offer, sponsored purchase or
// another trade (contractLogic.js TABLE_OBLIGATION_FIELDS, minus the contract being answered). A pending payment is not one of them:
// the engine settles a parked debt with the money. One predicate shared by the proposal and counter builders, so a bot never offers a refused deal.
export const TABLE_OBLIGATION_FIELDS = Object.freeze([
  'auction', 'pendingPurchaseOffer', 'pendingSponsoredPurchase', 'pendingTrade'
] as const);

export function tableObligationOpen(game?: TableObligations | null) {
  if (!game) return false;
  return TABLE_OBLIGATION_FIELDS.some(field => Boolean(game[field]));
}

// The cash a seat may actually spend: the leading bid of an open auction is
// reserved, so it is not money to promise (auctionApi.spendableCash).
function spendableOf(game: MaybeGame, player: MaybeSeat) {
  if (!player) return 0;
  if (typeof game?.spendableCash === 'function') return Number(game.spendableCash(player)) || 0;
  return Number(player.cash) || 0;
}

// Loan-backed cash may not fund a contract (contractLogic.js).
function loanBackedCash(game: MaybeGame, player: MaybeSeat) {
  if (!player) return false;
  if (typeof game?.hasLoanBackedCash === 'function') return Boolean(game.hasLoanBackedCash(player));
  return false;
}

// The engine activates a contract only when the lender can still fund it:
// alive, holding the money, not lending it twice, and not having it reserved
// by an open auction (contractLogic.js acceptContract).
function lenderCanFund(game: MaybeGame, lender: MaybeSeat, amount: number) {
  if (!isLivePlayer(lender)) return false;
  if (Number(lender!.cash || 0) < amount) return false;
  if (loanBackedCash(game, lender)) return false;
  return spendableOf(game, lender) >= amount;
}

function tileAt(game: MaybeGame, index: unknown): MaybeTile {
  return typeof game?.getTile === 'function' ? game.getTile(Number(index)) : null;
}

function pledgedTiles(game: MaybeGame, offer: MaybeOffer): PolicyTile[] {
  const indices = Array.isArray(offer?.collateralTileIndices) && offer.collateralTileIndices.length
    ? offer.collateralTileIndices
    : offer?.collateralTileIndex != null ? [offer.collateralTileIndex] : [];
  return indices.map(index => tileAt(game, index)).filter(Boolean) as PolicyTile[];
}

// A deed the bot already completes, or is one short of completing, is never
// pledged or sold into equity: losing it breaks the set it is building.
function endangersSet(game: MaybeGame, bot: PolicySeat, tile: MaybeTile) {
  if (!tile?.group) return false;
  const { owned, total } = ownedInGroup(game, bot.id, tile.group);
  return total > 1 && owned >= total - 1;
}

// Equity value gate: never pledge rent equity below 2x traffic-adjusted deed
// value, pro-rated by share.
export function equityMinimumPrice(game: MaybeGame, offer: MaybeOffer, tile: MaybeTile) {
  const share = Math.max(5, Math.min(100, Math.floor(Number(offer?.equityShare) || 5)));
  return Math.ceil(share / 100 * deedValue(game, tile) * MONOPOLY_PREMIUM_NUM / MONOPOLY_PREMIUM_DEN);
}

function premiumPercent(offer: PolicyOffer, principal: number, due: number) {
  if (offer.premiumRate != null && Number.isFinite(Number(offer.premiumRate))) return Number(offer.premiumRate);
  return principal > 0 ? Math.max(0, (due - principal) / principal * 100) : 0;
}

// The repayment must come from cash the bot can actually spend (an open
// auction reserves the leading bid), at no premium, over enough rounds to schedule.
function loanPricingAcceptable(offer: PolicyOffer, bot: MaybeSeat, game: MaybeGame, principal: number, due: number) {
  if (due > spendableOf(game, bot) * CONTRACT_REPAY_RATIO) return false;
  if (premiumPercent(offer, principal, due) > BORROW_MAX_PREMIUM_PERCENT) return false;
  return finiteNumber(offer.durationRounds, BORROW_MIN_ROUNDS) >= BORROW_MIN_ROUNDS;
}

// The lender must still be able to fund the contract when the engine
// activates it: alive, holding the money, not lending it twice, and not
// having it reserved by an open auction. The pledged deeds must not break the
// borrower's own set, and must not cover more than the money received.
function loanCollateralAcceptable(game: MaybeGame, offer: PolicyOffer, bot: PolicySeat, lender: MaybeSeat, principal: number) {
  if (!lenderCanFund(game, lender, principal)) return false;
  const pledged = pledgedTiles(game, offer);
  if (pledged.some(tile => endangersSet(game, bot, tile))) return false;
  const cover = pledged.reduce((sum, tile) => sum + deedValue(game, tile), 0);
  return cover <= principal * COLLATERAL_MAX_COVER;
}

function loanTermsAcceptable(offer: PolicyOffer, bot: MaybeSeat, { lender, game }: LenderContext) {
  if (!lender || lender.bankrupt || lender.disconnected) return false;
  if (!isLivePlayer(bot)) return false;
  const principal = finiteNumber(offer.amount);
  const due = finiteNumber(offer.totalDue, principal);
  if (!(principal > 0)) return false;
  if (!loanPricingAcceptable(offer, bot, game, principal, due)) return false;
  if (!game) return true;
  return loanCollateralAcceptable(game, offer, bot!, lender, principal);
}

// New rent shares are finite, passive rights to rent. The owner can build
// throughout the term; a completed set alone does not make the right unsafe.
function equityTermsAcceptable(game: PolicyGame, offer: PolicyOffer, bot: MaybeSeat) {
  if (!isLivePlayer(bot)) return false;
  if (offer.permanent === true || offer.equityControl !== 'passive') return false;
  if (!Number.isInteger(offer.durationRounds) || (offer.durationRounds as number) < 1 || (offer.durationRounds as number) > 20) return false;
  const tile = tileAt(game, offer.propertyIndex);
  if (!tile) return false;
  return finiteNumber(offer.amount) >= equityMinimumPrice(game, offer, tile);
}

// The bot is the recipient of `offer` (borrower, or the owner selling equity). Equity-transfer offers ask a bot to buy an
// existing slice, which no bot code prices (the coverage table lists it as human-only), and unknown kinds are declined.
export function borrowerAcceptsContract(offer: MaybeOffer, bot: MaybeSeat, { lender = null, game = null }: LenderContext = {}) {
  if (game && (!playerFinanceEnabled(game) || offer?.rulesVersion !== 2)) return false;
  switch (offer?.kind) {
    case 'loan': return loanTermsAcceptable(offer, bot, { lender, game });
    case 'equity': return Boolean(game) && equityTermsAcceptable(game!, offer, bot);
    default: return false;
  }
}

// The bot proposed the contract and a counter came back. Take it only when it is
// still a loan the bot would have offered: priced, short, bounded, and funded
// without touching the lending reserve.
// The counter keeps the bot's own lending shape: a bounded principal, a priced premium, and a short term.
function counterTermsAcceptable(offer: PolicyOffer) {
  const amount = finiteNumber(offer.amount);
  if (!(amount > 0) || amount > LEND_MAX_PRINCIPAL) return false;
  if (finiteNumber(offer.premiumRate) < LEND_MIN_PREMIUM_PERCENT) return false;
  const rounds = finiteNumber(offer.durationRounds);
  return rounds >= 1 && rounds <= LEND_MAX_ROUNDS;
}

// A borrower seat that is dead cannot receive the principal. An unknown borrower is not checked here.
function counterBorrowerSeatOpen(game: MaybeGame, offer: PolicyOffer) {
  const borrower = typeof game?.getPlayerById === 'function' ? game.getPlayerById(offer.toPlayerId!) : null;
  return !borrower || isLivePlayer(borrower);
}

export function lenderAcceptsCounter(game: MaybeGame, bot: MaybeSeat, offer: MaybeOffer) {
  if (!playerFinanceEnabled(game) || offer?.rulesVersion !== 2 || offer.kind !== 'loan') return false;
  if (!counterTermsAcceptable(offer)) return false;
  if (!isLivePlayer(bot)) return false;
  // The engine activates the contract only from cash the bot can actually
  // spend, and never from loan-backed cash (contractLogic.js acceptContract).
  if (loanBackedCash(game, bot)) return false;
  if (!counterBorrowerSeatOpen(game, offer)) return false;
  return spendableOf(game, bot) - finiteNumber(offer.amount) >= contractReserve(game);
}
