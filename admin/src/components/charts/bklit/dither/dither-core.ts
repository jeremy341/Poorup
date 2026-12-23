/* eslint-disable */
// Vendored from Bklit UI (https://bklit.com/r, MIT, see ./LICENSE). Changes from upstream are listed in ./README.md.
// @ts-nocheck
/**
 * Ordered (Bayer) dithering: a density in 0–1 becomes on/off cells on a
 * pixel grid. Everything here is pure so it can be tested and reused by the
 * dither layers and fills.
 */

export type DitherMatrixSize = 4 | 8;

/** A cell of the dither grid, by index. */
export interface GridCell {
  col: number;
  row: number;
}

/** A point in px. */
export interface Point {
  x: number;
  y: number;
}

/** One inked cell in px: square unless `height` is given. */
export interface CellSquare extends Point {
  size: number;
  height?: number;
}

/** Density at each end of a gradient, shaped by `gamma`. */
export interface DensityRamp {
  from: number;
  to: number;
  gamma?: number;
}

/** An arc from `start` covering `span`, both in radians. */
export interface ArcSpan {
  start: number;
  span: number;
}

/** Classic recursive Bayer matrix, values normalised to (0, 1). */
export function bayerMatrix(n: 2 | 4 | 8): number[][] {
  let m = [
    [0, 2],
    [3, 1],
  ];
  while (m.length < n) {
    const size = m.length;
    const next: number[][] = Array.from({ length: size * 2 }, () =>
      new Array<number>(size * 2).fill(0)
    );
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const v = (m[y]?.[x] ?? 0) * 4;
        const top = next[y];
        const bottom = next[y + size];
        if (top && bottom) {
          top[x] = v;
          top[x + size] = v + 2;
          bottom[x] = v + 3;
          bottom[x + size] = v + 1;
        }
      }
    }
    m = next;
  }
  const count = n * n;
  return m.map((row) => row.map((v) => (v + 0.5) / count));
}

const MATRICES: Record<DitherMatrixSize, number[][]> = {
  4: bayerMatrix(4),
  8: bayerMatrix(8),
};

/** Threshold for a grid cell; negative indices wrap. */
export function ditherThreshold(
  { col, row }: GridCell,
  matrix: DitherMatrixSize = 8
): number {
  const m = MATRICES[matrix];
  const r = ((row % matrix) + matrix) % matrix;
  const c = ((col % matrix) + matrix) % matrix;
  return m[r]?.[c] ?? 0.5;
}

/** Clamp to 0–1, then apply `gamma` (>1 thins the dither, <1 thickens it). */
export function shapeDensity(t: number, gamma = 1): number {
  const clamped = Math.min(1, Math.max(0, t));
  return gamma === 1 ? clamped : clamped ** gamma;
}

/** Interpolate density between `from` (t = 0) and `to` (t = 1). */
export function rampDensity(
  t: number,
  { from, to, gamma = 1 }: DensityRamp
): number {
  const clamped = Math.min(1, Math.max(0, t));
  return shapeDensity(from + (to - from) * clamped, gamma);
}

/** One square cell as path data. */
export function cellPath({ x, y, size, height = size }: CellSquare) {
  return `M${x} ${y}h${size}v${height}h${-size}z`;
}

export interface DitherFieldOptions {
  /** Field origin and size in px. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Cell pitch in px. */
  cell: number;
  /** Gap between cells in px. */
  gap?: number;
  matrix?: DitherMatrixSize;
  /** Density at a cell centre (px coordinates). */
  density: (cx: number, cy: number) => number;
}

/**
 * Path for every inked cell in a rectangle. The grid is anchored to (0, 0)
 * so neighbouring fields line up.
 */
