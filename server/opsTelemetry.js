// Process-local operator telemetry for the Admin Desk: the join funnel, reconnect outcomes and rate-limit pressure.
//
// Everything here is a count under a fixed, closed label set. No account id, client id, nickname, room
// code or chat can enter: callers pass an enum member (or a room object that is only used as a WeakMap
// key) and anything else is dropped. Memory is bounded: one fixed array of 5-minute bins (24 hours),
// one fixed sample ring and WeakMaps keyed by live room objects.
//
// The numbers live in memory and restart with the process. Windows are therefore capped by uptime;
// each view reports `coveredSeconds` so a screen can say "covers 12 min, server restarted".
// Nothing here writes a file, records an analytics rollup event or starts a timer.
//
// `setOpsTelemetry` wires one instance as the process-wide sink for the small recorder helpers below.
// Those helpers are no-ops until wired, so importing them into a limiter or a socket handler cannot
// change behaviour in tests that do not build an Admin Desk telemetry instance.

export const JOIN_REJECTION_REASONS = Object.freeze(['not_found', 'full', 'wrong_code', 'started', 'rate_limited', 'blocked', 'maintenance', 'other']);
export const RECONNECT_OUTCOMES = Object.freeze(['recovered_within_grace', 'grace_expired']);

// limiter -> the families it can report. Anything outside this table is dropped.
// `basis: rejections-only` is deliberate: none of these limiters records an accepted-request total,
// so no rejection *rate* (and no misleading denominator) is ever computed here.
export const RATE_LIMIT_TABLE = Object.freeze([
  { limiter: 'http_global', family: 'all_http', label: 'HTTP per-address budget' },
  { limiter: 'route_budget', family: 'recovery_request', label: 'Route budget: recovery request' },
  { limiter: 'route_budget', family: 'recovery_verify', label: 'Route budget: recovery verify and reset' },
  { limiter: 'route_budget', family: 'account_export', label: 'Route budget: account export (HTTP)' },
  { limiter: 'route_budget', family: 'profile_write', label: 'Route budget: profile write' },
  { limiter: 'route_budget', family: 'internal_token', label: 'Route budget: internal token routes' },
  { limiter: 'route_budget', family: 'analytics', label: 'Route budget: admin analytics' },
  { limiter: 'socket_event', family: 'per_socket_or_peer', label: 'Socket event budget (per socket or per address)' },
  { limiter: 'socket_event', family: 'peer_blocked', label: 'Socket events refused while an address is blocked' },
  { limiter: 'socket_handshake', family: 'admission', label: 'Socket handshake admission' },
  { limiter: 'auth_attempt', family: 'account_auth', label: 'Sign-in and sign-up attempts' },
  { limiter: 'auth_attempt', family: 'username_check', label: 'Username availability checks' },
  { limiter: 'login_lockout', family: 'sign_in', label: 'Sign-in lockout (too many failed passwords)' },
  { limiter: 'abuse_budget', family: 'room_create', label: 'Room creation budget' },
  { limiter: 'abuse_budget', family: 'account_write', label: 'Account write budget' },
  { limiter: 'abuse_budget', family: 'account_export', label: 'Account export budget (socket)' },
  { limiter: 'abuse_budget', family: 'join_failure', label: 'Failed-join budget' },
]);

export const MIN_DURATION_SAMPLES = 20;
export const MAX_DURATION_SAMPLES = 512;
export const BIN_MS = 5 * 60_000;
const BIN_COUNT = 288;
export const WINDOWS = Object.freeze({ '1h': 3_600_000, '24h': 86_400_000 });
const MAX_DURATION_MS = 7 * 86_400_000;

const rateKey = (limiter, family) => `${limiter}:${family}`;
const RATE_KEYS = new Set(RATE_LIMIT_TABLE.map(row => rateKey(row.limiter, row.family)));
const JOIN_KEYS = new Set([
  'roomCreates', 'joinSuccesses',
  ...JOIN_REJECTION_REASONS.map(reason => `reject:${reason}`),
  ...RECONNECT_OUTCOMES.map(outcome => `reconnect:${outcome}`),
]);

/**
 * Counts per closed key set, kept as lifetime totals plus a ring of fixed-width time bins.
 * `sum(windowMs)` adds the current (partial) bin and the bins before it that fit the window,
 * so a window is accurate to one bin width.
 */
