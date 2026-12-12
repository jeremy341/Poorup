export interface MarketPlayer {
  id: string | number; bankrupt?: boolean; disconnected?: boolean; marketActionsThisTurn?: number; shortDefaultDebt?: number;
  cash: number; crisisMarketBuys: Record<string, {quote: number; roundNumber: number}>; crisisMarketProfit?: boolean;
}
export interface MarketQuotePoint {round: number; quotes: Record<string, number>; eventId: string | null}
export interface MarketGame {
  settings: {market?: boolean}; started?: boolean; currentPlayerId?: string | number; roundNumber: number; marketRound: number;
  marketQuotes: Record<string, number>; marketQuoteHistory?: MarketQuotePoint[];
  marketModifierEventKey?: string | null; globalEvent?: {phase?: string; id: string; startedRound?: number} | null;
  pendingPayment?: unknown; auction?: unknown; pendingPurchaseOffer?: unknown; pendingSponsoredPurchase?: unknown;
  pendingTrade?: unknown; pendingPlayerContract?: unknown;
  marginMaintenanceDue?: (player: MarketPlayer) => unknown;
  activeEventEffects(): {tradingEnabled?: boolean; marketVolatility?: number; marketPriceMultiplier?: number};
  hasLoanBackedCash(player: MarketPlayer): boolean;
}
type TableObligationState = Pick<MarketGame, 'pendingPayment' | 'auction' | 'pendingPurchaseOffer' | 'pendingSponsoredPurchase' | 'pendingTrade' | 'pendingPlayerContract'>;

// Every discretionary economy action is paused while one of these table flows is unresolved.
export function tableObligationPending(game: TableObligationState): boolean {
  return Boolean(game.pendingPayment || game.auction || game.pendingPurchaseOffer || game.pendingSponsoredPurchase || game.pendingTrade || game.pendingPlayerContract);
}

type MarketOrderGate = {
  game: MarketGame; player: MarketPlayer | null | undefined; instrument?: unknown; direction: string; amount: number;
};
export interface MarketOrderContext {
  game: MarketGame; player: MarketPlayer; amount: number; gross: number; fee: number; id: string; quote: number;
  position: { averageCost: number; quantity: number; realizedPnl: number };
}
type MarketRejection = { success: false; error: string };
interface MarketGuard { test(game: MarketGame, player: MarketOrderGate['player'], ctx: MarketOrderGate): unknown; error: string }
// Index market: the quote drift ladder (advanceMarket), the order-validation gate chain, and the buy and sell legs that move cash.
// Pure: the order legs receive a context object and mutate only the GameState and player they are handed.
import { randomFloat } from './random.js';

// Share of an order's gross value charged as a trade fee (the engine rounds it up to at least $1).
export const MARKET_FEE_RATE = 0.02;
// Each round every quote moves by a random drift within +/- this fraction (scaled by an active volatility event).
const MARKET_BASE_SPREAD = 0.06;
const MARKET_MIN_QUOTE = 10;
const MARKET_ORDER_MAX_QUANTITY = 1000;
export const MARKET_HISTORY_MAX_POINTS = 128;
const MARKET_SIDES = ['buy', 'sell'];
export const MARKET_INSTRUMENTS = ([
  ['brazil', 'HOUSING MARKET', 100], ['ghana', 'AGRICULTURE', 100], ['thailand', 'CONSUMER GOODS', 100],
  ['japan', 'TECHNOLOGY', 100], ['netherlands', 'TRADE & LOGISTICS', 100], ['canada', 'ENERGY & RESOURCES', 100],
  ['switzerland', 'FINANCIAL SERVICES', 100], ['singapore', 'TOURISM & HOSPITALITY', 100],
  ['airports', 'AIR TRANSPORT', 100], ['utilities', 'PUBLIC UTILITIES', 100], ['property', 'CONSTRUCTION & MATERIALS', 100]
] as [string, string, number][]).map(([id, name, price]) => ({ id, name, price }));

