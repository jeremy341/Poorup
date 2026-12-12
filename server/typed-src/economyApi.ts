// The two wager economies as a prototype mixin: the roulette casino and the index market, plus the shared transaction-replay cache
// and the economy snapshot both flows return to the client. gameLogic.js assigns this object onto GameState.prototype.
// casino-bankruptcy and contracts-market tests pin every guard string, fee rounding and ledger shape.
import crypto from 'crypto';
import { randomInt } from './random.js';
import {
  MARKET_FEE_RATE,
  MARKET_INSTRUMENTS,
  advanceMarket as stepMarketQuotes,
  applyMarketBuy as marketBuyLeg,
  applyMarketSell as marketSellLeg,
  marketQuoteHistorySnapshot,
  marketOrderRejection as rejectMarketOrder,
  tableObligationPending as hasPendingTableObligation,
  type MarketGame,
  type MarketPlayer
} from './marketLogic.js';
import { hasLoanBackedCash as cashIsLoanBacked } from './loanLogic.js';
import { normalizeRequestId } from '../requestId.js';
import {
  coverShort,
  complexityAllows,
  expansionCandidates,
  expansionGuard,
  exerciseOption,
  closeOption,
  forceLiquidate,
  integerAmount,
  maintenanceDue,
  marketInstrument,
  openMargin,
  openOption,
  openShort,
  reduceMargin,
  settleShortDefault,
  type MarketInventoryState
} from './marketExpansion.js';

export type SeatId = string | number;
type TransactionKey = string | null;
type MaybePlayer = EconomyPlayer | null | undefined;
type Color = 'red' | 'black' | 'green';
export type Instrument = typeof MARKET_INSTRUMENTS[number];
type MarketPosition = { quantity: number; averageCost: number; realizedPnl: number };
type MarketPlan = { quote: number; gross: number; fee: number; amount: number };
type EconomyEffects = ReturnType<MarketGame['activeEventEffects']> & { casinoMaxBet?: unknown; casinoEntryFee?: unknown };
type CasinoLimits = { maxBet: number; entryFee: number };
type CasinoTally = { amount: number; net: number; entryFee: number; cashBefore: number };
type CasinoResult = { playerId: SeatId; color: string; pocket: number; resultColor: Color; net: number; roundNumber: number };
type CasinoReceipt = Omit<CasinoResult, 'playerId'> & { transactionId: string; stake: number; createdAt: string };
type MarketLedgerEntry = {
  playerId: SeatId; transactionId: string; createdAt: string;
  roundNumber?: number; instrumentId?: string; side?: string;
  quantity?: number; quote?: number; fee?: number;
};

export interface EconomyPlayer extends MarketPlayer, MarketInventoryState {
  nickname: string;
  bankLoan?: { status: string } | null;
  casinoNet: number;
  casinoMaxStake?: number;
  casinoTotalStaked?: number;
  casinoAllIn?: boolean;
  casinoOneDollar?: boolean;
  casinoBetsThisRound?: number;
  casinoLedger?: CasinoReceipt[];
  marketTrades?: number;
}

type EconomyState = { casino: ReturnType<typeof casinoSnapshot>; market: ReturnType<typeof marketSnapshot> };
type EconomyFailure = { success: false; error: string; code?: string };
export type EconomySuccess = {
  success: true;
  economy?: EconomyState;
  amount?: number;
  action?: string;
  [field: string]: unknown;
};
export type EconomyResult = EconomySuccess | EconomyFailure;
export type OptionOrder = { instrumentId?: unknown; requestId?: unknown; quantity?: unknown; [field: string]: unknown };

interface MarketRequest {
  player: MaybePlayer;
  instrument?: Instrument;
  id: string;
  direction: string;
  amount: number;
  key: TransactionKey;
}
interface ExecutableOrder extends MarketRequest {
  player: EconomyPlayer;
  instrument: Instrument;
}
type MarketLeg = (player: EconomyPlayer, id: string, position: MarketPosition, order: MarketPlan) => EconomyFailure | null;