export function ditherFieldPath({
  x,
  y,
  width,
  height,
  cell,
  gap = 0,
  matrix = 8,
  density,
}: DitherFieldOptions): string {
  if (cell <= 0 || width <= 0 || height <= 0) {
    return "";
  }
  const size = Math.max(0.5, cell - gap);
  const col0 = Math.floor(x / cell);
  const col1 = Math.ceil((x + width) / cell);
  const row0 = Math.floor(y / cell);
  const row1 = Math.ceil((y + height) / cell);
  const parts: string[] = [];
  for (let row = row0; row < row1; row++) {
    const py = row * cell;
    for (let col = col0; col < col1; col++) {
      const px = col * cell;
      const d = density(px + cell / 2, py + cell / 2);
      if (d > 0 && d > ditherThreshold({ col, row }, matrix)) {
        parts.push(cellPath({ x: px, y: py, size }));
      }
    }
  }
  return parts.join("");
}

const TAU = Math.PI * 2;

/** Angle in d3 convention: 0 = 12 o'clock, increasing clockwise, in [0, 2π). */
export function d3Angle({ x, y }: Point): number {
  const a = Math.atan2(x, -y);
  return a < 0 ? a + TAU : a;
}

/** Position (0–1) of angle `a` along an arc. */
export function arcProgress(a: number, { start, span }: ArcSpan): number {
  if (span <= 0) {
    return 0;
  }
  const t = (((a - start) % TAU) + TAU) % TAU;
  return t / span;
}

/** Shared options for `dither` on series (`Area`, `Bar`, …). */
export interface DitherOptions {
  /** Ink colour. Default: the series colour */
  color?: string;
  /** Cell pitch in px. Default: 3 */
  cell?: number;
  /** Gap between cells in px. Default: 0 */
  gap?: number;
  /** Exponent on density — >1 thins the dither, <1 thickens it. Default: 1 */
  gamma?: number;
  /** Bayer matrix size. Default: 8 */
  matrix?: DitherMatrixSize;
  /** Opacity of a solid fill under the dither (0–1). Default: 0.1 */
  tint?: number;
}

export interface ResolvedDither {
  cell: number;
  gap: number;
  gamma: number;
  matrix: DitherMatrixSize;
  tint: number;
  color?: string;
}

/** `true` → defaults; an object → defaults merged with it; falsy → `null`. */
export function resolveDither(
  dither: boolean | DitherOptions | undefined
): ResolvedDither | null {
  if (!dither) {
    return null;
  }
  const o = dither === true ? {} : dither;
  return {
    cell: Math.max(1, o.cell ?? 3),
    gap: Math.max(0, o.gap ?? 0),
    gamma: o.gamma ?? 1,
    matrix: o.matrix ?? 8,
    tint: Math.min(1, Math.max(0, o.tint ?? 0.1)),
    color: o.color,
  };
}

export interface AreaColumnPoint {
  x: number;
  /** Top edge (curve) in px. */
  y: number;
  /** Bottom edge (baseline, or the series below when stacked) in px. */
  y0: number;
}

interface AreaBounds {
  bottom: number;
  span: number;
}

/** Lowest baseline of the area and its overall height (at least 1 px). */
function areaBounds(points: readonly AreaColumnPoint[]): AreaBounds {
  let top = Number.POSITIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    top = Math.min(top, p.y);
    bottom = Math.max(bottom, p.y0);
  }
  return { bottom, span: Math.max(1, bottom - top) };
}

/** Index of the segment holding `cx`, walking forward from the previous one. */
function seekSegment(
  points: readonly AreaColumnPoint[],
  { from, cx }: { from: number; cx: number }
): number {
  let seg = from;
  while (seg < points.length - 2 && (points[seg + 1]?.x ?? 0) < cx) {
    seg++;
  }
  return seg;
}

interface ColumnEdges {
  curveY: number;
  baseY: number;
}

/** Curve and baseline under a column centre, or `null` outside the segment. */
function columnEdges(
  [a, b]: [AreaColumnPoint | undefined, AreaColumnPoint | undefined],
  { cx, cell }: { cx: number; cell: number }
): ColumnEdges | null {
  if (!(a && b)) {
    return null;
  }
  if (cx < a.x - cell || cx > b.x + cell) {
    return null;
  }
  const t =
    b.x === a.x ? 0 : Math.min(1, Math.max(0, (cx - a.x) / (b.x - a.x)));
  return {
    curveY: a.y + (b.y - a.y) * t,
    baseY: a.y0 + (b.y0 - a.y0) * t,
  };
}

