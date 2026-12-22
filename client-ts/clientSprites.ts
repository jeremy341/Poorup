// PIXEL SPRITE ENGINE (shared by client renderers)
import { PLAYER_RAIL_MARKS } from "./playerRailMarks.js";
import type { PixelFace } from "../client-v2/src/desktop/lobbySetup.js";

type FaceGrid = PixelFace["grid"];
type Palette = Readonly<Partial<Record<string, string | null>>>;
type SpritePainter = (size?: number, color?: string | null, seed?: number) => string;
type SpriteElement = Pick<HTMLElement, "dataset" | "innerHTML">;
interface AvatarEntity {
  readonly color?: unknown;
  readonly avatarGrid?: FaceGrid | null;
}

function sprite(rows: readonly string[], palette: Palette, size = 3): string {
  const w = Math.max(...rows.map((r) => r.length));
  const h = rows.length;
  let cells = "";
  rows.forEach((row, y) => {
    row.split("").forEach((c, x) => {
      if (palette[c]) cells += `<rect x="${x}" y="${y}" width="1" height="1" fill="${palette[c]}"/>`;
    });
  });
  return `<svg width="${w * size}" height="${h * size}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" aria-hidden="true">${cells}</svg>`;
}

const THEME_LOGO_PRIMARY = "var(--theme-logo-primary,#9b783d)";
const THEME_LOGO_SECONDARY = "var(--theme-logo-secondary,#cfa75f)";
const THEME_ICON_PRIMARY = "var(--theme-icon-primary,#cfa75f)";
const THEME_ICON_SECONDARY = "var(--theme-icon-secondary,#f0d9ac)";
const THEME_ICON_DARK = "var(--surface-avatar,#0a1416)";
const THEME_CAR = "var(--theme-car,#d74438)";
const THEME_CAR_DARK = "var(--theme-car-dark,#2a1416)";
const THEME_PALM = "var(--theme-palm,#78894f)";
const THEME_PALM_BROWN = "var(--theme-palm-brown,#7b5029)";
const THEME_PALM_TEAL = "var(--theme-palm-teal,#3e7d7b)";
const THEME_CHEST_FRAME = "var(--theme-chest-frame,#5c5033)";
const THEME_FAUCET_METAL = "var(--theme-faucet-metal,#a79d7d)";
const THEME_TRAIN_DARK = "var(--theme-train-dark,#5c5033)";
const THEME_TRAIN_LIGHT = "var(--theme-train-light,#a79d7d)";
const THEME_CROWN = PLAYER_RAIL_MARKS.fill;

const AVATAR_FACES = [
  ["..1111..", ".111111.", "11211211", "11111111", "11311311", "11133111", ".111111.", "..1111.."],
  [".111111.", "11111111", "12111121", "11111111", "13111131", "11311311", "11111111", ".111111."],
  ["..1111..", ".111111.", "11211211", "11111111", "11311311", "11311311", ".111111.", "..1111.."],
  [".111111.", "11211211", "11111111", "11111111", "13333131", "11111111", "11111111", ".1.11.1."],
];

function boardStamp(rows: readonly string[]): SpritePainter {
  return (size) => sprite(rows, { 1: "currentColor" }, size);
}

const HOUSE_ART = Object.freeze(["..1..", ".111.", "11111", "1.1.1", "11111"]);
const HOTEL_ART = Object.freeze([".1111.", "111111", "111111", "112221", "112221", "111111", "111111", "333333"]);
const HOUSE_COLORS = Object.freeze({ 1: "#4b853d" });
const HOTEL_COLORS = Object.freeze({ 1: "#cfa75f", 2: "#01070a", 3: "#5c5033" });

function boardBuildingFaceView(isHotel?: boolean): PixelFace {
  const rows = isHotel ? HOTEL_ART : HOUSE_ART;
  const palette: Palette = isHotel ? HOTEL_COLORS : HOUSE_COLORS;
  return { grid: rows.map(row => Array.from(row, value => palette[value] || null)), size: 1 };
}

// Art shared by the painted sprites and the declarative deed marks.
const DEED_ART: Readonly<Record<"bulb" | "faucet" | "train" | "car" | "palm" | "diamond", { readonly rows: readonly string[]; readonly palette: Palette }>> = {
  bulb: { rows: [".111.", "12221", "12221", ".121.", ".333.", ".3.3."], palette: { 1: THEME_ICON_PRIMARY, 2: THEME_ICON_SECONDARY, 3: THEME_CHEST_FRAME } },
  faucet: { rows: ["11111..", "..1....", "..11111", ".....1.", "....22.", "....2.."], palette: { 1: THEME_FAUCET_METAL, 2: THEME_PALM_TEAL } },
  train: { rows: ["..1111.", ".111111", "1111111", "2222222", ".3...3."], palette: { 1: THEME_ICON_PRIMARY, 2: THEME_TRAIN_DARK, 3: THEME_TRAIN_LIGHT } },
  car: { rows: [".......", "..111..", ".11111.", "1112111", "1111111", ".2...2."], palette: { 1: THEME_CAR, 2: THEME_CAR_DARK } },
  palm: { rows: ["..111..", ".11311.", "11.3.11", "...3...", "...3...", "..444.."], palette: { 1: THEME_PALM, 3: THEME_PALM_BROWN, 4: THEME_PALM_TEAL } },
  diamond: { rows: [".1.", "111", ".1."], palette: { 1: THEME_ICON_PRIMARY } },
};

