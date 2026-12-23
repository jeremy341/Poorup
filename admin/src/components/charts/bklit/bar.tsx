/* eslint-disable */
// Vendored from Bklit UI (https://bklit.com/r, MIT, see ./LICENSE). Changes from upstream are listed in ./README.md.
// @ts-nocheck
import type { ScaleBand as D3ScaleBand } from "d3-scale";
import { useReducedMotion } from "motion/react";
import { memo, useId, useMemo } from "react";
import { AnimatedBar, type AnimatedBarProps } from "./bar-animated";
import { useBarDither } from "./bar-dither";
import { type BarSeriesSpec, computeBarGeometries } from "./bar-geometry";
import { type BarGeometry, collapsedBarBox } from "./bar-shapes";
import { StaticBar } from "./bar-static";
import type {
  BarValueLabelOrientation,
  BarValueLabelPosition,
} from "./bar-value-label-layout";
import {
  chartCssVars,
  useChartHover,
  useChartStable,
  useSettledYScale,
} from "./chart-context";
import { valueLabelFmt } from "./chart-formatters";
import { useChartLegendHover } from "./chart-legend-hover";
import type { DitherOptions } from "./dither/dither-core";
import { dataMorphTransition } from "./motion-utils";
import { useDrawnKeys } from "./use-drawn-keys";

type ScaleBand<Domain extends { toString(): string }> = D3ScaleBand<Domain>;

export type BarLineCap = "round" | "butt" | number;
export type BarAnimationType = "grow" | "fade";

export interface BarProps {
  /** Key in data to use for y values */
  dataKey: string;
  /** Y-scale group id for vertical bars (Recharts `yAxisId`). Default: `"left"`. */
  yAxisId?: string | number;
  /** Key in data for where each bar starts, making it a floating range bar
   * from `baseKey` to `dataKey` instead of from zero (Recharts `[low, high]`
   * bars, waterfalls). Rows without a numeric base start at zero. Ignored on
   * stacked charts. */
  baseKey?: string;
  /** Fill color for the bar. Can be a color, gradient url, or pattern url. Default: var(--chart-line-primary) */
  fill?: string;
  /** Key in data holding a per-bar fill (Recharts `<Cell fill>`). Rows without
   * a string there use `fill`. */
  colorKey?: string;
  /** Color for tooltip dot. Use when fill is a gradient/pattern. Default: uses fill value */
  stroke?: string;
  /** Pattern drawn over the fill, e.g. `url(#bar-pattern)` from a
   * `PatternLines`. Keeps the fill solid underneath, like `Candlestick`'s
   * `bodyPatternPositive`, so a pattern never looks see-through. */
  pattern?: string;
  /** Width in px of a stroke drawn just inside each bar's edge. Default: 0 */
  insideStrokeWidth?: number;
  /** Color of the inside stroke. Default: the row's `colorKey` fill, then
   * `stroke`, then `fill` */
  insideStroke?: string;
  /** Line cap style for bar ends: "round", "butt", or a number for custom radius. Default: "round" */
  lineCap?: BarLineCap;
  /** Whether to animate the bars. Default: true */
  animate?: boolean;
  /** Animation type: "grow" (height) or "fade" (opacity + blur). Default: "grow" */
  animationType?: BarAnimationType;
  /** Opacity when not hovered (when another bar is hovered). Default: 0.3 */
  fadedOpacity?: number;
  /** Stagger delay between bars in seconds. Auto-calculated if not provided. */
  staggerDelay?: number;
  /** Gap between stacked bars in pixels. Default: 0 */
  stackGap?: number;
  /** Gap between grouped bars in pixels. Default: 4 */
  groupGap?: number;
  /** Shrink each positive bar's top by its perspective rise so the front face
   * lines up with `<BarDepthBack>`'s lid (instead of the lid sitting above the
   * front face). Pass `true` whenever the chart also renders the bar-depth 3D
   * surfaces. Default: false */
  perspective?: boolean;
  /** Minimum rendered bar height in px (non-stacked, vertical). Floors short or
   * zero-value bars so they stay visible. Pair with the same value on
   * `<BarDepthProvider minBarHeight>` when using the 3D surfaces. Default: 0 */
  minBarHeight?: number;
  /** Show the formatted value inside each bar when it fits. Default: false. */
  showValue?: boolean;
  /** Format values displayed inside bars. Defaults to English integers. */
  valueLabelFormatter?: (value: number) => string;
  /** Text color for values displayed inside bars. Default: white. */
  valueLabelColor?: string;
  /** Label text direction. `auto` uses horizontal text, then rotates if needed. */
  valueLabelOrientation?: BarValueLabelOrientation;
  /** Position of the label inside the bar. On horizontal bars `"top"` is the
   * value end (right) and `"bottom"` the base (left). Default: center. */
  valueLabelPosition?: BarValueLabelPosition;
  /** Optional class for value labels. */
  valueLabelClassName?: string;
  /**
   * Dither the bar: solid at the value end, breaking into pixels toward the
   * base, over a faint tint of `fill`. `true` uses the defaults; pass options
   * to tune it. Replaces `pattern`. Works grouped, stacked, and horizontal.
   */
  dither?: boolean | BarDitherOptions;
}

