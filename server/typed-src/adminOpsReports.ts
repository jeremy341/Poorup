// Read models for /admin/ops/*. Pure functions over numbers the caller measured: nothing here
// reads the clock, filesystem or socket. An unknown value is null, never a guess, and no payload
// carries a room code, nickname, account id or chat.
import crypto from 'node:crypto';
import { MAX_LATENCY_SAMPLES, MIN_PERCENTILE_SAMPLES } from './metricsRegistry.js';
import { buildBots, normalizeAnalyticsQuery } from './analyticsProjection.js';
type BotProjectionRow = ReturnType<typeof buildBots>['rows'][number];
type BotRollup = Parameters<typeof buildBots>[0];

type HealthState = 'ok' | 'unknown' | 'warn' | 'bad';
type HealthCheck = { id: string; label: string; state: HealthState; detail: string };
type ClockInput = number | Date;
type Metrics = {
  errorCount: number;
  actionCount: number;
  socketErrorCount?: number;
  restoreFailures?: number | null;
  latencySamples?: number;
  recentActionLatency?: { sampleSize?: unknown; minimumSamples?: unknown; p95Ms?: unknown; window?: unknown; maxSamples?: unknown };
  latencyP95Ms?: number | null;
  roomReconnects?: number | null;
  botFallbacks?: number | null;
};
type Backup = { configured?: boolean; fresh?: boolean; failures?: number; lastRunAt?: string | null };
type Storage = { storesLoaded?: boolean; dataDirectory?: boolean; rollup?: { loaded?: boolean; pendingWrites?: number } | null };
type Maintenance = { mode?: string; lockout?: boolean; message?: string; releaseId?: string; drainDeadline?: unknown; activeRounds?: number };
type Runtime = { uptimeSeconds?: number; sockets?: number; rooms?: number; activeRounds?: number };
type StatusOptions = {
  now?: ClockInput; runtime?: Runtime; metrics?: Metrics | null; backup?: Backup | null;
  backupIntervalMs?: number | null; storage?: Storage; maintenance?: Maintenance | null; operatorPassword?: boolean; processStartedAt?: string | null;
};
type GameProgress = {
  started?: boolean; roundNumber?: number; currentPlayerId?: string; diceRollSequence?: number;
  botDecisionSequence?: number; humanActionCount?: number; tradesCompleted?: number; auctionsCompleted?: number;
  pendingTrade?: unknown; auction?: unknown; feed?: readonly unknown[];
  players?: { isBot?: boolean; disconnected?: boolean }[]; lastEndReason?: string | null;
};
type Room = { destroyed?: boolean; game?: GameProgress; roomCode?: string; visibility?: string };
type RoomInput = Room | null | undefined;
type Timing = { firstSeenAt: number; changedAt: number; signature: string };
type ActivityOptions = { now?: () => number; key?: Parameters<typeof crypto.createHmac>[1] };
type Tracker = { idFor(room: Room): string; timings(room: Room): Timing | null };
type RoomReportOptions = { rooms?: Iterable<RoomInput>; tracker?: Tracker; now?: ClockInput; metrics?: Metrics | null };
type ProviderStatus = { active?: { label?: unknown; maxDecisionsPerGame?: number }; provider?: { state?: unknown; budgetLimit?: number } };
type BotOptions = { rollup?: BotRollup & { health?(): { pendingWrites?: number } }; range?: string; providerStatus?: ProviderStatus | null; now?: ClockInput; metrics?: Metrics | null };


// status
//
// Check thresholds (all counters are since the process started):
//   backup    ok      latest run succeeded, no failures, not overdue
//             warn    latest run succeeded but earlier runs failed, or the last
//                     run is older than two intervals plus a minute
//             bad     the latest run failed
//             unknown no backup directory configured
//   errors    ok      no unhandled server errors
//             warn    some errors
//             bad     5 or more errors and at least 5% of handled actions
//             unknown the registry has nothing to read
//   restore   ok      0 eligible room-session restore failures recorded
//             bad     1 or more
//             unknown the runtime counter is unavailable
//   latency   ok      P95 under 250 ms
//             warn    under 1000 ms
//             bad     1000 ms or more
//             unknown fewer than MIN_PERCENTILE_SAMPLES handled actions
//   storage   ok      stores loaded, analytics rollup loaded, data directory set
//             warn    no data directory (nothing is saved across restarts) or a
//                     growing queue of unsaved analytics writes
//             bad     stores or the analytics rollup are not loaded
// Overall:
//   down      storage is bad, or both errors and latency are bad
//   degraded  any other check is warn/bad, or new rounds are paused (draining
//             or maintenance)
//   healthy   otherwise. "unknown" never lowers the verdict: it is missing
//             information, not a failure.
export const LATENCY_WARN_MS = 250;
export const LATENCY_BAD_MS = 1000;
export const ERROR_BAD_COUNT = 5;
export const ERROR_BAD_RATE = 0.05;
export const PENDING_WRITES_WARN = 50;