// Order gates run in listed order, so the first failing check names the error;
// server/contracts-market.test.js pins every string.
export const MARKET_ORDER_GUARDS: MarketGuard[] = [
  { test: game => !game.settings.market, error: 'Market access is off for this room.' },
  { test: (game, player) => !game.started || !player || player.bankrupt || player.disconnected, error: 'Market access is unavailable right now.' },
  { test: (game, player) => player!.id !== game.currentPlayerId, error: 'Market orders are available during your turn.' },
  { test: (game, player) => (player!.marketActionsThisTurn || 0) >= 1, error: 'You have already placed a market order this turn.' },
  { test: game => tableObligationPending(game), error: 'Resolve the table obligation before trading.' },
  // A sell raises cash and lowers exposure: it is how a seat funds the
  // repayment it is being asked for, so the maintenance gate may only stop
  // orders that add risk. The side travels in the order context.
  { test: (game, player, ctx) => ctx?.direction !== 'sell' && game.marginMaintenanceDue?.(player!), error: 'Settle your margin maintenance before trading.' },
  // An unpaid short buy-in is a forced obligation to the house. The spot book honours the same check the expansion ladder applies
  // (marketExpansion.positionDebtRejection). Like the maintenance gate above, it stops new exposure only: a sell raises the cash
  // that repays the debt, so refusing it would trap the seat in the obligation it must settle.
  { test: (game, player, ctx) => ctx?.direction !== 'sell' && Number(player!.shortDefaultDebt) > 0, error: 'Settle your short buy-in debt before trading.' },
  { test: game => game.activeEventEffects().tradingEnabled === false, error: 'Market trading is paused by the active global event.' }
];

export function freshMarketQuotes() {
  return Object.fromEntries(MARKET_INSTRUMENTS.map(instrument => [instrument.id, instrument.price]));
}

function validMarketQuoteRecord(quotes: Record<string, number> | null | undefined) {
  if (!quotes || typeof quotes !== 'object' || Array.isArray(quotes)) return null;
  const ids = MARKET_INSTRUMENTS.map(instrument => instrument.id);
  if (Object.keys(quotes).length !== ids.length || ids.some(id => !Object.hasOwn(quotes, id))) return null;
  if (!ids.every(id => Number.isInteger(quotes[id]) && quotes[id] > 0)) return null;
  return Object.fromEntries(ids.map(id => [id, quotes[id]]));
}

function validMarketQuoteHistoryPoint(point: MarketQuotePoint | null | undefined): MarketQuotePoint | null {
  if (!point) return null;
  const quotes = validMarketQuoteRecord(point.quotes);
  if (!quotes) return null;
  if (!Number.isInteger(point?.round) || point.round < 0) return null;
  if (point.eventId !== null && typeof point.eventId !== 'string') return null;
  return { round: point.round, quotes, eventId: point.eventId };
}

function fallbackMarketQuoteHistoryPoint(game: MarketGame): MarketQuotePoint {
  const quotes = freshMarketQuotes();
  for (const id of Object.keys(quotes)) {
    const quote = game.marketQuotes?.[id];
    if (Number.isInteger(quote) && quote > 0) quotes[id] = quote;
  }
  const round = Number.isInteger(game.marketRound) && game.marketRound >= 0 ? game.marketRound : 0;
  return { round, quotes, eventId: null };
}

export function marketQuoteHistorySnapshot(game: MarketGame) {
  const history = Array.isArray(game.marketQuoteHistory) ? game.marketQuoteHistory : [];
  const validated = history.flatMap(point => {
    const validPoint = validMarketQuoteHistoryPoint(point);
    return validPoint ? [validPoint] : [];
  }).slice(-MARKET_HISTORY_MAX_POINTS);
  if (validated.length) return validated;
  return [fallbackMarketQuoteHistoryPoint(game)];
}

export function createMarketQuotePoint(game: Pick<MarketGame, 'marketQuotes' | 'marketRound'>, round = game.marketRound, eventId: string | null = null) {
  const quotes = validMarketQuoteRecord(game.marketQuotes) || freshMarketQuotes();
  return {
    round: Number.isInteger(round) && round >= 0 ? round : 0,
    quotes,
    eventId: typeof eventId === 'string' ? eventId : null
  };
}

function marketSpread(game: MarketGame) {
  const volatility = Number(game.activeEventEffects().marketVolatility);
  if (Number.isFinite(volatility) && volatility > 0) return MARKET_BASE_SPREAD * volatility;
  return MARKET_BASE_SPREAD;
}

