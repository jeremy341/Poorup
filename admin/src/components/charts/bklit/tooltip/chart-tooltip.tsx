/* eslint-disable */
// Vendored from Bklit UI (https://bklit.com/r, MIT, see ./LICENSE). Changes from upstream are listed in ./README.md.
// @ts-nocheck
import { type CSSProperties, memo } from "react";
import { createPortal } from "react-dom";
import type { SpringConfig } from "../chart-config-context";
import {
  type LineConfig,
  useChartPortalContainer,
  useChartStable,
} from "../chart-context";
import type { IndicatorFadeEdges } from "../indicator-fade";
import { CrosshairOverlay, DotsOverlay } from "./chart-tooltip-overlays";
import { DatePillTracker } from "./date-pill-tracker";
import type { DateTickerAnimation, DateTickerVariant } from "./date-ticker";
import { TooltipBox } from "./tooltip-box";
import { TooltipContent, type TooltipRow } from "./tooltip-content";
import {
  type ChartTooltipModel,
  useChartTooltipModel,
} from "./use-chart-tooltip-model";
import type { DatePillVelocityConfig } from "./use-velocity-stretch";

/** Props passed to a custom `datePill` renderer. */
export interface ChartTooltipDatePillRenderProps {
  /** Hovered row's label (from `dateLabels`). */
  label: string;
  /** Hovered row index. */
  index: number;
  /** Hovered data row. */
  point: Record<string, unknown>;
}

export interface ChartTooltipProps {
  /**
   * Show the date pill on the x-axis under the crosshair. Default: `true`.
   * With `false`, `XAxis` highlights the labels near the crosshair instead of
   * fading them (see `XAxis` `hoverEffect`).
   */
  showDatePill?: boolean;
  /**
   * How the pill label changes as you hover: `"roll"` scrolls month and
   * day/year like a slot machine, `"static"` swaps the label in place (only
   * the width springs). Above 60 labels the pill is always `"static"`.
   * Default: `"roll"`.
   */
  datePillAnimation?: DateTickerAnimation;
  /**
   * Pill surface: `"solid"` dark capsule, or `"glass"` — liquid glass that
   * refracts what's behind it (Chromium; frosted blur elsewhere).
   * Default: `"solid"`.
   */
  datePillVariant?: DateTickerVariant;
  /**
   * Swell the pill with speed, like a glass menu: it grows slightly and
   * stretches along the motion, then springs back at rest. `true` uses the
   * defaults; pass an object to tune. Off under reduced motion and for
   * discrete (60+ label) charts. Default: `false`.
   */
  datePillVelocity?: boolean | DatePillVelocityConfig;
  /**
   * Classes merged (tailwind-merge) over the default pill surface
   * (`rounded-full bg-zinc-900 px-4 py-1 text-white shadow-[…] …`).
   */
  datePillClassName?: string;
  /** Inline styles for the pill surface (e.g. `background`, `color`). */
  datePillStyle?: CSSProperties;
  /**
   * Replace the pill's contents entirely. The result is still positioned
   * under the crosshair and follows the tooltip spring.
   */
  datePill?: (props: ChartTooltipDatePillRenderProps) => React.ReactNode;
  /**
   * Whether to show the crosshair indicator line. Default: `true` for
   * line / area / composed / scatter charts, `false` inside `BarChart`
   * (vertical and horizontal) and `ScatterChart` with `jitter` (hover snaps to
   * the nearest point, not a date) — pass `showCrosshair` to opt in.
   */
  showCrosshair?: boolean;
  /** Whether to show dots on the lines. Default: true */
  showDots?: boolean;
  /**
   * Dot style: filled circle with a soft same-color halo, or transparent ring.
   * Default: "dot"
   */
  dotVariant?: "dot" | "ring";
  /** Dot core / ring radius in pixels. Default: 5 */
  dotSize?: number;
  /**
   * `dot` variant: halo radius as a multiple of the core radius. `0` hides the halo.
   * Default: `2.6`
   */
  dotHaloScale?: number;
  /** `dot` variant: halo opacity (0–1). Default: `0.3` */
  dotHaloOpacity?: number;
  /** `dot` variant: blur (px) on the halo for a soft glow. `0` = crisp disc. Default: `0` */
  dotHaloBlur?: number;
  /** Ring corner radius as a fraction of side length (0 = square, 0.5 = circle). */
  dotRadiusFraction?: number;
  /** Multiplier applied to the computed dot / ring pixel radius. Default: 1 */
  dotScale?: number;
  /**
   * Ring stroke width in pixels (default `1.5`). For the `dot` variant, draws a
   * background-colored outline around the core (default `0`, none).
   */
  dotStrokeWidth?: number;
  /**
   * Color for the crosshair/indicator line. When a function, receives the hovered point
   * (e.g. for candlestick: match candle color from close vs open). Default: --chart-crosshair.
   */
  indicatorColor?: string | ((point: Record<string, unknown>) => string);
  /**
   * Bottom colour of a vertical crosshair ramp: the crosshair blends from
   * `indicatorColor` (top) to this colour (bottom). Composes with the fade.
   */
  indicatorEndColor?: string;
  /**
   * Where the crosshair ends: `"plot"` spans the full plot height, `"point"`
   * stops at the hovered point (the topmost dot). Default: `"plot"`.
   */
  indicatorEnd?: "plot" | "point";
  /** Custom content renderer for the tooltip box */
  content?: (props: {
    point: Record<string, unknown>;
    index: number;
  }) => React.ReactNode;
  /** Custom row renderer - return array of TooltipRow */
  rows?: (point: Record<string, unknown>) => TooltipRow[];
  /**
   * Override tooltip dot fill. When omitted and `rows` is set, dot colors match row colors.
   * When a function, receives the hovered point and line config.
   */
  dotColor?:
    | string
    | ((point: Record<string, unknown>, line: LineConfig) => string);
  /** Additional content to show below rows (e.g., markers) */
  children?: React.ReactNode;
  /** Custom class name */
  className?: string;
  /** Optional labels aligned with chart data for the x-axis ticker. */
  dateLabels?: string[];
  /** Per-chart override for the crosshair / dot / date-pill spring. */
  springConfig?: SpringConfig;
  /**
   * When `true`, the floating panel uses the crosshair spring and stays in sync.
   * Default `false` — panel follow uses `damping` (`20`).
   */
  matchCrosshair?: boolean;
  /**
   * Spring damping for the floating tooltip panel when `matchCrosshair` is `false`.
   * `0` disables spring motion (instant). Default: `20`.
   */
  damping?: number;
  /** SVG stroke dash pattern for the crosshair. Omit for solid. */
  indicatorDasharray?: string;
  /** Vertical crosshair fade: `both`, `top`, `bottom`, or `none` (solid). Default: `both`. */
  indicatorFadeEdges?: IndicatorFadeEdges;
  /** Crosshair fade zone size (% of height). Default: `10`. */
  indicatorFadeLength?: number;
  /** Per-chart override for the floating-panel spring. */
  boxSpringConfig?: SpringConfig;
  /** Inline styles for the tooltip panel (background, blur, etc.). */
  panelStyle?: React.CSSProperties;
  /**
   * Tooltip panel background color (CSS variable or color value).
   * Default: `var(--chart-tooltip-background)`.
   */
  backgroundColor?: string;
  /** Fade the panel out when hover ends. Default: true */
  exit?: boolean;
  /**
   * Tween the panel to its new size when the content grows or shrinks. Off
   * under reduced motion and with `damping={0}`. Default: true
   */
  animateSize?: boolean;
  /**
   * Extra gap (px) between the top of the plot and the panel when it is pinned
   * to the top (vertical charts without a single active point). Default: `0`.
   */
  topOffset?: number;
}