function check(id: string, label: string, state: HealthState, detail: string): HealthCheck {
  return { id, label, state, detail };
}

// Callers pass a Date or epoch milliseconds.
function toEpochMs(now: ClockInput) {
  return now instanceof Date ? now.getTime() : Number(now);
}

function nonNegative(value: unknown) {
  return Math.max(0, Number(value) || 0);
}

function nonNegativeInt(value: unknown) {
  return Math.max(0, Math.floor(Number(value) || 0));
}

// A counter that the metrics snapshot did not supply is null, not zero.
function metricField<K extends keyof Metrics>(metrics: Metrics | null, name: K) {
  return metrics ? metrics[name] : null;
}

function minutesAgo(iso: string | null | undefined, nowMs: number) {
  const at = Date.parse(iso!);
  return Number.isFinite(at) ? Math.max(0, Math.round((nowMs - at) / 60_000)) : null;
}

function backupConfiguredCheck(backup: Backup, intervalMs: number | null, nowMs: number) {
  const failures = Math.max(0, Number(backup.failures) || 0);
  if (!backup.fresh) return check('backup', 'Backups', 'bad', `The latest backup run failed (${failures} failed run${failures === 1 ? '' : 's'} since start).`);
  const age = minutesAgo(backup.lastRunAt, nowMs);
  const overdue = typeof intervalMs === 'number' && Number.isFinite(intervalMs) && intervalMs > 0 && age !== null && age * 60_000 > intervalMs * 2 + 60_000;
  if (overdue) return check('backup', 'Backups', 'warn', `The last backup ran ${age} minutes ago, later than expected.`);
  if (failures > 0) return check('backup', 'Backups', 'warn', `The latest run succeeded; ${failures} earlier run${failures === 1 ? '' : 's'} failed since start.`);
  return check('backup', 'Backups', 'ok', age === null ? 'Backups are fresh.' : `Last backup ${age} minute${age === 1 ? '' : 's'} ago.`);
}

function backupCheck(backup: Backup | null, intervalMs: number | null, nowMs: number) {
  if (!backup?.configured) return check('backup', 'Backups', 'unknown', 'No backup directory is configured on this server.');
  return backupConfiguredCheck(backup, intervalMs, nowMs);
}

function errorsCheck(metrics: Metrics | null) {
  const label = 'Server errors';
  if (!metrics) return check('errors', label, 'unknown', 'No runtime counters are available.');
  const { errorCount, actionCount } = metrics;
  // The handled-action counter only counts socket actions, so the error rate
  // has to count socket errors as well: HTTP errors would otherwise be
  // divided by socket actions and report a rate the table never had.
  const socketErrors = Number.isFinite(metrics.socketErrorCount) ? metrics.socketErrorCount! : errorCount;
  if (socketErrors === 0) return check('errors', label, 'ok', `No unhandled errors in ${actionCount} handled action${actionCount === 1 ? '' : 's'} since start.`);
  const rate = socketErrors / Math.max(actionCount, socketErrors);
  const bad = socketErrors >= ERROR_BAD_COUNT && rate >= ERROR_BAD_RATE;
  return check('errors', label, bad ? 'bad' : 'warn', `${socketErrors} unhandled error${socketErrors === 1 ? '' : 's'} in ${actionCount} handled action${actionCount === 1 ? '' : 's'} since start.`);
}

function restoreCheck(metrics: Metrics | null) {
  const label = 'Room restores';
  if (metrics?.restoreFailures == null) return check('restore', label, 'unknown', 'Room restore failure counter is unavailable.');
  if (metrics.restoreFailures === 0) return check('restore', label, 'ok', 'No eligible room restore failures since start.');
  return check('restore', label, 'bad', `${metrics.restoreFailures} room restore failure${metrics.restoreFailures === 1 ? '' : 's'} since start.`);
}

