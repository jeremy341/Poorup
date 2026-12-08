// Shared opponent-aware trade valuation for bots (deterministic, testable). The no-AI accept path and the AI proposal builder both use it,
// so set completion is priced the same way. Integer whole dollars; tiles without group or owner info fall back to price-only (bare {price} stubs pass).
// Parameters are Jev-guided: quadratic progress credit, a 2x monopoly premium, flat traffic tiers, and one house as build-readiness.
import { PROPERTY_RENT_MULTIPLIERS } from './gameData.js';
import { unmortgageCostFor } from './propertyRules.js';

type SeatId = string | number;
type MaybeSeatId = SeatId | null | undefined;
type Group = string;
type MaybeGroup = Group | null | undefined;
// Calls from compact valuation fixtures need only a printed price, while the
// authoritative board supplies the other deed facts when they are available.
type Deed = {
  index?: number;
  price?: number;
  rent?: unknown;
  group?: MaybeGroup;
  ownerId?: MaybeSeatId;
  houseCount?: unknown;
  mortgaged?: boolean;
  type?: string;
};
type MaybeDeed = Deed | null | undefined;
type DeedResolver = (index: number) => MaybeDeed;
type TradeValuationGame = {
  tiles?: readonly MaybeDeed[] | null;
  getGroupTiles?(group: Group): readonly Deed[] | null | undefined;
  getTile?: DeedResolver;
  getPlayerById?(playerId: SeatId): { cash?: unknown } | null | undefined;
  propertyValueMultiplier?(): number;
  getPropertyHouseCost?(tile: Deed): unknown;
};
type MaybeGame = TradeValuationGame | null | undefined;
type GroupTiles = { group: Group; tiles: readonly Deed[] };
type BoardGroupEntry = { tilesRef: TradeValuationGame['tiles']; groups: GroupTiles[] };
type CompletedGroup = { group: Group; before: number; after: number; total: number };
type MonopolyGiveaway = { givesMonopoly: boolean; groups: CompletedGroup[]; buildReady: boolean };
type MonopolyRequirement = MonopolyGiveaway & { requiredValue: number; incomingValue: number; needCash: number };
type SetChanges = { completes: Group[]; breaks: Group[] };
type TradeTerms = {
  fromPlayerId?: MaybeSeatId;
  toPlayerId?: MaybeSeatId;
  givePropertyIndexes?: unknown;
  requestPropertyIndexes?: unknown;
  giveCash?: unknown;
  requestCash?: unknown;
};
type TradeVeto = { vetoed: false; reasonCode: null; detail: null }
  | { vetoed: true; reasonCode: 'veto-monopoly-build-ready'; detail: MonopolyRequirement };


// Flat traffic tiers as integer percent (Collins-inspired order: Orange > Light Blue > Red > Pink > Yellow > Green > Metro Gold
// > Brown > Dark Blue > Metro Silver). This is the only copy: botDevelopmentForecast and botTableBrain import it, so build priority,
// threat and trade pricing agree. Every group in boardRegistry.GROUPS needs a key, since a missing one silently inherits the Green tier.
export const GROUP_TRAFFIC_PERCENT = Object.freeze({
  Orange: 130,
  'Light Blue': 120,
  Red: 115,
  Pink: 110,
  Yellow: 105,
  Green: 100,
  'Metro Gold': 96,
  Brown: 95,
  'Dark Blue': 90,
  'Metro Silver': 88,
});

export const MONOPOLY_PREMIUM_NUM = 2;
export const MONOPOLY_PREMIUM_DEN = 1;

// Ungrouped tiles (railroads, utilities) have no tier, so the fall-through is the flat 100 baseline.
// group-traffic-percent.test.js asserts every real group resolves to a non-default tier, so the fallback cannot hide a missing group.
export function trafficPercent(group: MaybeGroup) {
  return (GROUP_TRAFFIC_PERCENT as Readonly<Record<Group, number | undefined>>)[group!] || 100;
}

function tilePrice(tile: MaybeDeed) {
  return Math.max(0, Math.floor(Number(tile?.price) || 0));
}

