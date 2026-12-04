// Match lifecycle on GameState: who may join, starting a game, advancing the round counter (loans, contracts, events, market),
// the round-limit finish, and ending a game. Turn-by-turn flow is gameTurns.js; bankruptcy is bankruptcyApi.js.
import { createMarketQuotePoint, MARKET_HISTORY_MAX_POINTS, type MarketGame, type MarketQuotePoint } from './marketLogic.js';
import { ROUND_LIMIT, shuffleArray } from './gameData.js';
import { netWorth, netWorthBreakdown, type ValuationGame, type ValuationPlayer } from './netWorth.js';

type SeatId = string | number;
type EndReason = string | null;
interface RoundPlayer extends ValuationPlayer {
  nickname: string;
  disconnected?: boolean;
  rentPayersThisRound?: Set<SeatId>;
  casinoBetsThisRound?: number;
}
interface RoundEvent {
  id: string;
  phase?: string;
  title: string;
  comboId?: string | null;
  startedRound: number;
}
interface RoundEventHistory {
  id: string;
  title: string;
  comboId: string | null;
  startedRound: number;
  endedRound: number;
}
interface WorthTimelineRow {
  round: number;
  worth: Record<string, number>;
}
interface RoundGame extends ValuationGame<RoundPlayer> {
  marketQuotes: MarketGame['marketQuotes'];
  marketRound: MarketGame['marketRound'];
  players: RoundPlayer[];
  settings: { market?: boolean; maxPlayers: number; randomizePlayerOrder?: boolean };
  started: boolean;
  startedAt?: number | null;
  turnOrder: SeatId[];
  currentPlayerId: SeatId | null;
  hasRolled: boolean;
  awaitingEndTurn: boolean;
  extraRollPending: boolean;
  turnAllowsExtraRoll: boolean;
  consecutiveDoubles: number;
  roundNumber: number;
  netWorthTimeline?: WorthTimelineRow[] | null;
  _advancingRound?: boolean;
  globalEventCooldown: number;
  globalEvent?: RoundEvent | null;
  globalEventHistory: RoundEventHistory[];
  marketQuoteHistory?: MarketQuotePoint[] | null;
  pendingPurchaseOffer: unknown;
  pendingPaymentQueue: NonNullable<ValuationGame['pendingPaymentQueue']>;
  pendingTrade: unknown;
  pendingPlayerContract: unknown;
  auction: unknown;
  finalNetWorthById: Record<string, number>;
  lastWinner: Pick<RoundPlayer, 'id' | 'nickname'> | null;
  lastEndReason: EndReason;
  onGameEnded?(): void;
  activePlayers(): RoundPlayer[];
  configureStartOrder(): void;
  resetForNewGame(): void;
  feedMessage(message: string): void;
  recordNetWorthSnapshot(): void;
  markMidpointFacts(): void;
  advanceGlobalEventPhase(): void;
  processBankLoans(): void;
  processPlayerContracts(): void;
  maybeTriggerGlobalEvent(): void;
  advanceMarket(): void;
  recordMarketQuotePoint(): void;
  warnRoundLimit(): void;
  endForRoundLimit(): boolean;
  isSolventSeat(player: RoundPlayer | undefined | null): boolean;
  hasPendingDebt(id: SeatId): boolean;
  richestSolventSeat(): RoundPlayer | null;
  getPlayerById(id: SeatId | null | undefined): RoundPlayer | undefined | null;
  waitingSeat(): RoundPlayer | null | undefined;
  announceWaitingForSeat(player: RoundPlayer): void;
  endGame(crowned?: RoundPlayer | null, options?: { reason?: EndReason }): void;
  connectedNonBankruptPlayers(): RoundPlayer[];
  captureFinalNetWorth(): void;
  recordEndedGlobalEvent(): void;
  cancelSponsoredPurchase(): void;
  clearPendingPayment(settle: boolean): void;
  liquidateEndedGameAssets(): void;
  liquidateAllMarketPositions(player: RoundPlayer): void;
  liquidateItems(player: RoundPlayer): void;
  resetTableAfterGameEnd(): void;
}

// Net-worth rows kept per game; the stored match record keeps a downsampled copy of at most 40.
const NET_WORTH_TIMELINE_LIMIT = 400;
// The round-limit warning is posted this many rounds before the limit, and again closer to it.
const FIRST_ROUND_LIMIT_WARNING = 50;
const FINAL_ROUND_LIMIT_WARNING = 10;

function endGameMessage(winner: RoundPlayer | null, reason: EndReason): string {
  if (reason === 'round-limit') {
    return winner ? 'Round limit reached - the richest player wins.' : 'Round limit reached - the game has ended.';
  }
  if (winner) return `${winner.nickname} is the last player remaining and wins the game!`;
  return 'The game has ended.';
}