function latencyCheck(metrics: Metrics | null) {
  const label = 'Action latency';
  const samples = metrics?.latencySamples ?? 0;
  const p95 = metrics?.latencyP95Ms ?? null;
  if (p95 === null) return check('latency', label, 'unknown', `Not enough handled actions yet (${samples} of ${MIN_PERCENTILE_SAMPLES}).`);
  const detail = `P95 ${Math.round(p95)} ms over the last ${samples} actions.`;
  if (p95 >= LATENCY_BAD_MS) return check('latency', label, 'bad', detail);
  if (p95 >= LATENCY_WARN_MS) return check('latency', label, 'warn', detail);
  return check('latency', label, 'ok', detail);
}

function storageCheck(storage: Storage) {
  const label = 'Storage';
  if (!storage?.storesLoaded) return check('storage', label, 'bad', 'Account and match stores are not loaded.');
  if (storage.rollup && storage.rollup.loaded === false) return check('storage', label, 'bad', 'The analytics rollup is not loaded.');
  if (!storage.dataDirectory) return check('storage', label, 'warn', 'No data directory is set: nothing is saved across restarts.');
  const pending = Math.max(0, Number(storage.rollup?.pendingWrites) || 0);
  if (pending > PENDING_WRITES_WARN) return check('storage', label, 'warn', `${pending} analytics writes are waiting to be saved.`);
  return check('storage', label, 'ok', 'Stores are loaded and saving.');
}

function overallState(checks: HealthCheck[], maintenance: Maintenance | null) {
  const byId = Object.fromEntries(checks.map(item => [item.id, item.state]));
  if (byId.storage === 'bad') return 'down';
  if (byId.errors === 'bad' && byId.latency === 'bad') return 'down';
  if (checks.some(item => item.state === 'bad' || item.state === 'warn')) return 'degraded';
  if (maintenance && maintenance.mode !== 'normal') return 'degraded';
  return 'healthy';
}

// A counter nothing has incremented yet is null ("not recorded yet"), not zero.
function sinceStart(metrics: Metrics | null, name: keyof Metrics) {
  const value = metrics?.[name];
  return value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Math.max(0, Math.floor(Number(value)));
}

// The registry supplies the bounded percentile with its own limits. Hand-built summaries (tests,
// other callers) get the same threshold applied to their fields rather than a bare P95.
function finiteLatency(value: unknown) {
  return value == null || !Number.isFinite(Number(value)) ? null : Number(value);
}

// A counter below its threshold is withheld on both registry and hand-built paths.
function normalizeLatencyView(source: {
  sampleSize?: unknown;
  minimumSamples?: unknown;
  p95Ms?: unknown;
  window?: unknown;
  maxSamples?: unknown;
}, defaults: { minimumSamples: number; window: string; maxSamples: number }) {
  const sampleSize = nonNegativeInt(source.sampleSize);
  const minimumSamples = nonNegativeInt(source.minimumSamples) || defaults.minimumSamples;
  const p95 = finiteLatency(source.p95Ms);
  return {
    p95Ms: sampleSize >= minimumSamples ? p95 : null,
    sampleSize,
    minimumSamples,
    window: typeof source.window === 'string' && source.window ? source.window : defaults.window,
    maxSamples: nonNegativeInt(source.maxSamples) || defaults.maxSamples,
  };
}

function recentActionLatencyView(metrics: Metrics | null) {
  const supplied = metrics?.recentActionLatency;
  const defaults = {
    minimumSamples: MIN_PERCENTILE_SAMPLES,
    window: 'recent-actions-since-process-start',
    maxSamples: MAX_LATENCY_SAMPLES,
  };
  if (supplied && typeof supplied === 'object') return normalizeLatencyView(supplied, defaults);
  return normalizeLatencyView({
    sampleSize: metrics?.latencySamples,
    p95Ms: metrics?.latencyP95Ms,
  }, defaults);
}

// operatorPassword says only whether POORUP_MAINTENANCE_PASSWORD is set; this
// view is admin-only, so the public site never learns it from here.
function maintenanceView(snapshot: Maintenance | null, operatorPassword = false) {
  const current = snapshot || {};
  return {
    mode: current.mode || 'normal',
    lockout: current.mode === 'maintenance' && current.lockout === true,
    message: current.message || '',
    releaseId: current.releaseId || '',
    drainDeadline: current.drainDeadline || null,
    activeRounds: nonNegative(current.activeRounds),
    operatorPassword: operatorPassword === true,
  };
}

