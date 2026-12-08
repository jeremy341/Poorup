// Table-wide strategic brain for bots (deterministic, testable). Answers the big-picture questions a player asks every turn:
// who is winning, what threatens me, my path to victory, and whether I am being teamed on. Helpers degrade safely when methods are absent
// (unit-test stubs). It feeds score terms to the deterministic brain and a prompt section to the AI advisor. Money math is integer whole dollars.

import { rentAtLevel } from '../botDevelopmentForecast.js';
import { trafficPercent } from '../botTradeValuation.js';
import { TILE_SETS } from './boardRegistry.js';
import { netWorth, type ValuationGame, type ValuationPlayer } from './netWorth.js';
import { finiteNumber } from './numberUtils.js';
import type { BoardSurface, GroupProgress, LiveSeat, LiveSeatGame, Maybe, SeatId, StrategyTile, WinTarget } from './botTableStrategyTypes.js';

type StrategySeat = ValuationPlayer & LiveSeat;
type StrategyGame = ValuationGame<StrategySeat> & LiveSeatGame<StrategySeat> & BoardSurface & { boardVariant?: string };

// Net worth has one definition (netWorth.js: cash, deeds, houses at resale, spot units, margin, shorts, options, loans and contracts).
// Re-exported here because the bot brain and its callers have always imported it from here.
export { netWorth };

function gameTiles(game: Maybe<BoardSurface>): readonly Maybe<StrategyTile>[] {
  return Array.isArray(game?.tiles) ? game.tiles : [];
}

export function livePlayers<Seat extends LiveSeat>(game: Maybe<LiveSeatGame<Seat>>): Seat[] {
  return (Array.isArray(game?.players) ? game.players : []).filter(
    (player): player is Seat => Boolean(player && !player.bankrupt && !player.disconnected)
  );
}

// Standings across live seats, richest first.
export function standings(game: Maybe<StrategyGame>) {
  return livePlayers(game)
    .map(player => ({ id: player.id, netWorth: netWorth(game!, player) }))
    .sort((a, b) => b.netWorth - a.netWorth || String(a.id).localeCompare(String(b.id)));
}

// Circuit normalization uses the live board size: threat is rent paid per full circuit, so a Metro-52 perimeter dilutes
// per-tile threat relative to the Standard-40 board. The canonical tile set is the authority; a real game's tiles match it,
// while hand-built test fixtures may carry fewer tiles than the modeled board.
function tileCount(game: Maybe<StrategyGame>) {
  const variant = game?.boardVariant || 'standard-40';
  const canonical = TILE_SETS[variant === 'metro-52' ? 'metro-52' : 'standard-40'];
  return Math.max(1, canonical?.length || gameTiles(game).length);
}

// Expected rent I pay per full circuit, per opponent: sum over their
// unmortgaged developed deeds of traffic-weighted CURRENT rent / board size.
export function threatPerCircuit(game: Maybe<StrategyGame>, playerId: SeatId, opponentId: SeatId) {
  void playerId;
  let threat = 0;
  for (const tile of gameTiles(game)) {
    if (tile?.ownerId !== opponentId || tile?.mortgaged) continue;
    if (tile.type !== 'property' && tile.type !== 'railroad' && tile.type !== 'utility') continue;
    threat += Math.floor(rentAtLevel(tile, tile.houseCount) * trafficPercent(tile.group) / 100 / tileCount(game));
  }
  return threat;
}

export function threatMatrix(game: Maybe<StrategyGame>, playerId: SeatId) {
  return livePlayers(game)
    .filter(player => player.id !== playerId)
    .map(player => ({
      id: player.id,
      hitPerCircuit: threatPerCircuit(game, playerId, player.id),
      buildReady: isBuildReady(game, player),
      nearComplete: nearCompleteGroups(game, player.id),
    }))
    .sort((a, b) => b.hitPerCircuit - a.hitPerCircuit);
}

function groupTiles(game: Maybe<BoardSurface>, group: string): readonly StrategyTile[] {
  if (typeof game?.getGroupTiles === 'function') {
    try {
      return game.getGroupTiles(group) || [];
    } catch {
      return [];
    }
  }
  return gameTiles(game).filter((tile): tile is StrategyTile => tile?.group === group);
}

function boardGroupNames(game: Maybe<BoardSurface>) {
  return [...new Set(gameTiles(game).map(tile => tile?.group).filter((group): group is string => Boolean(group)))];
}

// Groups where the player owns all-but-one (or all) deeds.
export function nearCompleteGroups(game: Maybe<BoardSurface>, playerId: SeatId) {
  const groups = boardGroupNames(game);
  const out: GroupProgress[] = [];
  for (const group of groups) {
    const tiles = groupTiles(game, group);
    if (!tiles.length) continue;
    const owned = tiles.filter(tile => tile?.ownerId === playerId).length;
    if (owned >= tiles.length - 1) out.push({ group, owned, total: tiles.length });
  }
  return out;
}

function isBuildReady(_game: Maybe<StrategyGame>, player: StrategySeat) {
  return Math.max(0, Math.floor(finiteNumber(player?.cash))) >= 100;
}

