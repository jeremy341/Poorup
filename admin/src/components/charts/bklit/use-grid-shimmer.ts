/* eslint-disable */
// Vendored from Bklit UI (https://bklit.com/r, MIT, see ./LICENSE). Changes from upstream are listed in ./README.md.
// @ts-nocheck
import {
  animate,
  type MotionValue,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import { useEffect } from "react";
import {
  LINE_LOADING_LOOP_PAUSE_MS,
  LINE_LOADING_PULSE_CYCLE_S,
  LINE_LOADING_PULSE_EASE,
} from "./line-loading-timing";

export interface UseGridShimmerOptions {
  innerWidth: number;
  shimmer: boolean;
  shimmerLength: number;
  shimmerSpeed: number;
  shimmerSync: boolean;
  /** When false, shimmer animation is paused (e.g. during exit transition). */
  active: boolean;
  /** Run a single synced sweep (loading → ready handoff). */
  oneShot?: boolean;
}

interface Sweep {
  progress: MotionValue<number>;
  cycleS: number;
}

/** One sweep, half a cycle long (loading → ready handoff). */
function runOneShotSweep({ progress, cycleS }: Sweep) {
  progress.set(0);
  const controls = animate(progress, 1, {
    duration: cycleS / 2,
    ease: [...LINE_LOADING_PULSE_EASE],
  });
  return () => controls?.stop();
}

/** Sweeps separated by a pause, in step with the loading line pulse. */
function runSyncedLoop({ progress, cycleS }: Sweep) {
  let cancelled = false;
  let timeoutId: number | undefined;
  let controls: ReturnType<typeof animate> | undefined;

  const runSyncedCycle = () => {
    if (cancelled) {
      return;
    }

    progress.set(0);
    controls = animate(progress, 1, {
      duration: cycleS,
      ease: [...LINE_LOADING_PULSE_EASE],
      onComplete: () => {
        if (cancelled) {
          return;
        }
        timeoutId = window.setTimeout(
          runSyncedCycle,
          LINE_LOADING_LOOP_PAUSE_MS
        );
      },
    });
  };

  runSyncedCycle();
  return () => {
    cancelled = true;
    controls?.stop();
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
    }
  };
}

function runRepeatingSweep({ progress, cycleS }: Sweep) {
  progress.set(0);
  const controls = animate(progress, 1, {
    duration: cycleS,
    repeat: Number.POSITIVE_INFINITY,
    ease: [...LINE_LOADING_PULSE_EASE],
  });
  return () => controls?.stop();
}

function pickSweep(shimmerSync: boolean, oneShot: boolean) {
  if (!shimmerSync) {
    return runRepeatingSweep;
  }
  return oneShot ? runOneShotSweep : runSyncedLoop;
}

export function useGridShimmer({
  innerWidth,
  shimmer,
  shimmerLength,
  shimmerSpeed,
  shimmerSync,
  active,
  oneShot = false,
}: UseGridShimmerOptions) {
  const progress = useMotionValue(0);
  const reducedMotion = useReducedMotion();
  const shimmerCycleS =
    LINE_LOADING_PULSE_CYCLE_S / Math.max(shimmerSpeed, 0.1);
  const shimmerEnabled =
    active && shimmer && reducedMotion !== true && innerWidth > 0;

  useEffect(() => {
    if (!shimmerEnabled) {
      return;
    }
    const sweep = pickSweep(shimmerSync, oneShot);
    return sweep({ progress, cycleS: shimmerCycleS });
  }, [oneShot, progress, shimmerCycleS, shimmerEnabled, shimmerSync]);

  const shimmerX = useTransform(
    progress,
    (value) => -shimmerLength + value * (innerWidth + shimmerLength * 2)
  );
  const shimmerTransform = useTransform(shimmerX, (x) => `translate(${x}, 0)`);

  return { shimmerEnabled, shimmerTransform };
}