function backupSummary(backup: Backup | null) {
  return {
    configured: backup?.configured === true,
    fresh: backup?.configured ? backup.fresh === true : null,
    lastRunAt: backup?.lastRunAt || null,
    failures: nonNegative(backup?.failures),
  };
}

function runtimeSummary(runtime: Runtime) {
  return {
    uptimeSeconds: nonNegativeInt(runtime.uptimeSeconds),
    sockets: nonNegativeInt(runtime.sockets),
    rooms: nonNegativeInt(runtime.rooms),
    activeRounds: nonNegativeInt(runtime.activeRounds),
  };
}

export function buildOpsStatus(options: StatusOptions = {}) {
  const { now = Date.now(), runtime = {}, metrics = null, backup = null, backupIntervalMs = null, storage = {}, maintenance = null, operatorPassword = false, processStartedAt = null } = options;
  const nowMs = toEpochMs(now);
  const checks = [
    backupCheck(backup, backupIntervalMs, nowMs),
    errorsCheck(metrics),
    restoreCheck(metrics),
    latencyCheck(metrics),
    storageCheck(storage),
  ];
  const view = maintenanceView(maintenance, operatorPassword);
  return {
    success: true,
    generatedAt: new Date(nowMs).toISOString(),
    processStartedAt,
    uptimeSeconds: nonNegativeInt(runtime.uptimeSeconds),
    scope: 'process-lifetime',
    recentActionLatency: recentActionLatencyView(metrics),
    health: {
      state: overallState(checks, view),
      checks,
      ...runtimeSummary(runtime),
      backup: backupSummary(backup),
      errorCount: metricField(metrics, 'errorCount'),
      restoreFailures: metricField(metrics, 'restoreFailures'),
      roomReconnects: sinceStart(metrics, 'roomReconnects'),
      botFallbacks: sinceStart(metrics, 'botFallbacks'),
      latencyP95Ms: metricField(metrics, 'latencyP95Ms'),
    },
    maintenance: view,
  };
}

// rooms
//
// phase       lobby     the round has not started and no round has ended here
//             playing   a round is running
//             finished  a round ended and the room has not started another
// idleSeconds seconds since the room's progress signature last changed (a roll,
//             a human action, a bot decision, a new round or turn, a trade or
//             auction finishing, a seat joining or leaving, a new feed line)
// ageSeconds  seconds since the room was first seen by the activity sweep, which
//             runs every few seconds, so it is accurate to that interval
// stalled     playing and idle for STALLED_AFTER_SECONDS or longer. A lobby
//             waiting for players or a finished table is not stalled.
export const STALLED_AFTER_SECONDS = 300;
export const ROOM_LIST_LIMIT = 200;

function progressSignature(room: RoomInput) {
  const game = room?.game || {};
  return [
    game.started === true, game.roundNumber, game.currentPlayerId, game.diceRollSequence,
    game.botDecisionSequence, game.humanActionCount, game.tradesCompleted, game.auctionsCompleted,
    Boolean(game.pendingTrade), Boolean(game.auction), game.feed?.length, game.players?.length, game.lastEndReason,
  ].join('|');
}

/**
 * Remembers when each room was first seen and when its progress last changed.
 * Rooms carry no creation timestamp of their own, so the server calls observe()
 * on a short timer. Entries are held weakly and vanish with the room.
 */
export function createRoomActivityTracker({ now = () => Date.now(), key = crypto.randomBytes(16) }: ActivityOptions = {}) {
  const seen = new WeakMap<Room, Timing>();

  function observeOne(room: RoomInput) {
    if (!room || room.destroyed) return null;
    const at = now();
    const signature = progressSignature(room);
    const record = seen.get(room);
    if (!record) {
      const fresh = { firstSeenAt: at, changedAt: at, signature };
      seen.set(room, fresh);
      return fresh;
    }
    if (record.signature !== signature) { record.signature = signature; record.changedAt = at; }
    return record;
  }

  function observe(rooms: Iterable<RoomInput>) {
    for (const room of rooms) observeOne(room);
  }

  // A one-way, per-process id. The key is random and never leaves this closure,
  // so the id cannot be turned back into (or checked against) a room code.
  function idFor(room: RoomInput) {
    const digest = crypto.createHmac('sha256', key).update(String(room?.roomCode || ''), 'utf8').digest('hex');
    return `r-${digest.slice(0, 6)}`;
  }

  return Object.freeze({ idFor, observe, timings: observeOne });
}

