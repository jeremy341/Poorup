// /admin/ops/*: the operator console's server surface. Same guard as
// /admin/ai/* (session, admin allow-list, same-origin, write rate limit) and
// every response is no-store, including the 401/403 refusals.
import { buildOpsMetricDefinitions } from '../opsMetricDefinitions.js';
import { DEFAULT_SAMPLE_MS, type ReadinessHistory } from '../readinessHistory.js';
import type { OpsTelemetry } from '../opsTelemetry.js';
import type { AdminGuardOptions, AdminRequest } from './adminOpsGuard.js';
import { captureMcpActions, type RegisterMcpAction } from './adminMcpActions.js';
import type { HttpRouter, JsonParser, RouteHandler, RouteNext, RouteResponse } from './httpRouteContracts.js';

type Router = HttpRouter<AdminRequest> & {
  use(handler: RouteHandler<AdminRequest> | AdminBodyErrorHandler): unknown;
};
type App<R> = { use(prefix: string, router: R): unknown };
type AdminBodyErrorHandler = (
  error: { status?: unknown; statusCode?: unknown } | null | undefined,
  req: AdminRequest,
  res: RouteResponse & { headersSent?: boolean },
  next: RouteNext,
) => unknown;
type MaintenanceSnapshot = { mode: string };
type Maintenance = {
  snapshot?(): MaintenanceSnapshot;
  beginDrain(input: { releaseId?: string; deadline: string | null | undefined; message: unknown }): MaintenanceSnapshot;
  enterMaintenance(input: { releaseId?: string; message: unknown }): MaintenanceSnapshot;
  finishMaintenance(): MaintenanceSnapshot;
  setLockout(enabled: boolean, input?: { releaseId?: string; message: string }): MaintenanceSnapshot;
  lastPersistFailed?(): boolean;
};
type AuditAction = 'mode' | 'lockout';
type AuditOutcome = 'ok' | 'failed';
type AuditLog = {
  record(input: { area: 'release'; action: AuditAction; target: string; accountId?: string; outcome: AuditOutcome }): { persisted?: boolean } | null;
  health?(): { capacity?: number; lastWriteOk?: boolean | null } | null;
  list(): { at?: string }[];
};
type RuntimeSummary = { backup?: unknown; backupIntervalMs?: number | null; storesLoaded?: boolean; dataDirectory?: string | null };
type RoomActivity<Room> = { observe(rooms: Room[]): unknown };
type Rollup = {
  health?(): { loaded?: boolean; fresh?: boolean; empty?: boolean; pendingWrites?: number; lagSeconds?: number | null; rejectedEvents?: number };
  query?(query: object): { quality?: { latestAt?: unknown; oldestAt?: unknown } } | null;
};
type StatusInput<T> = {
  now: number;
  runtime: RuntimeSummary;
  metrics: T;
  backup: unknown;
  backupIntervalMs: number | null | undefined;
  storage: { storesLoaded?: boolean; dataDirectory?: string | null; rollup?: { loaded?: boolean } };
  maintenance: MaintenanceSnapshot | null;
  operatorPassword: boolean;
  processStartedAt: string | null;
};
type Dependencies<R extends Router, Room, Metrics, Summary, Tracker extends RoomActivity<Room>, Roll extends Rollup> =
  AdminGuardOptions & {
    maintenance: Maintenance;
    auditLog?: AuditLog | null;
    metrics?: Metrics | null;
    rollup?: Roll | null;
    providerManager?: { status?(): unknown } | null;
    roomManager?: { rooms?: Map<string, Room> } | null;
    roomActivity: Tracker;
    // The configuration flag is forwarded without its password.
    operatorPassword?: boolean;
    opsTelemetry?: Pick<OpsTelemetry, 'joinFunnel' | 'rateLimits'> | null;
    readinessHistory?: Pick<ReadinessHistory, 'snapshot'> | null;
    processStartedAt?: string | null;
    readRuntime?(): RuntimeSummary;
    registerMcpAction?: RegisterMcpAction;
    createRouter(): R;
    json: JsonParser<AdminRequest>;
    setAnalyticsNoStoreHeaders(res: RouteResponse): unknown;
    createAdminGuard(options: AdminGuardOptions): { requireAdmin: RouteHandler<AdminRequest>; writeGuard: RouteHandler<AdminRequest> };
    jsonBodyErrorHandler: AdminBodyErrorHandler;
    buildOpsStatus(input: StatusInput<Summary>): object;
    buildOpsRooms(input: { rooms: Room[]; tracker: Tracker; now: number; metrics: Summary }): object;
    buildOpsBots(input: { rollup: Roll | null; range: string; providerStatus: unknown; now: number; metrics: Summary }): object;
    summarizeRuntimeMetrics(metrics: Metrics | null): Summary;
    normalizeAnalyticsQuery(input: { range: unknown }): { range: string };
    cleanText(value: unknown, limit: number): string;
    maxMessageLength: number;
  };

