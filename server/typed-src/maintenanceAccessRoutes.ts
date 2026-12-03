import { createHttpRateLimiter, type RateLimitRequest, type RateLimitResponse } from './httpRateLimiter.js';
import { sameOrigin } from './adminOpsGuard.js';
import type { RouteRequest, RouteResponse, RouteNext } from './httpRouteContracts.js';

type MaintenanceRequest = RouteRequest & RateLimitRequest & { secure?: boolean; protocol?: string };
type MaintenanceResponse = RouteResponse & RateLimitResponse;
type Route = (req: MaintenanceRequest, res: MaintenanceResponse, next: RouteNext) => unknown;
type BodyError = (error: { type?: string } | null | undefined, req: MaintenanceRequest, res: MaintenanceResponse, next: RouteNext) => unknown;
type Router = {
  use(handler: Route | BodyError): unknown;
  get(path: string, ...handlers: Route[]): unknown;
  post(path: string, ...handlers: Route[]): unknown;
};
type UnlockResult =
  | { ok: true; token: string; expiresAt: number }
  | { ok: false; status: 401 }
  | { ok: false; status: 429; retryAfterSeconds: number };
type Access<Grant> = {
  enabled: boolean;
  grantFromCookieHeader(header: string | undefined): Grant;
  isGrantActive(grant: Grant): boolean;
  attempt(address: string | undefined, candidate: unknown): Promise<UnlockResult>;
  revoke(grant: Grant): unknown;
  cookie(token: string, options: { secure: boolean }): string;
  clearCookie(options: { secure: boolean }): string;
};
type Options<R, Grant> = {
  access: Access<Grant>;
  publicOrigin?: string;
  forceSecure?: boolean;
  trustProxy?: boolean;
  unlockRateLimit?: { max?: number; windowMs?: number };
  createRouter(): R;
  json(options: { limit: string }): Route;
};
const FAILED = Object.freeze({ success: false, error: 'Sign-in failed.' });

/**
 *   GET  /maintenance/unlock   404 when no password is set; else { success, available: true, bypass }
 *   POST /maintenance/unlock   { password }: 200 + cookie | 401 | 429 | 403 | 400 | 413 | 404
 *   POST /maintenance/logout   always 200, clears the cookie and revokes its token
 */
const notFound = (res: MaintenanceResponse) => res.status(404).json({ success: false, error: 'Not found.' });
const NOT_VALID_JSON = 'The request body is not valid JSON.';

function isSecureRequest(req: MaintenanceRequest, forceSecure: boolean) {
  return forceSecure === true || req.secure === true;
}

function noStore(_req: MaintenanceRequest, res: MaintenanceResponse, next: RouteNext) {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

function requireUnlockEnabled<Grant>(access: Access<Grant>): Route {
  return (_req, res, next) => (access.enabled ? next() : notFound(res));
}

function requireSameOrigin(publicOrigin: string): Route {
  return (req, res, next) => (sameOrigin(req, publicOrigin) ? next() : res.status(403).json({ success: false, error: 'Origin is not allowed.' }));
}

function unlockStatus<Grant>(access: Access<Grant>): Route {
  return (req, res) => {
    if (!access.enabled) return notFound(res);
    const bypass = access.isGrantActive(access.grantFromCookieHeader(req.headers.cookie));
    return res.json({ success: true, available: true, bypass });
  };
}

function unlockResponse<Grant>(access: Access<Grant>, res: MaintenanceResponse, result: UnlockResult, secure: boolean) {
  if (result.ok) {
    res.setHeader('Set-Cookie', access.cookie(result.token, { secure }));
    return res.json({ success: true, expiresAt: new Date(result.expiresAt).toISOString() });
  }
  if (result.status === 429) {
    res.setHeader('Retry-After', String(result.retryAfterSeconds));
    return res.status(429).json({ success: false, error: 'Too many attempts. Try again later.' });
  }
  return res.status(401).json(FAILED);
}

function unlockAttempt<Grant>(access: Access<Grant>, forceSecure: boolean): Route {
  return async (req, res, next) => {
    try {
      const candidate = req.body && typeof req.body === 'object' ? req.body.password : undefined;
      const result = await access.attempt(req.ip || req.socket?.remoteAddress, candidate);
      return unlockResponse(access, res, result, isSecureRequest(req, forceSecure));
    } catch {
      // Never forward to the app's error handler: it logs error messages.
      return next(new Error('maintenance unlock failed'));
    }
  };
}

function logout<Grant>(access: Access<Grant>, forceSecure: boolean): Route {
  return (req, res) => {
    access.revoke(access.grantFromCookieHeader(req.headers.cookie));
    res.setHeader('Set-Cookie', access.clearCookie({ secure: isSecureRequest(req, forceSecure) }));
    return res.json({ success: true });
  };
}

// Body-parser failures carry a message that can quote the raw body (and so
// the password). They are answered here and never logged.
function answerBodyError(error: { type?: string } | null | undefined, _req: MaintenanceRequest, res: MaintenanceResponse, next: RouteNext) {
  if (!error?.type) return next(error);
  return res.status(error.type === 'entity.too.large' ? 413 : 400).json({ success: false, error: NOT_VALID_JSON });
}

export function registerMaintenanceAccessRoutes<R extends Router, Grant>(app: { use(prefix: string, router: R): unknown }, {
  access,
  publicOrigin = '',
  forceSecure = false,
  trustProxy = false,
  unlockRateLimit = { max: 10, windowMs: 60_000 },
  createRouter,
  json,
}: Options<R, Grant>) {
  const router = createRouter();
  const limiter = createHttpRateLimiter({ max: unlockRateLimit.max, windowMs: unlockRateLimit.windowMs, trustProxy });

  router.use(noStore);
  router.get('/unlock', unlockStatus(access));
  router.post('/unlock',
    requireUnlockEnabled(access),
    requireSameOrigin(publicOrigin),
    limiter,
    json({ limit: '2kb' }),
    unlockAttempt(access, forceSecure));
  router.post('/logout', requireSameOrigin(publicOrigin), logout(access, forceSecure));
  router.use(answerBodyError);

  app.use('/maintenance', router);
  return router;
}