function deedSpriteView(name: keyof typeof DEED_ART, size: number) {
  const { rows, palette } = DEED_ART[name];
  const cells = rows.flatMap((row, y) => Array.from(row).flatMap((value, x) => {
    const fill = palette[value];
    return fill ? [{ x, y, fill }] : [];
  }));
  return { columns: Math.max(...rows.map(row => row.length)), rows: rows.length, size, cells };
}

const SPRITES: Readonly<Partial<Record<string, SpritePainter>>> = {
  logo: (s) =>
    sprite(
      [".111111.", "12222221", "12133121", "12133121", "12111121", "12133121", "12222221", ".111111."],
      { 1: THEME_LOGO_PRIMARY, 2: THEME_ICON_DARK, 3: THEME_LOGO_SECONDARY },
      s,
    ),
  car: (s) => sprite(DEED_ART.car.rows, DEED_ART.car.palette, s),
  palm: (s) => sprite(DEED_ART.palm.rows, DEED_ART.palm.palette, s),
  chest: (s) => sprite([".11111.", "1222221", "1233321", "1222221", "1222221", "1111111"], { 1: THEME_CHEST_FRAME, 2: THEME_ICON_PRIMARY, 3: THEME_ICON_SECONDARY }, s),
  bulb: (s) => sprite(DEED_ART.bulb.rows, DEED_ART.bulb.palette, s),
  faucet: (s) => sprite(DEED_ART.faucet.rows, DEED_ART.faucet.palette, s),
  train: (s) => sprite(DEED_ART.train.rows, DEED_ART.train.palette, s),
  crown: (s) => sprite(PLAYER_RAIL_MARKS.crown, { 1: THEME_CROWN }, s),
  note: (s) => sprite(["1111111111", "1..2222..1", "1.2.22.2.1", "1..2222..1", "1111111111"], { 1: "var(--green-status,#35a653)", 2: THEME_ICON_SECONDARY }, s),
  arrow: (s) => sprite(PLAYER_RAIL_MARKS.arrow, { 1: THEME_CROWN }, s),
  diamond: (s) => sprite(DEED_ART.diamond.rows, DEED_ART.diamond.palette, s),
  send: (s) => sprite(["1....", "111..", "11111", "111..", "1...."], { 1: THEME_ICON_PRIMARY }, s),
  help: (s) => sprite([".111.", "1...1", "...11", "..11.", ".....", "..1.."], { 1: THEME_ICON_PRIMARY }, s),
  dice: (s) => sprite(["1111111", "1..1..1", "1.111.1", "1..1..1", "1111111"], { 1: THEME_ICON_SECONDARY }, s),
  house: (s, color) => sprite(HOUSE_ART, { 1: color }, s),
  hotel: (s, color) => sprite(HOTEL_ART, { ...HOTEL_COLORS, 1: color }, s),
  pawn: (s, color) => sprite([".11.", "1111", ".11.", "1111"], { 1: color }, s),
  "district-brown": boardStamp(["..1..", ".111.", "11111", "11.11", "11111"]),
  "district-cyan": boardStamp([".1.1.", ".1.1.", "11111", "1.1.1", ".1.1."]),
  "district-magenta": boardStamp(["..1..", ".111.", "..1..", "11111", ".1.1."]),
  "district-orange": boardStamp(["1...1", "11111", ".1.1.", "11111", ".1.1."]),
  "district-red": boardStamp([".111.", "11.11", "1...1", ".....", "11111"]),
  "district-yellow": boardStamp(["..1..", "..1.1", "1.1.1", "1.111", "11111"]),
  "district-green": boardStamp(["..1..", ".1.1.", "11..1", "111.1", "11111"]),
  "district-blue": boardStamp([".111.", ".1.1.", "11111", ".1.1.", ".111."]),
  "district-metro-gold": boardStamp(["1.1.1", ".111.", "11111", ".111.", "1.1.1"]),
  "district-metro-silver": boardStamp(["11...", ".11..", "..11.", "...11", "....."]),
  "board-start": boardStamp(["..1..", "...1.", "11111", "...1.", "..1.."]),
  "board-passing": boardStamp(["11111", "1.1.1", "1.1.1", "1.1.1", "1.1.1"]),
  "board-prison": boardStamp([".111.", ".1.1.", "11111", "11.11", "11111"]),
  "board-vacation": boardStamp([".111.", "11111", "1.1.1", "..1..", ".111."]),
  "board-airport": boardStamp(["..1..", "..1..", "11111", "..1..", ".111."]),
  "board-power": boardStamp(["...1.", "..11.", ".111.", "..11.", "..1.."]),
  "board-water": boardStamp(["..1..", ".1.1.", "1...1", "11..1", ".111."]),
  "board-tax": boardStamp(["11111", "1...1", "1.111", "1...1", "1.1.1"]),
  "board-chest": boardStamp([".111.", "11111", "1.1.1", "1...1", "11111"]),
  "board-surprise": boardStamp([".111.", "1...1", "..11.", ".....", "..1.."]),
  "board-pawn": (size) => sprite(
    ["..111..", ".13221.", ".12221.", "..121..", "..121..", ".12221.", ".12221.", "1222221", "1111111"],
    { 1: "var(--piece-edge)", 2: "var(--piece-color)", 3: "var(--piece-shine)" },
    size,
  ),
  avatar: (s, color, seed) => sprite(AVATAR_FACES[seed! % AVATAR_FACES.length]!, { 1: color, 2: "#01070a", 3: "#01070a" }, s),
};

