import type { RentShareContract } from "./rentShareRules.js";
interface PropertyPlayer { id: string | number; cash?: unknown; properties: number[]; fullGroups?: Set<string>; bubbleSurvivor?: boolean; housingBubbleEnded?: boolean }
interface PropertyTile { index: number; type?: string; group?: string; ownerId?: string | number | null; houseCount?: number; mortgaged?: boolean; price?: number; purchasePricePaid?: number | null; equityShares?: {contractId?: string | number | null}[] }
interface PropertyContract { status: string; terminatedRound?: number; [key: string]: unknown }
interface PropertyGame {
 tiles: PropertyTile[]; boardVariant: string; roundNumber: number; playerContracts?: RentShareContract[] | null;
 settings: {evenBuild?: boolean; mortgage?: boolean};
 activePlayers(): PropertyPlayer[]; getTile(index: number): PropertyTile | undefined; playerGroups(player: PropertyPlayer): string[];
 hasFullSet(id: string | number, group: string | undefined): boolean; getGroupTiles(group: string | undefined): PropertyTile[];
 getPlayerById(id: string | number | null | undefined): PropertyPlayer | null | undefined;
 isLoanCollateral(owner: PropertyPlayer, tile: PropertyTile): boolean; isPlayerContractCollateral(owner: PropertyPlayer, tile: PropertyTile): boolean;
 isConstructionBlocked(): boolean; globalEventActive(name: string): boolean; activeEventEffects(): { mortgagesBlocked?: unknown };
 playerContractById(id: string | number | null | undefined): PropertyContract | null; terminateTileEquityShares(tile: PropertyTile): void;
 resetDeedTile(tile: PropertyTile, player: PropertyPlayer | null, options: {preserveMortgage: boolean}): void;
 detachDeedFromOwner(player: PropertyPlayer | null, tile: PropertyTile): void; attachDeedToOwner(player: PropertyPlayer | null, tile: PropertyTile): void;
 refreshPlayerGroups(player: PropertyPlayer): void;
}
// Deed bookkeeping on GameState: tile lookup, moving a deed between owners, colour-group queries and the last-place check.
// Whether a deed may be built on, sold from or mortgaged is decided by propertyRules.js; the player actions are propertyApi.js.
import { equityShareContractLive } from './contractSummary.js';
import { HOTEL_LEVEL } from './gameData.js';
import { canBuildOnTile, canMortgageTile, canSellFromTile, canUnmortgageTile, isTradeableTile } from './propertyRules.js';
import { tileIndexById } from './boardRegistry.js';

function hasRecordedPurchasePrice(tile: PropertyTile) {
  return tile.purchasePricePaid != null && Number.isFinite(Number(tile.purchasePricePaid)) && Number(tile.purchasePricePaid) >= 0;
}

