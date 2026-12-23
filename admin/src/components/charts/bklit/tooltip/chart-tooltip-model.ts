// Vendored from Bklit UI (https://bklit.com/r, MIT, see ../LICENSE). Split out of ./chart-tooltip.tsx.
// Pure derivations of what the tooltip draws for the hovered row.
import { resolveTooltipBoxMotion, type SpringConfig } from "../chart-config-context";
import {
  chartCssVars,
  type LineConfig,
  type Margin,
  type TooltipData,
  type useChart,
} from "../chart-context";
import { formatBandRange, weekdayDateFmt } from "../chart-formatters";
import type { ChartTooltipProps } from "./chart-tooltip";
import type { TooltipBoxProps } from "./tooltip-box";
import type { TooltipRow } from "./tooltip-content";

type ChartData = ReturnType<typeof useChart>;
type Band = NonNullable<ChartData["bands"]>[number];

export interface BandDot {
  key: string;
  color: string;
}

/**
 * Hovered point for nearest-point hover: `activeDataKey`'s point, else the
 * first series with a value in the row. Positions are plot-relative.
 */
export function resolveActivePoint(
  tooltipData: TooltipData | null,
  lines: LineConfig[]
): { line: LineConfig; index: number; x: number; y: number } | null {
  if (!tooltipData) {
    return null;
  }
  const { activeDataKey, xPositions, yPositions } = tooltipData;
  const hasY = (line: LineConfig) => yPositions[line.dataKey] !== undefined;
  const line =
    lines.find((l) => l.dataKey === activeDataKey && hasY(l)) ??
    lines.find(hasY);
  const y = line ? yPositions[line.dataKey] : undefined;
  if (!line || y === undefined) {
    return null;
  }
  return {
    line,
    index: lines.indexOf(line),
    x: xPositions?.[line.dataKey] ?? tooltipData.x,
    y,
  };
}

/** Smallest (topmost) hovered y across series — `indicatorEnd="point"`. */
export function resolveTopmostPointY(
  tooltipData: TooltipData | null,
  lines: LineConfig[]
): number | undefined {
  if (!tooltipData) {
    return undefined;
  }
  let topmost: number | undefined;
  for (const line of lines) {
    const y = tooltipData.yPositions[line.dataKey];
    if (y !== undefined && (topmost === undefined || y < topmost)) {
      topmost = y;
    }
  }
  return topmost;
}

/** Horizontal charts: centre on the first line's y (middle of the bar). */
function firstLineY(tooltipData: TooltipData | null, lines: LineConfig[]) {
  const dataKey = lines[0]?.dataKey;
  return dataKey ? (tooltipData?.yPositions[dataKey] ?? 0) : 0;
}

/** TooltipBox position props for the hovered row / point. */
export function resolveBoxPlacement({
  activePoint,
  tooltipData,
  lines,
  margin,
  isHorizontal,
  xWithMargin,
  topOffset,
}: {
  activePoint: ReturnType<typeof resolveActivePoint>;
  tooltipData: TooltipData | null;
  lines: LineConfig[];
  margin: Margin;
  isHorizontal: boolean;
  xWithMargin: number;
  topOffset: number;
}): Pick<TooltipBoxProps, "x" | "y" | "top" | "flipX" | "replayOnFlip"> {
  if (activePoint) {
    // Beside the hovered point, vertically centred + clamped. The side is
    // picked from the column so a column's points share it, and a flip springs
    // across rather than replaying the entrance.
    return {
      flipX: xWithMargin,
      replayOnFlip: false,
      x: activePoint.x + margin.left,
      y: activePoint.y + margin.top,
    };
  }
  if (isHorizontal) {
    return { x: xWithMargin, y: firstLineY(tooltipData, lines) + margin.top };
  }
  const top = margin.top + topOffset;
  return { top, x: xWithMargin, y: top };
}

/** Dot radius; ring dots are sized to the bar squares they surround. */
export function resolveDotSize({
  dotVariant,
  dotSize,
  dotScale,
  bandWidth,
  seriesCount,
  groupGap,
}: {
  dotVariant: "dot" | "ring";
  dotSize: number;
  dotScale: number;
  bandWidth: number | undefined;
  seriesCount: number;
  groupGap: number | undefined;
}): number {
  if (dotVariant !== "ring" || !bandWidth || seriesCount === 0) {
    return dotSize * dotScale;
  }
  const gap = groupGap ?? (seriesCount > 1 ? 4 : 0);
  const squareSize = (bandWidth - gap * (seriesCount - 1)) / seriesCount;
  return (squareSize / 2) * dotScale;
}

