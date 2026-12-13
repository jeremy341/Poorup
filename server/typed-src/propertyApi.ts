// Property acquisition and deed/building/mortgage management as a
// prototype mixin. gameLogic.js assigns this object onto GameState.prototype;
// server/property-actions.test.js pins every error string and its precedence.
import { PROPERTY_HOUSE_COST_BY_GROUP } from './gameData.js';
import { unmortgageCostFor } from './propertyRules.js';

type SeatId = string | number;
type MaybePlayer = PropertyPlayer | null | undefined;
type MaybeTile = PropertyTile | null | undefined;
type PropertyFailure = { success: false; error: string };
type PropertySuccess = { success: true; auctionStarted?: true; message?: string };
type PropertyResult = PropertyFailure | PropertySuccess;
type AuctionStart = { success: false; error: string; auctionPaused?: boolean } | { success: true; error?: never; auctionPaused?: false };

interface PropertyPlayer {
  id: SeatId;
  nickname: string;
  cash: number;
  properties: number[];
  bankrupt?: boolean;
  disconnected?: boolean;
  zeroCashReached?: boolean;
  boughtDuringHousingBubble?: boolean;
  housingBubbleEnded?: boolean;
  soldBuildingsDuringHousingBubble?: number;
  rebuiltAfterHousingBubble?: boolean;
  evenBuilds?: number;
  publicWorksBuilds?: number;
  buildActionsThisTurn?: number;
}

interface PropertyTile {
  index: number;
  name: string;
  group?: string;
  ownerId?: SeatId | null;
  price?: number;
  purchasePricePaid?: number;
  mortgaged?: boolean;
  houseCount?: number;
}
type PurchaseTile = PropertyTile & { price: number };

