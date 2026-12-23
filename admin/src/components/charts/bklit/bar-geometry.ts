// Hover-independent bar geometry: one box, label and grow origin per data row. Split out of `bar.tsx`.
import type { ScaleBand, ScaleLinear } from "d3-scale";
import { barDepthPerspectiveRise } from "./bar-perspective";
import type { BarBox, BarGeometry } from "./bar-shapes";
import {
  type BarValueLabelOrientation,
  type BarValueLabelPosition,
  getBarValueLabelLayout,
} from "./bar-value-label-layout";
import { stackSegmentPosition } from "./y-domain-utils";

type Datum = Record<string, unknown>;
type StackOffsets = Map<number, Map<string, number>>;

/** Everything about one series that the geometry of its bars depends on. */
export interface BarSeriesSpec {
  data: Datum[];
  dataKey: string;
  baseKey?: string | undefined;
  colorKey?: string | undefined;
  barScale: ScaleBand<string>;
  bandWidth: number;
  barXAccessor: (d: Datum) => string;
  /** The settled value scale of this series. */
  scale: ScaleLinear<number, number>;
  innerWidth: number;
  innerHeight: number;
  isHorizontal: boolean;
  stacked?: boolean | undefined;
  stackOffsets?: StackOffsets | undefined;
  stackGap: number;
  groupGap: number;
  lineKeys: string[];
  seriesIndex: number;
  seriesCount: number;
  barWidth: number;
  cornerRadius: number;
  minBarHeight: number;
  perspective: boolean;
  showValue: boolean;
  valueLabelFormatter: (value: number) => string;
  valueLabelOrientation: BarValueLabelOrientation;
  valueLabelPosition: BarValueLabelPosition;
}

/** Values shared by every row of a series. */
interface SeriesFrame extends BarSeriesSpec {
  zeroX: number;
  zeroY: number;
  rx: number;
  isLastSeries: boolean;
  isRange: boolean;
}

/** One data row with a finite value, placed in its band. */
interface BarRow {
  datum: Datum;
  index: number;
  value: number;
  bandPos: number;
  /** Value-axis position of the range base; `undefined` for bars from zero. */
  basePos: number | undefined;
}

function seriesFrame(spec: BarSeriesSpec): SeriesFrame {
  const { isHorizontal, scale, stacked } = spec;
  const isLastSeries = spec.seriesIndex === spec.seriesCount - 1;
  // Apply rounded corners:
  // - For non-stacked: always apply
  // - For stacked with gap: apply to all bars
  // - For stacked without gap: only apply to the last series
  const applyRounding = !stacked || spec.stackGap > 0 || isLastSeries;
  return {
    ...spec,
    zeroX: isHorizontal ? (scale(0) ?? 0) : 0,
    zeroY: isHorizontal ? 0 : (scale(0) ?? spec.innerHeight),
    rx: applyRounding ? spec.cornerRadius : 0,
    isLastSeries,
    isRange: Boolean(spec.baseKey) && !stacked,
  };
}

/** Range bars start at their own base; everything else at zero. */
function rangeBasePosition(frame: SeriesFrame, datum: Datum) {
  const { isRange, baseKey } = frame;
  const base = isRange && baseKey ? datum[baseKey] : undefined;
  return typeof base === "number" && Number.isFinite(base)
    ? (frame.scale(base) ?? undefined)
    : undefined;
}

/** Position across the category axis: stacked bars share the band. */
function bandOffset(frame: SeriesFrame, row: BarRow) {
  if (frame.stacked) {
    return row.bandPos;
  }
  const effectiveGroupGap = frame.seriesCount > 1 ? frame.groupGap : 0;
  return row.bandPos + frame.seriesIndex * (frame.barWidth + effectiveGroupGap);
}

/** Gap bookkeeping for one stacked segment. */
function stackSegment(frame: SeriesFrame, row: BarRow) {
  const { index, isLast } = stackSegmentPosition(
    row.datum,
    frame.lineKeys,
    frame.dataKey
  );
  const trim = !isLast && frame.stackGap > 0 ? frame.stackGap : 0;
  return { gapShift: index * frame.stackGap, trim };
}

function stackOffset(frame: SeriesFrame, offsets: StackOffsets, row: BarRow) {
  return offsets.get(row.index)?.get(frame.dataKey) ?? 0;
}