export function createWindowedCounter({ keys, now = () => Date.now(), binMs = BIN_MS, binCount = BIN_COUNT } = {}) {
  const allowed = keys instanceof Set ? keys : new Set(keys);
  const totals = Object.fromEntries([...allowed].map(key => [key, 0]));
  const ring = new Array(binCount).fill(null);

  function slotNow() {
    const at = Number(now());
    return Math.floor((Number.isFinite(at) ? at : Date.now()) / binMs);
  }

  function increment(key) {
    if (!allowed.has(key)) return false;
    const slot = slotNow();
    const index = ((slot % binCount) + binCount) % binCount;
    let bin = ring[index];
    if (!bin || bin.slot !== slot) {
      bin = { slot, counts: Object.create(null) };
      ring[index] = bin;
    }
    bin.counts[key] = (bin.counts[key] || 0) + 1;
    totals[key] += 1;
    return true;
  }

  function sum(windowMs) {
    const result = Object.fromEntries([...allowed].map(key => [key, 0]));
    const span = Math.max(1, Math.min(binCount, Math.ceil(windowMs / binMs)));
    const current = slotNow();
    for (const bin of ring) {
      if (!bin || bin.slot > current || bin.slot <= current - span) continue;
      for (const [key, count] of Object.entries(bin.counts)) result[key] += count;
    }
    return result;
  }

  return Object.freeze({ increment, sum, totals: () => ({ ...totals }) });
}

function nearestRank(sortedValues, fraction) {
  const index = Math.min(sortedValues.length - 1, Math.max(0, Math.ceil(sortedValues.length * fraction) - 1));
  return sortedValues[index];
}

function durationSummary(samples) {
  const sorted = samples.map(sample => sample.ms).sort((a, b) => a - b);
  const enough = sorted.length >= MIN_DURATION_SAMPLES;
  return {
    sampleSize: sorted.length,
    minimumSamples: MIN_DURATION_SAMPLES,
    medianMs: enough ? nearestRank(sorted, 0.5) : null,
    p95Ms: enough ? nearestRank(sorted, 0.95) : null,
  };
}

// Earlier rules take precedence when the code and message describe different reasons.
const JOIN_REJECTION_RULES = [
  { reason: 'maintenance', codePrefix: 'MAINTENANCE_', text: /maintenance|paused for/i },
  { reason: 'rate_limited', code: 'RATE_LIMITED', text: /too many|rate limit/i },
  { reason: 'blocked', code: 'ACCOUNT_DELETION_PENDING', text: /vote-kick|deletion is pending/i },
  { reason: 'not_found', text: /room not found|no longer exists|invite is no longer valid/i },
  { reason: 'wrong_code', text: /room code|private room code|code is already in use|invalid code|wrong code/i },
  { reason: 'full', text: /\bfull\b/i },
  { reason: 'started', text: /already in progress|already started|has already started/i },
];

function matchesRejectionRule(rule, text, kind) {
  return kind === rule.code || (rule.codePrefix && kind.startsWith(rule.codePrefix)) || rule.text.test(text);
}

/** Maps a join refusal (its text and optional code) onto the closed reason set. */
export function classifyJoinRejection({ error = '', code = '' } = {}) {
  const text = String(error || '');
  const kind = String(code || '');
  return JOIN_REJECTION_RULES.find(rule => matchesRejectionRule(rule, text, kind))?.reason ?? 'other';
}

function safely(run) {
  try { return run(); } catch { return undefined; }
}

