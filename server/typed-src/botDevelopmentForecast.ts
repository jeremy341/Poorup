// Multi-turn development planning for bots (deterministic, testable). The future planner evaluates single candidates; this answers longer questions:
// which set to develop first, how fast it pays back, the biggest hit coming, and the table's stage. Pure functions over the provider-safe snapshot;
// thin snapshots degrade to safe defaults. Flat traffic tiers come from botTradeValuation, so build priority and trade pricing agree.
import { trafficPercent, groupDevelopmentGain, rentAtLevel as sharedRentAtLevel } from './botTradeValuation.js';
import { finiteNumber } from './numberUtils.js';

type Group = Parameters<typeof trafficPercent>[0];
type DevelopmentTile = NonNullable<Parameters<typeof sharedRentAtLevel>[0]> & {
  ownerSeat?: string | null;
  constructionBlocked?: boolean;
};
type MaybeTile = DevelopmentTile | null | undefined;
type DevelopmentBoard<T extends DevelopmentTile = DevelopmentTile> = readonly (T | null | undefined)[] | null | undefined;
type HouseCost<T extends DevelopmentTile> = ((tile: T) => unknown) | null | undefined;
type BuildPlan<G extends Group = Group> = { group: G; cost: number; gainPerCircuit: number; paybackRounds: number; buildRounds: number };
type GroupGain<G extends Group = Group> = { group: G; gainPerCircuit: number; housesNeeded: number };
type Stage = 'early' | 'mid' | 'late';

type ForecastEffects = {
  airportRentMultiplier?: unknown;
  utilityRentMultiplier?: unknown;
  premiumRentMultiplier?: unknown;
  rentMultiplier?: unknown;
  rentCap?: unknown;
};
interface ForecastSnapshot {
  activeEvent?: {
    id?: string;
    phase?: string;
    effects?: Readonly<Record<string, unknown>>;
    resolvedChoice?: string | null;
    targetPlayerId?: string | number | null;
    targetSeat?: string | null;
  } | null;
  rulesDigest?: { doubleRent?: boolean; globalEvents?: { activeEffects?: ForecastEffects | null } };
}
type SnapshotRent = (snapshot: ForecastSnapshot & { board: readonly MaybeTile[] }, tile: MaybeTile, diceTotal: number) => number;
type MemoEntry = { fields: unknown[]; value: number };

// Expected rent at a house level (level 0..5, 5 = hotel). The ladder itself
// is the shared one in botTradeValuation, so the forecast and the trade
// pricing read the same numbers.
export function rentAtLevel(tile: MaybeTile, level: unknown) {
  return sharedRentAtLevel(tile, level);
}

// Extra rent per full opponent circuit if this tile gains one house,
// traffic-weighted. Abstract "circuits" currency shared with payback.
export function houseDeltaPerCircuit(tile: MaybeTile) {
  const level = Math.max(0, Math.min(5, Math.floor(finiteNumber(tile?.houseCount))));
  if (level >= 5) return 0;
  const delta = Math.max(0, rentAtLevel(tile, level + 1) - rentAtLevel(tile, level));
  return Math.floor(delta * trafficPercent(tile?.group) / 100);
}

// Circuits for one house to pay for itself. Lower is better. Infinity
// (Number.MAX_SAFE_INTEGER) when it never pays back.
export function buildPaybackRounds(tile: MaybeTile, houseCost: unknown) {
  const gain = houseDeltaPerCircuit(tile);
  if (gain <= 0) return Number.MAX_SAFE_INTEGER;
  return Math.max(1, Math.ceil(Math.max(0, Math.floor(finiteNumber(houseCost))) / gain));
}

function ownGroupTiles<T extends DevelopmentTile>(board: DevelopmentBoard<T>, group: Group, seat = 'self') {
  return (board || []).filter((tile): tile is T => tile?.group === group && tile?.ownerSeat === seat);
}

function groupSize(board: DevelopmentBoard, group: Group) {
  return (board || []).filter(tile => tile?.group === group).length;
}

function buildLevel(tile: MaybeTile) {
  return Math.floor(finiteNumber(tile?.houseCount));
}

function tileGainToLevel(tile: MaybeTile, group: Group, from: number, need: number, baseGain: number) {
  let gain = baseGain;
  const weight = trafficPercent(group);
  for (let level = from; level < from + need; level += 1) {
    const delta = Math.max(0, rentAtLevel(tile, level + 1) - rentAtLevel(tile, level));
    gain += Math.floor(delta * weight / 100);
  }
  return gain;
}