// All tiles of a group: prefer the authoritative registry when available,
// fall back to scanning the board tiles for the group name.
export function groupTiles(game: MaybeGame, group: MaybeGroup): readonly Deed[] {
  if (!group) return [];
  if (typeof game?.getGroupTiles === 'function') {
    try {
      return game.getGroupTiles(group) || [];
    } catch { return []; }
  }
  if (Array.isArray(game?.tiles)) return game.tiles.filter((tile): tile is Deed => tile?.group === group);
  return [];
}

export function ownedInGroup(game: MaybeGame, playerId: MaybeSeatId, group: MaybeGroup) {
  if (!playerId || !group) return { owned: 0, total: 0 };
  const tiles = groupTiles(game, group);
  return {
    owned: tiles.filter(tile => tile?.ownerId === playerId).length,
    total: tiles.length,
  };
}

// Face value adjusted by traffic tier (whole dollars).
export function deedValue(game: MaybeGame, tile: MaybeDeed) {
  if (!tile) return 0;
  const faceValue = tile.group
    ? Math.floor(tilePrice(tile) * trafficPercent(tile.group) / 100)
    : tilePrice(tile);
  if (!tile.mortgaged) return faceValue;
  const multiplier = typeof game?.propertyValueMultiplier === 'function' ? game.propertyValueMultiplier() : 1;
  return Math.max(0, faceValue - unmortgageCostFor(tile.price, multiplier));
}

// Quadratic progress credit for moving from `before` to `after` owned deeds
// within a group: credit = groupValue * (after^2 - before^2) / total^2.
// The completing deed is worth the most (Jev: quadratic).
export function progressCredit(game: MaybeGame, group: MaybeGroup, before: number, after: number) {
  return progressCreditForTiles(game, groupTiles(game, group), before, after);
}

// progressCredit over an already-resolved tile list (the same arithmetic, without a second board scan).
function progressCreditForTiles(game: MaybeGame, tiles: readonly Deed[], before: number, after: number) {
  if (!tiles.length) return 0;
  const total = tiles.length;
  const cappedBefore = Math.max(0, Math.min(total, before));
  const cappedAfter = Math.max(0, Math.min(total, after));
  if (cappedAfter <= cappedBefore) return 0;
  const groupValue = tiles.reduce((sum, tile) => sum + deedValue(game, tile), 0);
  return Math.floor(groupValue * (cappedAfter * cappedAfter - cappedBefore * cappedBefore) / (total * total));
}

// Each colour group of the board with its tile list, in first-appearance order. Group and type never change after a
// tile is created, so this is built once per game and reused by every valuation; it is rebuilt if game.tiles is replaced.
const boardGroupCache = new WeakMap<TradeValuationGame, BoardGroupEntry>();
function boardGroups(game: TradeValuationGame) {
  const cached = boardGroupCache.get(game);
  if (cached && cached.tilesRef === game.tiles) return cached.groups;
  const names = [...new Set((game.tiles || []).map(tile => tile?.group).filter((group): group is Group => Boolean(group)))];
  const groups = names.map(group => ({ group, tiles: groupTiles(game, group) }));
  boardGroupCache.set(game, { tilesRef: game.tiles, groups });
  return groups;
}

// The rent a deed charges at one house level. The shared ladder: the
// development forecast and the trade pricing below both read it, so build
// priority and trade pricing cannot disagree about what a house earns.
export function rentAtLevel(tile: MaybeDeed, level: unknown) {
  const base = Math.max(0, Math.floor(Number(tile?.rent) || 0));
  const clamped = Math.max(0, Math.min(5, Math.floor(Number(level) || 0)));
  if (clamped === 0) return base;
  return Math.floor(base * (PROPERTY_RENT_MULTIPLIERS[clamped] || 1));
}

// The traffic-weighted rent gain from the current level up to three houses
// on every deed of a group the seat owns. Null when the group is not fully
// owned, a deed is mortgaged, or the set has nothing left to build.
export function groupDevelopmentGain(ownedTiles: readonly MaybeDeed[] | null | undefined, group: MaybeGroup) {
  let gain = 0;
  let need = 0;
  for (const tile of ownedTiles || []) {
    if (tile?.mortgaged) return null;
    const level = Math.max(0, Math.min(5, Math.floor(Number(tile?.houseCount) || 0)));
    for (let step = level; step < 3; step += 1) {
      const delta = Math.max(0, rentAtLevel(tile, step + 1) - rentAtLevel(tile, step));
      gain += Math.floor(delta * trafficPercent(group) / 100);
      need += 1;
    }
  }
  if (!need || gain <= 0) return null;
  return { group, gainPerCircuit: gain, housesNeeded: need };
}

