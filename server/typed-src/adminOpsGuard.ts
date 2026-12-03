// One admin guard for every operator route (/admin/ai/* and /admin/ops/*).
// It is the guard aiProviderRoutes.js uses, shared here so the
// two route families cannot drift apart:
//   401  no account session
//   403  signed in but not on the admin allow-list
//   403  a browser Origin header that is not this site (same-origin check)
//   429  more than ADMIN_WRITE_LIMIT writes per account per minute
import type { RouteNext, RouteRequest, RouteResponse } from './httpRouteContracts.js';

export type AdminRequest = RouteRequest & { sessionCookie?: string; adminAccountId?: string; protocol?: string };
type Account = { id: string };
export type AdminGuardOptions = {
  accountStore?: { sessionAccount?(token: string): Account | null } | null;
  accountResolver?: ((req: AdminRequest) => Account | null) | null;
  adminIds?: readonly string[];
  publicOrigin?: string;
  writeLimitMessage?: string;
  now?: () => number;
};
type Dependencies = AdminGuardOptions & { isAdminAccount(id: string | undefined, adminIds: readonly string[]): boolean };
type WriteBucket = { startedAt: number; count: number };


export const ADMIN_WRITE_WINDOW_MS = 60_000;
export const ADMIN_WRITE_LIMIT = 12;

// A production deployment rejects a cookie-authenticated request that carries no
// Origin header at all: a browser always sends the header on a cross-site write,
// so the absence means a non-browser client. Set POORUP_ALLOW_MISSING_ORIGIN=true
// to restore the permissive behavior for Origin-less internal tooling.
function missingOriginRejected() {
  return productionRuntime() && String(process.env.POORUP_ALLOW_MISSING_ORIGIN || '').trim().toLowerCase() !== 'true';
}

function productionRuntime() {
  return String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';
}

export function sameOrigin(req: { get?(name: string): string | undefined; protocol?: string }, configuredOrigin = '', { rejectMissingOrigin = false } = {}) {
  const origin = String(req.get?.('origin') || '').trim();
  if (!origin) return !(rejectMissingOrigin && missingOriginRejected());
  if (configuredOrigin && origin === configuredOrigin) return true;
  // Use Express's proxy-aware req.protocol, never a raw client-supplied
  // X-Forwarded-Proto: a caller must not be able to pick the scheme used to
  // satisfy the same-origin fallback. Express only trusts the forwarded header
  // when POORUP_TRUST_PROXY_HOPS is configured.
  const protocol = String(req.protocol || 'http').split(',')[0].trim();
  return origin === `${protocol}://${req.get?.('host')}`;
}

// Router-level error handler for express.json. A 4xx from the body parser (bad JSON, too large,
// unsupported encoding, aborted upload) is the caller's fault: answer it as JSON with that status
// and do not count it as a server error. Anything else goes to the app's own handler.
export function jsonBodyErrorHandler(error: { status?: unknown; statusCode?: unknown } | null | undefined, _req: AdminRequest, res: RouteResponse & { headersSent?: boolean }, next: RouteNext) {
  const status = Number(error?.status || error?.statusCode);
  if (res.headersSent || !isClientBodyError(status)) return next(error);
  const message = status === 415 ? 'The request encoding is not supported.' : 'The request body is not valid JSON.';
  return res.status(status).json({ success: false, error: message });
}

// The write budget belongs to the operator, not to a route family. /admin/ai/* and /admin/ops/*
// are two guards over the same accounts, so a per-guard map would double the allowed writes.
// The map is module scope so every guard instance shares the same windows.
const writeBudgets = new Map<string, WriteBucket>();
// Two guards can be handed different clocks (a family may run on its own
// clock). A window that starts more than half a window ahead of ours belongs
// to another clock, so it is not ours to extend: the caller opens a fresh one.
const CLOCK_SKEW_TOLERANCE_MS = ADMIN_WRITE_WINDOW_MS / 2;

// The account's open window when it is ours to extend, otherwise a fresh one.
function usableWriteBucket(existing: WriteBucket | undefined, current: number) {
  const elapsed = existing ? current - existing.startedAt : Infinity;
  const ahead = existing ? existing.startedAt - current : 0;
  const usable = existing && elapsed < ADMIN_WRITE_WINDOW_MS && ahead <= CLOCK_SKEW_TOLERANCE_MS;
  return usable ? existing : { startedAt: current, count: 0 };
}

// Keep the shared map from growing without end: only admins write, and a
// window that is long gone is worth nothing.
function pruneWriteBudgets(current: number) {
  if (writeBudgets.size <= 64) return;
  for (const [id, old] of writeBudgets) {
    if (current - old.startedAt >= ADMIN_WRITE_WINDOW_MS) writeBudgets.delete(id);
  }
}

function isClientBodyError(status: number) {
  return status >= 400 && status < 500;
}

export function createAdminGuard({
  accountStore = null,
  accountResolver = null,
  adminIds = [],
  publicOrigin = '',
  writeLimitMessage = 'Too many changes. Try again shortly.',
  now = () => Date.now(),
  isAdminAccount,
}: Dependencies) {
  function sessionAccountFor(req: AdminRequest) {
    const token = String(req.get?.('x-poorup-session-token') || '');
    return accountResolver?.(req) || accountStore?.sessionAccount?.(token);
  }

  // The first refusal that applies to a signed-in account, or null when it may act as admin.
  function accessRefusal(req: AdminRequest, account: Account | null | undefined) {
    if (!isAdminAccount(account?.id, adminIds)) return { status: 403, error: 'Forbidden.' };
    if (!sameOrigin(req, publicOrigin, { rejectMissingOrigin: true })) return { status: 403, error: 'Origin is not allowed.' };
    return null;
  }

  function requireAdmin(req: AdminRequest, res: RouteResponse, next: RouteNext) {
    const account = sessionAccountFor(req);
    if (!account?.id) return res.status(401).json({ success: false, error: 'Account session required.' });
    // A legacy bearer token was just traded for a cookie session (and revoked).
    // The cookie is handed over before every refusal: the operator must not be
    // left with neither the old token nor its replacement.
    if (req.sessionCookie) res.setHeader('Set-Cookie', req.sessionCookie);
    const refusal = accessRefusal(req, account);
    if (refusal) return res.status(refusal.status).json({ success: false, error: refusal.error });
    req.adminAccountId = account.id;
    next();
  }

  function writeGuard(req: AdminRequest, res: RouteResponse, next: RouteNext) {
    const current = now();
    const accountId = String(req.adminAccountId || '');
    const bucket = usableWriteBucket(writeBudgets.get(accountId), current);
    bucket.count += 1;
    writeBudgets.set(accountId, bucket);
    pruneWriteBudgets(current);
    if (bucket.count > ADMIN_WRITE_LIMIT) {
      res.setHeader('Retry-After', String(Math.ceil((bucket.startedAt + ADMIN_WRITE_WINDOW_MS - current) / 1000)));
      return res.status(429).json({ success: false, error: writeLimitMessage });
    }
    return next();
  }

  return Object.freeze({ requireAdmin, writeGuard });
}