function planDeed<T extends DevelopmentTile>(tile: T, houseCostOf: HouseCost<T>) {
  if (tile.mortgaged || tile.constructionBlocked) return null;
  const level = Math.max(0, Math.min(5, buildLevel(tile)));
  const need = Math.max(0, 3 - level);
  if (!need) return { need, cost: 0, level };
  const unit = Math.max(0, Math.floor(finiteNumber(houseCostOf?.(tile))));
  if (!unit) return null;
  return { need, cost: unit * need, level };
}

// Full development plan for one owned group: cost to bring every deed to 3
// houses, traffic-weighted rent gain per circuit, payback rank. Null when
// the group is not fully owned, has no buildable deeds, or is complete at 3+.
export function groupBuildPlan<T extends DevelopmentTile, G extends Group>(board: DevelopmentBoard<T>, group: G, houseCostOf?: HouseCost<T>): BuildPlan<G> | null {
  const tiles = ownGroupTiles(board, group, 'self');
  const total = groupSize(board, group);
  if (!total || tiles.length < total) return null;
  let cost = 0;
  let gain = 0;
  // Even building adds one house per deed per round, so the slowest deed sets
  // how many rounds the whole plan takes.
  let buildRounds = 0;
  for (const tile of tiles) {
    const deed = planDeed(tile, houseCostOf);
    if (!deed) return null;
    cost += deed.cost;
    gain = tileGainToLevel(tile, group, deed.level, deed.need, gain);
    buildRounds = Math.max(buildRounds, deed.need);
  }
  if (!buildRounds || gain <= 0) return null;
  return { group, cost, gainPerCircuit: gain, paybackRounds: Math.max(1, Math.ceil(cost / gain)), buildRounds };
}

function boardGroups(board: DevelopmentBoard) {
  return [...new Set((board || []).map(tile => tile?.group).filter((group): group is string => Boolean(group)))];
}

function beatsBuildPlan(plan: BuildPlan<string>, best: BuildPlan<string> | null) {
  if (!best) return true;
  if (plan.paybackRounds !== best.paybackRounds) return plan.paybackRounds < best.paybackRounds;
  return plan.gainPerCircuit > best.gainPerCircuit;
}

// Best development target across owned complete groups: lowest payback,
// ties broken by larger gain. The "concentrate to 3 houses on ONE set" rule.
export function bestBuildTarget<T extends DevelopmentTile>(board: DevelopmentBoard<T>, houseCostOf?: HouseCost<T>): BuildPlan<string> | null {
  const groups = boardGroups(board);
  let best = null;
  for (const group of groups) {
    const plan = groupBuildPlan(board, group, houseCostOf);
    if (!plan) continue;
    if (beatsBuildPlan(plan, best)) best = plan;
  }
  return best;
}

// Traffic-weighted rent gain from current levels up to 3 houses for a fully owned group. Null when incomplete,
// mortgaged or already at 3+. Needs no cost data, so it runs on the provider-safe board. The gain is the shared one
// in botTradeValuation, so build priority and trade pricing agree on what a finished set is worth.
export function groupGainToThree<G extends Group>(board: DevelopmentBoard, group: G): GroupGain<G> | null {
  const tiles = ownGroupTiles(board, group, 'self');
  const total = groupSize(board, group);
  if (!total || tiles.length < total) return null;
  // The valuation echoes the supplied group as-is.
  return groupDevelopmentGain(tiles, group) as GroupGain<G> | null;
}

// Group with the largest gain-to-3: the "concentrate development HERE"
// answer. Drives the planner concentration bonus.
export function bestGainGroup(board: DevelopmentBoard): GroupGain<string> | null {
  const groups = boardGroups(board);
  let best = null;
  for (const group of groups) {
    const plan = groupGainToThree(board, group);
    if (!plan) continue;
    if (!best || plan.gainPerCircuit > best.gainPerCircuit) best = plan;
  }
  return best;
}
function groupedDeeds(board: DevelopmentBoard) {
  const byGroup = new Map<string, DevelopmentTile[]>();
  for (const tile of board || []) {
    if (!tile?.group) continue;
    const group = byGroup.get(tile.group);
    if (group) group.push(tile);
    else byGroup.set(tile.group, [tile]);
  }
  return byGroup;
}

function hasSingleOwner(tiles: readonly DevelopmentTile[]) {
  const owner = tiles[0]?.ownerSeat;
  if (!owner || owner === 'bank') return false;
  return tiles.every(tile => tile.ownerSeat === owner);
}

function developmentFacts(board: DevelopmentBoard) {
  const groups = groupedDeeds(board);
  const monopolies = [...groups.values()].filter(hasSingleOwner).length;
  const levels = [...groups.values()].flatMap(tiles => tiles.map(buildLevel));
  const hotels = levels.filter(level => level >= 5).length;
  const houses = levels.reduce((sum, level) => sum + Math.max(0, Math.min(4, level)), 0);
  return { monopolies, hotels, houses };
}