export interface BarDitherOptions extends DitherOptions {
  /** Density at the value end (0–1). Default: 1 */
  from?: number;
  /** Density at the base (0–1). Default: 0 */
  to?: number;
}

interface BarInnerProps extends BarProps {
  barScale: ScaleBand<string>;
  bandWidth: number;
  barXAccessor: (d: Record<string, unknown>) => string;
}

const BAR_DEFAULTS = {
  fill: chartCssVars.linePrimary,
  insideStrokeWidth: 0,
  lineCap: "round",
  animate: true,
  animationType: "grow",
  fadedOpacity: 0.3,
  stackGap: 0,
  groupGap: 4,
  perspective: false,
  minBarHeight: 0,
  showValue: false,
  valueLabelFormatter: valueLabelFmt,
  valueLabelColor: "white",
  valueLabelOrientation: "auto",
  valueLabelPosition: "center",
};

/** `BarInner` props with every default applied. Like a destructuring default,
 * an explicit `undefined` takes the default too. */
function withBarDefaults(props: BarInnerProps) {
  const given = Object.fromEntries(
    Object.entries(props).filter(([, value]) => value !== undefined)
  );
  return { ...BAR_DEFAULTS, ...given };
}

type BarSettings = ReturnType<typeof withBarDefaults>;

/** Which series of the chart this bar is, and whether the legend dims it. */
function useBarSeries(dataKey: string, lines) {
  const { hoveredIndex: legendHoveredIndex } = useChartLegendHover();

  const seriesIndex = useMemo(() => {
    const idx = lines.findIndex((l) => l.dataKey === dataKey);
    return idx >= 0 ? idx : 0;
  }, [lines, dataKey]);

  const isLegendDimmed =
    legendHoveredIndex !== null && legendHoveredIndex !== seriesIndex;

  return { seriesIndex, seriesConfig: lines[seriesIndex], isLegendDimmed };
}

/** Width of one bar: the whole band when stacked, else its share of the group. */
function useBarWidth({ bandWidth, seriesCount, stacked, groupGap }) {
  return useMemo(() => {
    if (!bandWidth || seriesCount === 0) {
      return 0;
    }
    if (stacked) {
      // Stacked bars use full band width
      return bandWidth;
    }
    // Leave a gap between grouped bars (controlled by groupGap prop)
    const effectiveGroupGap = seriesCount > 1 ? groupGap : 0;
    return (bandWidth - effectiveGroupGap * (seriesCount - 1)) / seriesCount;
  }, [bandWidth, seriesCount, stacked, groupGap]);
}

/**
 * Corner radius based on lineCap. Perspective bars force a flat top (radius 0)
 * so the 3D lid from `<BarDepthBack>` meets the bar with no gap — rounded
 * corners would leave a wedge, so `perspective` overrides it.
 */
function useCornerRadius({ lineCap, barWidth, perspective }) {
  return useMemo(() => {
    if (perspective) {
      return 0;
    }
    if (typeof lineCap === "number") {
      return lineCap;
    }
    if (lineCap === "round" && barWidth) {
      return Math.min(barWidth / 2, 8);
    }
    return 0;
  }, [lineCap, barWidth, perspective]);
}