function stackedHorizontalSpan(
  frame: SeriesFrame,
  offsets: StackOffsets,
  row: BarRow
) {
  const { scale, zeroX } = frame;
  const offset = stackOffset(frame, offsets, row);
  const startX = scale(offset) ?? zeroX;
  const endX = scale(offset + row.value) ?? zeroX;
  const { gapShift, trim } = stackSegment(frame, row);
  const width = Math.max(0, Math.abs(endX - startX) - trim);
  // Positive segments shift right by one gap per preceding positive
  // segment and lose `stackGap` at the far end (unchanged from the
  // positive-only layout); negative segments mirror that leftward.
  const x = row.value >= 0 ? startX + gapShift : startX - gapShift - width;
  return { x, width };
}

/** Grow from the zero line (or the range base) in either direction
 * (zeroX is 0 for non-negative data). */
function plainHorizontalSpan(frame: SeriesFrame, row: BarRow) {
  const valuePos = frame.scale(row.value) ?? 0;
  const baseX = row.basePos ?? frame.zeroX;
  return { x: Math.min(valuePos, baseX), width: Math.abs(valuePos - baseX) };
}

/** Horizontal bars: category on y-axis, value on x-axis. */
function horizontalBox(frame: SeriesFrame, row: BarRow): BarBox {
  const { stacked, stackOffsets } = frame;
  const span =
    stacked && stackOffsets
      ? stackedHorizontalSpan(frame, stackOffsets, row)
      : plainHorizontalSpan(frame, row);
  return { ...span, y: bandOffset(frame, row), height: frame.barWidth };
}

function stackedVerticalSpan(
  frame: SeriesFrame,
  offsets: StackOffsets,
  row: BarRow
) {
  const { scale, zeroY } = frame;
  const valuePos = scale(row.value) ?? 0;
  const offsetY = scale(stackOffset(frame, offsets, row)) ?? zeroY;
  const { gapShift, trim } = stackSegment(frame, row);
  // Segment length (equal to the offset-to-end span on a linear
  // scale), measured from zero so positive-only stacks keep the
  // exact numbers of the old layout.
  const fullHeight = Math.abs(zeroY - valuePos);
  const height = Math.max(0, fullHeight - trim);
  // Positive segments shift up by one gap per preceding positive
  // segment and lose `stackGap` at the base (unchanged from the
  // positive-only layout); negative segments mirror that downward.
  const y =
    row.value >= 0
      ? offsetY - fullHeight - gapShift
      : offsetY + fullHeight + gapShift - height;
  return { y, height };
}

/** Measure from the zero line (not the plot floor) so negative values grow
 * downward. For non-negative data zeroY === innerHeight. */
function plainVerticalSpan(frame: SeriesFrame, row: BarRow) {
  const valuePos = frame.scale(row.value) ?? 0;
  const baseY = row.basePos ?? frame.zeroY;
  return { y: Math.min(valuePos, baseY), height: Math.abs(baseY - valuePos) };
}

/**
 * Minimum visible height — floor short/zero non-stacked bars so a zero-value
 * data point still reads as a tiny bar instead of vanishing. Grows up from the
 * zero line. Non-negative only, to match bar-depth's floor.
 */
function isFlooredBar(frame: SeriesFrame, row: BarRow, height: number) {
  if (frame.stacked || frame.isRange) {
    return false;
  }
  if (row.value < 0 || frame.minBarHeight <= 0) {
    return false;
  }
  return height < frame.minBarHeight;
}

/** Stacked: only the last (topmost) series; grouped or single: every positive bar. */
function takesPerspectiveTrim(frame: SeriesFrame, row: BarRow) {
  if (!frame.perspective || frame.isRange) {
    return false;
  }
  if (row.value <= 0) {
    return false;
  }
  return !frame.stacked || frame.isLastSeries;
}

/**
 * Perspective trim — shrink the topmost positive bar's front-face top down by
 * its perspective rise so it meets `<BarDepthBack>`'s lid back edge. Clamped to
 * `height - 1` so very short bars keep a positive height (matches bar-depth's
 * clamp).
 */
