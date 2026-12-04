// DEED RULES (client view): ownership sets, rent ladders, and the
// server-tile lookup. Read-only against clientState.
import {
  RENT_TABLE,
  GROUP_TARGETS,
  TILES,
  TILE_COUNT,
} from "./clientBoardData.js";
import { state as roomState } from "./clientState.js";
import type { DeedState, DeedTile, RentSchedule } from "./clientDeedTypes.js";

const state = roomState as unknown as DeedState;
const schedules: Readonly<Partial<Record<string, RentSchedule>>> = RENT_TABLE;
const groupTargets: Readonly<Partial<Record<string, number>>> = GROUP_TARGETS;

export function serverTileFor(index?: number | string | null) {
  return state.serverTiles.find((tile) => Number(tile.index) === Number(index))
    || state.serverTiles.find((tile) => Number(tile.index) === (Number(index) % TILE_COUNT));
}

/** Owns every deed in the same color group as `tile` (including this one). */
export function ownsFullGroup(playerId: string, group?: string) {
  if (!group) return false;
  const target = groupTargets[group];
  if (!target) return false;
  let count = 0;
  for (const t of TILES as readonly DeedTile[]) {
    if (t.group === group) {
      if (state.owners[t.i] !== playerId) return false;
      count++;
    }
  }
  return count === target;
}

export function deedRentSchedule(tile: Pick<DeedTile, "group" | "kind">) {
  return schedules[tile.group || tile.kind] || null;
}

function countOwnedKind(kind: string, ownerId?: string) {
  return TILES.filter((u) => u.kind === kind && state.owners[u.i] === ownerId).length;
}

function groupRent(tile: DeedTile, table: RentSchedule) {
  const owned = countOwnedKind(tile.kind, state.owners[tile.i]);
  const index = Math.min(Math.max(owned - 1, 0), table.rents.length - 1);
  const rent = table.rents[index];
  if (rent == null) return table.base;
  return rent;
}

export function rentFor(tile: DeedTile) {
  const table = deedRentSchedule(tile);
  if (!table) return 0;
  if (tile.kind === "railroad" || tile.kind === "utility") return groupRent(tile, table);
  const level = state.houses[tile.i] || 0;
  return table.rents[Math.min(level, table.rents.length - 1)];
}
