// Landing resolution as a prototype mixin: what happens when a player's movement ends on a tile. gameLogic.js assigns this object
// onto GameState.prototype. Landing is a type-keyed resolver table plus per-landing methods; feed strings, guard order and
// side-effect sequence are pinned by gameLogic.test.js, applyCard.test.js and casino-bankruptcy.test.js.

import type { auctionApi, AuctionTile } from './auctionApi.js';
import type { cardApi } from './cardApi.js';
import type { MovementOptions, PresentationPlayer } from './gamePresentation.js';
import type { pendingPaymentApi } from './pendingPaymentApi.js';

type SeatId = PresentationPlayer['id'];
type LandingSeat = PresentationPlayer & {
  nickname: string;
  cash: number;
  properties: readonly number[];
  inJail?: boolean;
  jailTurns?: number;
  bankrupt?: boolean;
  airportVisits?: Set<number>;
  taxTilesVisited?: Set<number>;
  airportOwnedDuringStrike?: boolean;
  nonAirportRentDuringStrike?: boolean;
};
type MaybeSeat = LandingSeat | null | undefined;
type LandingTile = Pick<AuctionTile, 'index' | 'name' | 'price' | 'ownerId' | 'mortgaged'> & {
  type: string;
  amount?: number;
};
type MaybeTile = LandingTile | null | undefined;
type LandingOptions = { allowExtraRoll?: boolean; skipVacationCollect?: boolean };
type LandingResult = {
  success: true;
  message?: string;
  auctionStarted?: boolean;
  purchaseOffer?: { tileIndex: number; name: string; price: number };
};
type LandingOutcome = LandingResult | { success: false; error: string } | ReturnType<typeof cardApi.handleChanceTile>;
type LandingResolver = (this: LandingGame, player: LandingSeat, tile: LandingTile, options: LandingOptions) => LandingOutcome;
type RentLabel = 'property' | 'utility' | 'railroad';
type LandingDebt = Parameters<typeof pendingPaymentApi.chargePlayer>[0];

interface LandingDependencies {
  tiles: readonly LandingTile[];
  vacationPool: number;
  settings: { auction?: unknown; vacationCash?: unknown; noRentWhileInPrison?: unknown };
  pendingPurchaseOffer: { playerId: SeatId; tileIndex: number } | null;
  getTile(index: number): MaybeTile;
  getPlayerById(id: LandingTile['ownerId']): MaybeSeat;
  feedMessage(message: string): void;
  resolveTurnAfterAction(options: LandingOptions): unknown;
  recordPresentationMove(player: LandingSeat, to: number, options: MovementOptions): void;
  handleChanceTile(player: LandingSeat, options: LandingOptions, deck: 'surprise' | 'treasure'): ReturnType<typeof cardApi.handleChanceTile>;
  globalEventActive(kind: string): unknown;
  globalEventIncludes(kind: string): unknown;
  activeEventEffects(): { taxMultiplier?: unknown };
  isLowTaxElection(): unknown;
  chargePlayer(debt: LandingDebt): unknown;
  startAuction(tile: LandingTile, playerId: SeatId): ReturnType<typeof auctionApi.startAuction>;
  calculateRent(tile: LandingTile): number;
}
interface LandingEngine {
  applyTile(player: LandingSeat, tile: MaybeTile, options?: LandingOptions): LandingOutcome;
  landingResolverFor(tile: MaybeTile): LandingResolver | null | undefined;
  recordLandingFacts(player: LandingSeat, tile: MaybeTile): void;
  recordAirportVisit(player: LandingSeat, tile: LandingTile): void;
  recordTaxVisit(player: LandingSeat, tile: LandingTile): void;
  landingChance: LandingResolver;
  landingTreasure: LandingResolver;
  landingVacation: LandingResolver;
  landingStart: LandingResolver;
  landingJailVisiting: LandingResolver;
  landingVacationPool: LandingResolver;
  landingGoToVacation: LandingResolver;
  landingGoToJail: LandingResolver;
  handlePropertyTile(player: LandingSeat, tile: LandingTile, options?: LandingOptions): LandingOutcome;
  handleTaxTile(player: LandingSeat, tile: LandingTile, options?: LandingOptions): LandingResult;
  taxAmountDue(tile: LandingTile): number;
  taxMultiplierActive(multiplier: number): boolean;
  chargeLandedTax(player: LandingSeat, amount: number, options: LandingOptions): void;
  handleVacationTile(player: LandingSeat, options?: LandingOptions): LandingResult;
  handleRailroadTile(player: LandingSeat, tile: LandingTile, options?: LandingOptions): LandingOutcome;
  handleUtilityTile(player: LandingSeat, tile: LandingTile, options?: LandingOptions): LandingOutcome;
  handleBuyableTile(player: LandingSeat, tile: LandingTile, options?: LandingOptions, label?: RentLabel): LandingOutcome;
  unownedTileOutcome(player: LandingSeat, tile: LandingTile): LandingOutcome;
  rentCollectOutcome(player: LandingSeat, owner: MaybeSeat, options: LandingOptions, label: RentLabel): LandingResult | null;
  landOnVacantDeed(options: LandingOptions): LandingResult;
  chargeLandedRent(player: LandingSeat, tile: LandingTile, owner: LandingSeat, options: LandingOptions): LandingResult;
  recordAirportStrikeRentFacts(tile: LandingTile, owner: LandingSeat): void;
}
interface LandingGame extends LandingDependencies, LandingEngine {}