// ONE portfolio valuation for both trade paths: face value of the deeds held, quadratic progress credit for groups near completion,
// and the build value of a completed group. The proposal side (botApi.tradePortfolioValue) and the acceptance side
// (botLogic.shouldAcceptTrade) must price a portfolio identically, or a proposed trade can fail the partner's own acceptance bar.
export function portfolioValue(game: MaybeGame, playerId: MaybeSeatId, propertyIndexes: unknown) {
  if (!game || !playerId || !Array.isArray(propertyIndexes)) return 0;
  const owned = new Set(propertyIndexes.map(Number).filter(Number.isInteger));
  const properties = [...owned].map(index => typeof game.getTile === 'function' ? game.getTile(index) : null).filter((tile): tile is Deed => Boolean(tile));
  let value = properties.reduce((sum, tile) => sum + deedValue(game, tile), 0);
  for (const { group, tiles } of boardGroups(game)) {
    const ownedTiles = tiles.filter(tile => owned.has(tile.index!));
    const count = ownedTiles.length;
    if (!count) continue;
    value += progressCreditForTiles(game, tiles, 0, count);
    // A finished set is worth the rent it would collect: three houses on
    // every deed, three circuits out.
    if (count !== tiles.length) continue;
    const development = groupDevelopmentGain(ownedTiles, group);
    if (!development) continue;
    value += development.gainPerCircuit * 3;
  }
  return value;
}

// Cheapest house cost for a group (build-readiness threshold = 1 house).
function cheapestHouseCost(game: MaybeGame, group: Group) {
  const tiles = groupTiles(game, group);
  let cheapest = 0;
  for (const tile of tiles) {
    let cost = 0;
    if (typeof game?.getPropertyHouseCost === 'function') {
      try { cost = Math.max(0, Math.floor(Number(game.getPropertyHouseCost(tile)) || 0)); } catch { cost = 0; }
    }
    if (!cost) cost = 100;
    if (!cheapest || cost < cheapest) cheapest = cost;
  }
  return cheapest || 100;
}

// Deeds below this net valuation gain are noise: a swap that only reshuffles face
// value ping-pongs between seats (388 accepted trades in one simulated game), so a
// bot neither proposes nor accepts a tile-for-tile swap that gains less than this.
export const TRADE_MIN_NET_GAIN = 20;

// Rounds a declined (partner, give, ask) offer stays off the table. The grudge
// ledger only blocks a whole partner for a turn; this blocks the identical offer.
export const TRADE_DECLINE_COOLDOWN_ROUNDS = 4;

function indexList(list: unknown) {
  return [...new Set((Array.isArray(list) ? list : []).map(Number).filter(Number.isInteger))];
}

function resolver(game: MaybeGame): DeedResolver {
  return typeof game?.getTile === 'function' ? index => game.getTile!(index) : () => null;
}

// The hand-over deeds the giver parts with, bucketed by colour group (ungrouped tiles are skipped).
function givenDeedsByGroup(resolve: DeedResolver, giveIndexes: readonly number[]) {
  const byGroup = new Map<Group, Deed[]>();
  for (const index of giveIndexes) {
    const tile = resolve(index);
    if (!tile?.group) continue;
    if (!byGroup.has(tile.group)) byGroup.set(tile.group, []);
    byGroup.get(tile.group)!.push(tile);
  }
  return byGroup;
}

// The receiver's own deeds that come back the other way, counted per colour group.
function returnedDeedsByGroup(resolve: DeedResolver, returnIndexes: unknown, receiverId: SeatId) {
  const returned = new Map<Group, number>();
  for (const index of indexList(returnIndexes)) {
    const tile = resolve(index);
    if (!tile?.group || tile.ownerId !== receiverId) continue;
    returned.set(tile.group, (returned.get(tile.group) || 0) + 1);
  }
  return returned;
}

