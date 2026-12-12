import type { RentShareGame, DeedTile } from './rentShareRules.js';
interface Player { id: string | number }
interface Tile extends DeedTile { type?: string; group?: string; ownerId?: string | number | null; houseCount?: number; mortgaged?: boolean }
interface Game extends RentShareGame {
  settings: { evenBuild?: boolean; mortgage?: boolean };
  isLoanCollateral(owner: Player, tile: Tile): boolean;
  isPlayerContractCollateral(owner: Player, tile: Tile): boolean;
  getPlayerById(id: string | number | null | undefined): Player | null | undefined;
  getGroupTiles(group: string | undefined): Tile[];
  isConstructionBlocked(): boolean;
  hasFullSet(id: string | number, group: string | undefined): boolean;
  globalEventActive(name: string): boolean;
  activeEventEffects(): { mortgagesBlocked?: unknown };
}
// Board-tile eligibility rules: what a player may trade, build on, sell from, mortgage, or unmortgage. Pure: every predicate reads the
// GameState it is handed (via its accessor methods) and never mutates. property-actions.test.js and rent.test.js pin every branch.
// It answers "is this allowed?"; propertyApi.js performs the action and produces the error text.
import { HOTEL_LEVEL } from './gameData.js';
import { deedHasShareInterest, rentShareConstructionAllowed } from './rentShareRules.js';

// Only deeds (properties, utilities, railroads) can be traded or mortgaged.
function isDeedTile(tile: Tile) {
  if (tile.type === 'property') return true;
  if (tile.type === 'utility') return true;
  if (tile.type === 'railroad') return true;
  return false;
}

function tileEncumbered(game: Game, owner: Player | null | undefined, tile: Tile) {
  if (!owner) return false;
  if (game.isLoanCollateral(owner, tile)) return true;
  return game.isPlayerContractCollateral(owner, tile);
}

function tradeableTileUnencumbered(game: Game, tile: Tile) {
  if (deedHasShareInterest(game, tile)) return false;
  if (tileEncumbered(game, game.getPlayerById(tile.ownerId), tile)) return false;
  return true;
}

function groupHasBuildings(game: Game, tile: Tile) {
  if (tile.type !== 'property' || !tile.group) return false;
  return game.getGroupTiles(tile.group).some(entry => (entry.houseCount || 0) > 0);
}

export function isTradeableTile(game: Game, tile: Tile | null | undefined) {
  if (!tile) return false;
  if (!tile.ownerId) return false;
  if (!tradeableTileUnencumbered(game, tile)) return false;
  if (!isDeedTile(tile)) return false;
  if ((tile.houseCount || 0) > 0) return false;
  return !groupHasBuildings(game, tile);
}

function ownedUnmortgagedProperty(game: Game, player: Player, tile: Tile) {
  if (tile.type !== 'property') return false;
  if (tile.ownerId !== player.id) return false;
  if (tileEncumbered(game, player, tile)) return false;
  // A temporary rent share leaves construction and its costs with the owner.
  // Legacy equity keeps its construction restriction.
  if (!rentShareConstructionAllowed(game, tile)) return false;
  return !tile.mortgaged;
}

function buildPreconditionsAllow(game: Game, player: Player | null | undefined, tile: Tile | null | undefined) {
  if (!player) return false;
  if (!tile) return false;
  if (game.isConstructionBlocked()) return false;
  return true;
}

function buildOwnershipAllows(game: Game, player: Player | null | undefined, tile: Tile | null | undefined) {
  if (!buildPreconditionsAllow(game, player, tile)) return false;
  return ownedUnmortgagedProperty(game, player!, tile!);
}

function buildGroupAllows(game: Game, player: Player, tile: Tile, groupTiles: Tile[]) {
  if (!groupTiles.length) return false;
  if (groupTiles.some(entry => entry.mortgaged)) return false;
  return evenBuildAllows(game, player, tile, groupTiles);
}

function evenBuildAllows(game: Game, player: Player, tile: Tile, groupTiles: Tile[]) {
  if (!game.settings.evenBuild) return (tile.houseCount || 0) < HOTEL_LEVEL;
  // Even-build rule: only a tile at the group's lowest level may get the next house.
  const houseLevels = groupTiles.map(entry => entry.houseCount || 0);
  const minLevel = Math.min(...houseLevels);
  if ((tile.houseCount || 0) !== minLevel) return false;
  return (tile.houseCount || 0) < HOTEL_LEVEL;
}

export function canBuildOnTile(game: Game, player: Player | null | undefined, tile: Tile | null | undefined) {
  if (!buildOwnershipAllows(game, player, tile)) return false;
  if (!game.hasFullSet(player!.id, tile!.group)) return false;
  const groupTiles = game.getGroupTiles(tile!.group).filter(entry => entry.ownerId === player!.id);
  return buildGroupAllows(game, player!, tile!, groupTiles);
}

