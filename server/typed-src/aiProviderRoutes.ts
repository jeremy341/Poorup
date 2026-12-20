import type { AdminGuardOptions, AdminRequest } from './adminOpsGuard.js';
import { captureMcpActions, type RegisterMcpAction } from './adminMcpActions.js';
import type { HttpRouter, JsonParser, RouteHandler, RouteNext, RouteResponse } from './httpRouteContracts.js';

type ProviderRequest = AdminRequest & { params: { id: string } };
type ProviderError = Error & { code: string };
type ErrorConstructor = abstract new (...args: never[]) => ProviderError;
type ProviderBodyErrorHandler = (
  error: { status?: unknown; statusCode?: unknown } | null | undefined,
  req: ProviderRequest,
  res: RouteResponse & { headersSent?: boolean },
  next: RouteNext,
) => unknown;
type Router = HttpRouter<ProviderRequest> & {
  patch(path: string, ...handlers: RouteHandler<ProviderRequest>[]): unknown;
  delete(path: string, ...handlers: RouteHandler<ProviderRequest>[]): unknown;
  use(handler: RouteHandler<ProviderRequest> | ProviderBodyErrorHandler): unknown;
};
type Profile = { id: string; label: string };
type ProviderTest = { ok: boolean; stale?: boolean };
type UpdateOutcome =
  | { rejected: true; active: unknown; test: ProviderTest }
  | { rejected?: false; profile: Profile; test?: ProviderTest };
type ProviderManager = {
  status(): { provider?: unknown; storage?: unknown };
  active(): unknown;
  list(): Profile[];
  upsert(input: Record<string, unknown>): Profile;
  update(input: Record<string, unknown> & { id: string }): Promise<UpdateOutcome>;
  test(id: string): Promise<ProviderTest>;
  activate(id: string): Profile;
  remove(id: string): unknown;
};
type AuditAction = 'create' | 'update' | 'test' | 'activate' | 'delete';
type AuditOutcome = 'ok' | 'failed';
type Options<R extends Router> = Pick<AdminGuardOptions, 'accountStore' | 'accountResolver' | 'adminIds' | 'publicOrigin'> & {
  manager: ProviderManager;
  auditLog?: {
    record(input: { area: 'provider'; action: AuditAction; target: string; accountId?: string; outcome: AuditOutcome }): { persisted?: boolean } | null | undefined;
  } | null;
  registerMcpAction?: RegisterMcpAction;
  createRouter(): R;
  json: JsonParser<ProviderRequest>;
  createAdminGuard(options: AdminGuardOptions): { requireAdmin: RouteHandler<AdminRequest>; writeGuard: RouteHandler<AdminRequest> };
  jsonBodyErrorHandler: ProviderBodyErrorHandler;
  setAnalyticsNoStoreHeaders(res: RouteResponse): unknown;
  ProviderConfigError: ErrorConstructor;
};

function errorPayload(error: unknown, ProviderConfigError: ErrorConstructor) {
  if (error instanceof ProviderConfigError) return { success: false, code: error.code, error: error.message };
  return { success: false, code: 'PROVIDER_UNAVAILABLE', error: 'Provider configuration is unavailable.' };
}

