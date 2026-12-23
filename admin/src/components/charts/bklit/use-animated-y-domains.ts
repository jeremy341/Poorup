/* eslint-disable */
// Vendored from Bklit UI (https://bklit.com/r, MIT, see ./LICENSE). Changes from upstream are listed in ./README.md.
// @ts-nocheck
import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { ChartPhase } from "./chart-phase";
import { LINE_LOADING_PULSE_EASE } from "./line-loading-timing";
import {
  domainsEqual,
  isYDomainTweenPhase,
  resolveAnimatedYDestinationDomains,
  shouldTweenYDomain,
  type YDomain,
} from "./y-domain-utils";

function lerpDomain(from: YDomain, to: YDomain, progress: number): YDomain {
  return [
    from[0] + (to[0] - from[0]) * progress,
    from[1] + (to[1] - from[1]) * progress,
  ];
}

function snapDomains(
  domains: Record<string, YDomain>,
  setAnimatedByAxis: (domains: Record<string, YDomain>) => void,
  animatedRef: { current: Record<string, YDomain> }
) {
  if (domainsEqual(animatedRef.current, domains)) {
    return;
  }
  setAnimatedByAxis(domains);
  animatedRef.current = domains;
}

function tweenDomains({
  destination,
  durationMs,
  enabled,
  reducedMotion,
  animatedRef,
  setAnimatedByAxis,
  onSettled,
}: {
  destination: Record<string, YDomain>;
  durationMs: number;
  enabled: boolean;
  reducedMotion: boolean | null;
  animatedRef: { current: Record<string, YDomain> };
  setAnimatedByAxis: (domains: Record<string, YDomain>) => void;
  onSettled?: () => void;
}) {
  if (domainsEqual(animatedRef.current, destination)) {
    onSettled?.();
    return;
  }

  if (!enabled || reducedMotion) {
    snapDomains(destination, setAnimatedByAxis, animatedRef);
    onSettled?.();
    return;
  }

  const axisIds = Object.keys(destination);
  const fromSnapshot = animatedRef.current;

  let needsTween = false;
  for (const axisId of axisIds) {
    const from =
      fromSnapshot[axisId] ?? destination[axisId] ?? ([0, 100] as YDomain);
    const to = destination[axisId] ?? from;
    if (shouldTweenYDomain(from, to)) {
      needsTween = true;
      break;
    }
  }

  if (!needsTween) {
    snapDomains(destination, setAnimatedByAxis, animatedRef);
    onSettled?.();
    return;
  }

  const fromByAxis: Record<string, YDomain> = {};
  for (const axisId of axisIds) {
    fromByAxis[axisId] = fromSnapshot[axisId] ??
      destination[axisId] ?? [0, 100];
  }

  const control = animate(0, 1, {
    duration: durationMs / 1000,
    ease: [...LINE_LOADING_PULSE_EASE],
    onUpdate: (progress) => {
      const next: Record<string, YDomain> = {};
      for (const axisId of axisIds) {
        const from =
          fromByAxis[axisId] ?? destination[axisId] ?? ([0, 100] as YDomain);
        const to = destination[axisId] ?? from;
        next[axisId] = shouldTweenYDomain(from, to)
          ? lerpDomain(from, to, progress)
          : to;
      }
      animatedRef.current = next;
      setAnimatedByAxis(next);
    },
    onComplete: () => {
      snapDomains(destination, setAnimatedByAxis, animatedRef);
      onSettled?.();
    },
  });

  return control;
}

export interface UseAnimatedYDomainsOptions {
  enabled: boolean;
  durationMs: number;
  chartPhase: ChartPhase;
  skeletonByAxis: Record<string, YDomain>;
  targetByAxis: Record<string, YDomain>;
  onSettled?: () => void;
  /** When true, tweens y-domains on target changes while the chart is in the ready phase (e.g. brush zoom). */
  tweenOnTargetChange?: boolean;
}

type AnimationSettings = Omit<
  Parameters<typeof tweenDomains>[0],
  "destination" | "onSettled"
>;

interface LatestDomainInputs {
  destination: Record<string, YDomain>;
  skeleton: Record<string, YDomain>;
  target: Record<string, YDomain>;
  onSettled: (() => void) | undefined;
}

/**
 * Latest-value mirror for the effects / animation callbacks below. Synced in
 * an effect (not during render) and declared first so it is current before the
 * tween effects run in the same commit.
 */
function useLatestInputs(inputs: LatestDomainInputs) {
  const latestRef = useRef(inputs);
  useEffect(() => {
    latestRef.current = inputs;
  });
  return latestRef;
}

/** Which domains a phase snaps to; phases not listed snap nowhere. */
const PHASE_SNAP_SOURCE: Partial<Record<ChartPhase, "skeleton" | "target">> = {
  // Keep grid spacing frozen while the series exits the viewport.
  exiting: "skeleton",
  exitingReady: "target",
  loading: "skeleton",
  revealing: "target",
  ready: "target",
};

