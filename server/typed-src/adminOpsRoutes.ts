// /admin/ops/*: the operator console's server surface. Same guard as
// /admin/ai/* (session, admin allow-list, same-origin, write rate limit) and
// every response is no-store, including the 401/403 refusals.
import type { AdminGuardOptions, AdminRequest } from './adminOpsGuard.js';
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
  health?(): unknown;
  list(): unknown[];
};
type RuntimeSummary = { backup?: unknown; backupIntervalMs?: number | null; storesLoaded?: boolean; dataDirectory?: string | null };
type RoomActivity<Room> = { observe(rooms: Room[]): unknown };
type Rollup = { health?(): { loaded?: boolean } };
type StatusInput<T> = {
  now: number;
  runtime: RuntimeSummary;
  metrics: T;
  backup: unknown;
  backupIntervalMs: number | null | undefined;
  storage: { storesLoaded?: boolean; dataDirectory?: string | null; rollup?: { loaded?: boolean } };
  maintenance: MaintenanceSnapshot | null;
  operatorPassword: boolean;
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
    readRuntime?(): RuntimeSummary;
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
  createRouter, json, setAnalyticsNoStoreHeaders, createAdminGuard, jsonBodyErrorHandler,
  buildOpsStatus, buildOpsRooms, buildOpsBots, summarizeRuntimeMetrics, normalizeAnalyticsQuery, cleanText, maxMessageLength,
}: Dependencies<R, Room, Metrics, Summary, Tracker, Roll>) {
  const router = createRouter();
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
    try {
      const entry = auditLog?.record({ area: 'release', action, target, accountId: req.adminAccountId, outcome });
      if (auditLog && (!entry || entry.persisted === false)) {
        console.error('Admin audit entry could not be saved:', action, target);
        return { audited: false };
      }
    } catch (error) {
      console.error('Admin audit failed:', (error as { message?: unknown } | null)?.message || 'unknown error');
      return { audited: false };
    }
    return {};
  }

  function auditHealth() {
    try { return auditLog?.health?.() || { state: 'ok', since: null, preservedAs: null, message: null }; } catch { return { state: 'unreadable', since: null, preservedAs: null, message: 'The audit log state could not be read.' }; }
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
      audit(req, 'invalid', 'failed');
      return res.status(400).json({ success: false, error: 'Choose normal, draining, or maintenance.' });
    }
    const parsed = mode === 'draining' ? parseDeadline(body.deadline, now()) : { deadline: null };
    const identified: { releaseId?: string; error?: string } = mode === 'normal' ? {} : parseReleaseId(body.releaseId);
    const refusal = parsed.error || identified.error;
    if (refusal) {
      audit(req, mode, 'failed');
      return res.status(400).json({ success: false, error: refusal });
    }
    let snapshot;
    if (mode === 'draining') snapshot = maintenance.beginDrain({ releaseId: identified.releaseId, deadline: parsed.deadline, message: body.message });
    else if (mode === 'maintenance') snapshot = maintenance.enterMaintenance({ releaseId: identified.releaseId, message: body.message });
    else snapshot = maintenance.finishMaintenance();
    if (snapshot.mode !== mode) {
      audit(req, mode, 'failed');
      return res.status(409).json({ success: false, error: 'The table is in maintenance. Finish it before starting a drain.', maintenance: snapshot });
    }
    // The change is live but a restart would revert it: say so.
    const unsaved = maintenance.lastPersistFailed?.() === true;
    const note = audit(req, mode, unsaved ? 'failed' : 'ok');
    return res.json({ success: true, maintenance: snapshot, ...(unsaved ? { persisted: false } : {}), ...note });
  });

  // The "under maintenance" panel. On closes the public site (operator password or admin sign-in
  // still works). Off drops the panel but keeps maintenance; reopen:true returns to normal. Repeating
  // a state answers 200 with the unchanged snapshot. The audit entry records on/off/reopen only.
  router.post('/lockout', writeGuard, (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const reopen = body.reopen === undefined ? false : body.reopen;
    if (typeof body.enabled !== 'boolean' || typeof reopen !== 'boolean' || (body.enabled && reopen)) {
      audit(req, 'invalid', 'failed', 'lockout');
      return res.status(400).json({ success: false, error: 'Send enabled: true or false (reopen: true only with enabled: false).' });
    }
    const target = body.enabled ? 'on' : (reopen ? 'reopen' : 'off');
    const identified: { releaseId?: string; error?: string } = body.enabled ? parseReleaseId(body.releaseId) : {};
    if (identified.error) {
      audit(req, target, 'failed', 'lockout');
      return res.status(400).json({ success: false, error: identified.error });
    }
    let snapshot;
    if (body.enabled) snapshot = maintenance.setLockout(true, { releaseId: identified.releaseId, message: cleanText(body.message, maxMessageLength) });
    else if (reopen) snapshot = maintenance.finishMaintenance();
    else snapshot = maintenance.setLockout(false);
    const unsaved = maintenance.lastPersistFailed?.() === true;
    const note = audit(req, target, unsaved ? 'failed' : 'ok', 'lockout');
    return res.json({ success: true, maintenance: snapshot, ...(unsaved ? { persisted: false } : {}), ...note });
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
    return res.json({ success: true, entries: auditLog ? auditLog.list().slice(0, limit) : [], health: auditHealth() });
  });

  // Body-parser failures are the caller's fault; anything else goes to the
  // app's own error handler.
  router.use(jsonBodyErrorHandler);

  app.use('/admin/ops', router);
  return router;
}