interface PropertyClaim { playerId: SeatId; amountRemaining: number }
interface PropertyEventEffects {
  buildingLimitPerTurn?: unknown;
  buildingCostMultiplier?: unknown;
  buildingSaleMultiplier?: unknown;
  propertyValueMultiplier?: unknown;
}
interface PropertyActionCosts { houseCost: number; unmortgageCost: number }
interface PropertyActionContext {
  game: PropertyGame;
  player: PropertyPlayer;
  tile: PropertyTile;
  action: 'build-house' | 'sell-house' | 'trade-deed' | 'mortgage' | 'unmortgage';
  costs: PropertyActionCosts;
}
interface PropertyGame {
  started: boolean;
  currentPlayerId?: SeatId | null;
  hasRolled?: boolean;
  awaitingEndTurn?: boolean;
  extraRollPending?: boolean;
  settings: { auction?: boolean; evenBuild?: boolean };
  auction?: { active?: boolean; highestBidderId?: SeatId | null; highestBid: number } | null;
  pendingPurchaseOffer?: { playerId: SeatId; tileIndex: number } | null;
  pendingSponsoredPurchase?: { buyerId: SeatId } | null;
  pendingPayment?: PropertyClaim | null;
  pendingPaymentQueue?: readonly ({ payment?: PropertyClaim | null } | null | undefined)[] | null;
  pendingTrade?: { givePropertyIndexes?: unknown[]; requestPropertyIndexes?: unknown[] } | null;
  pendingPlayerContract?: { propertyIndex?: unknown; collateralTileIndex?: unknown; collateralTileIndices?: unknown[] } | null;
  pendingDebtAmountFor?(id: SeatId): number;
  getPlayerBySocket(id: string): MaybePlayer;
  getTile(index: number): MaybeTile;
  activeEventEffects(): PropertyEventEffects;
  globalEventActive(kind: string): boolean;
  isPublicWorksElection(): boolean;
  feedMessage(message: string): void;
  resolveTurnAfterAction(): unknown;
  refreshPlayerGroups(player: PropertyPlayer): void;
  startAuction(tile: PropertyTile, starterId: SeatId): AuctionStart | void;
  cancelSponsoredPurchase?(): void;
  trySettlePendingPayment(): unknown;
  canBuildOnTile(player: PropertyPlayer, tile: PropertyTile): unknown;
  canSellFromTile(player: PropertyPlayer, tile: PropertyTile): unknown;
  canMortgageTile(player: PropertyPlayer, tile: PropertyTile): unknown;
  canUnmortgageTile(player: PropertyPlayer, tile: PropertyTile): unknown;
  tradeDeedActionRejection(player: PropertyPlayer, tile: PropertyTile): string | null;
  propertyValueMultiplier(): number;
  purchaseOfferRejection(player: MaybePlayer, tile: MaybeTile, index: number): PropertyFailure | null;
  purchaseEntryRejection(player: MaybePlayer, tile: MaybeTile): PropertyFailure | null;
  purchaseTermsRejection(player: PropertyPlayer, tile: PurchaseTile, index: number): PropertyFailure | null;
  propertySeatRejection(player: PropertyPlayer): PropertyFailure | null;
  propertySeatUnavailable(player: PropertyPlayer): boolean;
  acceptPurchaseOffer(player: PropertyPlayer, tile: PurchaseTile): void;
  declineOfferRejection(player: MaybePlayer, tile: MaybeTile, index: number): PropertyFailure | null;
  declineTermsRejection(player: PropertyPlayer, index: number): PropertyFailure | null;
  auctionStartResult(auction: AuctionStart): PropertyResult;
  getPropertyHouseCost(tile: MaybeTile): number;
  propertyActionRejection(player: MaybePlayer, tile: MaybeTile, action: unknown): PropertyFailure | null;
  settleDebtAfterPropertyAction(player: PropertyPlayer, result: PropertyResult | null | undefined): void;
  propertyOpenOfferRejection(tile: PropertyTile): PropertyFailure | null;
  isBuildOrSellAction(action: unknown): boolean;
  buildSellRejection(player: PropertyPlayer, action: unknown): PropertyFailure | null;
  mortgageActionRejection(player: PropertyPlayer): PropertyFailure | null;
  unmortgageActionRejection(player: PropertyPlayer): PropertyFailure | null;
  pendingDebtFor(player: MaybePlayer): boolean;
  buildWindowRejection(player: PropertyPlayer): PropertyFailure | null;
  rolledWindowRejection(): PropertyFailure | null;
  buildingLimitRejection(player: PropertyPlayer, projectedLimit?: number): PropertyFailure | null;
  overTurnBuildLimit(player: PropertyPlayer, buildLimit: number): boolean;
  markBubbleRebuild(player: PropertyPlayer): void;
  markPublicWorksBuild(player: PropertyPlayer): void;
  applyBuildBonuses(player: PropertyPlayer): void;
  houseResaleValue(tile: MaybeTile): number;
  houseResaleBasis(tile: MaybeTile): number;
  buildingSaleMultiplier(): number;
  buildHousePropertyAction(player: PropertyPlayer, tile: PropertyTile): PropertyResult;
  sellHousePropertyAction(player: PropertyPlayer, tile: PropertyTile): PropertyResult;
  mortgagePropertyAction(player: PropertyPlayer, tile: PropertyTile): PropertyResult;
  unmortgagePropertyAction(player: PropertyPlayer, tile: PropertyTile): PropertyResult;
}

// Property action dispatch: the manageProperty verbs mapped to their
// handler method names on GameState.
const PROPERTY_ACTION_HANDLERS = {
  'build-house': 'buildHousePropertyAction',
  'sell-house': 'sellHousePropertyAction',
  mortgage: 'mortgagePropertyAction',
  unmortgage: 'unmortgagePropertyAction'
} as const;

const buildingLabel = (houseCount: number) => (houseCount >= 5 ? 'hotel' : 'house');

// A finished match owns no property: every management verb is refused.
const GAME_NOT_RUNNING_ERROR = 'The game is not running.';
const BANK_DEED_BUYBACK_UNAVAILABLE = 'Bank deed buyback is unavailable. Trade the deed to another player.';

// What the seat still owes through the shared claim queue: the head claim plus
// every queued one. gameLogic.js exposes the same total as
// pendingDebtAmountFor; the fallback keeps this mixin usable on its own.
function pendingDebtOwedBy(game: PropertyGame, player: MaybePlayer): number {
  if (!player) return 0;
  if (typeof game.pendingDebtAmountFor === 'function') return game.pendingDebtAmountFor(player.id);
  let owed = game.pendingPayment?.playerId === player.id
    ? Math.max(0, Number(game.pendingPayment.amountRemaining) || 0)
    : 0;
  (Array.isArray(game.pendingPaymentQueue) ? game.pendingPaymentQueue : []).forEach(entry => {
    if (entry?.payment?.playerId === player.id) owed += Math.max(0, Number(entry.payment.amountRemaining) || 0);
  });
  return owed;
}