interface ChartTooltipInnerProps extends ChartTooltipProps {
  container: HTMLElement;
}

/** Panel body: the custom `content`, else title + rows + `children`. */
function renderTooltipBody(
  { content, children }: ChartTooltipProps,
  { chart, tooltipRows, title }: ChartTooltipModel
) {
  const { tooltipData } = chart;
  if (content && tooltipData) {
    return content({ point: tooltipData.point, index: tooltipData.index });
  }
  return (
    !content && (
      <TooltipContent rows={tooltipRows} title={title}>
        {children}
      </TooltipContent>
    )
  );
}

const ChartTooltipInner = memo(function ChartTooltipInner(
  props: ChartTooltipInnerProps
) {
  const {
    className = "",
    exit = true,
    animateSize = true,
    container,
  } = props;
  const model = useChartTooltipModel(props, container);
  const { chart, boxMotion, visible } = model;
  const { tooltipData } = chart;

  const tooltipContent = (
    <>
      {/* Crosshair indicator - rendered as SVG overlay. */}
      <CrosshairOverlay model={model} options={props} />

      {/* Dots on bars/lines - show for vertical charts only */}
      <DotsOverlay model={model} options={props} />

      {/* Tooltip Box */}
      <TooltipBox
        animate={boxMotion.animate}
        animateSize={animateSize}
        backgroundColor={props.backgroundColor}
        className={className}
        containerHeight={chart.height}
        containerRef={chart.containerRef}
        containerWidth={chart.width}
        exit={exit}
        panelStyle={props.panelStyle}
        springConfig={boxMotion.springConfig}
        {...model.boxPlacement}
        visible={visible}
      >
        {renderTooltipBody(props, model)}
      </TooltipBox>

      {/* Date/Category Ticker - only show for vertical charts */}
      <DatePillTracker
        animation={props.datePillAnimation}
        className={props.datePillClassName}
        currentIndex={tooltipData?.index ?? 0}
        discreteInteraction={model.discreteInteraction}
        enabled={model.datePillEnabled}
        labels={model.dateLabels}
        point={tooltipData?.point}
        render={props.datePill}
        springConfig={props.springConfig}
        style={props.datePillStyle}
        variant={props.datePillVariant}
        velocity={props.datePillVelocity}
        visible={visible}
        xWithMargin={model.xWithMargin}
      />
    </>
  );

  return createPortal(tooltipContent, container);
});

export function ChartTooltip(props: ChartTooltipProps) {
  const { containerRef } = useChartStable();

  const container = useChartPortalContainer(containerRef);
  if (!container) {
    return null;
  }

  return <ChartTooltipInner {...props} container={container} />;
}

ChartTooltip.displayName = "ChartTooltip";

export default ChartTooltip;
