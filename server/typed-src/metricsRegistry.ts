const METRIC_TYPES = Object.freeze({
  'active-sockets': 'gauge',
  'active-rooms': 'gauge',
  'active-rounds': 'gauge',
  'room-reconnects': 'counter',
  'restore-failures': 'counter',
  'action-latency-ms': 'counter',
  'error-count': 'counter',
  'bot-fallbacks': 'counter',
  'maintenance-transitions': 'counter',
  'backup-failures': 'counter',
  // server.js already counts handshake rejections; without an entry here the
  // registry silently dropped them.
  'socket-admission-rejections': 'counter',
} as const);

const ALLOWED_LABELS = new Set(['scope', 'source', 'state', 'phase', 'provider', 'action']);
const MAX_LABEL_LENGTH = 40;
const MAX_VALUE = 1_000_000_000;
const SNAPSHOT_RANGES = ['hour', 'day', 'week', 'month'];

// Bounded history the plain counters cannot answer. Latency keeps the most recent samples so a percentile is possible; the connection
// gauge keeps one maximum per hour so "peak in the last 24 hours" is possible. Both live in memory and restart with the process.
const SAMPLED_COUNTERS = new Set(['action-latency-ms']);
const PEAK_GAUGES = new Set(['active-sockets']);
const MAX_SAMPLES = 1024;
const HOUR_MS = 3_600_000;
const PEAK_WINDOW_HOURS = 24;

type MetricType = typeof METRIC_TYPES[keyof typeof METRIC_TYPES];
type Labels = Record<string, string>;
type Series = { count: number; total: number };
type MetricEntry = {
  type: MetricType; labels: Labels; count: number; total: number; last: number;
  min: number | null; max: number | null; value: number; updatedAt: string;
  byLabels?: Record<string, Series>;
};
type MetricRead = { count?: unknown; value?: unknown; byLabels?: Record<string, { count?: unknown } | null> };
type Quantile = { value: number | null; sampleSize: number };
type RuntimeRegistry = {
  snapshotMetrics?(range: string): { metrics?: Record<string, MetricRead | null> };
  quantile?(name: string, fraction: number): Quantile;
  peak?(name: string): number | null;
};
type MeasuringRegistry = {
  recordMetric(name: string, value: number, labels: Labels): unknown;
  incrementMetric(name: string, labels: Labels): unknown;
};
type Thenable<T> = {
  then(resolve: (value: unknown) => unknown, reject: (error: unknown) => never): T;
};
type RegistryOptions = { now?: () => unknown; maxMetrics?: number };
function isThenable<T>(result: T): result is T & Thenable<T> {
  return Boolean(result && typeof (result as Partial<Thenable<T>>).then === 'function');
}

function boundedValue(value: unknown) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(-MAX_VALUE, Math.min(MAX_VALUE, number));
}

function sanitizeLabelEntry(entry: readonly [string, unknown]): [string, string] | null {
  const [key, value] = entry;
  if (!ALLOWED_LABELS.has(key) || typeof value !== 'string') return null;
  const clean = value.replace(/[<>]/g, '').trim().slice(0, MAX_LABEL_LENGTH);
  return clean ? [key, clean] : null;
}

function isLabelRecord(labels: unknown): labels is Record<string, unknown> {
  return Boolean(labels) && typeof labels === 'object' && !Array.isArray(labels);
}

function sanitizeLabels(labels: unknown = {}): Labels {
  if (!isLabelRecord(labels)) return {};
  const entries = Object.entries(labels).map(sanitizeLabelEntry).filter((entry): entry is [string, string] => entry !== null);
  return Object.fromEntries(entries);
}

function seriesKey(labels: unknown = {}) {
  return JSON.stringify(sanitizeLabels(labels));
}

function timestamp(now: () => unknown) {
  const value = now();
  const date = value instanceof Date ? value : new Date(value as string | number);
  return Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString();
}

function nowMilliseconds(now: () => unknown) {
  const value = now();
  const ms = value instanceof Date ? value.getTime() : Number(value);
  return Number.isFinite(ms) ? ms : 0;
}