export const gameRoundApi = {
  canJoin(this: RoundGame): boolean {
    if (this.started) {
      return false;
    }
    // Every retained seat consumes capacity, bots included. A room that counts only active humans can exceed its advertised
    // seat limit after a round ends or when bots are kept for a rematch. Eliminated seats are revived by resetForNewGame,
    // so they hold capacity before a match too.
    return this.players.length < this.settings.maxPlayers;
  },

  // Seats that are still in the match and connected: the ones that vote, pay and can be dealt with.
  activePlayers(this: RoundGame): RoundPlayer[] {
    return this.players.filter(player => !player.bankrupt && !player.disconnected);
  },

  // Same set as activePlayers(); the turn-order code uses this name because it is about who can take a turn.
  connectedNonBankruptPlayers(this: RoundGame): RoundPlayer[] {
    return this.activePlayers();
  },

  // Still in the match, connected or not.
  nonBankruptPlayers(this: RoundGame): RoundPlayer[] {
    return this.players.filter(player => !player.bankrupt);
  },

  configureStartOrder(this: RoundGame): void {
    // Seats still in reconnect grace keep their turn-order slot: their turns
    // are skipped while they are away, exactly as mid-game, and resume if they
    // reconnect. The first turn goes to a connected seat.
    const active = [...this.players].filter(p => !p.bankrupt);
    if (this.settings.randomizePlayerOrder) {
      shuffleArray(active);
    }
    this.turnOrder = active.map(p => p.id);
    this.currentPlayerId = active.find(p => !p.disconnected)?.id || null;
    this.hasRolled = false;
    this.awaitingEndTurn = false;
  },

  startGame(this: RoundGame): { success: true } | { success: false; error: string } {
    if (this.started) {
      return { success: false, error: 'Game has already started.' };
    }
    if (this.players.filter(player => !player.disconnected).length < 2) {
      return { success: false, error: 'At least two players are required.' };
    }
    this.resetForNewGame();
    this.started = true;
    this.startedAt = Date.now();
    this.configureStartOrder();
    this.feedMessage('The game begins. Players take turns clockwise.');
    return { success: true };
  },

  // One row per finished round, keyed by player id because seats can leave mid-game. The final row
  // is taken after market positions are liquidated; a repeated round number replaces its row.
  recordNetWorthSnapshot(this: RoundGame): void {
    const worth: Record<string, number> = {};
    this.players.forEach(player => { worth[player.id] = netWorth(this, player); });
    const timeline = Array.isArray(this.netWorthTimeline) ? this.netWorthTimeline : (this.netWorthTimeline = []);
    if (timeline.length && timeline[timeline.length - 1].round === this.roundNumber) timeline.pop();
    timeline.push({ round: this.roundNumber, worth });
    if (timeline.length > NET_WORTH_TIMELINE_LIMIT) timeline.splice(0, timeline.length - NET_WORTH_TIMELINE_LIMIT);
  },

  advanceRound(this: RoundGame): void {
    if (this._advancingRound) return;
    this._advancingRound = true;
    try {
      // The round that just finished is the one the snapshot is labelled with.
      this.recordNetWorthSnapshot();
      this.roundNumber += 1;
      if (this.globalEventCooldown > 0) this.globalEventCooldown -= 1;
      this.markMidpointFacts();
      this.advanceGlobalEventPhase();
      this.processBankLoans();
      this.processPlayerContracts();
      this.maybeTriggerGlobalEvent();
      this.advanceMarket();
      this.recordMarketQuotePoint();
      this.players.forEach(player => {
        player.rentPayersThisRound = new Set();
        player.casinoBetsThisRound = 0;
      });
      this.warnRoundLimit();
      // Ending here is safe for the turn callers: nextTurn and the seat-exit
      // path both check `started` before they seat the next player.
      this.endForRoundLimit();
    } finally {
      this._advancingRound = false;
    }
  },

  // The quote chart gets one point per round, tagged with the global event that was active when it was drawn.
  recordMarketQuotePoint(this: RoundGame): void {
    if (!this.settings.market) return;
    const activeEventId = this.globalEvent?.phase === 'active' ? this.globalEvent.id : null;
    const history = Array.isArray(this.marketQuoteHistory) ? this.marketQuoteHistory : [];
    this.marketQuoteHistory = [...history, createMarketQuotePoint(this, this.marketRound, activeEventId)].slice(-MARKET_HISTORY_MAX_POINTS);
  },

  // The round limit is announced twice before it lands.
  warnRoundLimit(this: RoundGame): void {
    const roundsLeft = ROUND_LIMIT - this.roundNumber;
    if (roundsLeft !== FIRST_ROUND_LIMIT_WARNING && roundsLeft !== FINAL_ROUND_LIMIT_WARNING) return;
    this.feedMessage(`The game ends after round ${ROUND_LIMIT}; richest player wins.`);
  },

  // Passing ROUND_LIMIT ends a running table through endGame when at least
  // two solvent seats remain. A lone solvent seat is left to the normal
  // bankruptcy path.
  endForRoundLimit(this: RoundGame): boolean {
    if (!this.started || this.roundNumber <= ROUND_LIMIT) return false;
    const solvent = this.players.filter(player => this.isSolventSeat(player));
    if (solvent.length < 2) return false;
    // Rank on settled worth: endGame liquidates margin and shorts at a haircut,
    // so crowning on the pre-settlement quote could pick a seat that ends behind.
    // The liquidation is idempotent, so the pass inside endGame stays harmless.
    this.players.forEach(player => this.liquidateAllMarketPositions(player));
    this.endGame(this.richestSolventSeat(), { reason: 'round-limit' });
    return true;
  },

  isSolventSeat(this: RoundGame, player: RoundPlayer | null | undefined): boolean {
    return !!player && !player.bankrupt && !player.inDebt && !this.hasPendingDebt(player.id);
  },

  // Richest connected solvent seat by netWorth (netWorth.js), marked to the current quote, less open debt.
  // A tie goes to the seat earlier in turn order.
  richestSolventSeat(this: RoundGame): RoundPlayer | null {
    const orderedIds = [...new Set([...(this.turnOrder || []), ...this.players.map(player => player.id)])];
    let richest: RoundPlayer | null = null;
    let richestWorth = -Infinity;
    orderedIds.map(id => this.getPlayerById(id)).forEach(player => {
      if (!this.isSolventSeat(player) || !player || player.disconnected) return;
      // Rank on the unclamped total: two negative seats both clamp to 0 on the
      // display value, which would hand the tie to turn order.
      const worth = netWorthBreakdown(this, player)?.total ?? 0;
      if (worth > richestWorth) {
        richest = player;
        richestWorth = worth;
      }
    });
    return richest;
  },

  finishIfNoConnectedPlayers(this: RoundGame, connected: readonly RoundPlayer[]): boolean {
    if (connected.length > 1) return false;
    const waiting = this.waitingSeat();
    if (waiting) {
      this.announceWaitingForSeat(waiting);
      return true;
    }
    this.endGame();
    return true;
  },

  endGame(this: RoundGame, crowned: RoundPlayer | null = null, { reason = null }: { reason?: EndReason } = {}): void {
    // A disconnected seat is not an eligible winner. If every solvent seat is offline, finish without crowning a ghost;
    // a supervisor can still retain the match record for diagnostics. The exception is the last solvent seat whose reconnect
    // grace ran out, which the runtime crowns explicitly (socketRuntime crownLoneSolventSeat).
    const winner = crowned || this.connectedNonBankruptPlayers().find(player => this.isSolventSeat(player)) || null;
    // Keep the score basis from the moment the winner is selected. In
    // particular, round-limit winners are chosen on net worth before the
    // end-of-game liquidation settles market positions.
    this.captureFinalNetWorth();
    this.recordEndedGlobalEvent();
    // Close the table's open obligations before the final snapshot: a cancelled
    // sponsorship refunds cash and a cleared claim does not subtract a debt
    // the ending table will never collect.
    this.cancelSponsoredPurchase();
    this.pendingPaymentQueue = [];
    this.clearPendingPayment(false);
    this.liquidateEndedGameAssets();
    this.recordNetWorthSnapshot();
    this.lastWinner = winner ? { id: winner.id, nickname: winner.nickname } : null;
    this.lastEndReason = reason;
    this.feedMessage(endGameMessage(winner, reason));
    this.resetTableAfterGameEnd();
    // The room owns the vote-kick, so it learns that the match is over here.
    this.onGameEnded?.();
  },

  captureFinalNetWorth(this: RoundGame): void {
    this.finalNetWorthById = Object.fromEntries(this.players.map(player => [
      player.id,
      netWorthBreakdown(this, player)?.total ?? 0
    ]));
  },

  recordEndedGlobalEvent(this: RoundGame): void {
    if (!this.globalEvent) return;
    const event = this.globalEvent;
    if (this.globalEventHistory.some(entry => entry.id === event.id && entry.startedRound === event.startedRound)) return;
    this.globalEventHistory.unshift({ id: event.id, title: event.title, comboId: event.comboId || null, startedRound: event.startedRound, endedRound: this.roundNumber });
  },

  // Margin, short and option equity is settled here, so no debt or
  // collateral is left open on a table that does not run.
  liquidateEndedGameAssets(this: RoundGame): void {
    this.players.forEach(player => {
      this.liquidateAllMarketPositions(player);
      this.liquidateItems(player);
    });
  },

  resetTableAfterGameEnd(this: RoundGame): void {
    this.started = false;
    this.currentPlayerId = null;
    this.hasRolled = false;
    this.pendingPurchaseOffer = null;
    this.auction = null;
    this.pendingTrade = null;
    this.pendingPlayerContract = null;
    this.extraRollPending = false;
    this.turnAllowsExtraRoll = false;
    this.awaitingEndTurn = false;
    this.consecutiveDoubles = 0;
  }
};
