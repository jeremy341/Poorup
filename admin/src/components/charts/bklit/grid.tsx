/* eslint-disable */
// Vendored from Bklit UI (https://bklit.com/r, MIT, see ./LICENSE). Changes from upstream are listed in ./README.md.
// @ts-nocheck
import { useId } from "react";
import { chartCssVars, useChartStable, useYScale } from "./chart-context";
import { GridFadeMask, GridShimmerGradient } from "./grid-fades";
import {
  GridColumnLines,
  GridHighlightLines,
  type GridLineStyle,
  GridRowLines,
} from "./grid-layers";
import { useGridShimmer } from "./use-grid-shimmer";
import {
  isLoadingChromePhase,
  isLoadingGridChromePhase,
} from "./y-domain-utils";

const DEFAULT_SHIMMER_LENGTH_PX = 140;
const DEFAULT_SHIMMER_SPEED = 1;
const DEFAULT_SHIMMER_STROKE =
  "color-mix(in oklch, var(--foreground) 68%, transparent)";

export interface GridProps {
  /** Show horizontal grid lines. Default: true */
  horizontal?: boolean;
  /** Show vertical grid lines. Default: false */
  vertical?: boolean;
  /** Number of horizontal grid lines. Default: 5 */
  numTicksRows?: number;
  /** Number of vertical grid lines. Default: 10 */
  numTicksColumns?: number;
  /** Explicit tick values for horizontal grid lines. Overrides numTicksRows. */
  rowTickValues?: number[];
  /** Grid line stroke color. Default: var(--chart-grid) */
  stroke?: string;
  /** Grid stroke while loading chrome is active. Falls back to `stroke`. */
  loadingStroke?: string;
  /** Grid line stroke opacity. Default: 1 */
  strokeOpacity?: number;
  /** Grid line stroke width. Default: 1 */
  strokeWidth?: number;
  /** Grid line dash array. Default: "4,4" for dashed lines */
  strokeDasharray?: string;
  /**
   * Values drawn as emphasized lines (e.g. `[0]` for a zero baseline). On a
   * horizontal `BarChart` these are vertical lines along the value axis.
   */
  highlightRowValues?: number[];
  /** Stroke for highlighted rows. Default: var(--chart-foreground-muted) */
  highlightRowStroke?: string;
  /** Stroke opacity for highlighted rows. Default: 1 */
  highlightRowStrokeOpacity?: number;
  /** Stroke width for highlighted rows. Default: 1 */
  highlightRowStrokeWidth?: number;
  /** Dash array for highlighted rows. Default: solid line */
  highlightRowStrokeDasharray?: string;
  /** Enable horizontal fade effect on grid rows (fades at left/right). Default: true */
  fadeHorizontal?: boolean;
  /** Enable vertical fade effect on grid columns (fades at top/bottom). Default: false */
  fadeVertical?: boolean;
  /** Omit the first and last horizontal grid lines. Default: false */
  hideHorizontalEdgeLines?: boolean;
  /** Omit the first and last vertical grid lines. Default: false */
  hideVerticalEdgeLines?: boolean;
  /** Y-scale for horizontal grid lines. Default: primary (`"left"`) axis. */
  yAxisId?: string | number;
  /** Animate a shimmer band across horizontal grid lines. Default: false */
  shimmer?: boolean;
  /** Shimmer band stroke (color and opacity via color-mix or oklch alpha). */
  shimmerStroke?: string;
  /** Shimmer band width in pixels. Default: 140 */
  shimmerLength?: number;
  /** Shimmer speed multiplier (higher = faster). Default: 1 */
  shimmerSpeed?: number;
  /** Match loop timing to the loading line pulse (cycle + inter-loop pause). */
  shimmerSync?: boolean;
}

/** Line paint shared by rows and columns, with the grid's defaults. */
function resolveLineStyle({
  stroke = chartCssVars.grid,
  strokeDasharray = "4,4",
  strokeOpacity = 1,
  strokeWidth = 1,
}: GridProps): GridLineStyle {
  return { stroke, strokeDasharray, strokeOpacity, strokeWidth };
}

/** Shimmer state and paint while the chart is loading. */
function useShimmerBand({
  shimmer = false,
  shimmerStroke = DEFAULT_SHIMMER_STROKE,
  shimmerLength = DEFAULT_SHIMMER_LENGTH_PX,
  shimmerSpeed = DEFAULT_SHIMMER_SPEED,
  shimmerSync = false,
}: GridProps) {
  const { innerWidth, chartPhase } = useChartStable();
  const { shimmerEnabled, shimmerTransform } = useGridShimmer({
    innerWidth,
    shimmer,
    shimmerLength,
    shimmerSpeed,
    shimmerSync,
    active: shimmer && isLoadingChromePhase(chartPhase),
  });
  return {
    enabled: shimmerEnabled,
    transform: shimmerTransform,
    color: shimmerStroke,
    length: shimmerLength,
  };
}

/**
 * The scales the grid reads. Horizontal bar charts have their value axis along
 * x, so their columns use the value scale; other charts use the x scale.
 */