export function createMetricsRegistry({ now = () => Date.now(), maxMetrics = 64 }: RegistryOptions = {}) {
  const metrics = new Map<string, MetricEntry>();
  const samples = new Map<string, number[]>();
  const peaks = new Map<string, Map<number, number>>();
  const limit = Math.max(1, Math.min(256, Math.floor(Number(maxMetrics) || 64)));

  function ensureEntry(name: string, labels: unknown) {
    if (!Object.prototype.hasOwnProperty.call(METRIC_TYPES, name)) return null;
    if (!metrics.has(name) && metrics.size >= limit) return null;
    if (!metrics.has(name)) {
      metrics.set(name, {
        type: METRIC_TYPES[name as keyof typeof METRIC_TYPES],
        labels: sanitizeLabels(labels),
        count: 0,
        total: 0,
        last: 0,
        min: null,
        max: null,
        value: 0,
        updatedAt: timestamp(now),
      });
    }
    return metrics.get(name);
  }

  function recordSeries(entry: MetricEntry, labels: unknown, safeValue: number) {
    // Per-label breakdown: a single entry must never silently merge counts
    // recorded under different label sets. Cap series to bound memory.
    const series = seriesKey(labels);
    entry.byLabels ||= {};
    if (!entry.byLabels[series] && Object.keys(entry.byLabels).length < 16) {
      entry.byLabels[series] = { count: 0, total: 0 };
    }
    if (entry.byLabels[series]) {
      entry.byLabels[series].count += 1;
      entry.byLabels[series].total = boundedValue(entry.byLabels[series].total + safeValue);
    }
  }

  function recordMetric(name: string, value: unknown = 1, labels: unknown = {}) {
    const entry = ensureEntry(name, labels);
    if (!entry || entry.type !== 'counter') return null;
    const safeValue = boundedValue(value);
    recordSeries(entry, labels, safeValue);
    entry.labels = sanitizeLabels(labels);
    entry.count += 1;
    entry.total = boundedValue(entry.total + safeValue);
    entry.last = safeValue;
    entry.min = entry.min == null ? safeValue : Math.min(entry.min, safeValue);
    entry.max = entry.max == null ? safeValue : Math.max(entry.max, safeValue);
    entry.updatedAt = timestamp(now);
    if (SAMPLED_COUNTERS.has(name)) {
      const ring = samples.get(name) || [];
      ring.push(safeValue);
      if (ring.length > MAX_SAMPLES) ring.splice(0, ring.length - MAX_SAMPLES);
      samples.set(name, ring);
    }
    return { ...entry, labels: { ...entry.labels } };
  }

  function incrementMetric(name: string, labels: unknown = {}) {
    return recordMetric(name, 1, labels);
  }

  // Make counters with a known process-start baseline visible as zero without
  // recording a synthetic observation in their event count.
  function initializeCounter(name: string, labels: unknown = {}) {
    const entry = ensureEntry(name, labels);
    if (!entry || entry.type !== 'counter') return null;
    return { ...entry, labels: { ...entry.labels } };
  }

  function setMetric(name: string, value: unknown = 0, labels: unknown = {}) {
    const entry = ensureEntry(name, labels);
    if (!entry || entry.type !== 'gauge') return null;
    entry.labels = sanitizeLabels(labels);
    entry.value = boundedValue(value);
    entry.last = entry.value;
    entry.updatedAt = timestamp(now);
    if (PEAK_GAUGES.has(name)) notePeak(name, entry.value);
    return { ...entry, labels: { ...entry.labels } };
  }

  function notePeak(name: string, value: number) {
    const hour = Math.floor(nowMilliseconds(now) / HOUR_MS);
    const bins = peaks.get(name) || new Map<number, number>();
    bins.set(hour, Math.max(bins.get(hour) ?? value, value));
    bins.forEach((_max, binHour) => { if (binHour <= hour - PEAK_WINDOW_HOURS) bins.delete(binHour); });
    peaks.set(name, bins);
  }

  // Percentile over the most recent values (at most MAX_SAMPLES), not a time window: a quiet server reports older actions, a busy one
  // only the latest. sampleSize lets callers refuse a number built on a handful of values.
  function quantile(name: string, fraction = 0.95): Quantile {
    const ring = samples.get(name) || [];
    if (!ring.length) return { value: null, sampleSize: 0 };
    const sorted = [...ring].sort((a, b) => a - b);
    const q = Math.min(1, Math.max(0, Number(fraction) || 0));
    const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * q) - 1));
    return { value: sorted[index], sampleSize: sorted.length };
  }

  // Highest value a gauge held in the last 24 hourly bins, or null when it has
  // not been set since the process started.
  function peak(name: string) {
    const bins = peaks.get(name);
    if (!bins || !bins.size) return null;
    const hour = Math.floor(nowMilliseconds(now) / HOUR_MS);
    let best: number | null = null;
    bins.forEach((max, binHour) => {
      if (binHour <= hour - PEAK_WINDOW_HOURS) return;
      best = best === null ? max : Math.max(best, max);
    });
    return best;
  }

  function snapshotMetrics(range: unknown = 'hour') {
    // Live gauges only: no retention windows are kept, so every range
    // returns the current snapshot. Documented (not silently windowed).
    // 'season' is a retired alias for the 30 day window.
    const requested = String(range) === 'season' ? 'month' : String(range);
    const safeRange = SNAPSHOT_RANGES.includes(requested) ? requested : 'hour';
    const output: Record<string, MetricEntry> = {};
    metrics.forEach((entry, name) => {
      output[name] = { ...entry, labels: { ...entry.labels } };
    });
    return { range: safeRange, generatedAt: timestamp(now), metrics: output };
  }

  function reset() {
    metrics.clear();
    samples.clear();
    peaks.clear();
  }

  return Object.freeze({ incrementMetric, initializeCounter, peak, quantile, recordMetric, reset, setMetric, snapshotMetrics });
}

