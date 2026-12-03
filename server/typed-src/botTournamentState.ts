// Stable progress fingerprint used only by the seeded tournament simulator.
// Include authoritative choices/obligations, but not hidden decks, clocks or telemetry.
type SeatId = string | number;
type EntityId = string | number | null;
type Dictionary<T = unknown> = Readonly<Record<string, T>>;
type Claim = { playerId?: SeatId; creditorId?: SeatId | null; amount?: number; amountRemaining?: number };
type QueuedClaim = { payment?: Claim | null };
type Purchase = { playerId?: SeatId; tileIndex?: number };
type Trade = { id?: EntityId; fromPlayerId?: SeatId; toPlayerId?: SeatId; counterDepth?: number; status?: string };
type Contract = { id?: EntityId; kind?: string; status?: string; offer?: unknown };
type Reservation = { sponsorId?: SeatId; amount?: number };
type SponsoredPurchase = { buyerId?: SeatId; tileIndex?: number; contributions?: readonly Reservation[] | null };
type Auction = {
  active?: boolean;
  propertyTile?: { index?: number } | null;
  participants?: readonly SeatId[] | null;
  currentPlayerId?: SeatId | null;
  highestBid?: number;
  highestBidderId?: SeatId | null;
};
type GlobalEvent = {
  id?: string;
  phase?: string;
  votes?: Dictionary<string> | null;
  resolvedChoice?: string | null;
  roundsRemaining?: number;
  settlementApplied?: boolean;
};
type Tile = {
  index: number;
  ownerId?: SeatId | null;
  mortgaged?: boolean;
  houseCount?: number;
  hotelCount?: number;
  equityShares?: readonly unknown[] | null;
};
type BankLoan = {
  status?: string;
  principal?: number;
  remaining?: number;
  dueRound?: number;
  cureRound?: number;
  collateralTileIndex?: number | string | null;
  severity?: string;
};
type Player = {
  id: SeatId;
  cash: number;
  position?: number;
  properties: readonly number[];
  bankrupt?: boolean;
  inJail?: boolean;
  jailTurns?: number;
  jailFreeCards?: number;
  bankLoan?: BankLoan | null;
  marketPositions?: Dictionary | null;
  marketTrades?: number;
  disconnected?: boolean;
};
export interface TournamentState {
  currentPlayerId?: SeatId | null;
  started?: boolean;
  hasRolled?: boolean;
  awaitingEndTurn?: boolean;
  extraRollPending?: boolean;
  lastDice?: readonly number[] | null;
  pendingPurchaseOffer?: Purchase | null;
  pendingPayment?: Claim | null;
  pendingPaymentQueue?: readonly QueuedClaim[] | null;
  pendingTrade?: Trade | null;
  pendingPlayerContract?: Contract | null;
  pendingSponsoredPurchase?: SponsoredPurchase | null;
  auction?: Auction | null;
  globalEvent?: GlobalEvent | null;
  roundNumber?: number;
  marketRound?: number;
  marketQuotes?: Dictionary | null;
  marketShortInventory?: Dictionary | null;
  players: readonly Player[];
  tiles?: readonly Tile[] | null;
  getTile?(index: number): Tile | null | undefined;
}

function stableObject<T>(value: Dictionary<T> | null | undefined) {
  const entries = Object.entries(value || {}).sort(([left], [right]) => left.localeCompare(right));
  return Object.fromEntries(entries);
}

function queuePaymentState(entry: QueuedClaim) {
  const payment = entry.payment || {};
  return [payment.playerId, payment.creditorId, payment.amountRemaining];
}

function pendingPaymentState(game: TournamentState) {
  const payment = game.pendingPayment;
  if (!payment) return null;
  return {
    playerId: payment.playerId,
    creditorId: payment.creditorId,
    amount: payment.amount,
    amountRemaining: payment.amountRemaining,
    queue: (game.pendingPaymentQueue || []).map(queuePaymentState),
  };
}