// The groups the receiver finishes: short of a full set before the trade, complete after it, once returned deeds are netted out.
function groupsCompletedBy(game: TradeValuationGame, receiverId: SeatId, byGroup: ReadonlyMap<Group, Deed[]>, returned: ReadonlyMap<Group, number>) {
  const groups: CompletedGroup[] = [];
  for (const [group, deeds] of byGroup) {
    const { owned, total } = ownedInGroup(game, receiverId, group);
    if (!total) continue;
    const after = owned + deeds.length - (returned.get(group) || 0);
    if (owned < total && after >= total) groups.push({ group, before: owned, after, total });
  }
  return groups;
}

// Whether the receiver's cash covers one house on the cheapest of the completed groups.
function receiverBuildReady(game: TradeValuationGame, receiverId: SeatId, groups: readonly CompletedGroup[]) {
  const receiver = typeof game.getPlayerById === 'function' ? game.getPlayerById(receiverId) : null;
  const cash = Math.max(0, Math.floor(Number(receiver?.cash) || 0));
  const threshold = Math.min(...groups.map(entry => cheapestHouseCost(game, entry.group)));
  return cash >= threshold;
}

// Does handing `giveIndexes` to `receiverId` complete one of their groups? `returnIndexes` are the receiver's own deeds going back
// the other way: they are netted out, so swapping one Brown for another completes nothing. Returns { givesMonopoly, groups, buildReady }.
// buildReady (cash >= one house) is informational only: the veto ignores it, because a $99 buyer finishes the set once they have $100.
export function monopolyGiveaway(game: MaybeGame, giveIndexes: unknown, receiverId: MaybeSeatId, returnIndexes: unknown = []): MonopolyGiveaway {
  const result: MonopolyGiveaway = { givesMonopoly: false, groups: [], buildReady: false };
  if (!game || !receiverId) return result;
  if (!Array.isArray(giveIndexes) || !giveIndexes.length) return result;

  const resolve = resolver(game);
  const offeredByGroup = givenDeedsByGroup(resolve, giveIndexes);
  const returnedByGroup = returnedDeedsByGroup(resolve, returnIndexes, receiverId);
  const groups = groupsCompletedBy(game, receiverId, offeredByGroup, returnedByGroup);
  if (!groups.length) return result;
  return { givesMonopoly: true, groups, buildReady: receiverBuildReady(game, receiverId, groups) };
}

// The extra price a deed carries when handing it over completes its colour group (zero otherwise).
function monopolyPremiumOn(value: number, tile: Deed, completed: ReadonlySet<MaybeGroup>) {
  if (!completed.has(tile.group)) return 0;
  return Math.floor(value * (MONOPOLY_PREMIUM_NUM - MONOPOLY_PREMIUM_DEN) / MONOPOLY_PREMIUM_DEN);
}

// What the giver must be paid, in cash on top of returning deeds, for handing `outgoingIndexes` to `receiverId` while
// `incomingIndexes` come back. A completing trade is priced at the monopoly premium (2x deed value for the completed group).
// needCash is negative when returning deeds already overpay, and 0 when the trade completes nothing.
export function monopolyRequirement(game: MaybeGame, outgoingIndexes: unknown, incomingIndexes: unknown, receiverId: MaybeSeatId): MonopolyRequirement {
  const outgoing = indexList(outgoingIndexes);
  const incoming = indexList(incomingIndexes);
  const giveaway = monopolyGiveaway(game, outgoing, receiverId, incoming);
  const result = { ...giveaway, requiredValue: 0, incomingValue: 0, needCash: 0 };
  if (!giveaway.givesMonopoly) return result;
  const resolve = resolver(game);
  const completed = new Set(giveaway.groups.map(entry => entry.group));
  addRequiredValues(result, game, resolve, outgoing, completed);
  addIncomingValues(result, game, resolve, incoming);
  result.needCash = result.requiredValue - result.incomingValue;
  return result;
}

function addRequiredValues(result: MonopolyRequirement, game: MaybeGame, resolve: DeedResolver, outgoing: readonly number[], completed: ReadonlySet<MaybeGroup>) {
  for (const index of outgoing) {
    const tile = resolve(index);
    if (!tile) continue;
    const value = deedValue(game, tile);
    result.requiredValue += value;
    result.requiredValue += monopolyPremiumOn(value, tile, completed);
  }
}

