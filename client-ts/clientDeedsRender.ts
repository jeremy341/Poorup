// DEED CARD + RENT LADDER RENDERING: the deed modal, rail
// cards, and ladder rows used by popups, the right rail, and trade
// tables. Reads state via clientDeedRules; emits byte-identical HTML.
import { esc } from "./clientDom.js";
import { spriteHTML } from "./clientSprites.js";
import {
  GROUP_COLOR,
  HOTEL_LEVEL,
} from "./clientBoardData.js";
import { state as roomState } from "./clientState.js";
import { rentFor, ownsFullGroup, serverTileFor, deedRentSchedule, rentGroupFor } from "./clientDeedRules.js";
import type { HoldingDeed } from "../client-v2/src/economyContracts";
import type { DeedState, DeedTile, RentSchedule } from "./clientDeedTypes.js";

const state = roomState as unknown as DeedState;
const groupColor: Readonly<Partial<Record<string, string>>> = GROUP_COLOR;
interface LadderPadding { readonly label: string; readonly pips: string; readonly close: string }
type GroupLadderKind = "railroad" | "utility";
const UTILITY_DICE_MULTIPLIERS = [4, 10, 14, 18];

const LADDER_PADS = {
  property: { label: " ".repeat(10), pips: " ".repeat(12), close: " ".repeat(8) },
  railroad: { label: " ".repeat(8), pips: " ".repeat(10), close: " ".repeat(6) },
  utility: { label: " ".repeat(6), pips: " ".repeat(8), close: " ".repeat(4) },
};

interface LadderRow {
  readonly pips: string;
  readonly label: string;
  readonly rent: number | string;
  readonly current: boolean;
}

function ladderRowHTML({ pips, label, rent, current }: LadderRow, pad: LadderPadding) {
  const tone = current ? "g100" : "g-muted";
  const labelInner = `<span class="deed-detail-row-pips">${pips}</span>
${pad.pips}<span class="t-label f11 ${tone}">${label}</span>`;
  const rowClass = current ? "deed-detail-row is-current" : "deed-detail-row";
  const now = current ? `<span class="t-micro deed-detail-now">NOW</span>` : "";
  const rentLabel = typeof rent === "number" ? `$${rent}` : rent;
  return `<div class="${rowClass}">
${pad.label}<span class="deed-detail-row-label">
${pad.pips}${labelInner}
${pad.label}</span>
${pad.label}${now}
${pad.label}<span class="deed-detail-row-rent">${rentLabel}</span>
${pad.close}</div>`;
}

function propertyLadderPips(lvl: number) {
  if (lvl === HOTEL_LEVEL) return spriteHTML("hotel", 2, "#cfa75f");
  if (lvl === 0) return `<span class="t-micro ink-3">-</span>`;
  return Array.from({ length: lvl }).map(() => spriteHTML("house", 2, "#4b853d")).join("");
}

function houseLevel(tile: DeedTile) {
  return state.houses[tile.i] || 0;
}

const PROPERTY_RENT_LABELS = ["BASE RENT", "1 HOUSE", "2 HOUSES", "3 HOUSES", "4 HOUSES", "HOTEL"];

// This is the displayed rent schedule only. The server's current quote and
// command permissions remain separate from the printed tiers.
export function propertyRentSteps(table: RentSchedule, tile: DeedTile, level: number) {
  const activeLevel = state.mortgaged[tile.i] ? null : level;
  return PROPERTY_RENT_LABELS.map((label, index) => ({ index, label, rent: table.rents[index] ?? table.base, current: index === activeLevel }));
}

function propertyLadderHTML(table: RentSchedule, tile: DeedTile, level: number) {
  const pad = LADDER_PADS.property;
  return propertyRentSteps(table, tile, level)
    .map(({ index, ...step }) => ladderRowHTML({ ...step, pips: propertyLadderPips(index) }, pad))
    .join("");
}

function railroadLabel(n: number, tile: DeedTile) {
  const type = tile.name.includes("AIRPORT") ? "AIRPORT" : "RAILROAD";
  if (n === 1) return `1 ${type}`;
  return `${n} ${type}S`;
}

function utilityLabel(n: number) {
  if (n === 1) return "1 UTILITY";
  return `${n} UTILITIES`;
}

function groupLadderRows({ tile, kind, rents }: { tile: DeedTile; kind: GroupLadderKind; rents: readonly number[] }): Omit<LadderRow, "pips">[] {
  const { size, owned, paused } = rentGroupFor(tile);
  const utility = kind === "utility";
  const tiers = utility ? UTILITY_DICE_MULTIPLIERS.map(value => `${value}× DICE`) : rents;
  return tiers.slice(0, size).map((rent, index) => {
    const tier = index + 1;
    return { label: utility ? utilityLabel(tier) : railroadLabel(tier, tile), rent, current: !paused && tier === owned };
  });
}