function roomPhase(room: Room) {
  const game = room.game || {};
  if (game.started) return 'playing';
  return game.lastEndReason ? 'finished' : 'lobby';
}

// Players still in the room: humans are seated and connected, bots are the house seats.
function seatCounts(room: Room) {
  const players = Array.isArray(room.game?.players) ? room.game.players : [];
  return {
    humans: players.filter(player => !player.isBot && !player.disconnected).length,
    bots: players.filter(player => player.isBot).length,
  };
}

function roomRow(tracker: Tracker, room: Room, timing: Timing, nowMs: number) {
  const phase = roomPhase(room);
  const { humans, bots } = seatCounts(room);
  const idleSeconds = Math.max(0, Math.floor((nowMs - timing.changedAt) / 1000));
  return {
    id: tracker.idFor(room),
    firstSeenAt: new Date(timing.firstSeenAt).toISOString(),
    phase,
    visibility: room.visibility === 'private' ? 'private' : 'public',
    humans,
    bots,
    round: phase === 'playing' ? Math.max(0, Math.floor(Number(room.game!.roundNumber) || 0)) : null,
    ageSeconds: Math.max(0, Math.floor((nowMs - timing.firstSeenAt) / 1000)),
    idleSeconds,
    stalled: phase === 'playing' && idleSeconds >= STALLED_AFTER_SECONDS,
  };
}

function roomTotals(rows: ReturnType<typeof roomRow>[]) {
  const totals = { rooms: 0, lobby: 0, playing: 0, humans: 0, bots: 0 };
  for (const row of rows) {
    totals.rooms += 1;
    totals.humans += row.humans;
    totals.bots += row.bots;
    if (row.phase === 'lobby') totals.lobby += 1;
    if (row.phase === 'playing') totals.playing += 1;
  }
  return totals;
}

export function buildOpsRooms({ rooms = [], tracker, now = Date.now(), metrics = null }: RoomReportOptions = {}) {
  const nowMs = toEpochMs(now);
  const items = [];
  for (const room of rooms) {
    if (!room || room.destroyed) continue;
    const timing = tracker!.timings(room)!;
    items.push({ firstSeenAt: timing.firstSeenAt, row: roomRow(tracker!, room, timing, nowMs) });
  }
  items.reverse();
  items.sort((a, b) => b.firstSeenAt - a.firstSeenAt);
  const rows = items.slice(0, ROOM_LIST_LIMIT).map(item => item.row);
  return {
    success: true,
    generatedAt: new Date(nowMs).toISOString(),
    totals: roomTotals(items.map(item => item.row)),
    total: items.length,
    returned: rows.length,
    limit: ROOM_LIST_LIMIT,
    // Seats that came back inside their reconnect grace since the process started.
    sinceStart: { reconnects: sinceStart(metrics, 'roomReconnects') },
    rooms: rows,
  };
}

// bots
//
// What the rollup records per bot decision (see recordBotTelemetry in
// socketRuntime.js): the room's engine (botMode ai / no-ai), a decision count, a
// fallback flag and one match marker per match.
//   decisions  AI rooms: decisions the model was actually asked.
//              no-AI rooms: every house decision.
//   fallbacks  AI rooms only: asked, but the house engine answered instead
//              (timeout, quota, cooldown, missing key, budget). Deliberate house
//              policy (no-AI rooms, auction rules) never counts. null for
//              no-AI rooms, where there is nothing to fall back from.
//   matches    matches in which that engine decided at least once. A match
//              belongs to one engine, so the rows add up to botMatches.
// Totals decisions/fallbacks/fallbackRate cover AI rooms only; botMatches covers
// both. Rows with no recorded decisions or matches predate this recording and
// are left out rather than shown as zeros. Each match contributes at most its
// last 200 decisions, so sampleSize can undercount very long matches.
const PROVIDER_STATES: Readonly<Record<string, string | undefined>> = { healthy: 'healthy', open: 'cooldown', cooldown: 'cooldown', 'quota-exhausted': 'quota-exhausted', unconfigured: 'unconfigured' };