// Landing outcome per tile type. Types with no
// entry (and a missing tile) fall through to the shared resolve-tail branch.
// Every entry takes the uniform (player, tile, options) landing signature.
type LandingHandler = 'landingStart' | 'handlePropertyTile' | 'handleTaxTile' | 'landingChance' | 'landingTreasure'
  | 'landingJailVisiting' | 'landingVacationPool' | 'landingGoToVacation' | 'landingGoToJail' | 'landingVacation'
  | 'handleUtilityTile' | 'handleRailroadTile';
const LANDING_RESOLVERS: Readonly<Record<string, LandingHandler | undefined>> = {
  start: 'landingStart',
  property: 'handlePropertyTile',
  tax: 'handleTaxTile',
  chance: 'landingChance',
  chest: 'landingTreasure',
  jail: 'landingJailVisiting',
  parking: 'landingVacationPool',
  goToVacation: 'landingGoToVacation',
  goToJail: 'landingGoToJail',
  vacation: 'landingVacation',
  utility: 'handleUtilityTile',
  railroad: 'handleRailroadTile'
};

const tileApi: LandingEngine & ThisType<LandingGame> = {
  applyTile(player, tile, options = {}) {
    this.recordLandingFacts(player, tile);
    const resolver = this.landingResolverFor(tile);
    if (resolver) return resolver.call(this, player, tile!, options);
    this.resolveTurnAfterAction(options);
    return { success: true };
  },

  landingResolverFor(tile) {
    if (!tile) return null;
    const name = LANDING_RESOLVERS[tile.type];
    if (!name) return null;
    return this[name];
  },

  recordLandingFacts(player, tile) {
    if (!tile) return;
    if (tile.type === 'railroad') this.recordAirportVisit(player, tile);
    if (tile.type === 'tax') this.recordTaxVisit(player, tile);
  },

  recordAirportVisit(player, tile) {
    if (!(player.airportVisits instanceof Set)) player.airportVisits = new Set();
    player.airportVisits.add(tile.index);
  },

  recordTaxVisit(player, tile) {
    if (!(player.taxTilesVisited instanceof Set)) player.taxTilesVisited = new Set();
    player.taxTilesVisited.add(tile.index);
  },

  landingChance(player, tile, options) {
    return this.handleChanceTile(player, options, 'surprise');
  },

  landingTreasure(player, tile, options) {
    return this.handleChanceTile(player, options, 'treasure');
  },

  landingVacation(player, tile, options) {
    return this.handleVacationTile(player, options);
  },

  landingStart(player, tile, options) {
    this.feedMessage(`${player.nickname} landed on Start.`);
    this.resolveTurnAfterAction(options);
    return { success: true };
  },

  landingJailVisiting(player, tile, options) {
    this.feedMessage(`${player.nickname} is visiting Jail.`);
    this.resolveTurnAfterAction(options);
    return { success: true };
  },

  landingVacationPool(player, tile, options) {
    if (this.vacationPool > 0) {
      player.cash += this.vacationPool;
      this.feedMessage(`${player.nickname} swept the Vacation pool for $${this.vacationPool}.`);
      this.vacationPool = 0;
    } else {
      this.feedMessage(`${player.nickname} took a breather at Free Parking.`);
    }
    this.resolveTurnAfterAction(options);
    return { success: true };
  },

  landingGoToVacation(player, tile, options) {
    this.recordPresentationMove(player, this.tiles.find(tileItem => tileItem.type === 'vacation')!.index, { cause: 'vacation', teleport: true });
    player.position = this.tiles.find(tileItem => tileItem.type === 'vacation')!.index;
    player.inJail = false;
    player.jailTurns = 0;
    this.vacationPool += 50;
    this.feedMessage(`${player.nickname} was sent on Vacation and added $50 to the pool.`);
    this.resolveTurnAfterAction({ ...options, allowExtraRoll: false });
    return { success: true };
  },

  landingGoToJail(player, tile, options) {
    this.recordPresentationMove(player, this.tiles.find(tileItem => tileItem.type === 'jail')!.index, { cause: 'jail', teleport: true });
    player.position = this.tiles.find(tileItem => tileItem.type === 'jail')!.index;
    player.inJail = true;
    player.jailTurns = 0;
    this.feedMessage(`${player.nickname} was sent to Jail.`);
    this.resolveTurnAfterAction({ ...options, allowExtraRoll: false });
    return { success: true };
  },

  handlePropertyTile(player, tile, options = {}) {
    return this.handleBuyableTile(player, tile, options, 'property');
  },

  handleTaxTile(player, tile, options = {}) {
    this.recordTaxVisit(player, tile);
    const amount = this.taxAmountDue(tile);
    this.chargeLandedTax(player, amount, options);
    return { success: true };
  },

  // Event tax scaling, in this order: the inflation-spiral hard-code
  // wins outright, otherwise the generic multiplier applies, and the low-tax
  // platform shaves the survivor down to 60% (never below $1).
  taxAmountDue(tile) {
    let amount = tile.amount || 0;
    if (this.globalEventActive('inflation-spiral')) {
      return Math.ceil(amount * 1.4);
    }
    const taxMultiplier = Number(this.activeEventEffects().taxMultiplier);
    if (this.taxMultiplierActive(taxMultiplier)) {
      amount = Math.ceil(amount * taxMultiplier);
    }
    if (this.isLowTaxElection()) amount = Math.max(1, Math.floor(amount * 0.6));
    return amount;
  },

  taxMultiplierActive(multiplier) {
    if (!Number.isFinite(multiplier)) return false;
    return multiplier > 0;
  },

  chargeLandedTax(player, amount, options) {
    if (!this.settings.vacationCash) {
      this.chargePlayer({ player, amount, message: `${player.nickname} paid $${amount} in tax.`, turnOptions: options });
      return;
    }
    const message = `${player.nickname} paid $${amount} in tax into Vacation cash.`;
    this.chargePlayer({
      player,
      amount,
      message,
      turnOptions: options,
      hooks: { kind: 'vacation-pool' }
    });
  },

  handleVacationTile(player, options = {}) {
    if (!options.skipVacationCollect && this.vacationPool > 0) {
      player.cash += this.vacationPool;
      this.feedMessage(`${player.nickname} collected $${this.vacationPool} from Vacation cash.`);
      this.vacationPool = 0;
    } else {
      this.feedMessage(`${player.nickname} landed on Vacation.`);
    }
    this.resolveTurnAfterAction(options);
    return { success: true };
  },

  handleRailroadTile(player, tile, options = {}) {
    return this.handleBuyableTile(player, tile, options, 'railroad');
  },

  handleUtilityTile(player, tile, options = {}) {
    return this.handleBuyableTile(player, tile, options, 'utility');
  },

  handleBuyableTile(player, tile, options = {}, label = 'property') {
    if (tile.mortgaged) {
      this.feedMessage(`${player.nickname} landed on a mortgaged ${label} and paid no rent.`);
      this.resolveTurnAfterAction(options);
      return { success: true };
    }
    if (tile.ownerId === null) return this.unownedTileOutcome(player, tile);
    if (tile.ownerId === player.id) {
      this.feedMessage(`${player.nickname} landed on their own ${label}.`);
      this.resolveTurnAfterAction(options);
      return { success: true };
    }
    const owner = this.getPlayerById(tile.ownerId);
    const waiver = this.rentCollectOutcome(player, owner, options, label);
    if (waiver) return waiver;
    return this.chargeLandedRent(player, tile, owner!, options);
  },

  unownedTileOutcome(player, tile) {
    if (player.cash >= tile.price!) {
      this.pendingPurchaseOffer = { playerId: player.id, tileIndex: tile.index };
      return { success: true, purchaseOffer: { tileIndex: tile.index, name: tile.name, price: tile.price! } };
    }
    this.feedMessage(`${player.nickname} cannot afford ${tile.name}.`);
    if (!this.settings.auction) {
      this.pendingPurchaseOffer = { playerId: player.id, tileIndex: tile.index };
      return { success: true, purchaseOffer: { tileIndex: tile.index, name: tile.name, price: tile.price! } };
    }
    const auction = this.startAuction(tile, player.id);
    if (auction?.auctionPaused) return { success: true, message: auction.error };
    if (auction && auction.success === false) return auction;
    return { success: true, auctionStarted: true };
  },

  rentCollectOutcome(player, owner, options, label) {
    if (!owner) return this.landOnVacantDeed(options);
    if (owner.bankrupt) return this.landOnVacantDeed(options);
    if (!owner.inJail) return null;
    if (!this.settings.noRentWhileInPrison) return null;
    this.feedMessage(`${player.nickname} landed on ${owner.nickname}'s ${label}, but rent is not collected while the owner is in jail.`);
    this.resolveTurnAfterAction(options);
    return { success: true };
  },

  landOnVacantDeed(options) {
    this.resolveTurnAfterAction(options);
    return { success: true };
  },

  chargeLandedRent(player, tile, owner, options) {
    const rent = this.calculateRent(tile);
    this.recordAirportStrikeRentFacts(tile, owner);
    const message = `${player.nickname} paid $${rent} rent to ${owner.nickname}.`;
    const hooks: LandingDebt['hooks'] = { kind: 'equity-rent', equityTileIndex: tile.index, equityOwnerId: owner.id };
    this.chargePlayer({ player, creditor: owner, amount: rent, message, turnOptions: options, hooks });
    return { success: true };
  },

  recordAirportStrikeRentFacts(tile, owner) {
    // The rule belongs to the headline, so it also runs when the airport
    // strike was fused into a combination (travel-chaos).
    if (!this.globalEventIncludes('airport-strike')) return;
    if (owner.properties.some(index => { const deed = this.getTile(index); return deed?.type === 'railroad' && !deed.mortgaged; })) owner.airportOwnedDuringStrike = true;
    if (tile.type !== 'railroad') owner.nonAirportRentDuringStrike = true;
  }
};

export { tileApi };