/** Whether, and with which spring, the floating panel is animated. */
export function resolveBoxMotion({
  boxSpringConfig,
  matchCrosshair,
  crosshairSpring,
  damping,
  discreteInteraction,
}: {
  boxSpringConfig: SpringConfig | undefined;
  matchCrosshair: boolean;
  crosshairSpring: SpringConfig;
  damping: number | undefined;
  discreteInteraction: boolean;
}) {
  if (boxSpringConfig) {
    return { animate: !discreteInteraction, springConfig: boxSpringConfig };
  }
  if (matchCrosshair) {
    return { animate: !discreteInteraction, springConfig: crosshairSpring };
  }
  return resolveTooltipBoxMotion(damping);
}

/**
 * Series with no value at this point (a `null` gap, or a series a
 * nearest-point scatter row doesn't hold) get no row.
 */
function lineRows(
  point: Record<string, unknown>,
  lines: LineConfig[]
): TooltipRow[] {
  return lines
    .filter((line) => Number.isFinite(point[line.dataKey]))
    .map((line) => ({
      color: line.stroke,
      label: line.dataKey,
      value: (point[line.dataKey] as number) ?? 0,
    }));
}

function bandRows(
  point: Record<string, unknown>,
  bands: Band[]
): TooltipRow[] {
  const rows: TooltipRow[] = [];
  for (const band of bands) {
    const value = formatBandRange(point, band.upperKey, band.lowerKey);
    if (value != null) {
      rows.push({ color: band.color, label: band.label, value });
    }
  }
  return rows;
}

/** Custom rows, else one per registered line, then `<Band>` ranges. */
export function buildTooltipRows({
  tooltipData,
  lines,
  bands,
  rowsRenderer,
}: {
  tooltipData: TooltipData | null;
  lines: LineConfig[];
  bands: Band[];
  rowsRenderer: ChartTooltipProps["rows"];
}): TooltipRow[] {
  if (!tooltipData) {
    return [];
  }
  if (rowsRenderer) {
    return rowsRenderer(tooltipData.point);
  }
  const { point } = tooltipData;
  return [...lineRows(point, lines), ...bandRows(point, bands)];
}

/** One dot per band edge (deduped; edges shared with a `<Line>` use its dot). */
export function collectBandDots(
  lines: LineConfig[],
  bands: Band[]
): BandDot[] {
  const seen = new Set<string>(lines.map((line) => line.dataKey));
  const edges = bands.flatMap((band) =>
    [band.upperKey, band.lowerKey].map((key) => ({ key, color: band.color }))
  );
  const dots: BandDot[] = [];
  for (const edge of edges) {
    if (!seen.has(edge.key)) {
      seen.add(edge.key);
      dots.push(edge);
    }
  }
  return dots;
}

/** Fill of a line's hover dot: its custom row's color, `dotColor`, or stroke. */
export function resolveLineDotColor({
  line,
  rowColor,
  dotColor,
  tooltipData,
}: {
  line: LineConfig;
  rowColor: string | undefined;
  dotColor: ChartTooltipProps["dotColor"];
  tooltipData: TooltipData | null;
}): string {
  if (rowColor) {
    return rowColor;
  }
  if (typeof dotColor === "function" && tooltipData) {
    return dotColor(tooltipData.point, line);
  }
  if (typeof dotColor === "string") {
    return dotColor;
  }
  return line.stroke;
}

/** Indicator color (static or from hovered point). */
export function resolveIndicatorColor(
  indicatorColor: ChartTooltipProps["indicatorColor"],
  tooltipData: TooltipData | null
): string {
  if (indicatorColor == null) {
    return chartCssVars.crosshair;
  }
  if (typeof indicatorColor !== "function") {
    return indicatorColor;
  }
  return tooltipData
    ? indicatorColor(tooltipData.point)
    : chartCssVars.crosshair;
}

/** Title from the category (bar charts) or the date (line / area charts). */
export function resolveTitle({
  tooltipData,
  barXAccessor,
  xAccessor,
}: {
  tooltipData: TooltipData | null;
  barXAccessor: ChartData["barXAccessor"];
  xAccessor: ChartData["xAccessor"];
}) {
  if (!tooltipData) {
    return undefined;
  }
  if (barXAccessor) {
    return barXAccessor(tooltipData.point);
  }
  return weekdayDateFmt.format(xAccessor(tooltipData.point));
}
