// Where the tooltip and its dots sit for a pointer position over a `BarChart`. Split out of `bar-chart.tsx`.
import type { ScaleBand, ScaleLinear } from "d3-scale";
import { topSquareCenterY } from "./bar-squares-layout";
import type { LineConfig, Margin, TooltipData } from "./chart-context";
import { normalizeYAxisId } from "./y-axis-scales";
import { stackSegmentPosition } from "./y-domain-utils";

type Datum = Record<string, unknown>;
type ValueScale = ScaleLinear<number, number>;

export interface BarPointerLayout {
  data: Datum[];
  lines: LineConfig[];
  margin: Margin;
  innerHeight: number;
  columnWidth: number;
  bandWidth: number;
  isHorizontal: boolean;
  stacked: boolean;
  stackGap: number;
  stackOffsets: Map<number, Map<string, number>> | undefined;
  categoryScale: ScaleBand<string>;
  categoryAccessor: (d: Datum) => string;
  valueScale: ValueScale;
  primaryYScale: ValueScale;
  yScales: Record<string, ValueScale>;
  squareSnap?:
    | { squareGap: number; groupGap?: number; fit?: boolean }
    | undefined;
}

/** The hovered category. */
interface HoveredBand {
  datum: Datum;
  index: number;
  barPos: number;
}

/** One series' value in the hovered category. */
interface SeriesValue {
  line: LineConfig;
  lineIndex: number;
  value: number;
}

interface DotPosition {
  x?: number;
  y: number;
}

type PlaceDot = (series: SeriesValue) => DotPosition;

function axisScaleFor(
  layout: BarPointerLayout,
  line: LineConfig,
  fallback: ValueScale
) {
  return layout.yScales[normalizeYAxisId(line.yAxisId)] ?? fallback;
}

function stackOffset(
  layout: BarPointerLayout,
  band: HoveredBand,
  line: LineConfig
) {
  return layout.stackOffsets?.get(band.index)?.get(line.dataKey) ?? 0;
}

/** Where one bar of a group sits across the band. */
function groupSlot({ lines, bandWidth }: BarPointerLayout) {
  const seriesCount = lines.length;
  const groupGap = seriesCount > 1 ? 4 : 0;
  const size =
    seriesCount > 0
      ? (bandWidth - groupGap * (seriesCount - 1)) / seriesCount
      : bandWidth;
  return { size, step: size + groupGap };
}

/** Stacked horizontal: all bars same y, x at cumulative end. */
function stackedHorizontalDots(
  layout: BarPointerLayout,
  band: HoveredBand
): PlaceDot {
  return ({ line, value }) => {
    const axisScale = axisScaleFor(layout, line, layout.valueScale);
    const offset = stackOffset(layout, band, line);
    return {
      x: axisScale(offset + value) ?? 0,
      y: band.barPos + layout.bandWidth / 2,
    };
  };
}

/** Grouped horizontal: each bar at its own y position, dot at the bar end. */
function groupedHorizontalDots(
  layout: BarPointerLayout,
  band: HoveredBand
): PlaceDot {
  const { size, step } = groupSlot(layout);
  return ({ line, lineIndex, value }) => {
    const axisScale = axisScaleFor(layout, line, layout.valueScale);
    return {
      x: axisScale(value) ?? 0,
      y: band.barPos + lineIndex * step + size / 2,
    };
  };
}

/**
 * Outer end of the segment, shifted by the same per-side stack gap as `<Bar>`
 * (up for positive, down for negative).
 */
function stackedVerticalDots(
  layout: BarPointerLayout,
  band: HoveredBand
): PlaceDot {
  const lineKeys = layout.lines.map((line) => line.dataKey);
  return ({ line, value }) => {
    const axisScale = axisScaleFor(layout, line, layout.primaryYScale);
    const offset = stackOffset(layout, band, line);
    const { index } = stackSegmentPosition(band.datum, lineKeys, line.dataKey);
    const gapShift = index * layout.stackGap;
    const endY = axisScale(offset + value) ?? 0;
    return { y: value >= 0 ? endY - gapShift : endY + gapShift };
  };
}

function groupedVerticalDots(
  layout: BarPointerLayout,
  band: HoveredBand
): PlaceDot {
  const { squareSnap, innerHeight } = layout;
  const { size, step } = groupSlot(layout);
  return ({ line, lineIndex, value }) => {
    const axisScale = axisScaleFor(layout, line, layout.primaryYScale);
    const baselineY = axisScale(0) ?? innerHeight;
    const valueY = axisScale(value) ?? 0;
    const x = band.barPos + lineIndex * step + size / 2;
    if (!(squareSnap && value > 0)) {
      return { x, y: valueY };
    }
    const y = topSquareCenterY({
      baselineY,
      barLengthPx: baselineY - valueY,
      squareSize: size,
      gap: squareSnap.squareGap,
      fit: squareSnap.fit ?? false,
    });
    return { x, y };
  };
}

function dotPlacer(layout: BarPointerLayout, band: HoveredBand): PlaceDot {
  if (layout.isHorizontal) {
    return layout.stacked
      ? stackedHorizontalDots(layout, band)
      : groupedHorizontalDots(layout, band);
  }
  return layout.stacked
    ? stackedVerticalDots(layout, band)
    : groupedVerticalDots(layout, band);
}

/** Calculate positions for each bar. */
function dotPositions(layout: BarPointerLayout, band: HoveredBand) {
  const yPositions: Record<string, number> = {};
  const xPositions: Record<string, number> = {};
  const place = dotPlacer(layout, band);
  layout.lines.forEach((line, lineIndex) => {
    const value = band.datum[line.dataKey];
    if (typeof value !== "number") {
      return;
    }
    const dot = place({ line, lineIndex, value });
    yPositions[line.dataKey] = dot.y;
    if (dot.x !== undefined) {
      xPositions[line.dataKey] = dot.x;
    }
  });
  return { xPositions, yPositions };
}

/** Find which band the mouse is over. */
function hoveredBand(
  point: { x: number; y: number },
  layout: BarPointerLayout
): HoveredBand | null {
  const { data, margin, columnWidth } = layout;
  const pos = layout.isHorizontal ? point.y - margin.top : point.x - margin.left;
  const bandIndex = Math.floor(pos / columnWidth);
  const index = Math.max(0, Math.min(data.length - 1, bandIndex));
  const datum = data[index];
  if (!datum) {
    return null;
  }
  const barPos = layout.categoryScale(layout.categoryAccessor(datum)) ?? 0;
  return { datum, index, barPos };
}

/** The tooltip for a pointer at `point` (svg coordinates), if a band is there. */
export function computeBarTooltip(
  point: { x: number; y: number },
  layout: BarPointerLayout
): TooltipData | null {
  const band = hoveredBand(point, layout);
  if (!band) {
    return null;
  }
  const { xPositions, yPositions } = dotPositions(layout, band);
  // Horizontal: the right-most bar edge — the value end for positive bars, the
  // zero line for negative ones. Vertical: the center of the band.
  const x = layout.isHorizontal
    ? Math.max(...Object.values(xPositions), layout.valueScale(0) ?? 0)
    : band.barPos + layout.bandWidth / 2;

  return {
    point: band.datum,
    index: band.index,
    x,
    yPositions,
    ...(Object.keys(xPositions).length > 0
      ? { xPositions }
      : { xPositions: undefined }),
  } as TooltipData;
}
