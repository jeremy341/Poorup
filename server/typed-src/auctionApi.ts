// Property auctions as a prototype mixin: the open-outcome flow that starts when a deed is declined
// (or unaffordable), the bid mini-game, and the timed close. gameLogic.js assigns this object onto
// GameState.prototype and re-exports AUCTION_DURATION_MS for server.js. server/gameLogic.test.js pins every rejection string.
import { auctionWillingness, isAuctionRaise, AUCTION_BID_INCREMENTS } from '../botAuctionPolicy.js';

type SeatId = string | number;
type MaybeAuctionSeat = AuctionSeat | null | undefined;
type BidRejection = { success: false; error: string };
type StartRejection = BidRejection & { auctionPaused?: true };

interface AuctionBid {
  playerId: SeatId;
  amount: number;
}

export interface AuctionTile {
  index: number;
  name: string;
  price?: number;
  ownerId?: SeatId | null;
  purchasePricePaid?: number;
  mortgaged?: boolean;
  houseCount?: number;
  equityShares?: unknown[];
}

export interface AuctionSeat {
  id: SeatId;
  nickname: string;
  cash: number;
  properties: number[];
  bankrupt?: boolean;
  disconnected?: boolean;
  isBot?: boolean;
  zeroCashReached?: boolean;
  boughtDuringHousingBubble?: boolean;
  auctionWins?: number;
  auctionUnderListWins?: number;
}

interface Auction {
  propertyTile: AuctionTile;
  active: boolean;
  highestBid: number;
  highestBidderId: SeatId | null;
  bids?: AuctionBid[];
  participants: SeatId[];
  startingPlayerId: SeatId;
  startedAt: number;
  endsAt: number;
  cooldownUntil: number;
  lastBidAt: number;
}

interface DebtClaim {
  playerId: SeatId;
  amountRemaining: number;
}

export interface AuctionGame {
  players: AuctionSeat[];
  auction: Auction | null;
  pendingPayment?: DebtClaim | null;
  pendingPaymentQueue?: readonly ({ payment?: DebtClaim | null } | null | undefined)[] | null;
  hasRolled: boolean;
  currentPlayerId: SeatId | null;
  auctionsCompleted: number;
  auctionPausedByEvent(): boolean;
  feedMessage(message: string): void;
  resolveTurnAfterAction(options?: { allowExtraRoll?: boolean }): unknown;
  globalEventActive(kind: string): unknown;
  activeEventEffects(): { auctionBlocked?: unknown };
  getPlayerBySocket(id: string): MaybeAuctionSeat;
  getPlayerById(id: SeatId | null): MaybeAuctionSeat;
  auctionBidRejection(player: MaybeAuctionSeat, amount: number, now: number): BidRejection | null;
  recordAuctionBid(player: AuctionSeat, amount: number, now: number): void;
  auctionSeatRejection(player: AuctionSeat): BidRejection | null;
  auctionTimingRejection(player: AuctionSeat, now: number): BidRejection | null;
  auctionDebtRejection(player: MaybeAuctionSeat): BidRejection | null;
  auctionBidderDebt(player: MaybeAuctionSeat): number;
  auctionBidValueRejection(player: AuctionSeat, amount: number): BidRejection | null;
  auctionPriceRejection(player: AuctionSeat, amount: number): BidRejection | null;
  closeAuctionWithoutBids(auction: Auction): void;
  auctionWinnerId(auction: Auction): SeatId | null;
  auctionWinnerCanAfford(winner: MaybeAuctionSeat, amount: number): boolean;
  auctionWinnerEligible(winner: MaybeAuctionSeat, amount: number): boolean;
  resolveAuctionTurn(auction: Auction): void;
  completeAuctionSale(auction: Auction, winner: AuctionSeat): void;
  bankAccountsEnabled(): boolean;
  bankAccountOf(player: MaybeAuctionSeat): { tier: number };
  failAuctionForInsolventWinner(auction: Auction): void;
  deductAuctionPrice(winner: AuctionSeat, price: number): void;
  transferAuctionDeed(auction: Auction, winner: AuctionSeat): void;
  recordAuctionWin(auction: Auction, winner: AuctionSeat): void;
  feedAuctionWin(auction: Auction, winner: AuctionSeat): void;
  terminateTileEquityShares?(tile: AuctionTile): void;
  refreshPlayerGroups(player: AuctionSeat): void;
  recordAuctionUnderListWin(auction: Auction, winner: AuctionSeat): void;
}

const AUCTION_DURATION_MS = 5000;
const AUCTION_BID_COOLDOWN_MS = 300;
export const AUCTION_COMMITTED_CASH_ERROR = 'You cannot spend cash that is committed to your leading auction bid.';