/** Hover-independent geometry: recomputed on data / layout changes only. */
function useBarGeometries(
  spec: Omit<BarSeriesSpec, "scale">,
  valueScale,
  settledChartYScale
) {
  return useMemo(
    () =>
      computeBarGeometries({
        ...spec,
        scale: spec.isHorizontal ? settledChartYScale : valueScale,
      }),
    [
      spec.bandWidth,
      spec.barScale,
      spec.barWidth,
      spec.barXAccessor,
      spec.baseKey,
      settledChartYScale,
      spec.colorKey,
      spec.cornerRadius,
      spec.data,
      spec.dataKey,
      spec.groupGap,
      spec.innerHeight,
      spec.innerWidth,
      spec.isHorizontal,
      spec.lineKeys,
      spec.minBarHeight,
      spec.perspective,
      spec.seriesCount,
      spec.seriesIndex,
      spec.showValue,
      spec.stackGap,
      spec.stackOffsets,
      spec.stacked,
      spec.valueLabelFormatter,
      spec.valueLabelOrientation,
      spec.valueLabelPosition,
      valueScale,
    ]
  );
}

/** Layout of this series inside the chart, down to one geometry per bar. */
function useBarLayout(settings: BarSettings) {
  const { dataKey, yAxisId, groupGap, bandWidth } = settings;
  const {
    data,
    innerHeight,
    innerWidth,
    lines,
    orientation,
    stacked,
    stackOffsets,
  } = useChartStable();
  const isHorizontal = orientation === "horizontal";
  const { seriesIndex, seriesConfig, isLegendDimmed } = useBarSeries(
    dataKey,
    lines
  );
  // Bars are laid out on the settled (target) value scale and morph there
  // with Motion while the grid / axis tween the live scale, so a data change
  // does not re-target every bar on every tween frame.
  const valueScale = useSettledYScale(yAxisId ?? seriesConfig?.yAxisId);
  const settledChartYScale = useSettledYScale();
  const lineKeys = useMemo(() => lines.map((l) => l.dataKey), [lines]);
  const seriesCount = lines.length;
  const barWidth = useBarWidth({ bandWidth, seriesCount, stacked, groupGap });
  const cornerRadius = useCornerRadius({
    lineCap: settings.lineCap,
    barWidth,
    perspective: settings.perspective,
  });
  const geometries = useBarGeometries(
    {
      ...settings,
      data,
      innerHeight,
      innerWidth,
      isHorizontal,
      stacked,
      stackOffsets,
      lineKeys,
      seriesIndex,
      seriesCount,
      barWidth,
      cornerRadius,
    },
    valueScale,
    settledChartYScale
  );
  return { geometries, isHorizontal, isLegendDimmed };
}

/** Transitions for bars that are already on screen. */
function useBarMorph(animate: boolean, geometries: BarGeometry[]) {
  const { yDomainTweenDuration } = useChartStable();
  const reducedMotion = useReducedMotion();
  // Memoized: `StaticBar` is memoized on its props, so a fresh transition
  // object per render would re-render every bar on hover.
  const morphTransition = useMemo(
    () => dataMorphTransition(yDomainTweenDuration, animate && !reducedMotion),
    [animate, reducedMotion, yDomainTweenDuration]
  );
  // A bar whose category shows up after the reveal grows from its origin
  // instead of popping in.
  const barKeys = useMemo(() => geometries.map((bar) => bar.key), [geometries]);
  const drawnKeys = useDrawnKeys(barKeys);
  return { morphTransition, drawnKeys };
}

/** What every bar of one series shares at render time. */
interface BarRenderContext {
  settings: BarSettings;
  barPaint: (bar: BarGeometry) => Pick<AnimatedBarProps, "fill" | "pattern">;
  isFaded: (bar: BarGeometry) => boolean;
  isHorizontal: boolean;
  staggerDelay: number;
  enterTransition: AnimatedBarProps["enterTransition"];
  revealEpoch: number;
  morph: ReturnType<typeof useBarMorph>;
}

