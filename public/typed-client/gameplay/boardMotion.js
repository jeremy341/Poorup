// Generated from client-v2/src/gameplay; do not edit.
function safeWalkPath(path) {
    return Array.isArray(path) ? [...path] : [];
}
function safeStartTime(startedAt) {
    return Number.isFinite(Number(startedAt)) ? Number(startedAt) : 0;
}
function safeStepDuration(stepMs) {
    return Math.max(1, Number(stepMs) || 1);
}
function durationsForWalk(path, step, accelerated, getDurations) {
    return accelerated ? getDurations(path.length, step) : path.map(() => step);
}
function stepBoundaries(durations) {
    let elapsed = 0;
    return durations.map(ms => elapsed += ms);
}
function completedBeforeBoundary({ boundaries, elapsed }) {
    for (const [index, boundary] of boundaries.entries()) {
        if (!(boundary <= elapsed))
            return index;
    }
    return boundaries.length;
}
function walkDuration({ requestedStepMs, accelerated, boundaries }) {
    return Number(requestedStepMs) > 0 || accelerated ? (boundaries.at(-1) || 0) : 0;
}
function walkSnapshot({ path, startedAt, boundaries, timestamp }) {
    if (!path.length)
        return { index: -1, beforeFirst: false, done: true, elapsed: 0 };
    const elapsed = Math.max(0, Number(timestamp) - startedAt);
    const completedSteps = completedBeforeBoundary({ boundaries, elapsed });
    const done = completedSteps >= path.length;
    const index = Math.min(path.length - 1, Math.max(0, completedSteps - 1));
    return { index, beforeFirst: !done && completedSteps === 0, done, elapsed };
}
export function createBoardMotion(defaultStepMs, walkStepDurationsMs) {
    return function createWalkTimeline({ path = [], stepMs = defaultStepMs, startedAt = 0, now = Date.now, pacing = 'uniform' } = {}) {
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
            nextBoundaryMs: (elapsed) => ends[Math.min(ends.length - 1, completedBeforeBoundary({ boundaries: ends, elapsed }))] ?? 0,
            stepDurationMs: (index) => durations[Math.max(0, Math.min(durations.length - 1, index))] ?? step,
        });
    };
}
