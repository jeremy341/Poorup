/* eslint-disable */
// Vendored from Bklit UI (https://bklit.com/r, MIT, see ./LICENSE). Changes from upstream are listed in ./README.md.
// @ts-nocheck
import { m, useSpring } from "motion/react";
import { useEffect, useId } from "react";
import { type SpringConfig, useChartConfig } from "../chart-config-context";
import { chartCssVars } from "../chart-context";
import {
  type IndicatorFadeEdges,
  indicatorFadeGradientStops,
  resolveVerticalFadeSides,
} from "../indicator-fade";

export type IndicatorWidth =
  | number // Pixel width
  | "line" // 1px line (default)
  | "thin" // 2px
  | "medium" // 4px
  | "thick"; // 8px

export interface TooltipIndicatorProps {
  /** X position in pixels (center of the indicator) */
  x: number;
  /** Height of the indicator */
  height: number;
  /** Whether the indicator is visible */
  visible: boolean;
  /**
   * Width of the indicator - number (pixels) or preset.
   * Ignored if `span` is provided.
   */
  width?: IndicatorWidth;
  /**
   * Number of columns/days to span, with current point centered.
   * Requires `columnWidth` to be set.
   */
  span?: number;
  /** Width of a single column/day in pixels. Required when using `span`. */
  columnWidth?: number;
  /** Primary color at edges (10% and 90%) */
  colorEdge?: string;
  /** Secondary color at center (50%) */
  colorMid?: string;
  /**
   * Bottom colour for a vertical colour ramp: the indicator blends from
   * `colorMid` (top) to `colorEnd` (bottom). Composes with `fadeEdges`.
   */
  colorEnd?: string;
  /**
   * Y (px) where the indicator ends, e.g. the hovered point. Springs with the
   * indicator. Default: `height` (full plot).
   */
  bottom?: number;
  /** Vertical fade: both ends, top, bottom, or none (solid). */
  fadeEdges?: IndicatorFadeEdges | boolean;
  /** Fade zone size as a percentage of indicator height. Default: 10 */
  fadeLength?: number;
  /** Animate position with a spring. Default: true */
  animate?: boolean;
  /** Unique ID for the gradient. Default: generated per instance. */
  gradientId?: string;
  /** Per-chart override; falls back to `ChartConfigProvider.tooltipSpring`. */
  springConfig?: SpringConfig;
  /** SVG stroke dash pattern. When set, renders a dashed stroke instead of a solid fill. */
  strokeDasharray?: string;
}

function resolveWidth(width: IndicatorWidth): number {
  if (typeof width === "number") {
    return width;
  }
  switch (width) {
    case "line":
      return 1;
    case "thin":
      return 2;
    case "medium":
      return 4;
    case "thick":
      return 8;
    default:
      return 1;
  }
}

/** Colour at a gradient `offset` ("40%") on a top → bottom ramp. */
function verticalRampColor(top: string, end: string, offset: string): string {
  const percent = Number.parseFloat(offset);
  if (percent <= 0) {
    return top;
  }
  if (percent >= 100) {
    return end;
  }
  return `color-mix(in srgb, ${end} ${percent}%, ${top})`;
}

// Inner-only-on-visible so `useSpring` initializes at the real cursor x
// instead of 0 on first hover.
export function TooltipIndicator(props: TooltipIndicatorProps) {
  if (!props.visible) {
    return null;
  }
  return <TooltipIndicatorInner {...props} />;
}

/** Pixel geometry of the indicator for the latest props. */
function resolveGeometry({
  x,
  height,
  width = "line",
  span,
  columnWidth,
  bottom,
}: TooltipIndicatorProps) {
  const pixelWidth =
    span !== undefined && columnWidth !== undefined
      ? span * columnWidth
      : resolveWidth(width);

  return {
    pixelWidth,
    rectX: x - pixelWidth / 2,
    lineX: x,
    endY: Math.max(0, Math.min(height, bottom ?? height)),
  };
}

type IndicatorGeometry = ReturnType<typeof resolveGeometry>;