export function createOpsTelemetry({ now = () => Date.now(), binMs = BIN_MS, binCount = BIN_COUNT, maxDurationSamples = MAX_DURATION_SAMPLES } = {}) {
  const startedAtMs = Number(now()) || Date.now();
  const funnel = createWindowedCounter({ keys: JOIN_KEYS, now, binMs, binCount });
  const pressure = createWindowedCounter({ keys: RATE_KEYS, now, binMs, binCount });
  const durations = [];
  const createdAt = new WeakMap();
  const counted = new WeakSet();
  const durationCap = Math.max(1, Math.min(MAX_DURATION_SAMPLES, Math.floor(Number(maxDurationSamples) || MAX_DURATION_SAMPLES)));

  const nowMs = () => { const value = Number(now()); return Number.isFinite(value) ? value : Date.now(); };
  const uptimeSeconds = () => Math.max(0, Math.floor((nowMs() - startedAtMs) / 1000));
  const processInfo = () => ({
    processStartedAt: new Date(startedAtMs).toISOString(),
    uptimeSeconds: uptimeSeconds(),
  });

  function recordRoomCreated(room) {
    return safely(() => {
      funnel.increment('roomCreates');
      if (room && typeof room === 'object') createdAt.set(room, nowMs());
    });
  }

  // A room's first round only: the lobby-to-start time of a restarted table would measure rematch banter, not onboarding.
  function recordRoundStarted(room) {
    return safely(() => {
      if (!room || typeof room !== 'object' || counted.has(room)) return;
      counted.add(room);
      const created = createdAt.get(room);
      if (!Number.isFinite(created)) return;
      const ms = Math.min(MAX_DURATION_MS, Math.max(0, nowMs() - created));
      durations.push({ at: nowMs(), ms });
      if (durations.length > durationCap) durations.splice(0, durations.length - durationCap);
    });
  }

  function recordJoinSuccess() { return safely(() => funnel.increment('joinSuccesses')); }

  function recordJoinRejection(reason) {
    return safely(() => funnel.increment(`reject:${JOIN_REJECTION_REASONS.includes(reason) ? reason : 'other'}`));
  }

  function recordReconnect(outcome) {
    return safely(() => RECONNECT_OUTCOMES.includes(outcome) && funnel.increment(`reconnect:${outcome}`));
  }

  function recordRateLimit(limiter, family) {
    return safely(() => pressure.increment(rateKey(limiter, family)));
  }

  function funnelView(counts, samples, coveredSeconds) {
    const rejections = Object.fromEntries(JOIN_REJECTION_REASONS.map(reason => [reason, counts[`reject:${reason}`]]));
    return {
      coveredSeconds,
      roomCreates: counts.roomCreates,
      joinSuccesses: counts.joinSuccesses,
      joinRejections: { ...rejections, total: Object.values(rejections).reduce((sum, value) => sum + value, 0) },
      reconnects: Object.fromEntries(RECONNECT_OUTCOMES.map(outcome => [outcome, counts[`reconnect:${outcome}`]])),
      lobbyToFirstRound: durationSummary(samples),
    };
  }

  function joinFunnel() {
    const uptime = uptimeSeconds();
    const current = nowMs();
    const windows = Object.fromEntries(Object.entries(WINDOWS).map(([name, ms]) => [
      name,
      funnelView(funnel.sum(ms), durations.filter(sample => current - sample.at < ms), Math.min(ms / 1000, uptime)),
    ]));
    return {
      success: true,
      ...processInfo(),
      scope: 'process-lifetime',
      windows: { ...windows, processLifetime: funnelView(funnel.totals(), durations, uptime) },
    };
  }

  function rateLimits() {
    const uptime = uptimeSeconds();
    const lifetime = pressure.totals();
    const byWindow = Object.fromEntries(Object.entries(WINDOWS).map(([name, ms]) => [name, pressure.sum(ms)]));
    const rows = RATE_LIMIT_TABLE.map(({ limiter, family, label }) => {
      const key = rateKey(limiter, family);
      return { limiter, family, label, rejections: { '1h': byWindow['1h'][key], '24h': byWindow['24h'][key], processLifetime: lifetime[key] } };
    });
    const total = name => rows.reduce((sum, row) => sum + row.rejections[name], 0);
    return {
      success: true,
      ...processInfo(),
      scope: 'process-lifetime',
      basis: 'rejections-only',
      denominatorNote: 'Rejection counts only. No accepted-request total is recorded, so no rejection rate is computed.',
      windowCoverageSeconds: { '1h': Math.min(3600, uptime), '24h': Math.min(86_400, uptime) },
      limiters: rows,
      totals: { '1h': total('1h'), '24h': total('24h'), processLifetime: total('processLifetime') },
    };
  }

  return Object.freeze({
    joinFunnel, rateLimits, processInfo,
    recordJoinRejection, recordJoinSuccess, recordRateLimit,
    recordReconnect, recordRoomCreated, recordRoundStarted,
  });
}

// ── Process-wide recorder seam ──
// Limiters and socket handlers call the no-op helpers below. server.js wires the one real instance
// once; every other consumer (including unit tests) stays inert unless it opts in.
let sink = null;
export function setOpsTelemetry(instance) {
  sink = instance && typeof instance === 'object' ? instance : null;
}
export function noteRateLimit(limiter, family) {
  try { sink?.recordRateLimit?.(limiter, family); } catch { /* telemetry never changes a refusal */ }
}
export function noteRoomCreated(room) {
  try { sink?.recordRoomCreated?.(room); } catch { /* telemetry never changes room creation */ }
}
export function noteRoundStarted(room) {
  try { sink?.recordRoundStarted?.(room); } catch { /* telemetry never changes a round start */ }
}
export function noteJoinSuccess() {
  try { sink?.recordJoinSuccess?.(); } catch { /* telemetry never changes a join */ }
}
export function noteJoinRejection(error, code) {
  try { sink?.recordJoinRejection?.(classifyJoinRejection({ error, code })); } catch { /* telemetry never changes a refusal */ }
}
export function noteReconnect(outcome) {
  try { sink?.recordReconnect?.(outcome); } catch { /* telemetry never changes a reconnect */ }
}