interface ColumnStyle {
  cell: number;
  size: number;
  gamma: number;
  matrix: DitherMatrixSize;
  relative: number;
  bounds: AreaBounds;
}

/** Path data for the inked cells of one column. */
function columnPath(
  col: number,
  { curveY, baseY }: ColumnEdges,
  { cell, size, gamma, matrix, relative, bounds }: ColumnStyle
): string {
  const depth = Math.max(1, baseY - curveY);
  // Rows anchored to the plot bottom so the grid never shimmers.
  const rowStart = Math.floor(curveY / cell) - 1;
  const rowEnd = Math.ceil(baseY / cell);
  let d = "";
  for (let row = rowStart; row <= rowEnd; row++) {
    const cy = row * cell + cell / 2;
    const height = Math.max(0, baseY - cy);
    const byHeight = (bounds.bottom - cy) / bounds.span;
    const byCurve = Math.min(1, height / depth);
    const raw = byHeight + (byCurve - byHeight) * relative;
    const density = shapeDensity(raw, gamma);
    if (density > 0 && density > ditherThreshold({ col, row }, matrix)) {
      d += cellPath({ x: col * cell, y: row * cell, size });
    }
  }
  return d;
}

/**
 * Dither cells for an area: dense under the curve, thinning toward the
 * baseline. `relative` mixes two densities — 0 follows absolute height in the
 * area (tall regions dense, the low tail sparse), 1 follows depth under the
 * curve (always solid right under the line). Clip the result to the area.
 */
export function areaDitherPath(
  points: readonly AreaColumnPoint[],
  options: {
    width: number;
    cell: number;
    gap?: number;
    gamma?: number;
    matrix?: DitherMatrixSize;
    relative?: number;
  }
): string {
  const {
    width,
    cell,
    gap = 0,
    gamma = 1,
    matrix = 8,
    relative = 0.35,
  } = options;
  if (points.length < 2 || width <= 0 || cell <= 0) {
    return "";
  }
  const style: ColumnStyle = {
    cell,
    size: Math.max(0.5, cell - gap),
    gamma,
    matrix,
    relative,
    bounds: areaBounds(points),
  };
  const parts: string[] = [];
  let seg = 0;
  const cols = Math.ceil(width / cell);
  for (let col = 0; col < cols; col++) {
    const cx = col * cell + cell / 2;
    seg = seekSegment(points, { from: seg, cx });
    const edges = columnEdges([points[seg], points[seg + 1]], { cx, cell });
    if (edges) {
      parts.push(columnPath(col, edges, style));
    }
  }
  return parts.join("");
}

export interface BarRect {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Which edge sits on the value end (densest). */
  dense: "top" | "bottom" | "left" | "right";
}

/**
 * Dither cells for one bar, relative to the bar: solid at the value end and
 * thinning to nothing at the base. Coordinates are local to the bar's
 * top-left so the result can live in a per-bar `<pattern>`.
 */
export function barDitherPath(
  bar: BarRect,
  options: {
    cell: number;
    gap?: number;
    gamma?: number;
    matrix?: DitherMatrixSize;
    from?: number;
    to?: number;
  }
): string {
  const { cell, gap = 0, gamma = 1, matrix = 8, from = 1, to = 0 } = options;
  const { width, height, dense } = bar;
  if (width <= 0 || height <= 0 || cell <= 0) {
    return "";
  }
  const vertical = dense === "top" || dense === "bottom";
  const length = vertical ? height : width;
  return ditherFieldPath({
    x: 0,
    y: 0,
    width,
    height,
    cell,
    gap,
    matrix,
    density: (cx, cy) => {
      let along = vertical ? cy : cx;
      if (dense === "bottom" || dense === "right") {
        along = length - along;
      }
      return rampDensity(along / length, { from, to, gamma });
    },
  });
}