/** Springs for the indicator's left edge, center line and end. */
function useIndicatorSprings(
  { rectX, lineX, endY }: IndicatorGeometry,
  { visible, animate = true, springConfig }: TooltipIndicatorProps
) {
  const { tooltipSpring } = useChartConfig();
  const effectiveSpring = springConfig ?? tooltipSpring;
  const animatedX = useSpring(rectX, effectiveSpring);
  const animatedLineX = useSpring(lineX, effectiveSpring);
  const animatedEndY = useSpring(endY, effectiveSpring);

  if (animate) {
    animatedX.set(rectX);
    animatedLineX.set(lineX);
    animatedEndY.set(endY);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: we need to jump the animatedX when the visible prop changes
  useEffect(() => {
    animatedX.set(rectX);
    animatedLineX.set(lineX);
    animatedEndY.set(endY);
  }, [animatedLineX, animatedX, animatedEndY, endY, lineX, rectX, visible]);

  return { animatedX, animatedLineX, animatedEndY };
}

interface IndicatorShapeProps {
  animate: boolean;
  fill: string;
  geometry: IndicatorGeometry;
  springs: ReturnType<typeof useIndicatorSprings>;
}

function DashedIndicator({
  animate,
  fill,
  geometry,
  springs,
  strokeDasharray,
}: IndicatorShapeProps & { strokeDasharray: string }) {
  const strokeWidth = Math.max(1, geometry.pixelWidth);
  return animate ? (
    <m.line
      stroke={fill}
      strokeDasharray={strokeDasharray}
      strokeWidth={strokeWidth}
      x1={springs.animatedLineX}
      x2={springs.animatedLineX}
      y1={0}
      y2={springs.animatedEndY}
    />
  ) : (
    <line
      stroke={fill}
      strokeDasharray={strokeDasharray}
      strokeWidth={strokeWidth}
      x1={geometry.lineX}
      x2={geometry.lineX}
      y1={0}
      y2={geometry.endY}
    />
  );
}

function RectIndicator({
  animate,
  fill,
  geometry,
  springs,
}: IndicatorShapeProps) {
  return animate ? (
    <m.rect
      fill={fill}
      height={springs.animatedEndY}
      width={geometry.pixelWidth}
      x={springs.animatedX}
      y={0}
    />
  ) : (
    <rect
      fill={fill}
      height={geometry.endY}
      width={geometry.pixelWidth}
      x={geometry.rectX}
      y={0}
    />
  );
}

/** Gradient stops for the fade, closed at the bottom when a ramp needs it. */
function resolveFadeStops({
  fadeSides,
  fadeLength,
  colorEnd,
}: {
  fadeSides: ReturnType<typeof resolveVerticalFadeSides>;
  fadeLength: number;
  colorEnd?: string;
}) {
  const fadeStops = indicatorFadeGradientStops(fadeSides, fadeLength);
  if (colorEnd && fadeStops.length === 1) {
    fadeStops.push({ offset: "100%", opacity: 1 });
  }
  return fadeStops;
}

function GradientIndicator({
  gradientId,
  colorEnd,
  fadeStops,
  ...shape
}: IndicatorShapeProps & {
  gradientId: string;
  colorEnd?: string;
  fadeStops: ReturnType<typeof resolveFadeStops>;
}) {
  return (
    <g>
      <defs>
        <linearGradient id={gradientId} x1="0%" x2="0%" y1="0%" y2="100%">
          {fadeStops.map((stop) => (
            <stop
              key={stop.offset}
              offset={stop.offset}
              style={{
                stopColor: colorEnd
                  ? verticalRampColor(shape.fill, colorEnd, stop.offset)
                  : shape.fill,
                stopOpacity: stop.opacity,
              }}
            />
          ))}
        </linearGradient>
      </defs>
      <RectIndicator {...shape} fill={`url(#${gradientId})`} />
    </g>
  );
}

function TooltipIndicatorInner(props: TooltipIndicatorProps) {
  const {
    colorEdge = chartCssVars.crosshair,
    colorMid = chartCssVars.crosshair,
    colorEnd,
    fadeEdges = "both",
    fadeLength = 10,
    animate = true,
    gradientId: gradientIdProp,
    strokeDasharray,
  } = props;
  // Per-instance id: a shared id makes every chart on the page resolve
  // `url(#…)` to the first chart's gradient (and its colours).
  const generatedId = useId();
  const gradientId =
    gradientIdProp ?? `tooltip-indicator-gradient-${generatedId}`;
  const geometry = resolveGeometry(props);
  const springs = useIndicatorSprings(geometry, props);

  const indicatorFill = colorMid || colorEdge;
  const fadeSides = resolveVerticalFadeSides(fadeEdges);
  const shape = { animate, fill: indicatorFill, geometry, springs };

  if (strokeDasharray) {
    return <DashedIndicator {...shape} strokeDasharray={strokeDasharray} />;
  }

  if (!(fadeSides.any || colorEnd)) {
    return <RectIndicator {...shape} />;
  }

  return (
    <GradientIndicator
      {...shape}
      colorEnd={colorEnd}
      fadeStops={resolveFadeStops({ fadeSides, fadeLength, colorEnd })}
      gradientId={gradientId}
    />
  );
}

TooltipIndicator.displayName = "TooltipIndicator";

export default TooltipIndicator;