const MODES = Object.freeze(['normal', 'draining', 'maintenance']);

// A drain deadline is armed with setTimeout, which treats a delay beyond about
// 24.8 days as 1 ms and would end the drain at once. Two weeks is far longer
// than any real drain and safely inside that limit.
export const MAX_DEADLINE_MS = 14 * 24 * 60 * 60 * 1000;

function parseDeadline(value: unknown, nowMs: number) {
  if (value === undefined || value === null || value === '') return { deadline: null };
  const parsed = typeof value === 'number' ? value : Date.parse(String(value));
  if (!Number.isFinite(parsed)) return { error: 'The deadline is not a valid date.' };
  if (parsed <= nowMs) return { error: 'The deadline must be in the future.' };
  if (parsed - nowMs > MAX_DEADLINE_MS) return { error: 'The deadline must be within the next 14 days.' };
  return { deadline: new Date(parsed).toISOString() };
}

// The drain controller would quietly strip anything else out of a release id;
// the operator is told instead, so the id they typed is the id that is stored.
const RELEASE_ID = /^[A-Za-z0-9._-]{1,80}$/;

function parseReleaseId(value: unknown) {
  if (value === undefined || value === null || value === '') return { releaseId: undefined };
  if (typeof value !== 'string' || !RELEASE_ID.test(value.trim())) {
    return { error: 'The release ID may use letters, digits, dots, dashes and underscores, up to 80 characters.' };
  }
  return { releaseId: value.trim() };
}

export function registerAdminOpsRoutes<
  R extends Router, Room, Metrics, Summary, Tracker extends RoomActivity<Room>, Roll extends Rollup,
