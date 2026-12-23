/* eslint-disable */
// Vendored from Bklit UI (https://bklit.com/r, MIT, see ./LICENSE). Changes from upstream are listed in ./README.md.
// @ts-nocheck
import { m, type MotionValue, useSpring, useTransform } from "motion/react";
import { useId } from "react";
import { type SpringConfig, useChartConfig } from "../chart-config-context";
import { chartCssVars } from "../chart-context";

export interface TooltipDotProps {
  x: number;
  y: number;
  visible: boolean;
  color: string;
  /** Core dot radius; half-extent for ring squares. Default: 5 */
  size?: number;
  /** Outline color for the `dot` variant. Default: `var(--chart-background)` */
  strokeColor?: string;
  /**
   * `dot`: outline width around the core (default `0`, no outline).
   * `ring`: ring stroke width (default `1.5`).
   */
  strokeWidth?: number;
  /**
   * `dot` variant: halo radius as a multiple of `size`. The halo is a soft disc
   * in the series color behind the core. `0` hides it. Default: `2.6`
   */
  haloScale?: number;
  /** `dot` variant: halo opacity (0–1). Default: `0.3` */
  haloOpacity?: number;
  /**
   * `dot` variant: Gaussian blur (px) on the halo, turning the disc into a
   * soft glow. `0` keeps a crisp disc. Default: `0`
   */
  haloBlur?: number;
  /** Dot fill or transparent ring around the hovered mark. Default: "dot" */
  variant?: "dot" | "ring";
  /**
   * Ring corner radius as a fraction of side length (0 = square, 0.5 = circle).
   * Same semantics as bar square radius.
   */
  cornerRadiusFraction?: number;
  /** Per-chart override; falls back to `ChartConfigProvider.tooltipSpring`. */
  springConfig?: SpringConfig;
  /** Animate position with a spring. Default: true */
  animate?: boolean;
}

const DEFAULT_HALO_SCALE = 2.6;
const DEFAULT_HALO_OPACITY = 0.3;
/** Entrance spring for the core + halo radius (position uses the tooltip spring). */
const HALO_SPRING = { type: "spring", stiffness: 420, damping: 28 } as const;

function ringCornerRadius(
  halfExtent: number,
  cornerRadiusFraction: number
): number {
  const side = halfExtent * 2;
  return side * Math.max(0, Math.min(0.5, cornerRadiusFraction));
}

function AnimatedRingDot({
  x,
  y,
  halfExtent,
  cornerRadiusFraction,
  fill,
  stroke,
  strokeWidth,
  springConfig,
}: {
  x: number;
  y: number;
  halfExtent: number;
  cornerRadiusFraction: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  springConfig?: SpringConfig;
}) {
  const { tooltipSpring } = useChartConfig();
  const effectiveSpring = springConfig ?? tooltipSpring;
  const animatedX = useSpring(x, effectiveSpring);
  const animatedY = useSpring(y, effectiveSpring);
  const side = halfExtent * 2;
  const rx = ringCornerRadius(halfExtent, cornerRadiusFraction);
  const rectX = useTransform(animatedX, (value) => value - halfExtent);
  const rectY = useTransform(animatedY, (value) => value - halfExtent);

  animatedX.set(x);
  animatedY.set(y);

  return (
    <m.rect
      fill={fill}
      height={side}
      rx={rx}
      ry={rx}
      stroke={stroke}
      strokeWidth={strokeWidth}
      width={side}
      x={rectX}
      y={rectY}
    />
  );
}

function StaticRingDot({
  x,
  y,
  halfExtent,
  cornerRadiusFraction,
  stroke,
  strokeWidth,
}: {
  x: number;
  y: number;
  halfExtent: number;
  cornerRadiusFraction: number;
  stroke: string;
  strokeWidth: number;
}) {
  const side = halfExtent * 2;
  const rx = ringCornerRadius(halfExtent, cornerRadiusFraction);

  return (
    <rect
      fill="transparent"
      height={side}
      rx={rx}
      ry={rx}
      stroke={stroke}
      strokeWidth={strokeWidth}
      width={side}
      x={x - halfExtent}
      y={y - halfExtent}
    />
  );
}

