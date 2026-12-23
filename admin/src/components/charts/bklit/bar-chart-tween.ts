// The value-axis domain tween of `BarChart`. Split out of `bar-chart.tsx`.
import type { ScaleLinear } from "d3-scale";
import { useMemo } from "react";
import type { ChartPhase, ChartStatus } from "./chart-phase";
import { useAnimatedYDomains } from "./use-animated-y-domains";
import { DEFAULT_Y_AXIS_ID, getPrimaryYScale } from "./y-axis-scales";
import type { YDomain } from "./y-domain-utils";

type ValueScale = ScaleLinear<number, number>;

export interface BarTweenInput {
  yScales: Record<string, ValueScale>;
  valueScale: ValueScale;
  isHorizontal: boolean;
  status: ChartStatus;
  isLoaded: boolean;
  durationMs: number;
  enabled: boolean;
}

function domainPhaseOf(status: ChartStatus, isLoaded: boolean): ChartPhase {
  if (status === "loading") {
    return "loading";
  }
  return isLoaded ? "ready" : "revealing";
}

/**
 * Data changes after the reveal tween the value domain (grid, axis labels,
 * tooltip) like the time-series charts; bars lay out on the settled scale
 * (`yDomainTargetByAxis`) and morph there with Motion.
 */
export function useTweenedYScales({
  yScales,
  valueScale,
  isHorizontal,
  status,
  isLoaded,
  durationMs,
  enabled,
}: BarTweenInput) {
  const targetDomainsByAxis = useMemo(() => {
    const domains: Record<string, YDomain> = {};
    for (const [axisId, scale] of Object.entries(yScales)) {
      domains[axisId] = scale.domain() as YDomain;
    }
    return domains;
  }, [yScales]);
  const animatedDomainsByAxis = useAnimatedYDomains({
    chartPhase: domainPhaseOf(status, isLoaded),
    durationMs,
    enabled,
    skeletonByAxis: targetDomainsByAxis,
    targetByAxis: targetDomainsByAxis,
    tweenOnTargetChange: enabled,
  });
  const liveYScales = useMemo(() => {
    if (animatedDomainsByAxis === targetDomainsByAxis) {
      return yScales;
    }
    const scales: Record<string, ValueScale> = {};
    for (const [axisId, scale] of Object.entries(yScales)) {
      const domain = animatedDomainsByAxis[axisId];
      scales[axisId] = domain ? scale.copy().domain(domain) : scale;
    }
    return scales;
  }, [animatedDomainsByAxis, targetDomainsByAxis, yScales]);
  const liveValueScale = isHorizontal
    ? (liveYScales[DEFAULT_Y_AXIS_ID] ?? valueScale)
    : getPrimaryYScale(liveYScales, valueScale);

  return { targetDomainsByAxis, liveYScales, liveValueScale };
}
