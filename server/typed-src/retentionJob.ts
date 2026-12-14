import type { DeletionCounts } from './accountDeletion.js';

type RetentionStep = <T>(name: string, work: () => T | Promise<T>, fallback: T) => Promise<T>;

type RetentionOptions = {
  deletionCoordinator?: { runDue?(): DeletionCounts | null | undefined | Promise<DeletionCounts | null | undefined> } | null;
  recovery?: { prune?(): unknown } | null;
  analyticsRollupStore?: {
    prune?(options: { olderThan: number; flush: true }): unknown;
    pruneOlderThan?(olderThan: number): unknown;
  } | null;
  telemetryStore?: { prune?(olderThan: number): unknown } | null;
  backupStore?: { pruneByAge?(options: { olderThan: number }): unknown } | null;
  now?(): number;
  intervalMs?: unknown;
  analyticsRetentionMs?: unknown;
  backupRetentionMs?: unknown;
};
type RunResult = {
  deletions: DeletionCounts; analyticsPruned: number; backupsPruned: number;
  telemetryPruned: number; failures: number; skipped?: true;
};

const DEFAULT_INTERVAL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_ANALYTICS_RETENTION_MS = 365 * 24 * 60 * 60 * 1000;
const DEFAULT_BACKUP_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const MIN_ANALYTICS_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_BACKUP_RETENTION_MS = 24 * 60 * 60 * 1000;
// Node clamps a timer delay above 2^31-1 ms down to 1 ms, so an unclamped
// interval would turn a daily retention job into a hot loop.
const MAX_TIMER_MS = 2 ** 31 - 1;

// An empty, zero, negative or non-numeric setting (an empty PM2 or .env value
// arrives as "") means "use the default"; below the floor it would age out
// every backup or analytics row, including the newest.
function retentionSetting(value: unknown, fallback: number, floor: number) {
  const number = Number(value);
  return Number.isFinite(number) && number >= floor ? number : fallback;
}

export function createRetentionJob({
  deletionCoordinator, recovery, analyticsRollupStore, telemetryStore, backupStore, now = Date.now,
  intervalMs = DEFAULT_INTERVAL_MS, analyticsRetentionMs = DEFAULT_ANALYTICS_RETENTION_MS,
  backupRetentionMs = DEFAULT_BACKUP_RETENTION_MS,
}: RetentionOptions = {}) {
  let timer: ReturnType<typeof setInterval> | null = null;
  let lastRun: string | null = null;
  let running = false;
  const analyticsWindow = retentionSetting(analyticsRetentionMs, DEFAULT_ANALYTICS_RETENTION_MS, MIN_ANALYTICS_RETENTION_MS);
  const backupWindow = retentionSetting(backupRetentionMs, DEFAULT_BACKUP_RETENTION_MS, MIN_BACKUP_RETENTION_MS);

  async function pruneRollup(timestamp: number, step: RetentionStep) {
    let analyticsPruned = 0;
    // A quiet run must write its prune out: otherwise the pruned rollup only
    // exists in memory and comes back on the next restart.
    const pruneAnalytics = analyticsRollupStore?.prune;
    if (typeof pruneAnalytics === 'function') {
      analyticsPruned = await step('analytics', async () => Number(await pruneAnalytics.call(analyticsRollupStore, { olderThan: timestamp - analyticsWindow, flush: true })) || 0, 0);
    } else {
      const pruneOlderAnalytics = analyticsRollupStore?.pruneOlderThan;
      if (typeof pruneOlderAnalytics === 'function') {
        analyticsPruned = await step('analytics', async () => Number(await pruneOlderAnalytics.call(analyticsRollupStore, timestamp - analyticsWindow)) || 0, 0);
      }
    }
    return analyticsPruned;
  }

  async function pruneStores(timestamp: number, step: RetentionStep) {
    const analyticsPruned = await pruneRollup(timestamp, step);
    let backupsPruned = 0;
    const pruneBackups = backupStore?.pruneByAge;
    if (typeof pruneBackups === 'function') {
      backupsPruned = await step('backups', async () => Number(await pruneBackups.call(backupStore, { olderThan: timestamp - backupWindow })) || 0, 0);
    }
    let telemetryPruned = 0;
    const pruneTelemetry = telemetryStore?.prune;
    if (typeof pruneTelemetry === 'function') {
      telemetryPruned = await step('telemetry', async () => Number(await pruneTelemetry.call(telemetryStore, timestamp - analyticsWindow)) || 0, 0);
    }
    return { analyticsPruned, backupsPruned, telemetryPruned };
  }

  function trackRetentionSteps() {
    // Each step is isolated: one failing store must not skip the others, and
    // the failure is counted and logged instead of vanishing in the timer.
    let stepFailures = 0;
    const step = async <Result>(name: string, work: () => Result | Promise<Result>, fallback: Result): Promise<Result> => {
      try {
        return await work();
      } catch (error) {
        stepFailures += 1;
        console.error(`Retention step ${name} failed:`, (error as { message?: unknown } | null)?.message || error);
        return fallback;
      }
    };
    return { step, failureCount: () => stepFailures };
  }

  async function runOnce(): Promise<RunResult> {
    if (running) return { deletions: { processed: 0, succeeded: 0, failed: 0 }, analyticsPruned: 0, backupsPruned: 0, telemetryPruned: 0, failures: 0, skipped: true };
    running = true;
    try {
      const { step, failureCount } = trackRetentionSteps();
      const deletions = await step('deletions', async () => await deletionCoordinator?.runDue?.() || { processed: 0, succeeded: 0, failed: 0 }, { processed: 0, succeeded: 0, failed: 0 });
      await step('recovery', () => recovery?.prune?.(), 0);
      const timestamp = Number(now()) || Date.now();
      const { analyticsPruned, backupsPruned, telemetryPruned } = await pruneStores(timestamp, step);
      const failures = (Number(deletions.failed) || 0) + failureCount();
      lastRun = new Date(timestamp).toISOString();
      return { deletions, analyticsPruned, backupsPruned, telemetryPruned, failures };
    } finally {
      running = false;
    }
  }

  function start() {
    if (timer) return;
    const delay = Math.min(MAX_TIMER_MS, Math.max(60_000, Number(intervalMs) || DEFAULT_INTERVAL_MS));
    timer = setInterval(() => { runOnce().catch(() => {}); }, delay);
    timer.unref?.();
  }

  function stop() {
    if (!timer) return;
    clearInterval(timer);
    timer = null;
  }

  function status() {
    return { running: Boolean(timer), lastRunAt: lastRun };
  }

  return { runOnce, start, stop, status };
}