function addIncomingValues(result: MonopolyRequirement, game: MaybeGame, resolve: DeedResolver, incoming: readonly number[]) {
  for (const index of incoming) {
    const tile = resolve(index);
    if (tile) result.incomingValue += deedValue(game, tile);
  }
}

// Groups a player completes or breaks when `outgoingIndexes` leave and
// `incomingIndexes` arrive. Keeps a seat from trading away its own set.
// Net change in the seat's deed count per colour group: deeds it gives away count against it, deeds it receives count for it.
function applyOutgoingDeeds(delta: Map<Group, number>, resolve: DeedResolver, playerId: SeatId, outgoingIndexes: unknown) {
  for (const index of indexList(outgoingIndexes)) {
    const tile = resolve(index);
    if (!tile?.group || tile.ownerId !== playerId) continue;
    delta.set(tile.group, (delta.get(tile.group) || 0) - 1);
  }
}

function applyIncomingDeeds(delta: Map<Group, number>, resolve: DeedResolver, playerId: SeatId, incomingIndexes: unknown) {
  for (const index of indexList(incomingIndexes)) {
    const tile = resolve(index);
    if (!tile?.group || tile.ownerId === playerId) continue;
    delta.set(tile.group, (delta.get(tile.group) || 0) + 1);
  }
}

function setDeltaByGroup(resolve: DeedResolver, playerId: SeatId, outgoingIndexes: unknown, incomingIndexes: unknown) {
  const delta = new Map<Group, number>();
  applyOutgoingDeeds(delta, resolve, playerId, outgoingIndexes);
  applyIncomingDeeds(delta, resolve, playerId, incomingIndexes);
  return delta;
}

export function tradeSetChanges(game: MaybeGame, playerId: MaybeSeatId, outgoingIndexes: unknown, incomingIndexes: unknown): SetChanges {
  const result: SetChanges = { completes: [], breaks: [] };
  if (!game || !playerId) return result;
  const delta = setDeltaByGroup(resolver(game), playerId, outgoingIndexes, incomingIndexes);
  for (const [group, change] of delta) {
    const { owned, total } = ownedInGroup(game, playerId, group);
    if (!total) continue;
    const after = owned + change;
    if (owned < total && after >= total) result.completes.push(group);
    if (owned >= total && after < total) result.breaks.push(group);
  }
  return result;
}

function tradeFromResponder(trade: TradeTerms, responderId: SeatId) {
  const { fromPlayerId, toPlayerId, givePropertyIndexes = [], requestPropertyIndexes = [] } = trade;
  if (!fromPlayerId || !toPlayerId) return null;
  // The recipient gives the request leg; the proposer gives the give leg.
  if (responderId === toPlayerId) {
    return {
      outgoing: requestPropertyIndexes,
      incoming: givePropertyIndexes,
      counterpartyId: fromPlayerId,
      cashIn: Number(trade.giveCash || 0) - Number(trade.requestCash || 0)
    };
  }
  return {
    outgoing: givePropertyIndexes,
    incoming: requestPropertyIndexes,
    counterpartyId: toPlayerId,
    cashIn: Number(trade.requestCash || 0) - Number(trade.giveCash || 0)
  };
}

// Should the responder veto this trade? Vetoes any trade that finishes the other seat's colour set (netting what the responder
// receives back), unless the responder is paid the monopoly premium. The other seat's cash is irrelevant: the veto is on the set,
// not on whether they can build this turn. Legacy shapes without player ids or grouped tiles never veto.
export function vetoTrade(game: MaybeGame, trade: TradeTerms | null | undefined, responderId: MaybeSeatId): TradeVeto {
  const calm: TradeVeto = { vetoed: false, reasonCode: null, detail: null };
  if (!game || !trade || !responderId) return calm;
  const legs = tradeFromResponder(trade, responderId);
  if (!legs) return calm;
  const requirement = monopolyRequirement(game, legs.outgoing, legs.incoming, legs.counterpartyId);
  if (requirement.givesMonopoly && legs.cashIn < requirement.needCash) {
    return {
      vetoed: true,
      reasonCode: 'veto-monopoly-build-ready',
      detail: requirement,
    };
  }
  return calm;
}