export function registerAiProviderRoutes<R extends Router>(app: { use(prefix: string, router: R): unknown }, {
  manager,
  accountStore,
  accountResolver = null,
  adminIds = [],
  publicOrigin = '',
  auditLog = null,
  registerMcpAction,
  createRouter,
  json,
  createAdminGuard,
  jsonBodyErrorHandler,
  setAnalyticsNoStoreHeaders,
  ProviderConfigError,
}: Options<R>) {
  const router = captureMcpActions(createRouter(), '/admin/ai', registerMcpAction);
  const { requireAdmin, writeGuard } = createAdminGuard({
    accountStore,
    accountResolver,
    adminIds,
    publicOrigin,
    writeLimitMessage: 'Too many provider changes. Try again shortly.',
  });

  // The change log gets the profile label only (never the key or URL), and a
  // log failure must never turn a successful change into an error response.
  function labelFor(id: string) {
    try { return manager.list().find(profile => profile.id === id)?.label || 'unknown'; } catch { return 'unknown'; }
  }

  function audit(req: ProviderRequest, action: AuditAction, target: string, outcome: AuditOutcome) {
    // The change stands either way; an entry that was not saved is reported
    // ({ audited: false }) so the operator knows the trail has a hole in it.
    try {
      const entry = auditLog?.record({ area: 'provider', action, target, accountId: req.adminAccountId, outcome });
      if (auditLog && (!entry || entry.persisted === false)) {
        console.error('Provider audit entry could not be saved:', action, target);
        return { audited: false };
      }
    } catch (error) {
      console.error('Provider audit failed:', (error as { message?: unknown } | null)?.message || 'unknown error');
      return { audited: false };
    }
    return {};
  }

  function requestedLabel(req: ProviderRequest) {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    return typeof body.label === 'string' ? body.label : (typeof body.name === 'string' ? body.name : '');
  }

  // Same order as /admin/ops: no-store on every answer, sign-in checked before
  // the body is parsed, so an anonymous caller gets a 401 and no parsing.
  router.use((_req: ProviderRequest, res: RouteResponse, next: RouteNext) => { setAnalyticsNoStoreHeaders(res); next(); });
  router.use(requireAdmin);
  router.use(json({ limit: '12kb' }));

  router.get('/status', (_req, res) => {
    setAnalyticsNoStoreHeaders(res);
    return res.json({ success: true, ...manager.status() });
  });

  router.get('/providers', (_req, res) => {
    setAnalyticsNoStoreHeaders(res);
    const status = manager.status();
    return res.json({ success: true, active: manager.active(), providers: manager.list(), provider: status.provider, storage: status.storage });
  });

  router.post('/providers', writeGuard, (req, res) => {
    try {
      const profile = manager.upsert(req.body || {});
      const note = audit(req, 'create', profile.label, 'ok');
      setAnalyticsNoStoreHeaders(res);
      return res.status(201).json({ success: true, profile, ...note });
    } catch (error) {
      audit(req, 'create', requestedLabel(req), 'failed');
      if (error instanceof ProviderConfigError && error.code === 'PROFILE_EXISTS') return res.status(409).json(errorPayload(error, ProviderConfigError));
      return res.status(error instanceof ProviderConfigError ? 400 : 500).json(errorPayload(error, ProviderConfigError));
    }
  });

  router.patch('/providers/:id', writeGuard, async (req, res) => {
    try {
      // Editing the live connection of the active provider runs the connection test first; a failing edit is
      // not stored or applied, so the previous working config stays active.
      const outcome = await manager.update({ ...(req.body || {}), id: req.params.id });
      setAnalyticsNoStoreHeaders(res);
      if (outcome.rejected) {
        const note = audit(req, 'update', labelFor(req.params.id), 'failed');
        return res.status(422).json({ success: false, code: 'PROVIDER_TEST_FAILED', error: 'The edited provider failed its connection test. The previous configuration stays active.', test: outcome.test, active: outcome.active, ...note });
      }
      const note = audit(req, 'update', outcome.profile.label, 'ok');
      return res.json({ success: true, profile: outcome.profile, ...(outcome.test ? { test: outcome.test } : {}), ...note });
    } catch (error) {
      audit(req, 'update', labelFor(req.params.id), 'failed');
      return res.status(error instanceof ProviderConfigError ? 400 : 500).json(errorPayload(error, ProviderConfigError));
    }
  });

  router.post('/providers/:id/test', writeGuard, async (req, res) => {
    try {
      const result = await manager.test(req.params.id);
      const note = audit(req, 'test', labelFor(req.params.id), result.ok ? 'ok' : 'failed');
      setAnalyticsNoStoreHeaders(res);
      // The probe finished after the profile was edited, so nothing was stored.
      if (result.stale) return res.status(409).json({ success: false, code: 'PROFILE_CHANGED', error: 'The profile changed while the test ran; run the test again.', test: result, ...note });
      return res.status(result.ok ? 200 : 502).json({ success: result.ok, test: result, profile: manager.list().find(profile => profile.id === req.params.id) || null, ...note });
    } catch (error) {
      audit(req, 'test', labelFor(req.params.id), 'failed');
      return res.status(error instanceof ProviderConfigError ? 400 : 500).json(errorPayload(error, ProviderConfigError));
    }
  });

  router.post('/providers/:id/activate', writeGuard, (req, res) => {
    const label = labelFor(req.params.id);
    try {
      const profile = manager.activate(req.params.id);
      const note = audit(req, 'activate', label, 'ok');
      setAnalyticsNoStoreHeaders(res);
      return res.json({ success: true, active: profile, status: manager.status(), ...note });
    } catch (error) {
      audit(req, 'activate', label, 'failed');
      return res.status(error instanceof ProviderConfigError ? 409 : 500).json(errorPayload(error, ProviderConfigError));
    }
  });

  router.delete('/providers/:id', writeGuard, (req, res) => {
    const label = labelFor(req.params.id);
    try {
      manager.remove(req.params.id);
      const note = audit(req, 'delete', label, 'ok');
      setAnalyticsNoStoreHeaders(res);
      return res.json({ success: true, ...note });
    } catch (error) {
      audit(req, 'delete', label, 'failed');
      return res.status(error instanceof ProviderConfigError ? 409 : 500).json(errorPayload(error, ProviderConfigError));
    }
  });

  router.use(jsonBodyErrorHandler);

  app.use('/admin/ai', router);
  return router;
}