>(app: App<R>, {
  accountStore = null,
  accountResolver = null,
  adminIds = [],
  publicOrigin = '',
  maintenance,
  auditLog = null,
  metrics = null,
  rollup = null,
  providerManager = null,
  roomManager = null,
  roomActivity,
  operatorPassword = false,
  readRuntime = () => ({}),
  now = () => Date.now(),
  opsTelemetry = null, readinessHistory = null, processStartedAt = null,
  registerMcpAction, createRouter, json, setAnalyticsNoStoreHeaders, createAdminGuard, jsonBodyErrorHandler,
  buildOpsStatus, buildOpsRooms, buildOpsBots, summarizeRuntimeMetrics, normalizeAnalyticsQuery, cleanText, maxMessageLength,
}: Dependencies<R, Room, Metrics, Summary, Tracker, Roll>) {
  const router = captureMcpActions(createRouter(), '/admin/ops', registerMcpAction);
  const { requireAdmin, writeGuard } = createAdminGuard({
    accountStore,
    accountResolver,
    adminIds,
    publicOrigin,
    writeLimitMessage: 'Too many changes. Try again shortly.',
    now,
  });

  function audit(req: AdminRequest, target: string, outcome: AuditOutcome, action: AuditAction = 'mode') {
    // The action stands either way; an entry that was not saved is reported so
    // the operator knows the trail has a hole in it ({ audited: false }).
    if (!auditLog) return { auditRecorded: null };
    try {
      const entry = auditLog.record({ area: 'release', action, target, accountId: req.adminAccountId, outcome });
      if (!entry || entry.persisted === false) {
        console.error('Admin audit entry could not be saved:', action, target);
        return { audited: false, auditRecorded: false };
      }
    } catch (error) {
      console.error('Admin audit failed:', (error as { message?: unknown } | null)?.message || 'unknown error');
      return { audited: false, auditRecorded: false };
    }
    return { auditRecorded: true };
  }

  // Three separate outcomes: the controller applied the change, the change became
  // durable, and the operator trail recorded it. None is inferred from another.
  function outcomes(effective: boolean, persisted: boolean | null | undefined, auditRecorded: boolean | null | undefined) {
    return { effective: effective === true, persisted: persisted === undefined || persisted === null ? null : persisted, auditRecorded: auditRecorded === undefined ? null : auditRecorded };
  }

  function persistenceOutcome() {
    if (typeof maintenance?.lastPersistFailed !== 'function') return null;
    return maintenance.lastPersistFailed() !== true;
  }

  function auditHealth() {
    try { return auditLog?.health?.() || { state: 'ok', since: null, preservedAs: null, message: null, entries: 0, capacity: null, oldestAt: null, lastWriteOk: null }; } catch { return { state: 'unreadable', since: null, preservedAs: null, message: 'The audit log state could not be read.', entries: 0, capacity: null, oldestAt: null, lastWriteOk: null }; }
  }

  router.use((_req: AdminRequest, res: RouteResponse, next: RouteNext) => { setAnalyticsNoStoreHeaders(res); next(); });
  // Sign-in is checked before the body is parsed, so an anonymous caller learns
  // nothing from a malformed payload.
  router.use(requireAdmin);
  router.use(json({ limit: '4kb' }));

  router.get('/status', (_req, res) => {
    const runtime = readRuntime();
    return res.json({
      ...buildOpsStatus({
        now: now(),
        runtime,
        metrics: summarizeRuntimeMetrics(metrics),
        backup: runtime.backup,
        backupIntervalMs: runtime.backupIntervalMs,
        storage: { storesLoaded: runtime.storesLoaded, dataDirectory: runtime.dataDirectory, rollup: rollup?.health?.() },
        maintenance: maintenance?.snapshot?.() || null,
        operatorPassword: operatorPassword === true,
        processStartedAt,
      }),
      // A corrupt or unreadable audit file is reported here, not hidden behind an empty-looking log.
      auditLog: auditHealth(),
    });
  });

  // Same transitions as the token-protected /internal/maintenance, with three differences:
  // an unparseable or past deadline is a 400 (the internal route drains at once), and a drain
  // requested during maintenance is a 409, since the controller would otherwise answer 200 and change nothing.
  router.post('/maintenance', writeGuard, (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const mode = typeof body.mode === 'string' ? body.mode.trim().toLowerCase() : '';
    if (!MODES.includes(mode)) {
      const note = audit(req, 'invalid', 'failed');
      return res.status(400).json({ success: false, error: 'Choose normal, draining, or maintenance.', outcomes: outcomes(false, null, note.auditRecorded) });
    }
    const parsed = mode === 'draining' ? parseDeadline(body.deadline, now()) : { deadline: null };
    const identified: { releaseId?: string; error?: string } = mode === 'normal' ? {} : parseReleaseId(body.releaseId);
    const refusal = parsed.error || identified.error;
    if (refusal) {
      const note = audit(req, mode, 'failed');
      return res.status(400).json({ success: false, error: refusal, outcomes: outcomes(false, null, note.auditRecorded) });
    }
    let snapshot;
    if (mode === 'draining') snapshot = maintenance.beginDrain({ releaseId: identified.releaseId, deadline: parsed.deadline, message: body.message });
    else if (mode === 'maintenance') snapshot = maintenance.enterMaintenance({ releaseId: identified.releaseId, message: body.message });
    else snapshot = maintenance.finishMaintenance();
    if (snapshot.mode !== mode) {
      const note = audit(req, mode, 'failed');
      return res.status(409).json({ success: false, error: 'The table is in maintenance. Finish it before starting a drain.', maintenance: snapshot, outcomes: outcomes(false, null, note.auditRecorded) });
    }
    // The change is live but a restart would revert it: say so.
    const unsaved = maintenance.lastPersistFailed?.() === true;
    const note = audit(req, mode, unsaved ? 'failed' : 'ok');
    return res.json({ success: true, maintenance: snapshot, ...(unsaved ? { persisted: false } : {}), ...note, outcomes: outcomes(true, persistenceOutcome(), note.auditRecorded) });
  });

  // The "under maintenance" panel. On closes the public site (operator password or admin sign-in
  // still works). Off drops the panel but keeps maintenance; reopen:true returns to normal. Repeating
  // a state answers 200 with the unchanged snapshot. The audit entry records on/off/reopen only.
  router.post('/lockout', writeGuard, (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const reopen = body.reopen === undefined ? false : body.reopen;
    if (typeof body.enabled !== 'boolean' || typeof reopen !== 'boolean' || (body.enabled && reopen)) {
      const note = audit(req, 'invalid', 'failed', 'lockout');
      return res.status(400).json({ success: false, error: 'Send enabled: true or false (reopen: true only with enabled: false).', outcomes: outcomes(false, null, note.auditRecorded) });
    }
    const target = body.enabled ? 'on' : (reopen ? 'reopen' : 'off');
    const identified: { releaseId?: string; error?: string } = body.enabled ? parseReleaseId(body.releaseId) : {};
    if (identified.error) {
      const note = audit(req, target, 'failed', 'lockout');
      return res.status(400).json({ success: false, error: identified.error, outcomes: outcomes(false, null, note.auditRecorded) });
    }
    let snapshot;
    if (body.enabled) snapshot = maintenance.setLockout(true, { releaseId: identified.releaseId, message: cleanText(body.message, maxMessageLength) });
    else if (reopen) snapshot = maintenance.finishMaintenance();
    else snapshot = maintenance.setLockout(false);
    const unsaved = maintenance.lastPersistFailed?.() === true;
    const note = audit(req, target, unsaved ? 'failed' : 'ok', 'lockout');
    return res.json({ success: true, maintenance: snapshot, ...(unsaved ? { persisted: false } : {}), ...note, outcomes: outcomes(true, persistenceOutcome(), note.auditRecorded) });
  });

  router.get('/rooms', (_req, res) => {
    const rooms = roomManager?.rooms ? [...roomManager.rooms.values()] : [];
    roomActivity.observe(rooms);
    return res.json(buildOpsRooms({ rooms, tracker: roomActivity, now: now(), metrics: summarizeRuntimeMetrics(metrics) }));
  });

  router.get('/bots', (req, res) => {
    if (rollup?.health?.().loaded === false) return res.status(503).json({ success: false, error: 'Rollup unavailable.' });
    const range = normalizeAnalyticsQuery({ range: req.query?.range }).range;
    return res.json(buildOpsBots({ rollup, range, providerStatus: providerManager?.status?.() || null, now: now(), metrics: summarizeRuntimeMetrics(metrics) }));
  });

  // The log keeps the newest 500 entries; the console reads the newest 50 unless it asks for more (?limit=, up to 500).
  router.get('/audit', (req, res) => {
    const limit = Math.min(500, Math.max(1, Math.floor(Number(req.query?.limit)) || 50));
    const all = auditLog ? auditLog.list() : [];
    const entries = all.slice(0, limit);
    const health = auditHealth();
    return res.json({
      success: true,
      entries,
      // Bounds and write status for the trail itself, separate from its entries.
      total: all.length,
      returned: entries.length,
      limit,
      capacity: health.capacity ?? null,
      oldestAt: all.length ? (all[all.length - 1]?.at || null) : null,
      lastWriteOk: health.lastWriteOk ?? null,
      // Filtering is over the returned page in the client. The server does not
      // implement a search query, and this field tells the console that scope.
      filtering: { scope: 'returned-entries', serverSide: false, limit, returned: entries.length },
      health,
    });
  });

  // ── Process-local operational telemetry ──
  // All four endpoints inherit the router's no-store headers and admin guard. Every number is a
  // bounded count or a closed-enum state; nothing here carries an address, account id, room code or chat.
  function unavailable(scope: string) {
    return {
      success: true,
      generatedAt: new Date(now()).toISOString(),
      scope: 'unavailable',
      reason: `Process telemetry is not wired for ${scope} in this process.`,
      processStartedAt,
      uptimeSeconds: null,
    };
  }

  // rollup.query() prunes stored buckets as a side effect, so a GET must not run it on every request. The quality
  // read is cached for a few seconds per process; the cost is documented in docs/admin-console.md.
  const PIPELINE_QUALITY_TTL_MS = 5_000;
  let qualityCache: { at: number; value: { latestAt?: unknown; oldestAt?: unknown } | null } | null = null;
  function pipelineQuality() {
    const at = Number(now());
    if (qualityCache && at - qualityCache.at < PIPELINE_QUALITY_TTL_MS) return qualityCache.value;
    let value: NonNullable<typeof qualityCache>['value'] = null;
    try { value = typeof rollup?.query === 'function' ? rollup.query({})?.quality ?? null : null; } catch { /* quality is best effort */ }
    qualityCache = { at, value };
    return value;
  }

  function pipelineHealth() {
    try { return typeof rollup?.health === 'function' ? rollup.health() : null; } catch { return null; }
  }

  function finiteCounter(value: unknown) {
    return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : null;
  }

  function pipelineStatus(loaded: boolean, empty: boolean, fresh: boolean | undefined, pending: number | null, hasHealth: boolean) {
    if (!loaded) return 'down';
    if (empty || !hasHealth) return 'unknown';
    if (fresh === false || (pending !== null && pending > 50)) return 'degraded';
    return 'ok';
  }

  function timestampOrNull(value: unknown) {
    return typeof value === 'string' ? value : null;
  }

  function analyticsPipelineView() {
    const health = pipelineHealth();
    const quality = pipelineQuality();
    const loaded = health ? health.loaded !== false : Boolean(rollup);
    const pending = finiteCounter(health?.pendingWrites);
    const lagSeconds = finiteCounter(health?.lagSeconds);
    const empty = health?.empty === true;
    // A verdict about the write pipeline only. The legacy analytics balance/drilldown
    // stale-503 gate is not read, changed or bypassed by this endpoint.
    return {
      success: true,
      generatedAt: new Date(now()).toISOString(),
      pipelineHealth: pipelineStatus(loaded, empty, health?.fresh, pending, Boolean(health)),
      rollupLagSeconds: lagSeconds,
      lastGameplayActivityAt: timestampOrNull(quality?.latestAt),
      rollup: {
        loaded,
        fresh: health?.fresh ?? null,
        empty: health?.empty ?? null,
        pendingWrites: pending,
        rejectedEvents: health?.rejectedEvents ?? null,
        oldestAt: timestampOrNull(quality?.oldestAt),
      },
      scope: 'analytics-rollup',
    };
  }

  // A read only returns the ring. Samples come from the readiness timer (started on listen), never from a GET.
  router.get('/health-history', (_req, res) => {
    if (!readinessHistory || typeof readinessHistory.snapshot !== 'function') return res.json(unavailable('health-history'));
    const snapshot = readinessHistory.snapshot();
    return res.json({
      success: true,
      generatedAt: new Date(now()).toISOString(),
      ...snapshot,
      scope: 'process-lifetime',
      sampleIntervalMs: snapshot.sampleIntervalMs || DEFAULT_SAMPLE_MS,
      processStartedAt: snapshot.processStartedAt || processStartedAt,
    });
  });

  router.get('/join-funnel', (_req, res) => {
    if (!opsTelemetry || typeof opsTelemetry.joinFunnel !== 'function') return res.json(unavailable('join-funnel'));
    return res.json(opsTelemetry.joinFunnel());
  });

  router.get('/rate-limits', (_req, res) => {
    if (!opsTelemetry || typeof opsTelemetry.rateLimits !== 'function') return res.json(unavailable('rate-limits'));
    return res.json(opsTelemetry.rateLimits());
  });

  router.get('/metric-definitions', (_req, res) => res.json(buildOpsMetricDefinitions(now)));

  // Separate from the legacy analytics views: reporting a lag here never changes
  // the stale/503 behaviour of /admin/analytics/balance or /admin/analytics/drilldown.
  router.get('/analytics-pipeline', (_req, res) => res.json(analyticsPipelineView()));

  // Body-parser failures are the caller's fault; anything else goes to the
  // app's own error handler.
  router.use(jsonBodyErrorHandler);

  app.use('/admin/ops', router);
  return router;
}