function activeLabelOf(active: NonNullable<ProviderStatus['active']> | undefined) {
  return typeof active?.label === 'string' && active.label ? active.label : null;
}

function capPerBotOf(status: ProviderStatus | null) {
  const cap = Number(status?.active?.maxDecisionsPerGame ?? status?.provider?.budgetLimit);
  return Number.isFinite(cap) && cap > 0 ? cap : null;
}

function providerView(status: ProviderStatus | null) {
  const reported = String(status?.provider?.state || '');
  return {
    state: PROVIDER_STATES[reported] || 'unknown',
    activeLabel: activeLabelOf(status?.active),
    capPerBot: capPerBotOf(status),
  };
}

function rate(numerator: number, denominator: number) {
  return denominator > 0 ? numerator / denominator : null;
}

function providerRow(row: BotProjectionRow) {
  const decisions = nonNegative(row.fallbackRate?.denominator);
  const matches = nonNegative(row.matches);
  const aiRoom = row.botMode === 'ai';
  const fallbacks = aiRoom ? nonNegative(row.fallback) : null;
  return {
    provider: String(row.provider || 'unknown'),
    botMode: String(row.botMode || 'unknown'),
    matches,
    decisions,
    fallbacks,
    fallbackRate: aiRoom ? rate(fallbacks!, decisions) : null,
    sampleSize: decisions,
  };
}

function hasBotActivity(row: ReturnType<typeof providerRow>) {
  return row.decisions > 0 || row.matches > 0;
}

// Decision totals cover AI rooms only; they are null when no AI room reported anything.
function botTotals(providers: ReturnType<typeof providerRow>[]) {
  const aiRows = providers.filter(row => row.botMode === 'ai');
  const aiDecisions = aiRows.reduce((sum, row) => sum + row.decisions, 0);
  const aiFallbacks = aiRows.reduce((sum, row) => sum + (row.fallbacks || 0), 0);
  const hasAi = aiRows.length > 0;
  return {
    botMatches: providers.reduce((sum, row) => sum + row.matches, 0),
    decisions: hasAi ? aiDecisions : null,
    fallbacks: hasAi ? aiFallbacks : null,
    fallbackRate: hasAi ? rate(aiFallbacks, aiDecisions) : null,
    sampleSize: aiDecisions,
  };
}

// Only what the rollup can state. Provider attempts, post-attempt fallbacks, preflight skips and house-engine
// decisions are not recorded in the historical rollup, so they are not reported as null placeholders either;
// the metric definitions say so.
function oldestRollupTime(rollup: BotOptions['rollup']) {
  if (typeof rollup?.query !== 'function') return null;
  const report = rollup.query(normalizeAnalyticsQuery({})) as { quality?: { oldestAt?: unknown } } | null;
  const at = report?.quality?.oldestAt;
  return typeof at === 'string' ? at : null;
}

function aiOutcomeView(provider: ReturnType<typeof providerView>, rollup: BotOptions['rollup']) {
  let oldestAt = null;
  let pendingWrites = null;
  try {
    const health = typeof rollup?.health === 'function' ? rollup.health() : null;
    if (typeof health?.pendingWrites === 'number' && Number.isFinite(health.pendingWrites)) pendingWrites = nonNegative(health.pendingWrites);
    oldestAt = oldestRollupTime(rollup);
  } catch { /* storage reporting is best effort and never changes the report */ }
  return {
    providerState: provider?.state || 'unknown',
    durability: { pendingWrites, oldestAt },
  };
}

export function buildOpsBots({ rollup, range = 'day', providerStatus = null, now = Date.now(), metrics = null }: BotOptions = {}) {
  const nowMs = toEpochMs(now);
  const query = normalizeAnalyticsQuery({ range });
  const view = buildBots(rollup, query);
  const providers = (view.rows || []).map(providerRow).filter(hasBotActivity);
  const provider = providerView(providerStatus);
  return {
    success: true,
    range: query.range,
    generatedAt: new Date(nowMs).toISOString(),
    totals: botTotals(providers),
    providers,
    ai: aiOutcomeView(provider, rollup),
    // AI decisions answered by the house engine since the process started (a live
    // counter; the windowed numbers above come from the rollup and survive restarts).
    sinceStart: { fallbacks: sinceStart(metrics, 'botFallbacks') },
    provider,
  };
}