// Table stage from development facts: early (no monopolies yet), mid
// (first monopolies / houses going up), late (hotels or multiple
// monopolies). Drives phase-aware policy, not difficulty.
export function developmentStage(board: DevelopmentBoard): Stage {
  const { monopolies, hotels, houses } = developmentFacts(board);
  if (hotels > 0 || monopolies >= 3) return 'late';
  if (monopolies > 0 || houses >= 3) return 'mid';
  return 'early';
}

const ENGINE_RENT_TYPES = new Set<unknown>(['property', 'railroad', 'utility']);
const HIT_FIELDS = ['ownerSeat', 'houseCount', 'mortgaged', 'type', 'group', 'rent'] as const;

// Keep the same engine rent seam while its implementation is independently migrated.
export function createDevelopmentReserve(rentFromSnapshot: SnapshotRent) {
  // The rent an opponent's tile would really charge. With a snapshot, the engine's own math applies (event modifiers,
  // the rent cap, set and utility ladders). Without one, the static house ladder is all that is known.
  function hitRent(board: readonly MaybeTile[], tile: MaybeTile, snapshot: ForecastSnapshot | null) {
    const type = tile?.type;
    if (!snapshot || !ENGINE_RENT_TYPES.has(type)) return rentAtLevel(tile, tile?.houseCount);
    // A utility is the one tile whose rent grows with the dice, so the worst case is the highest total.
    const diceTotal = type === 'utility' ? 12 : 7;
    return rentFromSnapshot({ ...snapshot, board }, tile, diceTotal);
  }

  // Biggest single rent hit an opponent can deal next circuit: max over
  // opponent-owned, unmortgaged, developed tiles of traffic-weighted rent.
  // Drives the dynamic liquidity target (cover the max live hit).
  // Every tile field the hit reads (the rent facts and the group weights) goes into the key, so a memo hit can only return the
  // value the scan would compute. One snapshot prices its reserve once per distinct board, not once per candidate.
  const MAX_HIT_MEMO = new WeakMap<ForecastSnapshot, MemoEntry>();

  function hitFieldsOf(board: readonly MaybeTile[]) {
    const fields = new Array<unknown>(board.length * HIT_FIELDS.length);
    board.forEach((tile, index) => {
      const at = index * HIT_FIELDS.length;
      HIT_FIELDS.forEach((name, offset) => { fields[at + offset] = tile?.[name]; });
    });
    return fields;
  }

  function matchesHitTile(fields: readonly unknown[], at: number, tile: MaybeTile) {
    return HIT_FIELDS.every((name, offset) => fields[at + offset] === tile?.[name]);
  }

  // Strict equality on every field: any difference (even a string versus a number) is a miss, never a wrong hit.
  function sameHitFields(fields: readonly unknown[], board: readonly MaybeTile[]) {
    if (fields.length !== board.length * HIT_FIELDS.length) return false;
    for (let index = 0; index < board.length; index += 1) {
      if (!matchesHitTile(fields, index * HIT_FIELDS.length, board[index])) return false;
    }
    return true;
  }

  function scanMaxHit(board: readonly MaybeTile[], snapshot: ForecastSnapshot | null) {
    let max = 0;
    for (const tile of board) {
      const seat = tile?.ownerSeat || 'bank';
      if (!seat.startsWith('opponent') || tile?.mortgaged) continue;
      const rent = hitRent(board, tile, snapshot);
      const weighted = Math.floor(rent * trafficPercent(tile?.group) / 100);
      if (weighted > max) max = weighted;
    }
    return max;
  }

  function forecastMaxHit(board: DevelopmentBoard, snapshot: ForecastSnapshot | null = null) {
    const list = board || [];
    if (!snapshot || typeof snapshot !== 'object') return scanMaxHit(list, snapshot);
    // The last board priced for this snapshot, with the fields the scan reads. Planner candidates re-price one board many times.
    const last = MAX_HIT_MEMO.get(snapshot);
    if (last && sameHitFields(last.fields, list)) return last.value;
    const value = scanMaxHit(list, snapshot);
    MAX_HIT_MEMO.set(snapshot, { fields: hitFieldsOf(list), value });
    return value;
  }

  // Dynamic liquidity target: cover the forecast max hit plus one house of headroom, bounded to sane whole dollars.
  // Replaces the static 120/180 in planning math. The snapshot, when present, prices the hit the way the engine charges it.
  function dynamicReserve(board: DevelopmentBoard, houseCost: unknown = 100, snapshot: ForecastSnapshot | null = null) {
    const target = forecastMaxHit(board, snapshot) + Math.max(0, Math.floor(finiteNumber(houseCost)));
    return Math.max(120, Math.min(1000, target));
  }

  return { forecastMaxHit, dynamicReserve };
}

// Re-export for callers that want one import for development math.
export { trafficPercent };