export const gamePropertyApi = {
  getTile(this: PropertyGame, index: number) {
    // Board tiles are built positionally (boardRegistry sets tile.index to its array slot) and never reordered,
    // so the slot is the answer; the scan is only a fallback for an index that does not match its slot.
    const direct = this.tiles[index];
    if (direct && direct.index === index) return direct;
    return this.tiles.find(tile => tile.index === index);
  },

  tileIndexForId(this: PropertyGame, tileId: string) {
    return tileIndexById(this.boardVariant, tileId) ?? null;
  },

  getGroupTiles(this: PropertyGame, group: string | undefined) {
    return this.tiles.filter(tile => tile.group === group && tile.type === 'property');
  },

  totalBuildings(this: PropertyGame) {
    return this.tiles.reduce((sum, tile) => sum + Math.max(0, Math.min(HOTEL_LEVEL, Number(tile.houseCount) || 0)), 0);
  },

  totalCash(this: PropertyGame) {
    return this.activePlayers().reduce((sum, player) => sum + Math.max(0, Number(player.cash) || 0), 0);
  },

  playerGroups(this: PropertyGame, player: PropertyPlayer | null) {
    if (!player) return [];
    return [...new Set(player.properties.map(index => this.getTile(index)?.group).filter((group): group is string => Boolean(group)))];
  },

  refreshPlayerGroups(this: PropertyGame, player: PropertyPlayer | null) {
    if (!player) return;
    if (!(player.fullGroups instanceof Set)) player.fullGroups = new Set();
    const complete = this.playerGroups(player).filter(group => this.hasFullSet(player.id, group));
    complete.forEach(group => player.fullGroups!.add(group));
  },

  isTradeableTile(this: PropertyGame, tile: PropertyTile | null) {
    return isTradeableTile(this, tile);
  },

  canBuildOnTile(this: PropertyGame, player: PropertyPlayer | null, tile: PropertyTile | null) {
    return canBuildOnTile(this, player, tile);
  },

  canSellFromTile(this: PropertyGame, player: PropertyPlayer | null, tile: PropertyTile | null) {
    return canSellFromTile(this, player, tile);
  },

  canMortgageTile(this: PropertyGame, player: PropertyPlayer | null, tile: PropertyTile | null) {
    return canMortgageTile(this, player, tile);
  },

  canUnmortgageTile(this: PropertyGame, player: PropertyPlayer | null, tile: PropertyTile | null) {
    return canUnmortgageTile(this, player, tile);
  },

  applyPropertyOwnershipChange(this: PropertyGame, fromPlayer: PropertyPlayer | null, toPlayer: PropertyPlayer | null, tile: PropertyTile, { preserveMortgage = false }: {preserveMortgage?: boolean} = {}) {
    this.terminateTileEquityShares(tile);
    this.resetDeedTile(tile, toPlayer, { preserveMortgage });
    // A trade or claim has no reliably attributable per-deed cash price, so
    // the last bank/auction acquisition basis follows the deed unchanged.
    // Legacy deeds first transferred without a basis use their printed price.
    if (toPlayer && !hasRecordedPurchasePrice(tile)) {
      tile.purchasePricePaid = Math.max(0, Math.floor(Number(tile.price) || 0));
    }
    if (!toPlayer) tile.purchasePricePaid = null;
    this.detachDeedFromOwner(fromPlayer, tile);
    this.attachDeedToOwner(toPlayer, tile);
  },

  terminateTileEquityShares(this: PropertyGame, tile: PropertyTile) {
    const shares = Array.isArray(tile?.equityShares) ? tile.equityShares : [];
    shares.forEach(share => {
      const contract = this.playerContractById(share.contractId);
      if (!contract || !equityShareContractLive(contract)) return;
      contract.status = 'terminated';
      contract.terminatedRound = this.roundNumber;
    });
  },

  resetDeedTile(this: PropertyGame, tile: PropertyTile, toPlayer: PropertyPlayer | null, { preserveMortgage = false }: {preserveMortgage?: boolean} = {}) {
    tile.ownerId = toPlayer ? toPlayer.id : null;
    if (!preserveMortgage) tile.mortgaged = false;
    tile.houseCount = 0;
    tile.equityShares = [];
  },

  detachDeedFromOwner(this: PropertyGame, fromPlayer: PropertyPlayer | null, tile: PropertyTile) {
    if (!fromPlayer) return;
    fromPlayer.properties = fromPlayer.properties.filter(propertyIndex => propertyIndex !== tile.index);
    // A bubble-survivor deed must remain in the original owner's hands
    // through recovery; transferring it invalidates that achievement fact.
    if (!fromPlayer.bubbleSurvivor) return;
    if (!fromPlayer.housingBubbleEnded) return;
    fromPlayer.bubbleSurvivor = fromPlayer.properties.some(index => (this.getTile(index)?.houseCount || 0) > 0);
  },

  attachDeedToOwner(this: PropertyGame, toPlayer: PropertyPlayer | null, tile: PropertyTile) {
    if (!toPlayer) return;
    if (!toPlayer.properties.includes(tile.index)) toPlayer.properties.push(tile.index);
    this.refreshPlayerGroups(toPlayer);
  },

  // Catch-up rule: strictly last by cash among two or more live seats. Ties and solo tables pay no bonus.
  isLastPlaceByCash(this: PropertyGame, player: PropertyPlayer | null) {
    if (!player) return false;
    const live = this.activePlayers();
    if (live.length < 2) return false;
    const cashOf = (seat: PropertyPlayer) => Number(seat.cash) || 0;
    return live.every(entry => entry.id === player.id || cashOf(player) < cashOf(entry));
  },

  hasFullSet(this: PropertyGame, ownerId: string | number, group: string | undefined) {
    const groupTiles = this.tiles.filter(tile => tile.group === group);
    return groupTiles.every(tile => tile.ownerId === ownerId);
  }
};