function evenBuildAllowsSell(game: Game, player: Player, tile: Tile, groupTiles: Tile[]) {
  if (!game.settings.evenBuild) return (tile.houseCount || 0) > 0;
  // Even-build rule: only a tile at the group's highest level may lose a house.
  const houseLevels = groupTiles.map(entry => entry.houseCount || 0);
  const maxLevel = Math.max(...houseLevels);
  if ((tile.houseCount || 0) !== maxLevel) return false;
  return (tile.houseCount || 0) > 0;
}

function ownedPropertyTile(game: Game, player: Player | null | undefined, tile: Tile | null | undefined) {
  if (!player) return false;
  if (!tile) return false;
  if (tile.type !== 'property') return false;
  if (tile.ownerId !== player.id) return false;
  // Building-sale proceeds belong to the temporary rent-share deed owner.
  // Legacy equity and pledged collateral keep their restrictions.
  if (tileEncumbered(game, player, tile)) return false;
  return rentShareConstructionAllowed(game, tile);
}

function sellGroupTiles(game: Game, player: Player, tile: Tile) {
  return game.getGroupTiles(tile!.group).filter(entry => entry.ownerId === player!.id);
}

export function canSellFromTile(game: Game, player: Player | null | undefined, tile: Tile | null | undefined) {
  if (!ownedPropertyTile(game, player, tile)) return false;
  const groupTiles = sellGroupTiles(game, player!, tile!);
  if (!groupTiles.length) return false;
  return evenBuildAllowsSell(game, player!, tile!, groupTiles);
}

function mortgageBlockedByEvent(game: Game) {
  if (game.globalEventActive('credit-freeze')) return true;
  if (game.globalEventActive('bank-run')) return true;
  return Boolean(game.activeEventEffects().mortgagesBlocked);
}

function mortgageOwnershipAllows(game: Game, player: Player | null | undefined, tile: Tile | null | undefined) {
  if (!player) return false;
  if (!tile) return false;
  if (tile.ownerId !== player.id) return false;
  return Boolean(game.settings.mortgage);
}

function mortgageSecurityAllows(game: Game, player: Player, tile: Tile) {
  if (mortgageBlockedByEvent(game)) return false;
  if (tileEncumbered(game, player, tile)) return false;
  return !deedHasShareInterest(game, tile);
}

function mortgageTileShapeAllows(game: Game, player: Player, tile: Tile) {
  if (!isDeedTile(tile)) return false;
  if ((tile.houseCount || 0) > 0) return false;
  if (tile.mortgaged) return false;
  return !groupHasBuildings(game, tile);
}

export function canMortgageTile(game: Game, player: Player | null | undefined, tile: Tile | null | undefined) {
  if (!mortgageOwnershipAllows(game, player, tile)) return false;
  if (!mortgageSecurityAllows(game, player!, tile!)) return false;
  if (!mortgageTileShapeAllows(game, player!, tile!)) return false;
  return true;
}

function unmortgageFrozen(game: Game) {
  if (game.globalEventActive('housing-bubble')) return true;
  if (game.globalEventActive('credit-freeze')) return true;
  if (game.globalEventActive('bank-run')) return true;
  // Effects fallback: during a combination event the merged effect set carries mortgagesBlocked from whichever parent fired,
  // while the sibling ID gates above may have gone dark. Mirror the mortgageBlockedByEvent fallback so both directions stay frozen.
  return Boolean(game.activeEventEffects().mortgagesBlocked);
}

function unmortgageOwnershipAllows(player: Player | null | undefined, tile: Tile | null | undefined) {
  if (!player) return false;
  if (!tile) return false;
  if (tile.ownerId !== player.id) return false;
  return tile.mortgaged;
}

export function canUnmortgageTile(game: Game, player: Player | null | undefined, tile: Tile | null | undefined) {
  if (!unmortgageOwnershipAllows(player, tile)) return false;
  if (unmortgageFrozen(game)) return false;
  return !game.isPlayerContractCollateral(player!, tile!);
}

// The price to lift a mortgage: the mortgage value plus 10 percent, scaled by the event value multiplier, rounded up to whole dollars.
// The product is trimmed to micro-dollars first: 50 * 1.1 is 55.00000000000001 in floating point, and a bare ceil would charge $56, not $55.
export function unmortgageCostFor(price: number | undefined, valueMultiplier = 1) {
  const mortgageValue = Math.floor((price || 0) / 2);
  return Math.ceil(Number((mortgageValue * 1.1 * valueMultiplier).toFixed(6)));
}