export interface EconomyGame extends MarketGame {
  players: EconomyPlayer[];
  settings: MarketGame['settings'] & { casino?: boolean; marketComplexity?: string };
  casinoLastResult?: CasinoResult | null;
  casinoLedger: (CasinoReceipt & { playerId: SeatId })[];
  marketLedger: MarketLedgerEntry[];
  marketShortInventory?: Record<string, number>;
  marketOptionReserve?: number;
  economyTransactions: { get(key: string): EconomyResult | undefined; set(key: string, result: EconomyResult): unknown };
  activeEventEffects(): EconomyEffects;
  globalEventActive?(kind: string): unknown;
  getPlayerById(id: SeatId): MaybePlayer;
  getPlayerBySocket(id: string): MaybePlayer;
  feedMessage(message: string): void;
  recordTelemetryEvent?(kind: string, fields: Record<string, unknown>): void;
  casinoLimits(): CasinoLimits;
  casinoBetRejection(player: MaybePlayer, choice: string, amount: number): string | null;
  casinoSessionRejection(player: MaybePlayer): string | null;
  casinoSessionBlocked(player: MaybePlayer): boolean;
  casinoWagerRejection(player: EconomyPlayer, choice: string, amount: number): string | null;
  casinoStakeRejected(amount: number, limits: CasinoLimits): boolean;
  settleCasinoBet(player: EconomyPlayer, choice: string, amount: number, key: TransactionKey): EconomyResult;
  tableObligationPending(): boolean;
  applyCasinoTally(player: EconomyPlayer, bet: CasinoTally): void;
  recordCasinoLedger(player: EconomyPlayer, ledgerEntry: CasinoReceipt): void;
  economySnapshot(playerId?: SeatId | null): EconomyState;
  transactionKey(playerId: SeatId | undefined, kind: string, requestId: unknown): TransactionKey;
  cachedTransaction(key: TransactionKey): EconomyResult | null;
  cacheTransaction<T extends EconomyResult>(key: TransactionKey, result: T): T;
  marketOrderContext(socketId: string, order: unknown[]): MarketRequest;
  marketOrderRejectionFor(ctx: MarketRequest): EconomyFailure | null;
  marketOrderRejection(player: MaybePlayer, instrument: Instrument | undefined, direction: string, amount: number): EconomyFailure | null;
  executeMarketOrder(ctx: ExecutableOrder): EconomyResult;
  marketOrderPlan(instrument: Instrument, id: string, amount: number): MarketPlan;
  applyMarketBuy: MarketLeg;
  applyMarketSell: MarketLeg;
  commitMarketOrder(ctx: ExecutableOrder, position: MarketPosition, plan: MarketPlan): EconomyResult;
  recordMarketLedger(ctx: ExecutableOrder, plan: MarketPlan): void;
  creditBankCashback(player: EconomyPlayer, fees: number, reason: string): unknown;
  marketFeedLine(ctx: ExecutableOrder): string;
  marketOrderReceipt(ctx: ExecutableOrder, plan: MarketPlan): unknown;
}

const CASINO_MAX_BET = 500;
const CASINO_BET_COLORS = ['red', 'black', 'green'];
const ROULETTE_RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

// Roulette mapping: pocket 0 is green, the rest split on the classic red set.
function roulettePocketColor(pocket: number): Color {
  if (pocket === 0) return 'green';
  return ROULETTE_RED.has(pocket) ? 'red' : 'black';
}

function casinoSnapshot(game: EconomyGame, player: MaybePlayer, limits: CasinoLimits) {
  return {
    enabled: Boolean(game.settings.casino),
    maxBet: limits.maxBet,
    entryFee: limits.entryFee,
    lastResult: game.casinoLastResult ? { ...game.casinoLastResult } : null,
    net: Number(player?.casinoNet) || 0
  };
}

// marketLogic mutates position objects in place (applyMarketBuy writes into averageCost and quantity), so a shallow {...map}
// snapshot aliases live state. An already-returned snapshot, including the economy payload replayed on a duplicate requestId,
// would rewrite itself retroactively. Rebuild each entry so no snapshot shares a reference with the player's book.
function clonedPositionMap<T extends object>(map: Record<string, T> | null | undefined): Record<string, T> {
  return Object.fromEntries(Object.entries(map || {}).map(([id, position]) => [id, { ...position }]));
}