function pendingPurchaseState(game: TournamentState) {
  const purchase = game.pendingPurchaseOffer;
  return purchase ? { playerId: purchase.playerId, tileIndex: purchase.tileIndex } : null;
}

function pendingTradeState(game: TournamentState) {
  const trade = game.pendingTrade;
  if (!trade) return null;
  return {
    id: trade.id,
    fromPlayerId: trade.fromPlayerId,
    toPlayerId: trade.toPlayerId,
    counterDepth: trade.counterDepth,
    status: trade.status,
  };
}

function pendingContractState(game: TournamentState) {
  const contract = game.pendingPlayerContract;
  return contract ? [contract.id, contract.kind, contract.status, contract.offer] : null;
}

function pendingSponsoredPurchaseState(game: TournamentState) {
  const purchase = game.pendingSponsoredPurchase;
  if (!purchase) return null;
  const contributions = purchase.contributions || [];
  return [purchase.buyerId, purchase.tileIndex, ...contributions.map(({ sponsorId, amount }) => [sponsorId, amount])];
}

function auctionState(game: TournamentState) {
  const auction = game.auction;
  if (!auction) return null;
  return {
    active: auction.active,
    propertyTileIndex: auction.propertyTile?.index,
    participants: [...(auction.participants || [])].sort(),
    currentPlayerId: auction.currentPlayerId,
    highestBid: auction.highestBid,
    highestBidderId: auction.highestBidderId,
  };
}

function globalEventState(game: TournamentState) {
  const event = game.globalEvent;
  if (!event) return null;
  return [event.id, event.phase, stableObject(event.votes), event.resolvedChoice, event.roundsRemaining, event.settlementApplied];
}

function tileState(game: TournamentState, index: number) {
  const tile = typeof game.getTile === 'function'
    ? game.getTile(index)
    : game.tiles?.find(entry => entry.index === index);
  return [index, tile?.ownerId, tile?.mortgaged, tile?.houseCount, tile?.hotelCount, tile?.equityShares];
}

function playerPropertiesState(game: TournamentState, player: Player) {
  return [...player.properties].sort((left, right) => left - right).map(index => tileState(game, index));
}

function bankLoanState(player: Player) {
  const loan = player.bankLoan;
  if (!loan) return null;
  return {
    status: loan.status,
    principal: loan.principal,
    remaining: loan.remaining,
    dueRound: loan.dueRound,
    cureRound: loan.cureRound,
    collateralTileIndex: loan.collateralTileIndex,
    severity: loan.severity,
  };
}

function playerState(game: TournamentState, player: Player) {
  return {
    id: player.id,
    cash: player.cash,
    position: player.position,
    properties: playerPropertiesState(game, player),
    bankrupt: player.bankrupt,
    inJail: player.inJail,
    jailTurns: player.jailTurns,
    jailFreeCards: player.jailFreeCards,
    bankLoan: bankLoanState(player),
    marketPositions: stableObject(player.marketPositions),
    marketTrades: player.marketTrades,
    disconnected: player.disconnected,
  };
}

export function stateFingerprint(game: TournamentState): string {
  return JSON.stringify({
    current: game.currentPlayerId,
    started: game.started,
    hasRolled: game.hasRolled,
    awaitingEndTurn: game.awaitingEndTurn,
    extraRollPending: game.extraRollPending,
    lastDice: Array.isArray(game.lastDice) ? game.lastDice.slice() : null,
    pendingPurchase: pendingPurchaseState(game),
    pendingPayment: pendingPaymentState(game),
    pendingTrade: pendingTradeState(game),
    pendingContract: pendingContractState(game),
    pendingSponsoredPurchase: pendingSponsoredPurchaseState(game),
    auction: auctionState(game),
    globalEvent: globalEventState(game),
    round: game.roundNumber,
    market: {
      round: game.marketRound,
      quotes: stableObject(game.marketQuotes),
      shortInventory: stableObject(game.marketShortInventory),
    },
    players: game.players.map(player => playerState(game, player)),
  });
}
