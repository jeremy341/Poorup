// The bar during its enter animation. Split out of `bar.tsx`.
import type { Transition } from "motion/react";
import { m } from "motion/react";
import type { BarAnimationType } from "./bar";
import {
  type BarLayer,
  barLayers,
  type BarPaint,
  insetRect,
  motionRect,
} from "./bar-shapes";
import { transitionWithDelay } from "./motion-utils";

export interface AnimatedBarProps extends BarPaint {
  x: number;
  y: number;
  width: number;
  height: number;
  rx: number;
  ry: number;
  index: number;
  isFaded: boolean;
  animationType: BarAnimationType;
  fadedOpacity: number;
  staggerDelay: number;
  enterTransition?: Transition | undefined;
  revealEpoch: number;
  isHorizontal: boolean;
  /** Value-axis position the grow animation starts from (the zero line for
   * non-stacked bars, the segment start for horizontal stacked bars). */
  growOrigin: number;
  valueLabel?: string | undefined;
  valueLabelColor: string;
  labelX: number;
  labelY: number;
  labelTransform?: string | undefined;
  valueLabelClassName?: string | undefined;
}

interface AnimatedShapeProps {
  bar: AnimatedBarProps;
  layers: BarLayer[];
  enterAnim: Transition;
}

function AnimatedBarLabel({
  bar,
  enterAnim,
}: {
  bar: AnimatedBarProps;
  enterAnim: Transition;
}) {
  if (!bar.valueLabel) {
    return null;
  }
  return (
    <m.text
      animate={{ opacity: bar.isFaded ? bar.fadedOpacity : 1 }}
      className={bar.valueLabelClassName}
      dominantBaseline="middle"
      fill={bar.valueLabelColor}
      fontSize={12}
      fontWeight={600}
      initial={{ opacity: 0 }}
      textAnchor="middle"
      transform={bar.labelTransform}
      transition={enterAnim}
      x={bar.labelX}
      y={bar.labelY}
    >
      {bar.valueLabel}
    </m.text>
  );
}

function FadeBar({ bar, layers, enterAnim }: AnimatedShapeProps) {
  const { x, y, width, height, rx, ry } = bar;
  return (
    <g>
      <m.g
        animate={{
          opacity: bar.isFaded ? bar.fadedOpacity : 1,
          filter: "blur(0px)",
        }}
        initial={{ opacity: 0, filter: "blur(2px)" }}
        key={`fade-${bar.index}-${bar.revealEpoch}`}
        transition={enterAnim}
      >
        {layers.map((layer) => (
          <rect
            fill={layer.fill}
            key={layer.key}
            rx={Math.max(0, rx - layer.inset)}
            ry={Math.max(0, ry - layer.inset)}
            stroke={layer.stroke}
            strokeWidth={layer.strokeWidth}
            {...insetRect({ x, y, width, height }, layer.inset)}
          />
        ))}
      </m.g>
      <AnimatedBarLabel bar={bar} enterAnim={enterAnim} />
    </g>
  );
}

function GrowBar({ bar, layers, enterAnim }: AnimatedShapeProps) {
  const { x, y, width, height, rx, ry, growOrigin } = bar;
  const initial = bar.isHorizontal
    ? { width: 0, height, x: growOrigin, y }
    : { width, height: 0, x, y: growOrigin };
  const target = { width, height, x, y };

  return (
    <g
      opacity={bar.isFaded ? bar.fadedOpacity : 1}
      style={{ transition: "opacity 0.15s ease-in-out" }}
    >
      {layers.map((layer) => (
        <m.rect
          animate={motionRect(insetRect(target, layer.inset))}
          fill={layer.fill}
          initial={motionRect(insetRect(initial, layer.inset))}
          key={`grow-${layer.key}-${bar.index}-${bar.revealEpoch}`}
          rx={Math.max(0, rx - layer.inset)}
          ry={Math.max(0, ry - layer.inset)}
          stroke={layer.stroke}
          strokeWidth={layer.strokeWidth}
          transition={enterAnim}
        />
      ))}
      <AnimatedBarLabel bar={bar} enterAnim={enterAnim} />
    </g>
  );
}

export function AnimatedBar(bar: AnimatedBarProps) {
  const enterAnim = transitionWithDelay(
    bar.enterTransition,
    bar.index * bar.staggerDelay
  );
  const layers = barLayers(bar);
  const Shape = bar.animationType === "fade" ? FadeBar : GrowBar;
  return <Shape bar={bar} enterAnim={enterAnim} layers={layers} />;
}
