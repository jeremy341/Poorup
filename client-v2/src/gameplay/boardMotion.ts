// One renderer-independent clock: interpolating tokens cannot move seats or
// alter server rule timing. The caller passes the existing shared pacing rule.
type Pacing = 'uniform' | 'accelerated';
interface WalkOptions {
  readonly path?: readonly number[];
  readonly stepMs?: number;
  readonly startedAt?: number;
  readonly now?: () => number;
  readonly pacing?: Pacing;
}
interface WalkSnapshot {
  readonly index: number;
  readonly beforeFirst: boolean;
  readonly done: boolean;
  readonly elapsed: number;
}

export function createBoardMotion(defaultStepMs: number, walkStepDurationsMs: (count: number, baseMs: number) => readonly number[]) {
  return function createWalkTimeline({ path = [], stepMs = defaultStepMs, startedAt = 0, now = Date.now, pacing = 'uniform' }: WalkOptions = {}) {
    const safePath: number[] = Array.isArray(path) ? [...path] : [];
    const start = Number.isFinite(Number(startedAt)) ? Number(startedAt) : 0;
    const step = Math.max(1, Number(stepMs) || 1);
    const accelerated = pacing === 'accelerated';
    const durations = accelerated ? walkStepDurationsMs(safePath.length, step) : safePath.map(() => step);
    let elapsedMs = 0;
    const ends = durations.map(ms => elapsedMs += ms);
    const duration = Number(stepMs) > 0 || accelerated ? (ends.at(-1) || 0) : 0;

    function completedBefore(elapsed: number): number {
      // Only a handful of board tiles are visible per walk. Counting the
      // complete step boundaries keeps exact end-at-timestamp behavior.
      for (const [index, boundary] of ends.entries()) {
        if (!(boundary <= elapsed)) return index;
      }
      return ends.length;
    }

    function snapshot(timestamp = now()): WalkSnapshot {
      if (!safePath.length) return { index: -1, beforeFirst: false, done: true, elapsed: 0 };
      const elapsed = Math.max(0, Number(timestamp) - start);
      const completedSteps = completedBefore(elapsed);
      const done = completedSteps >= safePath.length;
      const index = Math.min(safePath.length - 1, Math.max(0, completedSteps - 1));
      return { index, beforeFirst: !done && completedSteps === 0, done, elapsed };
    }

    return Object.freeze({
      path: Object.freeze(safePath),
      stepMs: step, startedAt: start, duration, accelerated, snapshot,
      // Once finished, the next boundary is still the end of the walk.
      nextBoundaryMs: (elapsed: number) => ends[Math.min(ends.length - 1, completedBefore(elapsed))] ?? 0,
      stepDurationMs: (index: number) => durations[Math.max(0, Math.min(durations.length - 1, index))] ?? step,
    });
  };
}