function useGridScales(yAxisId: GridProps["yAxisId"]) {
  const { xScale, orientation, barScale } = useChartStable();
  const yScale = useYScale(yAxisId);
  const isHorizontalBarChart = orientation === "horizontal" && barScale != null;
  return {
    yScale,
    isHorizontalBarChart,
    columnScale: isHorizontalBarChart ? yScale : xScale,
  };
}

interface GridLayerProps extends GridProps {
  /** `useId` of the grid, so its defs stay unique on the page. */
  uniqueId: string;
}

const rowsMaskId = (uniqueId: string) => `grid-rows-fade-${uniqueId}`;
const columnsMaskId = (uniqueId: string) => `grid-cols-fade-${uniqueId}`;
const shimmerId = (uniqueId: string) => `grid-shimmer-${uniqueId}`;

/** Fade masks and the shimmer gradient the line layers refer to. */
function GridDefs({
  uniqueId,
  shimmer,
  horizontal = true,
  vertical = false,
  fadeHorizontal = true,
  fadeVertical = false,
}: GridLayerProps & { shimmer: ReturnType<typeof useShimmerBand> }) {
  const { innerWidth, innerHeight } = useChartStable();
  return (
    <>
      {horizontal && fadeHorizontal && (
        <GridFadeMask
          axis="x"
          height={innerHeight}
          maskId={rowsMaskId(uniqueId)}
          width={innerWidth}
        />
      )}
      {horizontal && shimmer.enabled ? (
        <GridShimmerGradient
          color={shimmer.color}
          id={shimmerId(uniqueId)}
          length={shimmer.length}
          transform={shimmer.transform}
        />
      ) : null}
      {vertical && fadeVertical && (
        <GridFadeMask
          axis="y"
          height={innerHeight}
          maskId={columnsMaskId(uniqueId)}
          width={innerWidth}
        />
      )}
    </>
  );
}

function GridRowsLayer(props: GridLayerProps & { shimmerEnabled: boolean }) {
  const {
    uniqueId,
    shimmerEnabled,
    horizontal = true,
    fadeHorizontal = true,
    hideHorizontalEdgeLines = false,
    numTicksRows = 5,
    rowTickValues,
    loadingStroke,
    yAxisId,
  } = props;
  const { innerWidth, chartPhase } = useChartStable();
  const { yScale } = useGridScales(yAxisId);
  if (!horizontal) {
    return null;
  }
  const lineStyle = resolveLineStyle(props);
  if (isLoadingGridChromePhase(chartPhase) && loadingStroke != null) {
    lineStyle.stroke = loadingStroke;
  }

  return (
    <GridRowLines
      hideHorizontalEdgeLines={hideHorizontalEdgeLines}
      lineStyle={lineStyle}
      mask={fadeHorizontal ? `url(#${rowsMaskId(uniqueId)})` : undefined}
      numTicksRows={numTicksRows}
      rowTickValues={rowTickValues}
      scale={yScale}
      shimmerStroke={
        shimmerEnabled ? `url(#${shimmerId(uniqueId)})` : undefined
      }
      width={innerWidth}
    />
  );
}

/**
 * Value highlights. Horizontal bar charts put the value axis along x, so the
 * highlight is a vertical line — drawn even with `horizontal={false}`, the
 * usual grid setup for those charts.
 */
function GridHighlightLayer(props: GridProps) {
  const { horizontal = true, highlightRowValues, yAxisId } = props;
  const { innerWidth, innerHeight } = useChartStable();
  const { yScale, isHorizontalBarChart } = useGridScales(yAxisId);
  const drawn = horizontal || isHorizontalBarChart;
  if (!(drawn && highlightRowValues && highlightRowValues.length > 0)) {
    return null;
  }

  return (
    <GridHighlightLines
      {...props}
      alongX={isHorizontalBarChart}
      height={innerHeight}
      scale={yScale}
      values={highlightRowValues}
      width={innerWidth}
    />
  );
}

function GridColumnsLayer(props: GridLayerProps) {
  const {
    uniqueId,
    vertical = false,
    fadeVertical = false,
    hideVerticalEdgeLines = false,
    numTicksColumns = 10,
    yAxisId,
  } = props;
  const { innerHeight } = useChartStable();
  const { columnScale } = useGridScales(yAxisId);
  if (!(vertical && columnScale && typeof columnScale === "function")) {
    return null;
  }

  return (
    <GridColumnLines
      height={innerHeight}
      hideVerticalEdgeLines={hideVerticalEdgeLines}
      lineStyle={resolveLineStyle(props)}
      mask={fadeVertical ? `url(#${columnsMaskId(uniqueId)})` : undefined}
      numTicksColumns={numTicksColumns}
      scale={columnScale}
    />
  );
}

export function Grid(props: GridProps) {
  const uniqueId = useId();
  const shimmer = useShimmerBand(props);

  return (
    <g className="chart-grid">
      <GridDefs {...props} shimmer={shimmer} uniqueId={uniqueId} />
      <GridRowsLayer
        {...props}
        shimmerEnabled={shimmer.enabled}
        uniqueId={uniqueId}
      />
      <GridHighlightLayer {...props} />
      <GridColumnsLayer {...props} uniqueId={uniqueId} />
    </g>
  );
}

Grid.displayName = "Grid";

export default Grid;