/** Rows for the rent ladder, current level highlighted. */
export function deedLadderHTML(tile: DeedTile, currentLevel = houseLevel(tile)) {
  const table = deedRentSchedule(tile);
  if (!table) return "";
  const { kind } = tile;
  if (kind === "property") return propertyLadderHTML(table, tile, currentLevel);
  if (kind !== "railroad" && kind !== "utility") return "";
  const pips = kind === "utility" ? bulbOrFaucetHTML(tile) : airportOrTrainHTML(tile);
  return groupLadderRows({ tile, kind, rents: table.rents })
    .map(row => ladderRowHTML({ ...row, pips }, LADDER_PADS[kind]))
    .join("");
}

/** The railroad or utility schedule without markup, for the declarative deed card. */
export function groupRentSteps(tile: DeedTile) {
  const table = deedRentSchedule(tile);
  const { kind } = tile;
  if (!table || (kind !== "railroad" && kind !== "utility")) return [];
  return groupLadderRows({ tile, kind, rents: table.rents }).map((row, index) => ({ index, ...row }));
}

export function tileRentExplanation(tile?: DeedTile | null) {
  if (tile?.kind === "utility") {
    const { size: utilitiesOnBoard } = rentGroupFor(tile);
    const secondTier = utilitiesOnBoard === 2 ? "both utilities" : "2 or more utilities";
    const higherTiers = utilitiesOnBoard > 2 ? ", rising to 14× with 3 and 18× with 4" : "";
    return `${tile.name} rent uses 4× the dice roll with 1 utility owned, or 10× when you own ${secondTier}${higherTiers}.`;
  }
  if (tile?.kind === "railroad" && tile.name?.includes("AIRPORT")) {
    return "Airport rent increases with the number of airports you own.";
  }
  if (tile?.kind === "railroad") return "Railroad rent increases with the number of railroads you own.";
  return "";
}

export function deedCurrentRentLabel(tile: DeedTile, currentLevel = houseLevel(tile)) {
  const currentRent = serverTileFor(tile.i)?.currentRent;
  if (typeof currentRent === "number" && Number.isFinite(currentRent)) return `$${currentRent.toLocaleString()}`;
  if (tile?.kind === "utility") {
    const { owned, paused } = rentGroupFor(tile);
    if (paused) return "—";
    const tier = Math.min(Math.max(owned, 1), UTILITY_DICE_MULTIPLIERS.length);
    return `${UTILITY_DICE_MULTIPLIERS[tier - 1]}× DICE ROLL`;
  }
  if (tile?.kind === "property") {
    const table = deedRentSchedule(tile);
    if (table) return `$${table.rents[Math.min(currentLevel, table.rents.length - 1)]}`;
  }
  return `$${rentFor(tile)}`;
}

function deedRailColor(tile: DeedTile) {
  if (tile.group) return groupColor[tile.group] ?? "";
  if (tile.kind === "railroad") return "#5c5033";
  return "#3e7d7b";
}

function airportOrTrainHTML(tile: DeedTile) {
  if (tile.name.includes("AIRPORT")) {
    return `<img class="airport-mark airport-mark-card" src="/assets/airport-plane.svg" alt="Airport">`;
  }
  return spriteHTML("train", 2);
}

function bulbOrFaucetHTML(tile: DeedTile) {
  if (tile.name === "ELECTRIC COMPANY") return spriteHTML("bulb", 2);
  return spriteHTML("faucet", 2);
}

// Both holdings renderers share the authoritative deed display projection.
export function propertyRowView(tile: DeedTile, { showRent = true } = {}): HoldingDeed & { readonly rent: string } {
  const mortgaged = Boolean(state.mortgaged[tile.i]);
  const level = houseLevel(tile);
  const isProperty = tile.kind === "property";
  const fullSet = isProperty && ownsFullGroup("p1", tile.group);
  let meta: HoldingDeed["meta"] = null;
  if (mortgaged) meta = { kind: "bad", text: "MORTGAGED" };
  else if (isProperty && level >= 5) meta = { kind: "good", text: "HOTEL" };
  else if (isProperty && level > 0) meta = { kind: "good", text: `${level} HOUSE${level === 1 ? "" : "S"}` };
  else if (fullSet) meta = { kind: "good", text: "FULL SET" };
  return {
    index: tile.i, name: tile.name, color: deedRailColor(tile),
    meta, mortgaged, rent: showRent && !mortgaged ? deedCurrentRentLabel(tile) : "",
  };
}

/* One flat line per owned property: colour dot, name, buildings, rent. The
   whole row opens the deed manager (build / sell / mortgage). */
export function propertyRowHTML(tile: DeedTile, { showRent = true } = {}) {
  const row = propertyRowView(tile, { showRent });
  const meta = row.meta ? `<span class="prop-meta prop-meta-${row.meta.kind}">${row.meta.text}</span>` : "";
  return `<button class="prop-row${row.mortgaged ? " is-mortgaged" : ""}" type="button" data-deed="${row.index}" data-deed-open="${row.index}" aria-label="Manage ${esc(row.name)}">
    <span class="prop-dot" style="background:${row.color}"></span>
    <span class="prop-name t-label">${esc(row.name)}</span>
    ${meta}
    ${showRent ? `<span class="prop-rent numeric">${row.rent}</span>` : ""}
  </button>`;
}
