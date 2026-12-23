// The bar after its enter animation. Split out of `bar.tsx`.
import type { Transition } from "motion/react";
import { m } from "motion/react";
import { memo } from "react";
import {
  type BarBox,
  type BarGeometry,
  type BarLayer,
  barLayers,
  type BarPaint,
  insetRect,
  motionRect,
} from "./bar-shapes";

const STATIC_BAR_STYLE = {
  cursor: "default",
  transition: "opacity 0.15s ease-in-out",
} as const;
const STATIC_LABEL_STYLE = { transition: "opacity 0.15s ease-in-out" } as const;

export interface StaticBarProps extends BarPaint {
  geometry: BarGeometry;
  opacity: number;
  valueLabelColor: string;
  valueLabelClassName?: string | undefined;
  /**
   * Data-change morph: when set, geometry changes tween with this transition
   * instead of snapping. `null` keeps plain (snapping) attributes.
   */
  morphTransition: Transition | null;
  /** Bar box to grow from on mount — a category added after the reveal. */
  enterFrom?: BarBox | undefined;
}

function StaticLayer({
  layer,
  bar,
}: {
  layer: BarLayer;
  bar: StaticBarProps;
}) {
  const { geometry, morphTransition, enterFrom } = bar;
  const rx = Math.max(0, geometry.rx - layer.inset);
  if (morphTransition) {
    return (
      <m.rect
        animate={motionRect(insetRect(geometry, layer.inset))}
        fill={layer.fill}
        initial={
          enterFrom ? motionRect(insetRect(enterFrom, layer.inset)) : false
        }
        rx={rx}
        ry={rx}
        stroke={layer.stroke}
        strokeWidth={layer.strokeWidth}
        transition={morphTransition}
      />
    );
  }
  return (
    <rect
      fill={layer.fill}
      rx={rx}
      ry={rx}
      stroke={layer.stroke}
      strokeWidth={layer.strokeWidth}
      {...insetRect(geometry, layer.inset)}
    />
  );
}

function StaticBarLabel({ bar }: { bar: StaticBarProps }) {
  const { geometry, morphTransition } = bar;
  if (!geometry.valueLabel) {
    return null;
  }
  const shared = {
    className: bar.valueLabelClassName,
    dominantBaseline: "middle",
    fill: bar.valueLabelColor,
    fontSize: 12,
    fontWeight: 600,
    opacity: bar.opacity,
    style: STATIC_LABEL_STYLE,
    textAnchor: "middle",
    transform: geometry.labelTransform,
  } as const;
  if (morphTransition) {
    return (
      <m.text
        {...shared}
        animate={{ attrX: geometry.labelX, attrY: geometry.labelY }}
        initial={false}
        transition={morphTransition}
      >
        {geometry.valueLabel}
      </m.text>
    );
  }
  return (
    <text {...shared} x={geometry.labelX} y={geometry.labelY}>
      {geometry.valueLabel}
    </text>
  );
}

/**
 * Bar after the enter animation (or with animation off). Memoized on its
 * geometry object + opacity, so a hover only re-renders the bars whose fade
 * state changed instead of every bar in the series. Data changes morph the
 * box with Motion (attribute animation, no React re-render per frame).
 */
export const StaticBar = memo(function StaticBar(bar: StaticBarProps) {
  return (
    <g>
      <g opacity={bar.opacity} style={STATIC_BAR_STYLE}>
        {barLayers(bar).map((layer) => (
          <StaticLayer bar={bar} key={layer.key} layer={layer} />
        ))}
      </g>
      <StaticBarLabel bar={bar} />
    </g>
  );
});