// The cash a seat may still spend: the debt it owes through the claim queue
// is reserved for the creditor, so it cannot be spent on a house or a deed.
function spendableCash(game: PropertyGame, player: PropertyPlayer): number {
  return player.cash - pendingDebtOwedBy(game, player);
}

function pendingDeeds(game: PropertyGame) {
  const trade = game.pendingTrade;
  const tradeIndices = [
    ...(Array.isArray(trade?.givePropertyIndexes) ? trade.givePropertyIndexes : []),
    ...(Array.isArray(trade?.requestPropertyIndexes) ? trade.requestPropertyIndexes : [])
  ];
  const contract = game.pendingPlayerContract;
  const contractIndices = [
    contract?.propertyIndex,
    contract?.collateralTileIndex,
    ...(Array.isArray(contract?.collateralTileIndices) ? contract.collateralTileIndices : [])
  ];
  return { tradeIndices, contractIndices };
}

function deedManagementRejection(game: PropertyGame, player: PropertyPlayer, tile: PropertyTile): PropertyFailure | null {
  // Dead seats act on nothing: the live-seat gate leads every leg
  // (mortgage already had it; build/sell relied on the turn window).
  const seat = game.propertySeatRejection(player);
  if (seat) return seat;
  if (tile.ownerId !== player.id) return { success: false, error: 'You do not own this property.' };
  const openOffer = game.propertyOpenOfferRejection(tile);
  if (openOffer) return openOffer;
  // An open escrow is sized against the buyer's cash, so no cash-moving
  // leg may run until it resolves (see purchaseTermsRejection).
  if (game.pendingSponsoredPurchase?.buyerId === player.id) {
    return { success: false, error: 'Resolve the open sponsorship before managing this property.' };
  }
  return null;
}

function propertyCashReason(game: PropertyGame, player: PropertyPlayer, cost: number, insufficientMessage: string): string | null {
  const spendable = spendableCash(game, player);
  if (spendable < cost) return insufficientMessage;
  const auction = game.auction;
  if (auction?.active && auction.highestBidderId === player.id && spendable - cost < auction.highestBid) {
    return 'Keep enough cash to cover your current auction bid.';
  }
  return null;
}

function buildActionReason(game: PropertyGame, player: PropertyPlayer, tile: PropertyTile, houseCost: number): string | null {
  if (!game.canBuildOnTile(player, tile)) return 'You cannot build on this property right now.';
  const limit = game.buildingLimitRejection(player, Number(game.activeEventEffects().buildingLimitPerTurn));
  if (limit) return limit.error;
  return propertyCashReason(game, player, houseCost, 'Insufficient cash to build a house.');
}

function unmortgageActionReason(game: PropertyGame, player: PropertyPlayer, tile: PropertyTile, unmortgageCost: number): string | null {
  if (!game.canUnmortgageTile(player, tile)) return 'You cannot unmortgage this property right now.';
  return propertyCashReason(game, player, unmortgageCost, 'Insufficient cash to unmortgage this property.');
}

function propertyActionSpecificReason({ game, player, tile, action, costs }: PropertyActionContext): string | null {
  if (action === 'build-house') return buildActionReason(game, player, tile, costs.houseCost);
  if (action === 'sell-house' && !game.canSellFromTile(player, tile)) return 'You cannot sell a house from this property right now.';
  if (action === 'trade-deed') return game.tradeDeedActionRejection(player, tile);
  if (action === 'mortgage' && !game.canMortgageTile(player, tile)) return 'You cannot mortgage this property right now.';
  if (action === 'unmortgage') return unmortgageActionReason(game, player, tile, costs.unmortgageCost);
  return null;
}

function propertyActionReason(context: PropertyActionContext): string | null {
  const { game, player, tile, action } = context;
  const gate = game.propertyActionRejection(player, tile, action);
  if (gate) return gate.error;
  return propertyActionSpecificReason(context);
}

function projectedAction(context: PropertyActionContext & { cost: number }) {
  const reason = propertyActionReason(context);
  const { cost } = context;
  return { enabled: !reason, cost, reason };
}

function ownsProperty(player: MaybePlayer, tile: MaybeTile): boolean {
  if (!player) return false;
  if (!tile) return false;
  return tile.ownerId === player.id;
}