function renderAnimatedBar(bar: BarGeometry, context: BarRenderContext) {
  const { settings } = context;
  const paint = context.barPaint(bar);
  return (
    <AnimatedBar
      animationType={settings.animationType}
      enterTransition={context.enterTransition}
      fadedOpacity={settings.fadedOpacity}
      fill={paint.fill}
      growOrigin={bar.growOrigin}
      height={bar.height}
      index={bar.index}
      insideStroke={settings.insideStroke ?? bar.fill ?? settings.stroke}
      insideStrokeWidth={settings.insideStrokeWidth}
      isFaded={context.isFaded(bar)}
      isHorizontal={context.isHorizontal}
      key={bar.key}
      labelTransform={bar.labelTransform}
      labelX={bar.labelX}
      labelY={bar.labelY}
      pattern={paint.pattern}
      revealEpoch={context.revealEpoch}
      rx={bar.rx}
      ry={bar.rx}
      staggerDelay={context.staggerDelay}
      valueLabel={bar.valueLabel}
      valueLabelClassName={settings.valueLabelClassName}
      valueLabelColor={settings.valueLabelColor}
      width={bar.width}
      x={bar.x}
      y={bar.y}
    />
  );
}

/** Static bar after animation completes */
function renderStaticBar(bar: BarGeometry, context: BarRenderContext) {
  const { settings } = context;
  const { morphTransition, drawnKeys } = context.morph;
  const paint = context.barPaint(bar);
  const isNew = morphTransition && drawnKeys && !drawnKeys.has(bar.key);
  return (
    <StaticBar
      enterFrom={
        isNew ? collapsedBarBox(bar, context.isHorizontal) : undefined
      }
      fill={paint.fill}
      geometry={bar}
      insideStroke={settings.insideStroke ?? bar.fill ?? settings.stroke}
      insideStrokeWidth={settings.insideStrokeWidth}
      key={bar.key}
      morphTransition={morphTransition}
      opacity={context.isFaded(bar) ? settings.fadedOpacity : 1}
      pattern={paint.pattern}
      valueLabelClassName={settings.valueLabelClassName}
      valueLabelColor={settings.valueLabelColor}
    />
  );
}

/** Total animation duration is ~1200ms, with 40% for stagger spread and 60%
 * for bar animation. */
function barStaggerDelay(
  staggerDelay: number | undefined,
  animationDuration: number,
  barCount: number
) {
  const staggerSpread = (animationDuration || 1100) * 0.4;
  return staggerDelay ?? (barCount > 1 ? staggerSpread / 1000 / barCount : 0);
}

const BarInner = memo(function BarInner(props: BarInnerProps) {
  const settings = withBarDefaults(props);
  const {
    data,
    isLoaded,
    animationDuration,
    enterTransition,
    revealEpoch = 0,
  } = useChartStable();
  const { hoveredBarIndex = null } = useChartHover();
  const uniqueId = useId();
  const { geometries, isHorizontal, isLegendDimmed } = useBarLayout(settings);
  const morph = useBarMorph(settings.animate, geometries);
  const { ditherDefs, barPaint } = useBarDither({
    dither: settings.dither,
    geometries,
    fill: settings.fill,
    stroke: settings.stroke,
    pattern: settings.pattern,
    isHorizontal,
    uniqueId,
  });

  const context: BarRenderContext = {
    settings,
    barPaint,
    isFaded: (bar) =>
      (hoveredBarIndex !== null && hoveredBarIndex !== bar.index) ||
      isLegendDimmed,
    isHorizontal,
    staggerDelay: barStaggerDelay(
      settings.staggerDelay,
      animationDuration,
      data.length
    ),
    enterTransition,
    revealEpoch,
    morph,
  };
  const animating = settings.animate && !isLoaded;
  const renderBar = animating ? renderAnimatedBar : renderStaticBar;

  return (
    <g className={`bar-series-${uniqueId}`}>
      {ditherDefs}
      {geometries.map((bar) => renderBar(bar, context))}
    </g>
  );
});

export function Bar(props: BarProps) {
  const { barScale, bandWidth, barXAccessor } = useChartStable();

  if (!(barScale && bandWidth && barXAccessor)) {
    console.warn("Bar component must be used within a BarChart");
    return null;
  }

  return (
    <BarInner
      {...props}
      bandWidth={bandWidth}
      barScale={barScale}
      barXAccessor={barXAccessor}
    />
  );
}

Bar.displayName = "Bar";

export default Bar;