function isPersonalMarketTrade(entry: MarketLedgerEntry | null | undefined, playerId: SeatId): boolean {
  if (!entry || entry.playerId !== playerId) return false;
  if (typeof entry.instrumentId !== 'string') return false;
  if (entry.side !== 'buy' && entry.side !== 'sell') return false;
  if (!Number.isFinite(Number(entry.quantity))) return false;
  return Number.isFinite(Number(entry.quote));
}

function personalTradeSnapshot(game: EconomyGame, player: MaybePlayer) {
  if (!player) return [];
  return (game.marketLedger || [])
    .filter(entry => isPersonalMarketTrade(entry, player.id))
    .slice(0, 128)
    .map(({ roundNumber, instrumentId, side, quantity, quote, fee }) => ({
      roundNumber: Number(roundNumber) || 0,
      instrumentId: String(instrumentId || ''),
      side: side === 'sell' ? 'sell' : 'buy',
      quantity: Number(quantity) || 0,
      quote: Number(quote) || 0,
      fee: Number(fee) || 0
    }));
}

function marketMarginSnapshot(player: MaybePlayer) {
  if (!player) return null;
  return {
    balance: Number(player.marginBalance) || 0,
    maintenance: Number(player.marginMaintenance) || 0,
    collateral: Number(player.marginCollateral) || 0,
    positions: clonedPositionMap(player.marginPositions)
  };
}

function marketShortSnapshot(game: EconomyGame, player: MaybePlayer) {
  if (!player) return null;
  return {
    positions: clonedPositionMap(player.shortPositions),
    borrowable: { ...(game.marketShortInventory || {}) },
    reservedCash: Number(player.reservedCash) || 0,
    defaultDebt: Number(player.shortDefaultDebt) || 0
  };
}

function marketOptionsSnapshot(player: MaybePlayer) {
  if (!player) return [];
  return (player.optionPositions || []).map(option => ({ ...option }));
}

function marketSnapshot(game: EconomyGame, player: MaybePlayer) {
  return {
    enabled: Boolean(game.settings.market),
    round: game.marketRound,
    feeRate: MARKET_FEE_RATE,
    quotes: { ...game.marketQuotes },
    quoteHistory: marketQuoteHistorySnapshot(game),
    personalTrades: personalTradeSnapshot(game, player),
    positions: clonedPositionMap(player?.marketPositions),
    complexity: game.settings.marketComplexity || 'basic',
    margin: marketMarginSnapshot(player),
    shorts: marketShortSnapshot(game, player),
    optionReserve: Number(game.marketOptionReserve) || 0,
    options: marketOptionsSnapshot(player)
  };
}

type MarketActionEvent =
  | { action: 'open-short' | 'cover-short'; instrumentId: string; quantity: number }
  | { action: 'reduce-margin'; amount?: unknown }
  | { action: 'exercise-option' | 'close-position' };

function recordSuccessfulMarketAction(
  game: EconomyGame,
  player: EconomyPlayer,
  key: TransactionKey,
  result: EconomyResult,
  event: MarketActionEvent
): EconomyResult {
  if (!result.success) return result;
  if (event.action === 'open-short' || event.action === 'cover-short') {
    player.marketTrades = (player.marketTrades || 0) + 1;
  }
  player.marketActionsThisTurn = (player.marketActionsThisTurn || 0) + 1;
  result.economy = game.economySnapshot(player.id);
  game.recordTelemetryEvent?.('market-volatility', event);
  return game.cacheTransaction(key, result);
}

function shortTradingPause(game: EconomyGame): string | null {
  return game.globalEventActive?.('credit-freeze') || game.globalEventActive?.('bank-run')
    ? 'New short positions are paused by the active global event.'
    : null;
}

function shortInventory(game: EconomyGame): Record<string, number> {
  game.marketShortInventory ||= Object.fromEntries(MARKET_INSTRUMENTS.map(entry => [entry.id, 50]));
  return game.marketShortInventory;
}