/**
 * Wraps an event handler so each call records its duration (action-latency-ms) and each throw or rejected promise counts
 * as an unhandled error (error-count). The wrapper returns what the handler returns and rethrows what it throws.
 */
export function instrumentHandler<This, Args extends unknown[], Result>(
  registry: MeasuringRegistry, handler: (this: This, ...args: Args) => Result, clock = () => performance.now(),
) {
  return function instrumented(this: This, ...args: Args): Result {
    const startedAt = clock();
    const finish = (failed: boolean) => {
      try {
        registry.recordMetric('action-latency-ms', Math.max(0, clock() - startedAt), { scope: 'socket' });
        if (failed) registry.incrementMetric('error-count', { source: 'socket' });
      } catch { /* metrics must never affect a player's action */ }
    };
    let result: Result;
    try {
      result = handler.apply(this, args);
    } catch (error) {
      finish(true);
      throw error;
    }
    if (isThenable(result)) {
      return result.then((value) => { finish(false); return value; }, (error) => { finish(true); throw error; });
    }
    finish(false);
    return result;
  };
}

// Fewer values than this is not a percentile worth showing.
export const MIN_PERCENTILE_SAMPLES = 20;
export const MAX_LATENCY_SAMPLES = MAX_SAMPLES;

/**
 * HTTP request failures and failed player actions share the error-count counter. The socket error rate has its own
 * denominator (player actions handled), so the two sources are counted apart.
 */
function countErrorSource(entry: MetricRead | null | undefined, source: string) {
  const byLabels = entry?.byLabels;
  if (!byLabels || typeof byLabels !== 'object') return 0;
  let total = 0;
  Object.entries(byLabels).forEach(([series, values]) => {
    let labels: { source?: unknown } | null;
    try { labels = JSON.parse(series); } catch { return; }
    if (!labels || typeof labels !== 'object' || labels.source !== source) return;
    total += Math.max(0, Number(values?.count) || 0);
  });
  return total;
}

/**
 * The live numbers the admin console reads, in one place so the status route and analytics KPIs cannot disagree.
 * Everything is since process start; a value the registry cannot know is null, never zero.
 */
function gaugeValue(metrics: Record<string, MetricRead | null>, name: string) {
  const entry = metrics[name];
  return entry && Number.isFinite(Number(entry.value)) ? Number(entry.value) : null;
}

function counterValue(metrics: Record<string, MetricRead | null>, name: string) {
  return metrics[name] ? Math.max(0, Number(metrics[name]?.count) || 0) : null;
}

function latencySummary(registry: RuntimeRegistry | null | undefined) {
  const latency = typeof registry?.quantile === 'function' ? registry.quantile('action-latency-ms', 0.95) : { value: null, sampleSize: 0 };
  const enoughSamples = latency.sampleSize >= MIN_PERCENTILE_SAMPLES && Number.isFinite(latency.value);
  return { p95Ms: enoughSamples ? latency.value : null, sampleSize: latency.sampleSize };
}

export function summarizeRuntimeMetrics(registry: RuntimeRegistry | null | undefined) {
  const metrics = registry?.snapshotMetrics?.('hour')?.metrics;
  if (!metrics || typeof metrics !== 'object') return null;
  const latency = latencySummary(registry);
  const counter = (name: string) => counterValue(metrics, name);
  const totalErrors = counter('error-count') ?? 0;
  const httpErrorCount = countErrorSource(metrics['error-count'], 'http');
  return {
    activeSockets: gaugeValue(metrics, 'active-sockets'),
    activeRooms: gaugeValue(metrics, 'active-rooms'),
    activeRounds: gaugeValue(metrics, 'active-rounds'),
    peakSockets24h: typeof registry?.peak === 'function' ? registry.peak('active-sockets') : null,
    actionCount: counter('action-latency-ms') ?? 0,
    errorCount: totalErrors,
    // The failures of a player action, without the HTTP request failures that
    // share the counter.
    socketErrorCount: Math.max(0, totalErrors - httpErrorCount),
    httpErrorCount,
    restoreFailures: counter('restore-failures'),
    // Null until the first event: a counter nothing has incremented is "not recorded yet", never a measured zero.
    roomReconnects: counter('room-reconnects'),
    botFallbacks: counter('bot-fallbacks'),
    latencyP95Ms: latency.p95Ms,
    latencySamples: latency.sampleSize,
    recentActionLatency: {
      p95Ms: latency.p95Ms,
      sampleSize: latency.sampleSize,
      minimumSamples: MIN_PERCENTILE_SAMPLES,
      window: 'recent-actions-since-process-start',
      maxSamples: MAX_LATENCY_SAMPLES,
    },
  };
}

export { METRIC_TYPES };
