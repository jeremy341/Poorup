// Board-snapshot helpers the future planner shares: tile lookup, landing rent, pass-Start cash, and the dice tables.
import {
  rentFromSnapshot, type RentForecastSnapshot, type RentForecastSnapshotTile,
} from '../botRentForecast.js';
import { finiteNumber, nonNegativeWhole } from './numberUtils.js';
import type { PlannerSnapshot, PlannerTile } from './botPlannerScoringTypes.js';

type IndexedBoard<Tile extends Pick<PlannerTile, 'index'>> = { board?: readonly Tile[] | null };
type RentTile = RentForecastSnapshotTile | null | undefined;
type CardRules = Pick<PlannerSnapshot, 'rulesDigest'>;

export const DICE_TOTALS: readonly (readonly [move: number, probability: number])[] = [
  [2, 1 / 36], [3, 2 / 36], [4, 3 / 36], [5, 4 / 36], [6, 5 / 36],
  [7, 6 / 36], [8, 5 / 36], [9, 4 / 36], [10, 3 / 36], [11, 2 / 36], [12, 1 / 36]
];
export const DICE_PAIRS: readonly Readonly<{ first: number; second: number }>[] = Array.from({ length: 36 }, (_, index) => ({ first: Math.floor(index / 6) + 1, second: index % 6 + 1 }));
export const ALLOWED_ROLLOUT_BUDGETS: ReadonlySet<number> = new Set([16, 64, 256]);

export function tileFor<Tile extends Pick<PlannerTile, 'index'>>(snapshot: IndexedBoard<Tile>, index: unknown): Tile | null {
  const numeric = Number(index);
  return (snapshot.board || []).find(tile => tile.index === numeric) || null;
}

export function tileOwner(tile: RentTile) {
  return tile?.ownerSeat || 'bank';
}

export function expectedCardDelta(snapshot: CardRules, tile: Pick<PlannerTile, 'type'>) {
  if (tile.type === 'chance') return finiteNumber(snapshot.rulesDigest?.cards?.surpriseExpectedCash);
  if (tile.type === 'chest') return finiteNumber(snapshot.rulesDigest?.cards?.treasureExpectedCash);
  return 0;
}

export function passStartValue(snapshot: CardRules, position: number, move: number, boardLength: number) {
  if (position + move < boardLength) return 0;
  const base = finiteNumber(snapshot.rulesDigest?.passStartCash, 200);
  const exactBonus = position + move === boardLength && snapshot.rulesDigest?.doubleGo ? base : 0;
  return base + exactBonus;
}

export function landingRent(
  snapshot: RentForecastSnapshot | null | undefined,
  board: readonly RentForecastSnapshotTile[],
  tile: RentTile,
  diceTotal?: number | null,
  ownerSeat: RentForecastSnapshotTile['ownerSeat'] = tileOwner(tile),
) {
  return rentFromSnapshot({ ...snapshot, board }, { ...tile, ownerSeat }, diceTotal);
}

export function boardSignature(state: { board: readonly Pick<PlannerTile, 'ownerSeat' | 'houseCount' | 'mortgaged'>[] }) {
  return state.board.map(tile => tile.ownerSeat + ':' + nonNegativeWhole(tile.houseCount) + ':' + (tile.mortgaged ? 1 : 0)).join('|');
}