// Short buy-in debt is a forced obligation, so this path keeps the off-turn, quota-exempt reach that marketExpansion.settleShortDefault documents.
// It skips the turn gate, quota and trading-pause check: paying an obligation is the opposite of trading, and a debt only its owner can clear must never be unreachable.
// It still shares the expansion ladder's loan-taint and session guards. Room market settings freeze at game start, so these cannot strand an obligation.
function shortDefaultRejection(game: EconomyGame, player: MaybePlayer): string | null {
  if (!game.started || !player) return 'Market access is unavailable right now.';
  if (player.bankrupt || player.disconnected) return 'Market access is unavailable right now.';
  if (game.hasLoanBackedCash?.(player)) return 'Loan-backed cash cannot fund margin, short, or option positions.';
  if (!game.settings.market) return 'Market access is off for this room.';
  if (!complexityAllows(game, 'shorting')) return 'Market complexity SHORTING is not enabled.';
  if (game.pendingPayment) return 'Resolve the table obligation before trading.';
  if (Number(player.shortDefaultDebt) <= 0) return 'There is no short buy-in debt to settle.';
  return null;
}

const economyApi = {
  casinoLimits(this: EconomyGame): CasinoLimits {
    const effects = this.activeEventEffects();
    const maxBet = Number(effects.casinoMaxBet);
    const entryFee = Number(effects.casinoEntryFee);
    return {
      maxBet: Number.isFinite(maxBet) && maxBet > 0 ? Math.min(CASINO_MAX_BET, Math.floor(maxBet)) : CASINO_MAX_BET,
      entryFee: Number.isFinite(entryFee) && entryFee > 0 ? Math.floor(entryFee) : 0
    };
  },

  transactionKey(playerId: SeatId | undefined, kind: string, requestId: unknown): TransactionKey {
    const value = normalizeRequestId(requestId);
    return value ? `${playerId}:${kind}:${value}` : null;
  },

  cachedTransaction(this: EconomyGame, key: TransactionKey): EconomyResult | null {
    return key ? this.economyTransactions.get(key) || null : null;
  },

  cacheTransaction<T extends EconomyResult>(this: EconomyGame, key: TransactionKey, result: T): T {
    if (key) this.economyTransactions.set(key, result);
    return result;
  },

  economySnapshot(this: EconomyGame, playerId: SeatId | null = null): EconomyState {
    const player = playerId ? this.getPlayerById(playerId) : null;
    const casinoLimits = this.casinoLimits();
    return {
      casino: casinoSnapshot(this, player, casinoLimits),
      market: marketSnapshot(this, player)
    };
  },

  placeCasinoBet(this: EconomyGame, socketId: string, color: unknown, stake: unknown, requestId: unknown = null): EconomyResult {
    const player = this.getPlayerBySocket(socketId);
    const choice = String(color || '').toLowerCase();
    const amount = Math.floor(Number(stake));
    const key = this.transactionKey(player?.id, 'casino', requestId);
    const cached = this.cachedTransaction(key);
    if (cached) return cached;
    const rejection = this.casinoBetRejection(player, choice, amount);
    if (rejection) return { success: false, error: rejection };
    return this.settleCasinoBet(player!, choice, amount, key);
  },

  // Guards run in precedence order: the session rules first, then the wager itself. Returns the exact client-facing error
  // string, or null when the bet may be settled.
  casinoBetRejection(this: EconomyGame, player: MaybePlayer, choice: string, amount: number): string | null {
    return this.casinoSessionRejection(player) || this.casinoWagerRejection(player!, choice, amount);
  },

  casinoSessionRejection(this: EconomyGame, player: MaybePlayer): string | null {
    if (!this.settings.casino) return 'Casino access is off for this room.';
    if (this.casinoSessionBlocked(player)) return 'Casino access is unavailable right now.';
    if (this.tableObligationPending()) return 'Resolve the table obligation before betting.';
    return null;
  },

  // Casino access needs a live, started table and a seated, solvent,
  // connected player; any of those missing reads as "unavailable".
  casinoSessionBlocked(this: EconomyGame, player: MaybePlayer): boolean {
    if (!this.started) return true;
    if (!player) return true;
    if (player.bankrupt) return true;
    return Boolean(player.disconnected);
  },

  // The casino and both market gates share one table-obligation policy.
  tableObligationPending(this: EconomyGame): boolean {
    return hasPendingTableObligation(this);
  },

  casinoWagerRejection(this: EconomyGame, player: EconomyPlayer, choice: string, amount: number): string | null {
    if (!CASINO_BET_COLORS.includes(choice)) return 'Choose red, black, or green.';
    const limits = this.casinoLimits();
    if (this.casinoStakeRejected(amount, limits)) return `Stake must be between $1 and ${limits.maxBet}.`;
    if (this.hasLoanBackedCash(player)) return 'Loan-backed cash cannot enter the casino.';
    if (player.cash < amount + limits.entryFee) return 'You do not have enough available cash for the stake and event fee.';
    return null;
  },

  // Stakes arrive already floored by the caller; whole-dollar stakes inside
  // the event-aware limit are the only ones accepted.
  casinoStakeRejected(amount: number, limits: CasinoLimits): boolean {
    if (!Number.isInteger(amount)) return true;
    if (amount < 1) return true;
    return amount > limits.maxBet;
  },

  hasLoanBackedCash(player: EconomyPlayer): boolean {
    return cashIsLoanBacked(player);
  },

  // The spin itself: one pocket draw (randomInt is the only RNG call site on
  // this path), 35:1 on green and 1:1 on the colors, fees taken on both
  // sides of the outcome.
  settleCasinoBet(this: EconomyGame, player: EconomyPlayer, choice: string, amount: number, key: TransactionKey): EconomyResult {
    const limits = this.casinoLimits();
    const cashBefore = player.cash;
    const pocket = randomInt(0, 36);
    const resultColor = roulettePocketColor(pocket);
    const won = choice === resultColor;
    const payout = choice === 'green' ? 35 : 1;
    const net = won ? amount * payout - limits.entryFee : -amount - limits.entryFee;
    player.cash -= amount + limits.entryFee;
    if (won) player.cash += amount + (amount * payout);
    this.applyCasinoTally(player, { amount, net, entryFee: limits.entryFee, cashBefore });
    const ledgerEntry = { transactionId: key || crypto.randomUUID(), roundNumber: this.roundNumber, color: choice, pocket, resultColor, stake: amount, net, createdAt: new Date().toISOString() };
    this.recordCasinoLedger(player, ledgerEntry);
    this.casinoLastResult = { playerId: player.id, color: choice, pocket, resultColor, net, roundNumber: this.roundNumber };
    this.feedMessage(`${player.nickname} bet $${amount} on ${choice.toUpperCase()} and ${won ? 'won' : 'lost'} $${Math.abs(net)}.`);
    const spinId = crypto.randomUUID();
    const durationMs = 4_200;
    const presentation = {
      reelSeed: crypto.randomUUID(),
      targetIndex: 32,
      durationMs,
      revealDeadline: Date.now() + durationMs
    };
    return this.cacheTransaction(key, {
      success: true,
      result: { ...ledgerEntry, balanceAfter: player.cash, spinId, presentation },
      economy: this.economySnapshot(player.id)
    });
  },

  // Bankroll facts: max/total staked, the sticky all-in and one-dollar
  // markers, and the per-round bet counter.
  applyCasinoTally(player: EconomyPlayer, bet: CasinoTally): void {
    player.casinoNet += bet.net;
    player.casinoMaxStake = Math.max(player.casinoMaxStake || 0, bet.amount);
    player.casinoTotalStaked = (player.casinoTotalStaked || 0) + bet.amount;
    player.casinoAllIn = player.casinoAllIn || bet.amount + bet.entryFee >= bet.cashBefore;
    player.casinoOneDollar = player.casinoOneDollar || bet.amount === 1;
    player.casinoBetsThisRound = (player.casinoBetsThisRound || 0) + 1;
  },

  // Newest-first ledgers: the room keeps a wide copy stamped with the
  // playerId, the player a bare personal history.
  recordCasinoLedger(this: EconomyGame, player: EconomyPlayer, ledgerEntry: CasinoReceipt): void {
    this.casinoLedger = [{ ...ledgerEntry, playerId: player.id }, ...this.casinoLedger].slice(0, 200);
    player.casinoLedger = [ledgerEntry, ...(player.casinoLedger || [])].slice(0, 50);
  },

  advanceMarket(this: EconomyGame): void {
    stepMarketQuotes(this);
    if (!this.settings.market) return;
    this.recordTelemetryEvent?.('market-volatility', { roundNumber: this.marketRound, complexity: this.settings.marketComplexity || 'basic' });
    this.players.forEach(player => {
      if (player.bankrupt) return;
      const forced = forceLiquidate(this, player, this.marketShortInventory || (this.marketShortInventory = {}));
      if (forced.length) {
        this.feedMessage(`${player.nickname} faced ${forced.join(' and ')}.`);
        this.recordTelemetryEvent?.('market-liquidation', { actionCount: forced.length });
      }
    });
  },

  tradeMarket(this: EconomyGame, socketId: string, ...order: unknown[]): EconomyResult {
    const ctx = this.marketOrderContext(socketId, order);
    const cached = this.cachedTransaction(ctx.key);
    if (cached) return cached;
    const rejection = this.marketOrderRejectionFor(ctx);
    if (rejection) return rejection;
    return this.executeMarketOrder(ctx as ExecutableOrder);
  },

  marketOrderContext(this: EconomyGame, socketId: string, order: unknown[]): MarketRequest {
    const [instrumentId, side, quantity, requestId = null] = order;
    const player = this.getPlayerBySocket(socketId);
    return {
      player,
      id: String(instrumentId || '').toLowerCase(),
      direction: String(side || '').toLowerCase(),
      amount: Math.floor(Number(quantity)),
      key: this.transactionKey(player?.id, 'market', requestId)
    };
  },

  marketOrderRejectionFor(this: EconomyGame, ctx: MarketRequest): EconomyFailure | null {
    ctx.instrument = MARKET_INSTRUMENTS.find(entry => entry.id === ctx.id);
    return this.marketOrderRejection(ctx.player, ctx.instrument, ctx.direction, ctx.amount);
  },

  marketOrderPlan(this: EconomyGame, instrument: Instrument, id: string, amount: number): MarketPlan {
    const quote = Number(this.marketQuotes[id]) || instrument.price;
    const gross = quote * amount;
    const fee = Math.max(1, Math.ceil(gross * MARKET_FEE_RATE));
    return { quote, gross, fee, amount };
  },

  executeMarketOrder(this: EconomyGame, ctx: ExecutableOrder): EconomyResult {
    const plan = this.marketOrderPlan(ctx.instrument, ctx.id, ctx.amount);
    ctx.player.marketPositions ||= {};
    const position = ctx.player.marketPositions[ctx.id] || { quantity: 0, averageCost: 0, realizedPnl: 0 };
    const leg = ctx.direction === 'buy' ? this.applyMarketBuy : this.applyMarketSell;
    const legRejection = leg.call(this, ctx.player, ctx.id, position, plan);
    if (legRejection) return legRejection;
    return this.commitMarketOrder(ctx, position, plan);
  },

  commitMarketOrder(this: EconomyGame, ctx: ExecutableOrder, position: MarketPosition, plan: MarketPlan): EconomyResult {
    const { player, id, key } = ctx;
    player.marketPositions![id] = position;
    player.marketTrades = (player.marketTrades || 0) + 1;
    player.marketActionsThisTurn = (player.marketActionsThisTurn || 0) + 1;
    this.recordMarketLedger(ctx, plan);
    this.creditBankCashback(player, plan.fee, 'MARKET FEE');
    this.recordTelemetryEvent?.('market-volatility', { action: ctx.direction, instrumentId: ctx.id, quantity: ctx.amount });
    this.feedMessage(this.marketFeedLine(ctx));
    const result: EconomySuccess = { success: true, order: this.marketOrderReceipt(ctx, plan), economy: this.economySnapshot(player.id) };
    return this.cacheTransaction(key, result);
  },

  recordMarketLedger(this: EconomyGame, ctx: ExecutableOrder, plan: MarketPlan): void {
    const entry = {
      transactionId: ctx.key || crypto.randomUUID(),
      roundNumber: this.roundNumber,
      playerId: ctx.player.id,
      instrumentId: ctx.id,
      side: ctx.direction,
      quantity: ctx.amount,
      quote: plan.quote,
      fee: plan.fee,
      createdAt: new Date().toISOString()
    };
    this.marketLedger = [entry, ...this.marketLedger].slice(0, 300);
  },

  marketFeedLine(ctx: ExecutableOrder): string {
    const verb = ctx.direction === 'buy' ? 'bought' : 'sold';
    const unit = ctx.amount === 1 ? '' : 's';
    return `${ctx.player.nickname} ${verb} ${ctx.amount} ${ctx.instrument.name} index unit${unit}.`;
  },

  marketOrderReceipt(ctx: ExecutableOrder, plan: MarketPlan) {
    const total = ctx.direction === 'buy' ? plan.gross + plan.fee : plan.gross - plan.fee;
    return { instrumentId: ctx.id, side: ctx.direction, quantity: ctx.amount, quote: plan.quote, fee: plan.fee, total };
  },

  marketOrderRejection(this: EconomyGame, player: MaybePlayer, instrument: Instrument | undefined, direction: string, amount: number): EconomyFailure | null {
    return rejectMarketOrder({ game: this, player, instrument, direction, amount });
  },

  applyMarketBuy(this: EconomyGame, player: EconomyPlayer, id: string, position: MarketPosition, order: MarketPlan): EconomyFailure | null {
    return marketBuyLeg({ game: this, player, id, position, ...order });
  },

  applyMarketSell(this: EconomyGame, player: EconomyPlayer, id: string, position: MarketPosition, order: MarketPlan): EconomyFailure | null {
    return marketSellLeg({ game: this, player, id, position, ...order });
  },

  marketExpansionCandidates(this: EconomyGame, player: EconomyPlayer) {
    return expansionCandidates(this, player);
  },

  marginMaintenanceDue(this: EconomyGame, player: MarketPlayer | null | undefined): boolean {
    return maintenanceDue(this, player);
  },

  openMargin(this: EconomyGame, socketId: string, instrumentId: unknown, quantity: unknown, requestId: unknown = null): EconomyResult {
    const player = this.getPlayerBySocket(socketId);
    const instrument = marketInstrument(MARKET_INSTRUMENTS, instrumentId);
    const amount = integerAmount(quantity, 1000);
    const key = this.transactionKey(player?.id, 'margin-open', requestId);
    const cached = this.cachedTransaction(key);
    if (cached) return cached;
    const rejection = expansionGuard(this, player, 'margin', 'open');
    if (rejection) return { success: false, error: rejection };
    if (!instrument || !amount) return { success: false, error: 'Choose a valid margin order.' };
    const result = openMargin(this, player!, instrument, amount);
    if (result.success) {
      player!.marketActionsThisTurn = (player!.marketActionsThisTurn || 0) + 1;
      this.marketLedger = [{ transactionId: key || crypto.randomUUID(), ...result, playerId: player!.id, createdAt: new Date().toISOString() }, ...this.marketLedger].slice(0, 300);
      result.economy = this.economySnapshot(player!.id);
      this.recordTelemetryEvent?.('market-volatility', { action: 'open-margin', instrumentId: instrument.id, quantity: amount });
      return this.cacheTransaction(key, result);
    }
    return result;
  },

  reduceMargin(this: EconomyGame, socketId: string, amount: unknown, requestId: unknown = null): EconomyResult {
    const player = this.getPlayerBySocket(socketId);
    const key = this.transactionKey(player?.id, 'margin-reduce', requestId);
    const cached = this.cachedTransaction(key);
    if (cached) return cached;
    const rejection = expansionGuard(this, player, 'margin', 'manage');
    if (rejection) return { success: false, error: rejection };
    const repayment = integerAmount(amount, 1_000_000);
    if (!repayment) return { success: false, error: 'Enter a whole amount to repay.' };
    const result = reduceMargin(player!, repayment);
    return recordSuccessfulMarketAction(this, player!, key, result, { action: 'reduce-margin', amount: result.success ? result.amount : undefined });
  },

  openShort(this: EconomyGame, socketId: string, instrumentId: unknown, quantity: unknown, requestId: unknown = null): EconomyResult {
    const player = this.getPlayerBySocket(socketId);
    const instrument = marketInstrument(MARKET_INSTRUMENTS, instrumentId);
    const amount = integerAmount(quantity, 1000);
    const key = this.transactionKey(player?.id, 'short-open', requestId);
    const cached = this.cachedTransaction(key);
    if (cached) return cached;
    const rejection = expansionGuard(this, player, 'shorting', 'open');
    if (rejection) return { success: false, error: rejection };
    const pause = shortTradingPause(this);
    if (pause) return { success: false, error: pause };
    if (!instrument || !amount) return { success: false, error: 'Choose a valid short order.' };
    const result = openShort(this, player!, { instrument, amount, inventory: shortInventory(this) });
    return recordSuccessfulMarketAction(this, player!, key, result, { action: 'open-short', instrumentId: instrument.id, quantity: amount });
  },

  coverShort(this: EconomyGame, socketId: string, instrumentId: unknown, quantity: unknown, requestId: unknown = null): EconomyResult {
    const player = this.getPlayerBySocket(socketId);
    const instrument = marketInstrument(MARKET_INSTRUMENTS, instrumentId);
    const amount = integerAmount(quantity, 1000);
    const key = this.transactionKey(player?.id, 'short-cover', requestId);
    const cached = this.cachedTransaction(key);
    if (cached) return cached;
    const rejection = expansionGuard(this, player, 'shorting', 'manage');
    if (rejection) return { success: false, error: rejection };
    if (!instrument || !amount) return { success: false, error: 'Choose a valid cover order.' };
    this.marketShortInventory ||= Object.fromEntries(MARKET_INSTRUMENTS.map(entry => [entry.id, 50]));
    const result = coverShort(this, player!, { instrument, amount, inventory: this.marketShortInventory });
    return recordSuccessfulMarketAction(this, player!, key, result, { action: 'cover-short', instrumentId: instrument.id, quantity: amount });
  },

  settleShortDefault(this: EconomyGame, socketId: string, amount: unknown = null, requestId: unknown = null): EconomyResult {
    const player = this.getPlayerBySocket(socketId);
    const key = this.transactionKey(player?.id, 'short-default-settle', requestId);
    const cached = this.cachedTransaction(key);
    if (cached) return cached;
    const rejection = shortDefaultRejection(this, player);
    if (rejection) return { success: false, error: rejection };
    const result = settleShortDefault(this, player!, amount);
    if (!result.success) return result;
    result.economy = this.economySnapshot(player!.id);
    return this.cacheTransaction(key, result);
  },

  openOption(this: EconomyGame, socketId: string, payload: OptionOrder = {}): EconomyResult {
    const player = this.getPlayerBySocket(socketId);
    const instrument = marketInstrument(MARKET_INSTRUMENTS, payload.instrumentId);
    const key = this.transactionKey(player?.id, 'option-open', payload.requestId);
    const cached = this.cachedTransaction(key);
    if (cached) return cached;
    const rejection = expansionGuard(this, player, 'derivatives', 'open');
    if (rejection) return { success: false, error: rejection };
    if (!instrument) return { success: false, error: 'Choose a valid option instrument.' };
    const result = openOption(this, player!, instrument, payload);
    if (result.success) {
      player!.marketActionsThisTurn = (player!.marketActionsThisTurn || 0) + 1;
      result.economy = this.economySnapshot(player!.id);
      this.recordTelemetryEvent?.('market-volatility', { action: result.action, instrumentId: instrument.id, quantity: Number(payload.quantity) || 0 });
      return this.cacheTransaction(key, result);
    }
    return result;
  },

  exerciseOption(this: EconomyGame, socketId: string, optionId: unknown, requestId: unknown = null): EconomyResult {
    const player = this.getPlayerBySocket(socketId);
    const key = this.transactionKey(player?.id, 'option-exercise', requestId);
    const cached = this.cachedTransaction(key);
    if (cached) return cached;
    const rejection = expansionGuard(this, player, 'derivatives', 'manage');
    if (rejection) return { success: false, error: rejection };
    const result = exerciseOption(this, player!, String(optionId || '').slice(0, 120));
    return recordSuccessfulMarketAction(this, player!, key, result, { action: 'exercise-option' });
  },

  closePosition(this: EconomyGame, socketId: string, optionId: unknown, requestId: unknown = null): EconomyResult {
    const player = this.getPlayerBySocket(socketId);
    const key = this.transactionKey(player?.id, 'option-close', requestId);
    const cached = this.cachedTransaction(key);
    if (cached) return cached;
    const rejection = expansionGuard(this, player, 'derivatives', 'manage');
    if (rejection) return { success: false, error: rejection };
    const result = closeOption(this, player!, String(optionId || '').slice(0, 120));
    return recordSuccessfulMarketAction(this, player!, key, result, { action: 'close-position' });
  }
};

export { economyApi };