const propertyApi = {
  purchaseProperty(this: PropertyGame, socketId: string, tileIndex: unknown): PropertyResult {
    const player = this.getPlayerBySocket(socketId);
    const coercedIndex = Number(tileIndex);
    const tile = this.getTile(coercedIndex);
    const rejection = this.purchaseOfferRejection(player, tile, coercedIndex);
    if (rejection) return rejection;
    this.acceptPurchaseOffer(player!, tile as PurchaseTile);
    return { success: true };
  },

  purchaseOfferRejection(this: PropertyGame, player: MaybePlayer, tile: MaybeTile, tileIndex: number): PropertyFailure | null {
    const entry = this.purchaseEntryRejection(player, tile);
    if (entry) return entry;
    return this.purchaseTermsRejection(player!, tile as PurchaseTile, tileIndex);
  },

  purchaseEntryRejection(this: PropertyGame, player: MaybePlayer, tile: MaybeTile): PropertyFailure | null {
    if (!player) return { success: false, error: 'Property is no longer available.' };
    const seat = this.propertySeatRejection(player);
    if (seat) return seat;
    if (!tile) return { success: false, error: 'Property is no longer available.' };
    if (tile.ownerId !== null) return { success: false, error: 'Property is no longer available.' };
    return null;
  },

  purchaseTermsRejection(this: PropertyGame, player: PropertyPlayer, tile: PurchaseTile, tileIndex: number): PropertyFailure | null {
    const unavailable: PropertyFailure = { success: false, error: 'There is no active purchase offer for this property.' };
    if (!this.pendingPurchaseOffer) return unavailable;
    if (this.pendingPurchaseOffer.playerId !== player.id) return unavailable;
    if (this.pendingPurchaseOffer.tileIndex !== tileIndex) return unavailable;
    if (this.pendingSponsoredPurchase?.buyerId === player.id) return { success: false, error: 'Resolve the open sponsorship before buying this property.' };
    if (spendableCash(this, player) < tile.price) return { success: false, error: 'Insufficient cash to purchase this property.' };
    return null;
  },

  propertySeatUnavailable(player: PropertyPlayer): boolean {
    if (player.bankrupt) return true;
    if (player.disconnected) return true;
    return false;
  },

  propertySeatRejection(this: PropertyGame, player: PropertyPlayer): PropertyFailure | null {
    if (this.propertySeatUnavailable(player)) return { success: false, error: 'Property access is unavailable right now.' };
    return null;
  },

  acceptPurchaseOffer(this: PropertyGame, player: PropertyPlayer, tile: PurchaseTile): void {
    player.cash -= tile.price;
    // Spending the last dollar is an empty wallet, exactly like an auction win
    // or a debt payment: the null-player fact has to be recorded here.
    if (player.cash === 0) player.zeroCashReached = true;
    tile.ownerId = player.id;
    tile.purchasePricePaid = tile.price;
    tile.mortgaged = false;
    tile.houseCount = 0;
    if (!player.properties.includes(tile.index)) player.properties.push(tile.index);
    if (this.globalEventActive('housing-bubble')) player.boughtDuringHousingBubble = true;
    this.refreshPlayerGroups(player);
    this.feedMessage(`${player.nickname} purchased ${tile.name} for $${tile.price}.`);
    this.pendingSponsoredPurchase = null;
    this.pendingPurchaseOffer = null;
    this.resolveTurnAfterAction();
  },

  declineProperty(this: PropertyGame, socketId: string, tileIndex: unknown): PropertyResult {
    const player = this.getPlayerBySocket(socketId);
    const coercedIndex = Number(tileIndex);
    const tile = this.getTile(coercedIndex);
    const rejection = this.declineOfferRejection(player, tile, coercedIndex);
    if (rejection) return rejection;
    this.cancelSponsoredPurchase?.();
    this.pendingPurchaseOffer = null;
    if (!this.settings.auction) {
      this.feedMessage(`${player!.nickname} declined to buy ${tile!.name}.`);
      this.resolveTurnAfterAction();
      return { success: true };
    }
    const auction = this.startAuction(tile!, player!.id);
    if (auction) return this.auctionStartResult(auction);
    return { success: true, auctionStarted: true, message: 'Auction started for the declined property.' };
  },

  auctionStartResult(this: PropertyGame, auction: AuctionStart): PropertyResult {
    if (auction.auctionPaused) return { success: true, message: auction.error };
    if (auction.success === false) return auction;
    return { success: true, auctionStarted: true, message: 'Auction started for the declined property.' };
  },

  declineOfferRejection(this: PropertyGame, player: MaybePlayer, tile: MaybeTile, tileIndex: number): PropertyFailure | null {
    const entry = this.purchaseEntryRejection(player, tile);
    if (entry) return entry;
    return this.declineTermsRejection(player!, tileIndex);
  },

  declineTermsRejection(this: PropertyGame, player: PropertyPlayer, tileIndex: number): PropertyFailure | null {
    const unavailable: PropertyFailure = { success: false, error: 'There is no active purchase offer for this property.' };
    if (!this.pendingPurchaseOffer) return unavailable;
    if (this.pendingPurchaseOffer.playerId !== player.id) return unavailable;
    if (this.pendingPurchaseOffer.tileIndex !== tileIndex) return unavailable;
    return null;
  },

  getPropertyHouseCost(this: PropertyGame, tile: MaybeTile): number {
    const base = PROPERTY_HOUSE_COST_BY_GROUP[tile?.group as keyof typeof PROPERTY_HOUSE_COST_BY_GROUP] || 0;
    if (this.isPublicWorksElection()) {
      return Math.max(1, Math.floor(base * 0.65));
    }
    const multiplier = Number(this.activeEventEffects().buildingCostMultiplier);
    if (!Number.isFinite(multiplier)) return base;
    if (multiplier <= 0) return base;
    return Math.max(1, Math.ceil(base * multiplier));
  },

  manageProperty(this: PropertyGame, socketId: string, payload: { tileIndex?: unknown; action?: unknown } | null = {}): PropertyResult {
    const { tileIndex, action } = payload || {};
    if (action === 'sell-deed') return { success: false, error: BANK_DEED_BUYBACK_UNAVAILABLE };
    const player = this.getPlayerBySocket(socketId);
    const tile = this.getTile(Number(tileIndex));
    const rejection = this.propertyActionRejection(player, tile, action);
    if (rejection) return rejection;
    // Own keys only: 'constructor' or 'toString' would otherwise resolve to a
    // non-string and throw on the dispatch below.
    const handlerName = typeof action === 'string' && Object.hasOwn(PROPERTY_ACTION_HANDLERS, action) ? PROPERTY_ACTION_HANDLERS[action as keyof typeof PROPERTY_ACTION_HANDLERS] : null;
    if (!handlerName) return { success: false, error: 'Unknown property action.' };
    const result = this[handlerName](player!, tile!);
    this.settleDebtAfterPropertyAction(player!, result);
    return result;
  },

  settleDebtAfterPropertyAction(this: PropertyGame, player: PropertyPlayer, result: PropertyResult | null | undefined): void {
    if (!result) return;
    if (!result.success) return;
    const pending = this.pendingPayment;
    if (!pending) return;
    if (pending.playerId !== player.id) return;
    this.trySettlePendingPayment();
  },

  // The shared gates of management actions, in check order: existence and ownership first. Building follows the turn window;
  // selling buildings stays legal off-turn for classic liquidity and debt rescue. Mortgage legs also skip the turn window;
  // live-seat and property-offer gates still apply.
  propertyActionRejection(this: PropertyGame, player: MaybePlayer, tile: MaybeTile, action: unknown): PropertyFailure | null {
    // A finished match owns no property: build, sell, mortgage and unmortgage
    // are refused before any gate below can touch the table.
    if (!this.started) return { success: false, error: GAME_NOT_RUNNING_ERROR };
    if (!player) return { success: false, error: 'Property not found.' };
    if (!tile) return { success: false, error: 'Property not found.' };
    const rejection = deedManagementRejection(this, player, tile);
    if (rejection) return rejection;
    if (action === 'sell-deed') return { success: false, error: BANK_DEED_BUYBACK_UNAVAILABLE };
    if (this.isBuildOrSellAction(action)) return this.buildSellRejection(player, action);
    if (action === 'unmortgage') return this.unmortgageActionRejection(player);
    return this.mortgageActionRejection(player);
  },

  propertyOpenOfferRejection(this: PropertyGame, tile: PropertyTile): PropertyFailure | null {
    const { tradeIndices, contractIndices } = pendingDeeds(this);
    if (tradeIndices.some(index => Number(index) === Number(tile.index))
      || contractIndices.some(index => index != null && Number(index) === Number(tile.index))) {
      return { success: false, error: 'Resolve the offer involving this property before managing it.' };
    }
    return null;
  },

  buildSellRejection(this: PropertyGame, player: PropertyPlayer, action: unknown): PropertyFailure | null {
    if (action === 'sell-house') return null;
    if (!this.pendingDebtFor(player)) return this.buildWindowRejection(player);
    if (action === 'build-house') return { success: false, error: 'You cannot build while settling a debt.' };
    return null;
  },

  mortgageActionRejection(this: PropertyGame, player: PropertyPlayer): PropertyFailure | null {
    return this.propertySeatRejection(player);
  },

  unmortgageActionRejection(this: PropertyGame, player: PropertyPlayer): PropertyFailure | null {
    const seat = this.propertySeatRejection(player);
    if (seat) return seat;
    if (this.pendingDebtFor(player)) return { success: false, error: 'You cannot unmortgage while settling a debt.' };
    return null;
  },

  isBuildOrSellAction(action: unknown): boolean {
    if (action === 'build-house') return true;
    return action === 'sell-house';
  },

  // Every claim the seat still owes, head plus queue: a claim parked behind
  // another debtor is still owed cash, so it gates the same verbs.
  pendingDebtFor(this: PropertyGame, player: MaybePlayer): boolean {
    return pendingDebtOwedBy(this, player) > 0;
  },

  buildWindowRejection(this: PropertyGame, player: PropertyPlayer): PropertyFailure | null {
    if (player.id !== this.currentPlayerId) {
      return { success: false, error: 'You can only build during your turn.' };
    }
    if (this.hasRolled && !this.awaitingEndTurn) return this.rolledWindowRejection();
    return null;
  },

  rolledWindowRejection(this: PropertyGame): PropertyFailure | null {
    if (this.extraRollPending) return null;
    return { success: false, error: 'You can only build before rolling the dice.' };
  },

  buildingLimitRejection(this: PropertyGame, player: PropertyPlayer): PropertyFailure | null {
    const buildLimit = Number(this.activeEventEffects().buildingLimitPerTurn);
    if (!this.overTurnBuildLimit(player, buildLimit)) return null;
    return { success: false, error: 'The active event limits building actions this turn.' };
  },

  overTurnBuildLimit(player: PropertyPlayer, buildLimit: number): boolean {
    if (!Number.isFinite(buildLimit)) return false;
    if (buildLimit <= 0) return false;
    return (player.buildActionsThisTurn || 0) >= buildLimit;
  },

  // Side effects a completed build awards, beyond the house itself.
  applyBuildBonuses(this: PropertyGame, player: PropertyPlayer): void {
    this.markBubbleRebuild(player);
    if (this.settings.evenBuild) player.evenBuilds = (player.evenBuilds || 0) + 1;
    this.markPublicWorksBuild(player);
  },

  markBubbleRebuild(player: PropertyPlayer): void {
    if (!player.housingBubbleEnded) return;
    if (!(player.soldBuildingsDuringHousingBubble! > 0)) return;
    player.rebuiltAfterHousingBubble = true;
  },

  markPublicWorksBuild(this: PropertyGame, player: PropertyPlayer): void {
    if (!this.isPublicWorksElection()) return;
    player.publicWorksBuilds = (player.publicWorksBuilds || 0) + 1;
  },

  buildHousePropertyAction(this: PropertyGame, player: PropertyPlayer, tile: PropertyTile): PropertyResult {
    if (!this.canBuildOnTile(player, tile)) {
      return { success: false, error: 'You cannot build on this property right now.' };
    }
    const limit = this.buildingLimitRejection(player);
    if (limit) return limit;
    const cost = this.getPropertyHouseCost(tile);
    const cashReason = propertyCashReason(this, player, cost, 'Insufficient cash to build a house.');
    if (cashReason) return { success: false, error: cashReason };
    player.cash -= cost;
    tile.houseCount = (tile.houseCount || 0) + 1;
    player.buildActionsThisTurn = (player.buildActionsThisTurn || 0) + 1;
    this.applyBuildBonuses(player);
    this.feedMessage(`${player.nickname} built a ${buildingLabel(tile.houseCount)} on ${tile.name}.`);
    return { success: true };
  },

  sellHousePropertyAction(this: PropertyGame, player: PropertyPlayer, tile: PropertyTile): PropertyResult {
    if (!this.canSellFromTile(player, tile)) {
      return { success: false, error: 'You cannot sell a house from this property right now.' };
    }
    const saleValue = this.houseResaleValue(tile);
    const wasHotel = (tile.houseCount || 0) >= 5;
    tile.houseCount = Math.max(0, (tile.houseCount || 0) - 1);
    player.cash += saleValue;
    if (this.globalEventActive('housing-bubble')) player.soldBuildingsDuringHousingBubble = (player.soldBuildingsDuringHousingBubble || 0) + 1;
    this.feedMessage(`${player.nickname} sold a ${buildingLabel(wasHotel ? 5 : 0)} from ${tile.name}.`);
    return { success: true };
  },

  // A house sells back for half its cost. The basis is the printed group house cost, capped at the current build cost, so a
  // cost-raising event cannot let a house built earlier (or during a cost-cutting event) sell for more than was paid for it.
  houseResaleBasis(this: PropertyGame, tile: MaybeTile): number {
    const printed = PROPERTY_HOUSE_COST_BY_GROUP[tile?.group as keyof typeof PROPERTY_HOUSE_COST_BY_GROUP] || 0;
    return Math.min(printed, this.getPropertyHouseCost(tile));
  },

  houseResaleValue(this: PropertyGame, tile: MaybeTile): number {
    return Math.max(0, Math.floor(this.houseResaleBasis(tile) * this.buildingSaleMultiplier()));
  },

  buildingSaleMultiplier(this: PropertyGame): number {
    const eventSaleMultiplier = Number(this.activeEventEffects().buildingSaleMultiplier);
    if (!Number.isFinite(eventSaleMultiplier)) return 0.5;
    if (eventSaleMultiplier < 0) return 0.5;
    return eventSaleMultiplier;
  },

  propertyActionProjection(this: PropertyGame, viewer: MaybePlayer, property: MaybeTile) {
    if (!ownsProperty(viewer, property)) return null;
    const player = viewer!;
    const tile = property!;
    const houseCost = this.getPropertyHouseCost(tile);
    const saleValue = this.houseResaleValue(tile);
    const mortgageValue = Math.floor((tile.price || 0) / 2 * this.propertyValueMultiplier());
    const unmortgageCost = unmortgageCostFor(tile.price, this.propertyValueMultiplier());
    const costs = { houseCost, unmortgageCost };
    const tradeDeedReason = this.tradeDeedActionRejection(player, tile);
    return {
      buildHouse: projectedAction({ game: this, player, tile, action: 'build-house', cost: houseCost, costs }),
      sellHouse: projectedAction({ game: this, player, tile, action: 'sell-house', cost: saleValue, costs }),
      mortgage: projectedAction({ game: this, player, tile, action: 'mortgage', cost: mortgageValue, costs }),
      unmortgage: projectedAction({ game: this, player, tile, action: 'unmortgage', cost: unmortgageCost, costs }),
      tradeDeed: { enabled: !tradeDeedReason, reason: tradeDeedReason }
    };
  },

  sellDeedPropertyAction(): PropertyFailure {
    return { success: false, error: BANK_DEED_BUYBACK_UNAVAILABLE };
  },

  mortgagePropertyAction(this: PropertyGame, player: PropertyPlayer, tile: PropertyTile): PropertyResult {
    if (!this.canMortgageTile(player, tile)) {
      return { success: false, error: 'You cannot mortgage this property right now.' };
    }
    tile.mortgaged = true;
    const amount = Math.floor((tile.price || 0) / 2 * this.propertyValueMultiplier());
    player.cash += amount;
    this.feedMessage(`${player.nickname} mortgaged ${tile.name} for $${amount}.`);
    return { success: true };
  },

  propertyValueMultiplier(this: PropertyGame): number {
    const valueMultiplier = Number(this.activeEventEffects().propertyValueMultiplier);
    if (!Number.isFinite(valueMultiplier)) return 1;
    if (valueMultiplier <= 0) return 1;
    return valueMultiplier;
  },

  unmortgagePropertyAction(this: PropertyGame, player: PropertyPlayer, tile: PropertyTile): PropertyResult {
    if (!this.canUnmortgageTile(player, tile)) {
      return { success: false, error: 'You cannot unmortgage this property right now.' };
    }
    const cost = unmortgageCostFor(tile.price, this.propertyValueMultiplier());
    const cashReason = propertyCashReason(this, player, cost, 'Insufficient cash to unmortgage this property.');
    if (cashReason) return { success: false, error: cashReason };
    player.cash -= cost;
    tile.mortgaged = false;
    this.feedMessage(`${player.nickname} unmortgaged ${tile.name}.`);
    return { success: true };
  }
};

export { propertyApi };