function trimForPerspective(
  frame: SeriesFrame,
  row: BarRow,
  span: { y: number; height: number }
) {
  const rise = barDepthPerspectiveRise({
    barScale: frame.barScale,
    bandWidth: frame.bandWidth,
    barXAccessor: frame.barXAccessor,
    innerWidth: frame.innerWidth,
    datum: row.datum,
    topY: span.y,
    baselineY: frame.zeroY,
  });
  const trim = Math.min(rise, Math.max(0, span.height - 1));
  return { y: span.y + trim, height: span.height - trim };
}

/** Floor or trim a vertical span. Floored bars skip the perspective trim
 * (sub-pixel on a 3px bar; keeps the front aligned with bar-depth, which also
 * skips trim for floored bars). */
function adjustVerticalSpan(
  frame: SeriesFrame,
  row: BarRow,
  span: { y: number; height: number }
) {
  if (isFlooredBar(frame, row, span.height)) {
    return {
      y: frame.zeroY - frame.minBarHeight,
      height: frame.minBarHeight,
    };
  }
  return takesPerspectiveTrim(frame, row)
    ? trimForPerspective(frame, row, span)
    : span;
}

/** Vertical bars: category on x-axis, value on y-axis. */
function verticalBox(frame: SeriesFrame, row: BarRow): BarBox {
  const { stacked, stackOffsets } = frame;
  const span =
    stacked && stackOffsets
      ? stackedVerticalSpan(frame, stackOffsets, row)
      : plainVerticalSpan(frame, row);
  return {
    ...adjustVerticalSpan(frame, row, span),
    x: bandOffset(frame, row),
    width: frame.barWidth,
  };
}

function valueLabel(frame: SeriesFrame, value: number, box: BarBox) {
  if (!frame.showValue) {
    return {
      valueLabel: undefined,
      labelX: 0,
      labelY: 0,
      labelTransform: undefined,
    };
  }
  const text = frame.valueLabelFormatter(value);
  const layout = getBarValueLabelLayout({
    ...box,
    labelWidth: text.length * 7.2,
    isHorizontal: frame.isHorizontal,
    orientation: frame.valueLabelOrientation,
    position: frame.valueLabelPosition,
  });
  return {
    valueLabel: layout.fits ? text : undefined,
    labelX: layout.x,
    labelY: layout.y,
    labelTransform: layout.rotated
      ? `rotate(-90 ${layout.x} ${layout.y})`
      : undefined,
  };
}

/** Where the enter animation of a bar starts on the value axis. */
function growOrigin(frame: SeriesFrame, row: BarRow, box: BarBox) {
  if (frame.isHorizontal) {
    if (!frame.stacked) {
      return row.basePos ?? frame.zeroX;
    }
    // Grow from the segment's inner edge (towards zero).
    return row.value < 0 ? box.x + box.width : box.x;
  }
  if (frame.stacked && row.value < 0) {
    return box.y;
  }
  return row.basePos ?? frame.zeroY;
}

function rowFill(frame: SeriesFrame, datum: Datum) {
  const fill = frame.colorKey ? datum[frame.colorKey] : undefined;
  return typeof fill === "string" && fill ? fill : undefined;
}

/** The geometry of one data row; none without a finite value. */
function barGeometry(
  frame: SeriesFrame,
  datum: Datum,
  index: number
): BarGeometry[] {
  const value = datum[frame.dataKey];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return [];
  }
  const categoryValue = frame.barXAccessor(datum);
  const row: BarRow = {
    datum,
    index,
    value,
    bandPos: frame.barScale(categoryValue) ?? 0,
    basePos: rangeBasePosition(frame, datum),
  };
  const box = frame.isHorizontal
    ? horizontalBox(frame, row)
    : verticalBox(frame, row);

  return [
    {
      // Use categoryValue as key since it's the unique identifier from data
      key: `bar-${categoryValue}`,
      index,
      ...box,
      rx: frame.rx,
      growOrigin: growOrigin(frame, row, box),
      fill: rowFill(frame, datum),
      ...valueLabel(frame, value, box),
    },
  ];
}

export function computeBarGeometries(spec: BarSeriesSpec): BarGeometry[] {
  const frame = seriesFrame(spec);
  return spec.data.flatMap((datum, index) => barGeometry(frame, datum, index));
}
