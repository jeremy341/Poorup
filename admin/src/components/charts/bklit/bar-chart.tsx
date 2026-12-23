/* eslint-disable */
// Vendored from Bklit UI (https://bklit.com/r, MIT, see ./LICENSE). Changes from upstream are listed in ./README.md.
// @ts-nocheck
import type { ScaleTime } from "d3-scale";
import type { Transition } from "motion/react";
import { domAnimation, LazyMotion } from "motion/react";
import {
  memo,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { cn } from "./utils";
import { DEFAULT_ANIMATION_EASING } from "./animation";
import {
  useBarChartLayers,
  useBarSeriesConfigs,
} from "./bar-chart-children";
import { BarChartPlot } from "./bar-chart-plot";
import { useBarScales, useCategoryAccessors } from "./bar-chart-scales";
import { computeBarTooltip } from "./bar-chart-tooltip";
import { useTweenedYScales } from "./bar-chart-tween";
import {
  ChartProvider,
  type Margin,
  type TooltipData,
  useStableMargin,
} from "./chart-context";
import { ParentSize } from "./chart-parent-size";
import {
  type ChartPhase,
  type ChartStatus,
  DEFAULT_CHART_LIFECYCLE,
  DEFAULT_Y_DOMAIN_TWEEN_MS,
  resolveRestingChartPhase,
} from "./chart-phase";
import { localPoint } from "./local-point";
import { useReferenceAreaConfigs } from "./reference-area-config";
import { useScheduledTooltip } from "./use-scheduled-tooltip";

export type BarOrientation = "vertical" | "horizontal";

export interface BarChartProps {
  /** Data array - each item should have an x-axis key and numeric values */
  data: Record<string, unknown>[];
  /** Key in data for the categorical axis. Default: "name" */
  xDataKey?: string;
  /** Chart margins */
  margin?: Partial<Margin>;
  /** Animation duration in milliseconds. Default: 1100 */
  animationDuration?: number;
  /** CSS easing for bar grow transitions. */
  animationEasing?: string;
  /** Motion enter transition (spring or cubic-bezier tween). */
  enterTransition?: Transition;
  /** Signature of motion URL state — triggers enter replay when it changes. */
  revealSignature?: string;
  /** Aspect ratio as "width / height". Default: "2 / 1" */
  aspectRatio?: string;
  /** Additional class name for the container */
  className?: string;
  /** Gap between bar groups as a fraction of band width (0-1). Default: 0.2 */
  barGap?: number;
  /** Fixed bar width in pixels. If not set, bars auto-size to fill the band. */
  barWidth?: number;
  /** Bar chart orientation. Default: "vertical" */
  orientation?: BarOrientation;
  /** Whether to stack bars instead of grouping them. Default: false */
  stacked?: boolean;
  /** Gap between stacked bar segments in pixels. Default: 0 */
  stackGap?: number;
  /** When set, tooltip Y positions snap to the top square center (shape variant). */
  squareSnap?: { squareGap: number; groupGap?: number; fit?: boolean };
  /** Child components (Bar, Grid, ChartTooltip, etc.). Optional — omit for a
   * pure `status="loading"` skeleton. */
  children?: ReactNode;
  /** Reports reveal lifecycle for OG screenshots and loading orchestration. */
  onPhaseChange?: (phase: ChartPhase) => void;
  /** Fetch / display status. When `"loading"`, a shimmer skeleton replaces the
   * bars (no chart data required). Default: `"ready"`. */
  status?: ChartStatus;
  /** Fill color for the loading skeleton. Defaults to the first `<Bar>`'s
   * `stroke`, falling back to `var(--foreground)`. */
  loadingFill?: string;
  /**
   * When `data` changes after the reveal, tween the value axis and grid to
   * the new domain while bars morph to their new size. Default: true
   */
  yDomainTween?: boolean;
  /** Duration of the data-change tween in ms. Default: 500 */
  yDomainTweenDuration?: number;
  /** Poorup addition: fixed value-axis domain, used as is (no headroom, no nice()). */
  valueDomain?: [number, number];
}

const DEFAULT_MARGIN: Margin = { top: 40, right: 40, bottom: 40, left: 40 };

interface ChartInnerProps {
  width: number;
  height: number;
  data: Record<string, unknown>[];
  xDataKey: string;
  margin: Margin;
  animationDuration: number;
  animationEasing: string;
  enterTransition?: Transition;
  revealSignature?: string;
  barGap: number;
  barWidthProp?: number;
  orientation: BarOrientation;
  stacked: boolean;
  stackGap: number;
  squareSnap?: { squareGap: number; groupGap?: number; fit?: boolean };
  children: ReactNode;
  containerRef: React.RefObject<HTMLDivElement | null>;
  onPhaseChange?: (phase: ChartPhase) => void;
  status: ChartStatus;
  loadingFill?: string;
  yDomainTween: boolean;
  yDomainTweenDuration: number;
  valueDomain?: [number, number];
}

function ChartInner(props: ChartInnerProps) {
  const { width, height } = props;
  if (width < 10 || height < 10) {
    return null;
  }
  return <ChartCore {...props} />;
}

/**
 * Animation timing — replay when motion settings / status change. The reset is
 * adjusted during render ("store previous props in state") instead of setState
 * in an effect, so a replay costs a single render.
 */
function useRevealLifecycle(
  { animationDuration, revealSignature = "", status, data }: ChartInnerProps,
  onPhaseChange: ChartInnerProps["onPhaseChange"]
) {
  // A zero-duration reveal is loaded from the first render, so static charts
  // don't re-render (cursor / interaction wiring) after their first paint.
  const [isLoaded, setIsLoaded] = useState(
    () => animationDuration <= 0 && status !== "loading"
  );
  const [revealEpoch, setRevealEpoch] = useState(1);
  const [revealKey, setRevealKey] = useState({
    animationDuration,
    revealSignature,
    status,
  });
  if (
    hasRevealChanged(revealKey, {
      animationDuration,
      revealSignature,
      status,
    })
  ) {
    setRevealKey({ animationDuration, revealSignature, status });
    setRevealEpoch((n) => n + 1);
    setIsLoaded(animationDuration <= 0 && status !== "loading");
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: revealSignature
  useEffect(() => {
    // While loading, hold the skeleton (no reveal, no interaction). When
    // status flips to "ready" this effect re-runs and plays the grow reveal.
    if (status === "loading") {
      return;
    }
    const staggerMs = data.length > 1 ? animationDuration * 0.4 : 0;
    const timer = setTimeout(() => {
      setIsLoaded(true);
    }, animationDuration + staggerMs);
    return () => clearTimeout(timer);
  }, [animationDuration, revealSignature, status]);

  useEffect(() => {
    onPhaseChange?.(isLoaded ? "ready" : "revealing");
  }, [isLoaded, onPhaseChange]);

  return { isLoaded, revealEpoch };
}

/** What a change of replays the reveal. */
interface RevealKey {
  animationDuration: number;
  revealSignature: string;
  status: ChartStatus;
}

function hasRevealChanged(previous: RevealKey, next: RevealKey) {
  return Object.keys(next).some((key) => previous[key] !== next[key]);
}

/** Series configs, scales and sizes: everything laid out from the data. */
function useBarChartModel(props: ChartInnerProps) {
  const { width, height, margin, orientation, children, loadingFill } = props;
  const { lines, overlayDomains } = useBarSeriesConfigs(children);
  const isHorizontal = orientation === "horizontal";
  const innerWidth = width - margin.left - margin.right;
  const innerHeight = height - margin.top - margin.bottom;
  const accessors = useCategoryAccessors(props.xDataKey);
  const scales = useBarScales({
    data: props.data,
    innerWidth,
    innerHeight,
    isHorizontal,
    stacked: props.stacked,
    barGap: props.barGap,
    barWidthProp: props.barWidthProp,
    valueDomain: props.valueDomain,
    lines,
    overlayDomains,
    categoryAccessor: accessors.categoryAccessor,
  });
  return {
    ...accessors,
    ...scales,
    lines,
    isHorizontal,
    innerWidth,
    innerHeight,
    effectiveLoadingFill:
      loadingFill ?? lines[0]?.stroke ?? "var(--foreground)",
  };
}

type BarChartModel = ReturnType<typeof useBarChartModel>;

/** Tooltip state and the pointer handlers that drive it. */
function useBarPointer(props: ChartInnerProps, model: BarChartModel) {
  const { tooltipData, setTooltipData, scheduleTooltip, clearTooltip } =
    useScheduledTooltip<TooltipData>();

  const handleMouseMove = (event: React.MouseEvent<SVGGElement>) => {
    const point = localPoint(event);
    if (!point) {
      return;
    }
    const tooltip = computeBarTooltip(point, {
      ...model,
      data: props.data,
      margin: props.margin,
      stacked: props.stacked,
      stackGap: props.stackGap,
      squareSnap: props.squareSnap,
    });
    if (tooltip) {
      scheduleTooltip(tooltip);
    }
  };
  const handleMouseLeave = () => {
    clearTooltip();
  };

  return { tooltipData, setTooltipData, handleMouseMove, handleMouseLeave };
}

/** The part of the chart context that only bar charts fill in. */
function barContextFields(props: ChartInnerProps, model: BarChartModel) {
  return {
    barScale: model.categoryScale,
    bandWidth: model.bandWidth,
    barXAccessor: model.categoryAccessor,
    orientation: props.orientation,
    stacked: props.stacked,
    stackOffsets: model.stackOffsets,
    squareSnap: props.squareSnap,
  };
}

const ChartCore = memo(function ChartCore(props: ChartInnerProps) {
  const { width, height, data, margin, status, children } = props;
  const reveal = useRevealLifecycle(props, props.onPhaseChange);
  const model = useBarChartModel(props);
  const tween = useTweenedYScales({
    yScales: model.yScales,
    valueScale: model.valueScale,
    isHorizontal: model.isHorizontal,
    status,
    isLoaded: reveal.isLoaded,
    durationMs: props.yDomainTweenDuration,
    enabled: props.yDomainTween,
  });
  const pointer = useBarPointer(props, model);
  const layers = useBarChartLayers(children);
  const referenceAreas = useReferenceAreaConfigs(children);
  const { innerWidth, innerHeight } = model;

  const contextValue = {
    ...DEFAULT_CHART_LIFECYCLE,
    ...barContextFields(props, model),
    chartPhase: resolveRestingChartPhase(status),
    chartStatus: status,
    data,
    renderData: data,
    xScale: model.fakeTimeScale as unknown as ScaleTime<number, number>,
    yScale: tween.liveValueScale,
    yScales: tween.liveYScales,
    yDomainTweenDuration: props.yDomainTweenDuration,
    yDomainTargetByAxis: tween.targetDomainsByAxis,
    width,
    height,
    innerWidth,
    innerHeight,
    margin,
    columnWidth: model.columnWidth,
    tooltipData: pointer.tooltipData,
    setTooltipData: pointer.setTooltipData,
    containerRef: props.containerRef,
    lines: model.lines,
    referenceAreas,
    isLoaded: reveal.isLoaded,
    animationDuration: props.animationDuration,
    animationEasing: props.animationEasing,
    enterTransition: props.enterTransition,
    revealEpoch: reveal.revealEpoch,
    xAccessor: model.xAccessorDate,
    dateLabels: model.dateLabels,
    hoveredBarIndex: pointer.tooltipData?.index ?? null,
  };

  return (
    <ChartProvider value={contextValue}>
      <BarChartPlot
        barCount={data.length}
        canInteract={reveal.isLoaded}
        height={height}
        innerHeight={innerHeight}
        innerWidth={innerWidth}
        layers={layers}
        loadingFill={model.effectiveLoadingFill}
        margin={margin}
        onMouseLeave={pointer.handleMouseLeave}
        onMouseMove={pointer.handleMouseMove}
        status={status}
        width={width}
      />
    </ChartProvider>
  );
});

export function BarChart({
  data,
  xDataKey = "name",
  margin: marginProp,
  animationDuration = 1100,
  animationEasing = DEFAULT_ANIMATION_EASING,
  enterTransition,
  revealSignature,
  aspectRatio = "2 / 1",
  className = "",
  barGap = 0.2,
  barWidth,
  orientation = "vertical",
  stacked = false,
  stackGap = 0,
  squareSnap,
  children,
  onPhaseChange,
  status = "ready",
  loadingFill,
  yDomainTween = true,
  yDomainTweenDuration = DEFAULT_Y_DOMAIN_TWEEN_MS,
  valueDomain,
}: BarChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const margin = useStableMargin({ ...DEFAULT_MARGIN, ...marginProp });

  return (
    <LazyMotion features={domAnimation}>
      <div
        className={cn("relative w-full overflow-visible", className)}
        ref={containerRef}
        style={{ aspectRatio }}
      >
        <ParentSize debounceTime={10}>
          {({ width, height }) => (
            <ChartInner
              animationDuration={animationDuration}
              animationEasing={animationEasing}
              barGap={barGap}
              barWidthProp={barWidth}
              containerRef={containerRef}
              data={data}
              enterTransition={enterTransition}
              height={height}
              loadingFill={loadingFill}
              margin={margin}
              onPhaseChange={onPhaseChange}
              orientation={orientation}
              revealSignature={revealSignature}
              squareSnap={squareSnap}
              stacked={stacked}
              stackGap={stackGap}
              status={status}
              width={width}
              xDataKey={xDataKey}
              yDomainTween={yDomainTween}
              yDomainTweenDuration={yDomainTweenDuration}
              valueDomain={valueDomain}
            >
              {children}
            </ChartInner>
          )}
        </ParentSize>
      </div>
    </LazyMotion>
  );
}

BarChart.displayName = "BarChart";

export default BarChart;
