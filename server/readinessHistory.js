// A bounded, process-local ring buffer of readiness results for the Admin Desk health timeline.
//
// Each sample holds one state per check (ok | warn | fail, or null when a check could not be measured)
// plus the release id and maintenance mode at that moment. Check details are never stored: they can
// mention paths and counters, and a timeline only needs the state. History is NOT persisted: it resets
// when the process restarts, and an outage that takes the process down leaves no samples at all. A
// separate external probe is the only way to see a crash from outside; that is out of scope here.
//
// No timer exists until start() is called, and the timer is unref'd. Tests inject the clock and the
// timer functions, or call sampleNow() directly.

const DEFAULT_CAPACITY = 288;
export const MAX_CAPACITY = 1000;
export const DEFAULT_SAMPLE_MS = 60_000;
export const MIN_SAMPLE_MS = 5_000;
export const MAX_SAMPLE_MS = 3_600_000;
export const MAX_MARKERS = 64;
export const CHECK_STATES = Object.freeze(['ok', 'warn', 'fail']);

/** POORUP_READINESS_SAMPLE_MS: blank or invalid means the default, otherwise clamped to 5 s .. 1 h. */
export function readReadinessSampleMs(env = process.env) {
  const raw = env?.POORUP_READINESS_SAMPLE_MS;
  if (raw === undefined || raw === null || String(raw).trim() === '') return DEFAULT_SAMPLE_MS;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_SAMPLE_MS;
  return Math.min(MAX_SAMPLE_MS, Math.max(MIN_SAMPLE_MS, Math.floor(parsed)));
}

function cleanState(value) {
  return CHECK_STATES.includes(value) ? value : null;
}

function cleanId(value) {
  return String(value ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
}

function cleanText(value, max) {
  return String(value ?? '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, max);
}

const MODES = ['normal', 'draining', 'maintenance'];

function cleanChecks(rawChecks) {
  const checks = {};
  if (!Array.isArray(rawChecks)) return checks;
  for (const check of rawChecks.slice(0, 16)) {
    const id = cleanId(check?.id);
    if (id) checks[id] = cleanState(check.state);
  }
  return checks;
}

function cleanSample(result, at) {
  const checks = cleanChecks(result?.checks);
  const releaseId = cleanText(result?.releaseId, 80) || 'local';
  const mode = MODES.includes(result?.mode) ? result.mode : 'normal';
  return { at, state: cleanState(result?.state), checks, releaseId, mode };
}

export function createReadinessHistory({
  capacity = DEFAULT_CAPACITY,
  intervalMs = DEFAULT_SAMPLE_MS,
  now = () => Date.now(),
  setIntervalFn = globalThis.setInterval,
  clearIntervalFn = globalThis.clearInterval,
} = {}) {
  const limit = Math.max(1, Math.min(MAX_CAPACITY, Math.floor(Number(capacity)) || DEFAULT_CAPACITY));
  const interval = Math.max(MIN_SAMPLE_MS, Math.min(MAX_SAMPLE_MS, Math.floor(Number(intervalMs)) || DEFAULT_SAMPLE_MS));
  let sampler = null;
  let timer = null;
  let samples = [];
  let markers = [];
  let processStartedAt = null;
  let last = null;
  let lastSampledMs = 0;

  const nowMs = () => { const value = Number(now()); return Number.isFinite(value) ? value : Date.now(); };

  function addMarker(kind, at, releaseId, mode) {
    markers.push({ kind, at, releaseId, mode });
    if (markers.length > MAX_MARKERS) markers = markers.slice(-MAX_MARKERS);
  }

  function recordTransition(sample, sourceStartedAt) {
    const { at, releaseId, mode } = sample;
    if (!last) {
      processStartedAt = typeof sourceStartedAt === 'string' ? sourceStartedAt : at;
      addMarker('process-start', processStartedAt, releaseId, mode);
      return;
    }
    if (last.releaseId !== releaseId) addMarker('release-change', at, releaseId, mode);
    else if (last.mode !== mode) addMarker('mode-change', at, releaseId, mode);
  }

  function record(result) {
    const sample = cleanSample(result, new Date(nowMs()).toISOString());
    recordTransition(sample, last ? undefined : result?.processStartedAt);
    samples.push(sample);
    if (samples.length > limit) samples = samples.slice(-limit);
    last = sample;
    lastSampledMs = nowMs();
    return sample;
  }

  // The sampler runs the same read-only checks the status page runs. It must not throw; if it does the sample is skipped.
  function sampleNow() {
    if (typeof sampler !== 'function') return null;
    try { return record(sampler()); } catch { return null; }
  }

  function bindSampler(fn) { sampler = typeof fn === 'function' ? fn : null; }

  // A read refreshes the newest sample at most once per interval, so an idle timer (or none, as in tests) never leaves an empty timeline.
  function ensureFresh() {
    if (!samples.length || nowMs() - lastSampledMs >= interval) sampleNow();
  }

  function start() {
    if (timer || typeof setIntervalFn !== 'function') return false;
    sampleNow();
    timer = setIntervalFn(sampleNow, interval);
    timer?.unref?.();
    return true;
  }

  function stop() {
    if (!timer) return;
    clearIntervalFn(timer);
    timer = null;
  }

  function snapshot() {
    const checkIds = [...new Set(samples.flatMap(sample => Object.keys(sample.checks)))];
    return {
      capacity: limit,
      sampleIntervalMs: interval,
      processStartedAt,
      checkIds,
      samples: samples.map(sample => ({ ...sample, checks: { ...sample.checks } })),
      markers: markers.map(marker => ({ ...marker })),
    };
  }

  return Object.freeze({ bindSampler, ensureFresh, sampleNow, snapshot, start, stop });
}
