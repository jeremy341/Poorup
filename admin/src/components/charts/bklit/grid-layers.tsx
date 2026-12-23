// Vendored from Bklit UI (https://bklit.com/r, MIT, see ./LICENSE). Changes from upstream are listed in ./README.md.
import { chartCssVars } from "./chart-context";
import { GridColumns, GridRows, type GridScale } from "./grid-lines";

/** The line layers `<Grid>` stacks: rows, highlighted values and columns. */

export interface GridLineStyle {
  stroke: string;
  strokeDasharray: string;
  strokeOpacity: number;
  strokeWidth: number;
}

function hideEdgeTicks<T>(ticks: T[], hideEdgeLines: boolean): T[] {
  if (!hideEdgeLines || ticks.length <= 2) {
    return ticks;
  }
  return ticks.slice(1, -1);
}

function resolveRowTickValues(options: {
  hideHorizontalEdgeLines: boolean;
  numTicksRows: number;
  rowTickValues?: number[];
  yScale: { ticks?: (count: number) => number[] };
}): number[] | undefined {
  const { hideHorizontalEdgeLines, numTicksRows, rowTickValues, yScale } =
    options;
  const ticks =
    rowTickValues ?? (yScale.ticks ? yScale.ticks(numTicksRows) : []);
  const filtered = hideEdgeTicks(ticks, hideHorizontalEdgeLines);
  if (filtered === ticks && !rowTickValues && !hideHorizontalEdgeLines) {
    return undefined;
  }
  return filtered.length > 0 ? filtered : undefined;
}

function resolveColumnTickValues<Value>(
  scale: GridScale<Value>,
  numTicks: number
): Value[] | undefined {
  const ticks = scale.ticks?.(numTicks) ?? [];
  const filtered = hideEdgeTicks(ticks, true);
  return filtered.length > 0 ? filtered : undefined;
}

/** Horizontal grid lines, plus a second copy stroked with the shimmer. */
export function GridRowLines({
  scale,
  width,
  mask,
  lineStyle,
  shimmerStroke,
  numTicksRows,
  rowTickValues,
  hideHorizontalEdgeLines,
}: {
  scale: GridScale<number>;
  width: number;
  mask?: string;
  lineStyle: GridLineStyle;
  /** Paint of the shimmer copy; no copy when omitted. */
  shimmerStroke?: string;
  numTicksRows: number;
  rowTickValues?: number[];
  hideHorizontalEdgeLines: boolean;
}) {
  const tickValues = resolveRowTickValues({
    hideHorizontalEdgeLines,
    numTicksRows,
    rowTickValues,
    yScale: scale,
  });
  const shared = {
    numTicks: tickValues ? undefined : numTicksRows,
    scale,
    strokeDasharray: lineStyle.strokeDasharray,
    strokeWidth: lineStyle.strokeWidth,
    tickValues,
    width,
  };
  return (
    <g mask={mask}>
      <GridRows
        {...shared}
        stroke={lineStyle.stroke}
        strokeOpacity={lineStyle.strokeOpacity}
      />
      {shimmerStroke ? (
        <GridRows {...shared} stroke={shimmerStroke} strokeOpacity={1} />
      ) : null}
    </g>
  );
}

export interface GridHighlightStyle {
  highlightRowStroke?: string;
  highlightRowStrokeOpacity?: number;
  highlightRowStrokeWidth?: number;
  highlightRowStrokeDasharray?: string;
}

/** Emphasized lines at given values: across the rows, or along x when `alongX`. */
export function GridHighlightLines({
  values,
  scale,
  alongX,
  width,
  height,
  highlightRowStroke = chartCssVars.foregroundMuted,
  highlightRowStrokeOpacity = 1,
  highlightRowStrokeWidth = 1,
  highlightRowStrokeDasharray = "0",
}: GridHighlightStyle & {
  values: number[];
  scale: (value: number) => number | undefined;
  alongX: boolean;
  width: number;
  height: number;
}) {
  return (
    <g className="chart-grid-highlight-rows">
      {values.map((value) => {
        const position = scale(value);
        if (position == null || !Number.isFinite(position)) {
          return null;
        }

        return (
          <line
            key={value}
            stroke={highlightRowStroke}
            strokeDasharray={highlightRowStrokeDasharray}
            strokeOpacity={highlightRowStrokeOpacity}
            strokeWidth={highlightRowStrokeWidth}
            x1={alongX ? position : 0}
            x2={alongX ? position : width}
            y1={alongX ? 0 : position}
            y2={alongX ? height : position}
          />
        );
      })}
    </g>
  );
}

/** Vertical grid lines. */
export function GridColumnLines<Value>({
  scale,
  height,
  mask,
  lineStyle,
  numTicksColumns,
  hideVerticalEdgeLines,
}: {
  scale: GridScale<Value>;
  height: number;
  mask?: string;
  lineStyle: GridLineStyle;
  numTicksColumns: number;
  hideVerticalEdgeLines: boolean;
}) {
  const tickValues = hideVerticalEdgeLines
    ? resolveColumnTickValues(scale, numTicksColumns)
    : undefined;
  return (
    <g mask={mask}>
      <GridColumns
        height={height}
        numTicks={tickValues ? undefined : numTicksColumns}
        scale={scale}
        stroke={lineStyle.stroke}
        strokeDasharray={lineStyle.strokeDasharray}
        strokeOpacity={lineStyle.strokeOpacity}
        strokeWidth={lineStyle.strokeWidth}
        tickValues={tickValues}
      />
    </g>
  );
}