function winTargetForGroup(game: Maybe<BoardSurface>, playerId: SeatId, group: string): WinTarget | null {
  const tiles = groupTiles(game, group);
  if (!tiles.length) return null;
  const owned = tiles.filter(tile => tile?.ownerId === playerId);
  const missing = tiles.filter(tile => tile?.ownerId !== playerId);
  if (!owned.length || owned.length >= tiles.length) return null;
  return { group, owned: owned.length, total: tiles.length, missing: missing.length, missingIndexes: missing.map(tile => tile.index) };
}

function nearestWinTarget(game: Maybe<BoardSurface>, playerId: SeatId) {
  let target: WinTarget | null = null;
  for (const group of boardGroupNames(game)) {
    const candidate = winTargetForGroup(game, playerId, group);
    if (!candidate) continue;
    // A tie keeps the first group in board order.
    if (!target || candidate.missing < target.missing) target = candidate;
  }
  return target;
}

function reserveAgainstThreats(threats: ReturnType<typeof threatMatrix>) {
  const maxHit = threats.length ? Math.max(...threats.map(entry => entry.hitPerCircuit)) : 0;
  return Math.max(120, Math.min(1000, maxHit * 40 + 100));
}

// Primary win path: nearest completable group + reserve target.
export function winPath(game: Maybe<StrategyGame>, playerId: SeatId) {
  const target = nearestWinTarget(game, playerId);
  const threats = threatMatrix(game, playerId);
  return {
    target,
    reserve: reserveAgainstThreats(threats),
    topThreat: threats[0]?.id || null,
  };
}

// Spoiler mode: I cannot plausibly win (leader worth 2x+ mine with 3+
// seats left). Deny the frontrunner so no one is gifted.
export function kingmakerState(game: Maybe<StrategyGame>, playerId: SeatId) {
  const table = standings(game);
  if (table.length < 3) return { spoiler: false, target: null };
  const me = table.find(entry => entry.id === playerId);
  const leader = table[0];
  if (!me || !leader || leader.id === playerId) return { spoiler: false, target: null };
  if (leader.netWorth >= Math.max(1, me.netWorth) * 2) {
    return { spoiler: true, target: leader.id, leaderGap: leader.netWorth - me.netWorth };
  }
  return { spoiler: false, target: null };
}

export function endgameClock(game: Maybe<LiveSeatGame>) {
  const active = livePlayers(game).length;
  return { seats: active, endgame: active <= 2 };
}

// Raw traffic-weighted rent one seat deals another per circuit (no /40
// normalization): the endgame currency.
function rawThreatDealt(game: Maybe<StrategyGame>, ownerId: SeatId) {
  let total = 0;
  for (const tile of gameTiles(game)) {
    if (tile?.ownerId !== ownerId || tile?.mortgaged) continue;
    if (tile.type !== 'property' && tile.type !== 'railroad' && tile.type !== 'utility') continue;
    total += Math.floor(Math.max(0, Math.floor(finiteNumber(tile.rent))) * trafficPercent(tile.group) / 100);
  }
  return total;
}

// Exact 2-seat endgame solve: project 10 circuits at ~30% landing
// coverage. Null unless exactly two live seats. { win, margin,
// netPerCircuit, circuitsToRuin }.
export function solveEndgame(game: Maybe<StrategyGame>, playerId: SeatId) {
  const table = standings(game);
  if (table.length !== 2) return null;
  const me = table.find(entry => entry.id === playerId);
  const foe = table.find(entry => entry.id !== playerId);
  if (!me || !foe) return null;
  const dealt = rawThreatDealt(game, playerId);
  const taken = rawThreatDealt(game, foe.id);
  const netPerCircuit = Math.floor((dealt - taken) * 0.3);
  const horizon = netPerCircuit * 10;
  const finalMe = me.netWorth + horizon;
  const finalFoe = foe.netWorth - horizon;
  const win = finalMe > finalFoe;
  const margin = Math.abs(finalMe - finalFoe);
  const loserDrain = win ? Math.max(0, -netPerCircuit) + Math.max(1, Math.floor(foe.netWorth / tileCount(game))) : Math.max(0, netPerCircuit) + Math.max(1, Math.floor(me.netWorth / tileCount(game)));
  return {
    win,
    margin,
    netPerCircuit,
    circuitsToRuin: netPerCircuit === 0 ? Number.MAX_SAFE_INTEGER : Math.max(1, Math.ceil(Math.min(me.netWorth, foe.netWorth) / Math.max(1, Math.abs(netPerCircuit)))),
    loserDrain,
  };
}

// Full per-tick report for one bot seat.
export function tableBrain(game: Maybe<StrategyGame>, playerId: SeatId) {
  const table = standings(game);
  const rank = Math.max(1, table.findIndex(entry => entry.id === playerId) + 1);
  return {
    standings: table,
    rank,
    seats: table.length,
    threats: threatMatrix(game, playerId),
    path: winPath(game, playerId),
    kingmaker: kingmakerState(game, playerId),
    clock: endgameClock(game),
  };
}

// Re-exported so every consumer of the shared traffic table exposes the same
// accessor; group-traffic-percent.test.js compares identity across the modules.
export { trafficPercent };
