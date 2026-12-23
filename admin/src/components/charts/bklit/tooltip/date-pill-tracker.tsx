// Vendored from Bklit UI (https://bklit.com/r, MIT, see ../LICENSE). Split out of ./chart-tooltip.tsx.
import { m, useReducedMotion, useSpring } from "motion/react";
import { type CSSProperties, useEffect, useEffectEvent } from "react";
import { type SpringConfig, useChartConfig } from "../chart-config-context";
import type { ChartTooltipProps } from "./chart-tooltip";
import {
  DateTicker,
  type DateTickerAnimation,
  type DateTickerVariant,
} from "./date-ticker";
import {
  resolveDatePillVelocity,
  useVelocityStretch,
} from "./use-velocity-stretch";

interface DatePillTrackerProps {
  enabled: boolean;
  visible: boolean;
  labels: string[];
  currentIndex: number;
  xWithMargin: number;
  discreteInteraction: boolean;
  springConfig?: SpringConfig;
  point?: Record<string, unknown>;
  animation?: DateTickerAnimation;
  className?: string;
  style?: CSSProperties;
  render?: ChartTooltipProps["datePill"];
  variant?: DateTickerVariant;
  velocity?: ChartTooltipProps["datePillVelocity"];
}

// Inner-only-on-visible so `useSpring` initializes at the real cursor x
// instead of `margin.left` on first hover.
export function DatePillTracker(props: DatePillTrackerProps) {
  if (!(props.enabled && props.visible && props.labels.length > 0)) {
    return null;
  }
  return <DatePillTrackerInner {...props} />;
}

function DatePillTrackerInner({
  labels,
  currentIndex,
  xWithMargin,
  discreteInteraction,
  springConfig,
  visible,
  point,
  animation,
  className,
  style,
  render,
  variant,
  velocity,
}: DatePillTrackerProps) {
  const { tooltipSpring } = useChartConfig();
  const reduceMotion = useReducedMotion() === true;
  const effectiveSpring = springConfig ?? tooltipSpring;
  const animatedX = useSpring(xWithMargin, effectiveSpring);
  const swell = useVelocityStretch(
    animatedX,
    reduceMotion || discreteInteraction
      ? null
      : resolveDatePillVelocity(velocity)
  );

  if (!discreteInteraction) {
    animatedX.set(xWithMargin);
  }

  // Jump the animatedX when the pill mounts or the visible prop changes.
  const syncToCursor = useEffectEvent(() => {
    animatedX.set(xWithMargin);
  });
  useEffect(() => {
    syncToCursor();
  }, [animatedX, visible]);

  return (
    <m.div
      className="pointer-events-none absolute z-50 w-max"
      style={{
        left: discreteInteraction ? xWithMargin : animatedX,
        transform: "translateX(-50%)",
        bottom: 4,
      }}
    >
      <m.div style={{ scaleX: swell.scaleX, scaleY: swell.scaleY }}>
        {render && point ? (
          render({
            label: labels[currentIndex] ?? "",
            index: currentIndex,
            point,
          })
        ) : (
          <DateTicker
            animation={animation}
            className={className}
            currentIndex={currentIndex}
            labels={labels}
            style={style}
            variant={variant}
            visible={visible}
          />
        )}
      </m.div>
    </m.div>
  );
}