/** hydrate every <span data-sprite="..."> in the document */
const COLOR_SPRITES = new Set(["pawn", "house", "hotel"]);

function spriteElementSize(el: SpriteElement): number {
  return Number(el.dataset.size || 3);
}

function spriteMarkupFor(el: SpriteElement): string | null {
  // The caller selected [data-sprite]; an unknown name still stays unpainted.
  const name = el.dataset.sprite!;
  const fn = SPRITES[name];
  if (!fn) return null;
  if (name === "avatar") {
    return fn(spriteElementSize(el), spriteColor(el.dataset.color || "#cfa75f"), Number(el.dataset.seed || 0));
  }
  if (COLOR_SPRITES.has(name)) return fn(spriteElementSize(el), spriteColor(el.dataset.color || "#cfa75f"));
  return fn(spriteElementSize(el));
}

function hydrateSprite(el: SpriteElement): void {
  if (el.dataset.done === "1") return;
  const markup = spriteMarkupFor(el);
  if (markup === null) return;
  el.innerHTML = markup;
  el.dataset.done = "1";
}

function hydrateSprites(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>("[data-sprite]").forEach(hydrateSprite);
}

// A colour reaches an SVG attribute, so only a plain six-digit hex passes.
// Anything else leaves its cells unpainted rather than writing raw text.
const SPRITE_COLOR_RE = /^#[0-9a-f]{6}$/i;
function spriteColor(value: unknown): string | null {
  return typeof value === "string" && SPRITE_COLOR_RE.test(value) ? value : null;
}

function spriteHTML(name: string, size?: number, color?: unknown, seed?: number): string {
  const fn = SPRITES[name];
  if (!fn) return "";
  if (name === "avatar") return fn(size, spriteColor(color), seed || 0);
  if (COLOR_SPRITES.has(name)) return fn(size, spriteColor(color));
  return fn(size);
}

const FACE_SIZE = 8;

/** Render an 8x8 grid of hex colors (or null = transparent) as a crisp SVG. */
function spriteFromGrid(grid?: FaceGrid | null, size = 4): string {
  if (!grid || !grid.length) return "";
  const h = grid.length;
  const w = grid[0]!.length;
  let cells = "";
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = grid[y]![x];
      // Legacy numeric cells keep their old output; hex strings pass the allow-list.
      const fill = typeof c === "number" ? c : spriteColor(c);
      if (fill) cells += `<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}"/>`;
    }
  }
  return `<svg width="${w * size}" height="${h * size}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" aria-hidden="true">${cells}</svg>`;
}

/** Unified avatar renderer: custom drawn face if present, else the generic pixel face. */
function avatarHTML(entity?: AvatarEntity | null, size = 4, seed = 0): string {
  if (entity && entity.avatarGrid) return spriteFromGrid(entity.avatarGrid, size);
  return spriteHTML("avatar", size, entity?.color || "#cfa75f", seed);
}

// Read-only geometry for declarative renderers. Custom designs and presets
// still use the same color allow-list and pixel source as avatarHTML.
function avatarFaceView(entity?: AvatarEntity | null, size = 4, seed = 0): PixelFace {
  const color = spriteColor(entity?.color || "#cfa75f");
  const grid = entity?.avatarGrid ? cloneFaceGrid(entity.avatarGrid) : faceGridFromPreset(seed, color);
  return { grid, size };
}

function emptyFaceGrid(): (string | null)[][] {
  return Array.from({ length: FACE_SIZE }, () => Array.from({ length: FACE_SIZE }, () => null));
}

/** Convert one of the built-in ASCII avatar faces into an editable hex grid. */
function faceGridFromPreset<Ink>(seed: number, color: Ink): (Ink | string | null)[][] {
  const rows = AVATAR_FACES[seed % AVATAR_FACES.length]!;
  return rows.map((row) => row.split("").map((c) => (c === "1" ? color : c === "2" || c === "3" ? "#01070a" : null)));
}

function cloneFaceGrid<Ink>(grid: readonly (readonly Ink[])[]): Ink[][] {
  return grid.map((row) => row.slice());
}
export {
  hydrateSprites,
  spriteHTML,
  spriteFromGrid,
  avatarHTML,
  avatarFaceView,
  boardBuildingFaceView,
  deedSpriteView,
  emptyFaceGrid,
  faceGridFromPreset,
  cloneFaceGrid,
  FACE_SIZE,
};
