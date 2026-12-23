/* eslint-disable */
// Vendored from Bklit UI (https://bklit.com/r, MIT, see ./LICENSE). Changes from upstream are listed in ./README.md.
// @ts-nocheck
/** Pure pointer → data resolution for {@link useChartInteraction}. */
import type {
  ScaleLinear as D3ScaleLinear,
  ScaleTime as D3ScaleTime,
} from "d3-scale";
import type {
  BandConfig,
  LineConfig,
  SeriesYOverrides,
  TooltipData,
} from "./chart-context";
import { localPoint } from "./local-point";
import { normalizeYAxisId } from "./y-axis-scales";

type ScaleTime = D3ScaleTime<number, number>;
type ScaleLinear = D3ScaleLinear<number, number>;
type Row = Record<string, unknown>;

export interface XLookup {
  xScale: ScaleTime;
  data: Row[];
  xAccessor: (d: Row) => Date;
  bisectDate: (data: Row[], date: Date, lo: number) => number;
}

export interface TooltipSources extends XLookup {
  yScale: ScaleLinear;
  yScales: Record<string, ScaleLinear>;
  lines: LineConfig[];
  bands: BandConfig[] | undefined;
  seriesY: SeriesYOverrides | undefined;
}

interface YTarget {
  key: string;
  yAxisId: string | number | undefined;
  valueKey?: string;
}

interface YPlacement {
  row: Row;
  yScale: ScaleLinear;
  yScales: Record<string, ScaleLinear>;
  yPositions: Record<string, number>;
}

function placeY(
  { row, yScale, yScales, yPositions }: YPlacement,
  { key, yAxisId, valueKey = key }: YTarget
) {
  const value = row[valueKey];
  if (typeof value === "number") {
    const axisScale = yScales[normalizeYAxisId(yAxisId)] ?? yScale;
    yPositions[key] = axisScale(value) ?? 0;
  }
}

function placeBandEdges(
  placement: YPlacement,
  bands: BandConfig[] | undefined
) {
  for (const band of bands ?? []) {
    if (band.showInTooltip) {
      placeY(placement, { key: band.upperKey, yAxisId: band.yAxisId });
      placeY(placement, { key: band.lowerKey, yAxisId: band.yAxisId });
    }
  }
}

function placeLine(
  placement: YPlacement,
  line: LineConfig,
  drawnY: number | undefined
) {
  placeY(placement, {
    key: line.dataKey,
    yAxisId: line.yAxisId,
    valueKey: line.plotKey ?? line.dataKey,
  });
  if (drawnY !== undefined) {
    placement.yPositions[line.dataKey] = drawnY;
  }
}

/** Pixel y per line dataKey, plus band edge keys (line keys win on collisions). */
function resolveYPositions(
  sources: TooltipSources,
  at: { row: Row; index: number; x: number }
): Record<string, number> {
  const { yScale, yScales, lines, bands, seriesY } = sources;
  const placement = { row: at.row, yScale, yScales, yPositions: {} };
  placeBandEdges(placement, bands);
  // Lines last so they win when a band edge shares a line's key.
  for (const line of lines) {
    if (typeof at.row[line.dataKey] === "number") {
      const drawnY = seriesY?.get(line.dataKey)?.(at.index, at.x);
      placeLine(placement, line, drawnY);
    }
  }
  return placement.yPositions;
}

/** Index of the row nearest to `pixelX`, or `null` without one to the left. */
export function nearestIndexFromX(
  { xScale, data, xAccessor, bisectDate }: XLookup,
  pixelX: number
): number | null {
  const x0 = xScale.invert(pixelX);
  const index = bisectDate(data, x0, 1);
  const d0 = data[index - 1];
  const d1 = data[index];
  if (!d0) {
    return null;
  }
  if (d1) {
    const d0Time = xAccessor(d0).getTime();
    const d1Time = xAccessor(d1).getTime();
    if (x0.getTime() - d0Time > d1Time - x0.getTime()) {
      return index;
    }
  }
  return index - 1;
}

export function resolveTooltipAt(
  sources: TooltipSources,
  pixelX: number
): TooltipData | null {
  const index = nearestIndexFromX(sources, pixelX);
  if (index === null) {
    return null;
  }
  const row = sources.data[index];
  const x = sources.xScale(sources.xAccessor(row)) ?? 0;
  return {
    point: row,
    index,
    x,
    yPositions: resolveYPositions(sources, { row, index, x }),
  };
}

export type ChartPointerEvent =
  | React.MouseEvent<SVGGElement>
  | React.TouchEvent<SVGGElement>;

function touchPoint(
  event: React.TouchEvent<SVGGElement>,
  touchIndex: number
): { x: number; y: number } | null {
  const touch = event.touches[touchIndex];
  if (!touch) {
    return null;
  }
  const svg = event.currentTarget.ownerSVGElement;
  return svg ? localPoint(svg, touch) : null;
}

/** Pointer x inside the plot area, or `null` when it can't be measured. */
export function chartXFromEvent(
  event: ChartPointerEvent,
  marginLeft: number,
  touchIndex = 0
): number | null {
  const point =
    "touches" in event ? touchPoint(event, touchIndex) : localPoint(event);
  return point ? point.x - marginLeft : null;
}
