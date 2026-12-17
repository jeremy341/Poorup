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

type StepDurations = (count: number, baseMs: number) => readonly number[];

function safeWalkPath(path: readonly number[]) {
  return Array.isArray(path) ? [...path] : [];
}

function safeStartTime(startedAt: number) {
  return Number.isFinite(Number(startedAt)) ? Number(startedAt) : 0;
}

function safeStepDuration(stepMs: number) {
  return Math.max(1, Number(stepMs) || 1);
}

function durationsForWalk(path: readonly number[], step: number, accelerated: boolean, getDurations: StepDurations) {
  return accelerated ? getDurations(path.length, step) : path.map(() => step);
}

function stepBoundaries(durations: readonly number[]) {
  let elapsed = 0;
  return durations.map(ms => elapsed += ms);
}

function completedBeforeBoundary({ boundaries, elapsed }: { readonly boundaries: readonly number[]; readonly elapsed: number }) {
  for (const [index, boundary] of boundaries.entries()) {
    if (!(boundary <= elapsed)) return index;
  }
  return boundaries.length;
}

function walkDuration({ requestedStepMs, accelerated, boundaries }: { readonly requestedStepMs: number; readonly accelerated: boolean; readonly boundaries: readonly number[] }) {
  return Number(requestedStepMs) > 0 || accelerated ? (boundaries.at(-1) || 0) : 0;
}

function walkSnapshot({ path, startedAt, boundaries, timestamp }: { readonly path: readonly number[]; readonly startedAt: number; readonly boundaries: readonly number[]; readonly timestamp: number }): WalkSnapshot {
  if (!path.length) return { index: -1, beforeFirst: false, done: true, elapsed: 0 };
  const elapsed = Math.max(0, Number(timestamp) - startedAt);
  const completedSteps = completedBeforeBoundary({ boundaries, elapsed });
  const done = completedSteps >= path.length;
  const index = Math.min(path.length - 1, Math.max(0, completedSteps - 1));
  return { index, beforeFirst: !done && completedSteps === 0, done, elapsed };
}

export function createBoardMotion(defaultStepMs: number, walkStepDurationsMs: StepDurations) {
  return function createWalkTimeline({ path = [], stepMs = defaultStepMs, startedAt = 0, now = Date.now, pacing = 'uniform' }: WalkOptions = {}) {
    const safePath = safeWalkPath(path);
    const start = safeStartTime(startedAt);
    const step = safeStepDuration(stepMs);
    const accelerated = pacing === 'accelerated';
    const durations = durationsForWalk(safePath, step, accelerated, walkStepDurationsMs);
    const ends = stepBoundaries(durations);
    const duration = walkDuration({ requestedStepMs: stepMs, accelerated, boundaries: ends });
    const snapshot = (timestamp = now()) => walkSnapshot({ path: safePath, startedAt: start, boundaries: ends, timestamp });

    return Object.freeze({
      path: Object.freeze(safePath),
      stepMs: step, startedAt: start, duration, accelerated, snapshot,
      // Once finished, the next boundary is still the end of the walk.
      nextBoundaryMs: (elapsed: number) => ends[Math.min(ends.length - 1, completedBeforeBoundary({ boundaries: ends, elapsed }))] ?? 0,
      stepDurationMs: (index: number) => durations[Math.max(0, Math.min(durations.length - 1, index))] ?? step,
    });
  };
}