class AuctionState implements Auction {
  declare propertyTile: AuctionTile;
  declare active: boolean;
  declare highestBid: number;
  declare highestBidderId: SeatId | null;
  declare bids: AuctionBid[];
  declare participants: SeatId[];
  declare startingPlayerId: SeatId;
  declare startedAt: number;
  declare endsAt: number;
  declare cooldownUntil: number;
  declare lastBidAt: number;

  constructor(propertyTile: AuctionTile, startingPlayerId: SeatId) {
    this.propertyTile = propertyTile;
    this.active = true;
    this.highestBid = 0;
    this.highestBidderId = null;
    this.bids = [];
    this.participants = [];
    this.startingPlayerId = startingPlayerId;
    this.startedAt = Date.now();
    this.endsAt = Date.now() + AUCTION_DURATION_MS;
    this.cooldownUntil = 0;
    this.lastBidAt = 0;
  }
}

const auctionApi = {
  startAuction(this: AuctionGame, tile: AuctionTile, initiatingPlayerId: SeatId): StartRejection | void {
    if (this.auction?.active) {
      return { success: false, error: 'An auction is already active.' };
    }
    if (this.auctionPausedByEvent()) {
      this.feedMessage('The active global event pauses auctions until liquidity returns.');
      this.resolveTurnAfterAction({ allowExtraRoll: false });
      // auctionPaused: the turn is already resolved, so a caller whose own action
      // succeeded (decline, unaffordable landing) can still report success.
      return { success: false, error: 'Auctions are paused by the active Bank Run.', auctionPaused: true };
    }
    const participants = this.players.filter(player => !player.bankrupt && !player.disconnected).map(player => player.id);
    this.auction = new AuctionState(tile, initiatingPlayerId);
    this.auction.participants = participants;
    this.feedMessage(`Auction started for ${tile.name}. Players may place bids.`);
  },

  // The active global event blocks NEW auctions. An auction that is already
  // running keeps its clock and finishes normally: freezing a live
  // auction would strand the bids that are already on the table.
  auctionPausedByEvent(this: AuctionGame): boolean {
    if (this.globalEventActive('bank-run')) return true;
    return Boolean(this.activeEventEffects().auctionBlocked);
  },

  placeAuctionBid(this: AuctionGame, socketId: string, amount: number): BidRejection | { success: true } {
    const player = this.getPlayerBySocket(socketId);
    const now = Date.now();
    const rejection = this.auctionBidRejection(player, amount, now);
    if (rejection) return rejection;
    this.recordAuctionBid(player!, amount, now);
    return { success: true };
  },

  auctionBidRejection(this: AuctionGame, player: MaybeAuctionSeat, amount: number, now: number): BidRejection | null {
    if (!player) return { success: false, error: 'No auction is active.' };
    if (!this.auction) return { success: false, error: 'No auction is active.' };
    if (!this.auction.active) return { success: false, error: 'No auction is active.' };
    if (player.bankrupt) return { success: false, error: 'You cannot bid right now.' };
    if (player.disconnected) return { success: false, error: 'You cannot bid right now.' };
    const rejection = this.auctionSeatRejection(player);
    if (rejection) return rejection;
    const timing = this.auctionTimingRejection(player, now);
    if (timing) return timing;
    const debt = this.auctionDebtRejection(player);
    if (debt) return debt;
    return this.auctionBidValueRejection(player, amount);
  },

  // A seat that owes money cannot bid. The cash behind a bid is the cash the
  // debt collects, so a bid the debt eats leaves the winner unable to pay and
  // voids the sale at close ("Auction ended without a valid winner").
  auctionDebtRejection(this: AuctionGame, player: MaybeAuctionSeat): BidRejection | null {
    if (this.auctionBidderDebt(player) <= 0) return null;
    return { success: false, error: 'Settle your pending payment before bidding.' };
  },

  // Everything the seat still owes: the parked claim plus the queued ones.
  auctionBidderDebt(this: AuctionGame, player: MaybeAuctionSeat): number {
    if (!player) return 0;
    const parked = this.pendingPayment?.playerId === player.id
      ? Number(this.pendingPayment.amountRemaining) || 0 : 0;
    const queued = (this.pendingPaymentQueue || [])
      .filter((entry): entry is { payment: DebtClaim } => entry?.payment?.playerId === player.id)
      .reduce((sum, entry) => sum + (Number(entry.payment.amountRemaining) || 0), 0);
    return parked + queued;
  },

  auctionSeatRejection(this: AuctionGame, player: AuctionSeat): BidRejection | null {
    const auction = this.auction!;
    if (!auction.participants.length) return null;
    if (!auction.participants.includes(player.id)) return { success: false, error: 'You are not part of this auction.' };
    return null;
  },

  auctionBidValueRejection(this: AuctionGame, player: AuctionSeat, amount: number): BidRejection | null {
    const price = this.auctionPriceRejection(player, amount);
    if (price) return price;
    if (!player.isBot) return null;
    // Bots raise with the same buttons as players (+1, +20, +100); nothing else.
    if (!isAuctionRaise(this.auction!.highestBid, amount)) {
      return { success: false, error: `A bot must raise the bid by ${AUCTION_BID_INCREMENTS.map(step => '$' + step).join(', ')}.` };
    }
    const ceiling = auctionWillingness(this.auction, player, this);
    if (ceiling === null || !Number.isFinite(ceiling) || amount > ceiling) {
      return { success: false, error: 'The bot bid exceeds its auction valuation.' };
    }
    return null;
  },

  auctionTimingRejection(this: AuctionGame, player: AuctionSeat, now: number): BidRejection | null {
    const auction = this.auction!;
    if (Number.isFinite(Number(auction.endsAt)) && now >= Number(auction.endsAt)) {
      return { success: false, error: 'The auction has ended.' };
    }
    if (auction.cooldownUntil && now < auction.cooldownUntil) return { success: false, error: 'Please wait a moment before bidding again.' };
    return null;
  },

  auctionPriceRejection(this: AuctionGame, player: AuctionSeat, amount: number): BidRejection | null {
    const auction = this.auction!;
    if (!Number.isFinite(amount)) return { success: false, error: 'Bid must be a whole number.' };
    if (amount % 1 !== 0) return { success: false, error: 'Bid must be a whole number.' };
    if (amount <= auction.highestBid) return { success: false, error: 'Bid must be higher than the current bid.' };
    if (amount > player.cash) return { success: false, error: 'Insufficient funds for this bid.' };
    if (auction.highestBid > 0 && auction.highestBidderId === player.id) return { success: false, error: 'Another player must raise the bid first.' };
    return null;
  },

  recordAuctionBid(this: AuctionGame, player: AuctionSeat, amount: number, now: number): void {
    const auction = this.auction!;
    auction.highestBid = amount;
    auction.highestBidderId = player.id;
    (auction.bids ||= []).push({ playerId: player.id, amount });
    auction.lastBidAt = now;
    auction.cooldownUntil = now + AUCTION_BID_COOLDOWN_MS;
    auction.endsAt = now + AUCTION_DURATION_MS;
    this.feedMessage(`${player.nickname} bid $${amount}.`);
  },

  // Cash the player may spend right now. The leading bid of an open auction is
  // reserved: an outflow that dips into it would void the bid at close.
  spendableCash(this: AuctionGame, player: MaybeAuctionSeat): number {
    const auction = this.auction;
    const leading = auction?.active && player && auction.highestBidderId === player.id;
    const reserved = leading ? Number(auction.highestBid) || 0 : 0;
    return Number(player?.cash) - reserved;
  },

  finishAuction(this: AuctionGame): void {
    const auction = this.auction;
    if (!auction) return;
    if (!auction.active) return;
    auction.active = false;
    if (!auction.highestBidderId) {
      this.closeAuctionWithoutBids(auction);
      return;
    }
    auction.highestBidderId = this.auctionWinnerId(auction);
    const winner = this.getPlayerById(auction.highestBidderId);
    if (!this.auctionWinnerEligible(winner, auction.highestBid)) {
      this.feedMessage('Auction ended without a valid winner.');
      this.resolveAuctionTurn(auction);
      this.auction = null;
      return;
    }
    this.completeAuctionSale(auction, winner!);
  },

  // The seat that wins the close. Bids must strictly rise, so equal top bids are rare, but a bid list
  // can still hold them. With bank accounts on, the higher bank tier takes an exact tie (Parlor Black
  // over Parlor Premium over Standard). Among equal tiers, and with the rule off, the earliest bid keeps
  // the win.
  auctionWinnerId(this: AuctionGame, auction: Auction): SeatId | null {
    const top = Number(auction.highestBid) || 0;
    // A tied bid from a seat that can no longer win (disconnected, bankrupt,
    // or no longer able to afford) must not take or void the tie-break: the
    // head can have been revoked without touching this history.
    const tied = (auction.bids || []).filter(bid => bid.amount === top && this.auctionWinnerEligible(this.getPlayerById(bid.playerId), top));
    if (tied.length < 2 || !this.bankAccountsEnabled()) return auction.highestBidderId;
    let best = tied[0];
    for (const bid of tied.slice(1)) {
      if (this.bankAccountOf(this.getPlayerById(bid.playerId)).tier > this.bankAccountOf(this.getPlayerById(best.playerId)).tier) best = bid;
    }
    return best.playerId;
  },

  auctionWinnerEligible(this: AuctionGame, winner: MaybeAuctionSeat, amount: number): boolean {
    if (!winner) return false;
    if (winner.bankrupt) return false;
    if (winner.disconnected) return false;
    if (!this.auctionWinnerCanAfford(winner, amount)) return false;
    return true;
  },

  auctionWinnerCanAfford(this: AuctionGame, winner: MaybeAuctionSeat, amount: number): boolean {
    if (!winner) return false;
    if (winner.cash < amount) return false;
    return true;
  },

  closeAuctionWithoutBids(this: AuctionGame, auction: Auction): void {
    this.feedMessage(`No bids were placed for ${auction.propertyTile.name}. The property remains unsold.`);
    this.resolveAuctionTurn(auction);
    this.auction = null;
  },

  // Only the roll that opened an auction resolves when it closes. A passed
  // purchase can open one for a successor whose roll has not happened yet;
  // closing it must leave that successor free to roll.
  resolveAuctionTurn(this: AuctionGame, auction: Auction): void {
    if (!this.hasRolled) return;
    if (auction.startingPlayerId !== this.currentPlayerId) return;
    this.resolveTurnAfterAction();
  },

  // The departing seat that opened an auction has no roll left to close it.
  // Cancel it before the turn advances; no cash is reserved while bidding, so
  // the deed simply stays unowned.
  cancelAuctionStartedBy(this: AuctionGame, player: AuctionSeat): boolean {
    const auction = this.auction;
    if (!auction?.active) return false;
    if (auction.startingPlayerId !== player.id || player.id !== this.currentPlayerId) return false;
    this.feedMessage(`The auction for ${auction.propertyTile.name} was cancelled because ${player.nickname} left the table.`);
    this.auction = null;
    return true;
  },

  completeAuctionSale(this: AuctionGame, auction: Auction, winner: AuctionSeat): void {
    if (!this.auctionWinnerCanAfford(winner, auction.highestBid)) {
      this.failAuctionForInsolventWinner(auction);
      return;
    }
    this.deductAuctionPrice(winner, auction.highestBid);
    this.transferAuctionDeed(auction, winner);
    this.recordAuctionWin(auction, winner);
    this.feedAuctionWin(auction, winner);
    this.auctionsCompleted += 1;
    this.auction = null;
    this.resolveAuctionTurn(auction);
  },

  failAuctionForInsolventWinner(this: AuctionGame, auction: Auction): void {
    this.feedMessage('Auction ended without a valid winner.');
    this.resolveAuctionTurn(auction);
    this.auction = null;
  },

  deductAuctionPrice(this: AuctionGame, winner: AuctionSeat, price: number): void {
    winner.cash -= price;
    if (winner.cash === 0) winner.zeroCashReached = true;
  },

  transferAuctionDeed(this: AuctionGame, auction: Auction, winner: AuctionSeat): void {
    this.terminateTileEquityShares?.(auction.propertyTile);
    auction.propertyTile.ownerId = winner.id;
    auction.propertyTile.purchasePricePaid = Math.max(0, Math.floor(Number(auction.highestBid) || 0));
    auction.propertyTile.mortgaged = false;
    auction.propertyTile.houseCount = 0;
    auction.propertyTile.equityShares = [];
    if (!winner.properties.includes(auction.propertyTile.index)) winner.properties.push(auction.propertyTile.index);
    // Auctions are another acquisition path: keep the same completed-group facts as direct purchases
    // and trades, or rent rules and achievements lag the visible ownership state.
    // The housing-bubble purchase fact belongs to the acquisition, not the payment route.
    if (this.globalEventActive('housing-bubble')) winner.boughtDuringHousingBubble = true;
    this.refreshPlayerGroups(winner);
  },

  recordAuctionWin(this: AuctionGame, auction: Auction, winner: AuctionSeat): void {
    winner.auctionWins = (winner.auctionWins || 0) + 1;
    this.recordAuctionUnderListWin(auction, winner);
  },

  recordAuctionUnderListWin(this: AuctionGame, auction: Auction, winner: AuctionSeat): void {
    if (auction.highestBid >= Number(auction.propertyTile.price || 0)) return;
    winner.auctionUnderListWins = (winner.auctionUnderListWins || 0) + 1;
  },

  feedAuctionWin(this: AuctionGame, auction: Auction, winner: AuctionSeat): void {
    this.feedMessage(`${winner.nickname} won the auction for ${auction.propertyTile.name} at $${auction.highestBid}.`);
    this.feedMessage(`${winner.nickname} paid $${auction.highestBid} for ${auction.propertyTile.name}.`);
  }
};

export { AUCTION_DURATION_MS, auctionApi };