function usePhaseDomains(
  chartPhase: ChartPhase,
  latestRef: { current: LatestDomainInputs },
  animation: AnimationSettings
) {
  const { durationMs, enabled, reducedMotion } = animation;
  const prevPhaseRef = useRef(chartPhase);

  useEffect(() => {
    if (prevPhaseRef.current === chartPhase) {
      return;
    }
    prevPhaseRef.current = chartPhase;

    const source = PHASE_SNAP_SOURCE[chartPhase];
    if (source) {
      snapDomains(
        latestRef.current[source],
        animation.setAnimatedByAxis,
        animation.animatedRef
      );
      return;
    }

    if (!isYDomainTweenPhase(chartPhase)) {
      return;
    }

    const control = tweenDomains({
      ...animation,
      destination: latestRef.current.destination,
      onSettled: () => latestRef.current.onSettled?.(),
    });

    return () => control?.stop();
  }, [chartPhase, durationMs, enabled, reducedMotion]);
}

/** Target changes while the chart is live (`ready` / `revealing`). */
function useTargetDomains(
  {
    chartPhase,
    targetSignature,
    tweenOnTargetChange,
  }: {
    chartPhase: ChartPhase;
    targetSignature: string;
    tweenOnTargetChange: boolean;
  },
  latestRef: { current: LatestDomainInputs },
  animation: AnimationSettings
) {
  const { durationMs, enabled, reducedMotion } = animation;
  const prevTargetSignatureRef = useRef(targetSignature);

  useEffect(() => {
    const changed = prevTargetSignatureRef.current !== targetSignature;
    prevTargetSignatureRef.current = targetSignature;
    const inLivePhase = chartPhase === "ready" || chartPhase === "revealing";

    if (!(changed && inLivePhase)) {
      return;
    }

    if (tweenOnTargetChange && chartPhase === "ready") {
      const control = tweenDomains({
        ...animation,
        destination: latestRef.current.target,
        onSettled: () => latestRef.current.onSettled?.(),
      });

      return () => control?.stop();
    }

    snapDomains(
      latestRef.current.target,
      animation.setAnimatedByAxis,
      animation.animatedRef
    );
  }, [
    chartPhase,
    durationMs,
    enabled,
    reducedMotion,
    targetSignature,
    tweenOnTargetChange,
  ]);
}

/**
 * Only grid-tween phases and (opt-in) ready-phase target changes animate.
 * Everything else snaps.
 */
function mayTweenDomains(
  chartPhase: ChartPhase,
  {
    tweenOnTargetChange,
    enabled,
    reducedMotion,
  }: {
    tweenOnTargetChange: boolean;
    enabled: boolean;
    reducedMotion: boolean | null;
  }
): boolean {
  if (isYDomainTweenPhase(chartPhase)) {
    return true;
  }
  if (!(tweenOnTargetChange && chartPhase === "ready")) {
    return false;
  }
  return enabled && !reducedMotion;
}

export function useAnimatedYDomains({
  enabled,
  durationMs,
  chartPhase,
  skeletonByAxis,
  targetByAxis,
  onSettled,
  tweenOnTargetChange = false,
}: UseAnimatedYDomainsOptions): Record<string, YDomain> {
  const reducedMotion = useReducedMotion();
  const destinationByAxis = resolveAnimatedYDestinationDomains(
    chartPhase,
    skeletonByAxis,
    targetByAxis
  );

  const [animatedByAxis, setAnimatedByAxis] = useState(destinationByAxis);

  // Snaps are resolved during render so the new domain lands in the same commit
  // as the data (a snap from an effect would paint a frame with the old
  // y-scale, then re-render).
  const mayTween = mayTweenDomains(chartPhase, {
    tweenOnTargetChange,
    enabled,
    reducedMotion,
  });
  if (
    !mayTween &&
    animatedByAxis !== destinationByAxis &&
    !domainsEqual(animatedByAxis, destinationByAxis)
  ) {
    setAnimatedByAxis(destinationByAxis);
  }
  const animatedRef = useRef(animatedByAxis);
  const latestRef = useLatestInputs({
    destination: destinationByAxis,
    skeleton: skeletonByAxis,
    target: targetByAxis,
    onSettled,
  });

  useEffect(() => {
    animatedRef.current = animatedByAxis;
  }, [animatedByAxis]);

  const animation = {
    durationMs,
    enabled,
    reducedMotion,
    animatedRef,
    setAnimatedByAxis,
  };
  usePhaseDomains(chartPhase, latestRef, animation);
  useTargetDomains(
    {
      chartPhase,
      targetSignature: JSON.stringify(targetByAxis),
      tweenOnTargetChange,
    },
    latestRef,
    animation
  );

  return mayTween ? animatedByAxis : destinationByAxis;
}