/** `ring` variant: transparent square / circle around the hovered mark. */
function RingDot({
  x,
  y,
  color,
  size = 5,
  strokeWidth,
  cornerRadiusFraction = 0.25,
  springConfig,
  animate = true,
}: TooltipDotProps) {
  const ringStrokeWidth = strokeWidth ?? 1.5;
  if (animate) {
    return (
      <AnimatedRingDot
        cornerRadiusFraction={cornerRadiusFraction}
        fill="transparent"
        halfExtent={size}
        springConfig={springConfig}
        stroke={color}
        strokeWidth={ringStrokeWidth}
        x={x}
        y={y}
      />
    );
  }

  return (
    <StaticRingDot
      cornerRadiusFraction={cornerRadiusFraction}
      halfExtent={size}
      stroke={color}
      strokeWidth={ringStrokeWidth}
      x={x}
      y={y}
    />
  );
}

/** Halo geometry and (optional) blur filter for the `dot` variant. */
function resolveHalo({
  size = 5,
  haloScale = DEFAULT_HALO_SCALE,
  haloOpacity = DEFAULT_HALO_OPACITY,
  haloBlur = 0,
  filterId,
}: Pick<TooltipDotProps, "size" | "haloScale" | "haloOpacity" | "haloBlur"> & {
  filterId: string;
}) {
  const radius = Math.max(0, size * haloScale);
  const show = radius > size && haloOpacity > 0;
  const blurred = show && haloBlur > 0;
  return {
    radius,
    show,
    opacity: haloOpacity,
    blur: haloBlur,
    blurred,
    filter: blurred ? `url(#${filterId})` : undefined,
  };
}

/**
 * Filter region: 3× the halo's bounding box leaves room for the blur's falloff
 * without cropping it into a square.
 */
function HaloFilterDefs({ id, blur }: { id: string; blur: number }) {
  return (
    <defs>
      <filter height="300%" id={id} width="300%" x="-100%" y="-100%">
        <feGaussianBlur stdDeviation={blur} />
      </filter>
    </defs>
  );
}

function resolveOutline({
  strokeColor = chartCssVars.background,
  strokeWidth,
}: Pick<TooltipDotProps, "strokeColor" | "strokeWidth">) {
  const width = strokeWidth ?? 0;
  return width > 0 ? { stroke: strokeColor, strokeWidth: width } : undefined;
}

interface FilledDotProps {
  dot: TooltipDotProps;
  filterId: string;
  animatedX: MotionValue<number>;
  animatedY: MotionValue<number>;
}

/** `dot` variant: filled core with a soft same-color halo. */
function FilledDot({ dot, filterId, animatedX, animatedY }: FilledDotProps) {
  const { x, y, color, size = 5, animate = true } = dot;
  const outline = resolveOutline(dot);
  const halo = resolveHalo({ ...dot, filterId });
  const haloFilterDefs = halo.blurred ? (
    <HaloFilterDefs blur={halo.blur} id={filterId} />
  ) : null;

  if (!animate) {
    return (
      <g>
        {haloFilterDefs}
        {halo.show && (
          <circle
            cx={x}
            cy={y}
            fill={color}
            fillOpacity={halo.opacity}
            filter={halo.filter}
            r={halo.radius}
          />
        )}
        <circle cx={x} cy={y} fill={color} r={size} {...outline} />
      </g>
    );
  }

  return (
    <g>
      {haloFilterDefs}
      {halo.show && (
        <m.circle
          animate={{ r: halo.radius }}
          cx={animatedX}
          cy={animatedY}
          fill={color}
          fillOpacity={halo.opacity}
          filter={halo.filter}
          initial={{ r: size }}
          transition={HALO_SPRING}
        />
      )}
      <m.circle
        animate={{ r: size }}
        cx={animatedX}
        cy={animatedY}
        fill={color}
        initial={{ r: size * 0.5 }}
        transition={HALO_SPRING}
        {...outline}
      />
    </g>
  );
}

export function TooltipDot(props: TooltipDotProps) {
  const {
    x,
    y,
    visible,
    variant = "dot",
    springConfig,
    animate = true,
  } = props;
  const { tooltipSpring } = useChartConfig();
  const effectiveSpring = springConfig ?? tooltipSpring;
  const animatedX = useSpring(x, effectiveSpring);
  const animatedY = useSpring(y, effectiveSpring);
  const haloFilterId = `tooltip-dot-halo-${useId()}`;

  const isRing = variant === "ring";

  if (animate && !isRing) {
    animatedX.set(x);
    animatedY.set(y);
  }

  if (!visible) {
    return null;
  }

  if (isRing) {
    return <RingDot {...props} />;
  }

  return (
    <FilledDot
      animatedX={animatedX}
      animatedY={animatedY}
      dot={props}
      filterId={haloFilterId}
    />
  );
}

TooltipDot.displayName = "TooltipDot";

export default TooltipDot;