function marketPriceModifier(game: MarketGame) {
  const eventMultiplier = Number(game.activeEventEffects().marketPriceMultiplier);
  if (Number.isFinite(eventMultiplier) && eventMultiplier > 0) return eventMultiplier;
  return 1;
}

export function advanceMarket(game: MarketGame) {
  if (!game.settings.market) return;
  game.marketRound += 1;
  const spread = marketSpread(game);
  const event = game.globalEvent?.phase === 'active' ? game.globalEvent : null;
  const eventKey = event ? `${event.id}:${event.startedRound || 0}` : null;
  const modifier = eventKey && game.marketModifierEventKey !== eventKey ? marketPriceModifier(game) : 1;
  game.marketModifierEventKey = eventKey;
  Object.keys(game.marketQuotes).forEach((id) => {
    const drift = (randomFloat() * (spread * 2)) - spread;
    game.marketQuotes[id] = Math.max(MARKET_MIN_QUOTE, Math.round(game.marketQuotes[id] * (1 + drift) * modifier));
  });
}

function unknownMarketOrder(ctx: MarketOrderGate) {
  if (!ctx.instrument) return true;
  return !MARKET_SIDES.includes(ctx.direction);
}

function invalidMarketQuantity(amount: number) {
  if (!Number.isInteger(amount)) return true;
  if (amount < 1) return true;
  return amount > MARKET_ORDER_MAX_QUANTITY;
}

export function marketOrderRejection(ctx: MarketOrderGate): MarketRejection | null {
  const guard = MARKET_ORDER_GUARDS.find(entry => entry.test(ctx.game, ctx.player, ctx));
  if (guard) return { success: false, error: guard.error };
  if (unknownMarketOrder(ctx)) return { success: false, error: 'Choose a valid market order.' };
  if (invalidMarketQuantity(ctx.amount)) return { success: false, error: 'Quantity must be between 1 and 1,000.' };
  return null;
}

function recordCrisisBuy(ctx: MarketOrderContext) {
  const eventMultiplier = Number(ctx.game.activeEventEffects().marketPriceMultiplier);
  if (ctx.game.globalEvent?.phase !== 'active') return;
  if (!Number.isFinite(eventMultiplier)) return;
  if (eventMultiplier >= 1) return;
  ctx.player.crisisMarketBuys[ctx.id] ||= { quote: ctx.quote, roundNumber: ctx.game.roundNumber };
}

export function applyMarketBuy(ctx: MarketOrderContext): MarketRejection | null {
  const total = ctx.gross + ctx.fee;
  if (ctx.player.cash < total) return { success: false, error: 'Not enough cash for this order.' };
  if (ctx.game.hasLoanBackedCash(ctx.player)) return { success: false, error: 'Loan-backed cash cannot be used for market orders.' };
  const { position } = ctx;
  ctx.player.cash -= total;
  position.averageCost = ((position.averageCost * position.quantity) + ctx.gross + ctx.fee) / (position.quantity + ctx.amount);
  position.quantity += ctx.amount;
  recordCrisisBuy(ctx);
  return null;
}

function recordCrisisProfit(ctx: MarketOrderContext) {
  const crisisBuy = ctx.player.crisisMarketBuys?.[ctx.id];
  if (!crisisBuy) return;
  if (ctx.quote <= Number(crisisBuy.quote || 0)) return;
  if (ctx.game.globalEvent?.phase === 'active') return;
  ctx.player.crisisMarketProfit = true;
  delete ctx.player.crisisMarketBuys[ctx.id];
}

export function applyMarketSell(ctx: MarketOrderContext): MarketRejection | null {
  const { position } = ctx;
  if (position.quantity < ctx.amount) return { success: false, error: 'You do not hold enough of this index.' };
  ctx.player.cash += ctx.gross - ctx.fee;
  position.realizedPnl += (ctx.quote - position.averageCost) * ctx.amount - ctx.fee;
  position.quantity -= ctx.amount;
  recordCrisisProfit(ctx);
  if (!position.quantity) {
    position.averageCost = 0;
    // A flat position keeps no crisis reference: the next crisis buy starts fresh.
    if (ctx.player.crisisMarketBuys) delete ctx.player.crisisMarketBuys[ctx.id];
  }
  return null;
}
