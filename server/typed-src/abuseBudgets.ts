// Per-identity budgets for the abuse-prone actions that the global socket and HTTP limiters do not single out: account writes and exports,
// room creation, and the HTTP routes that send mail, check tokens or aggregate data. Limits come from readAbuseLimits (serverConfig.js),
// so tests and operators override them the same way. Every budget keeps its state in a bounded map (rateBuckets.js).
import { createHttpRateLimiter, type RateLimitRequest, type RateLimitResponse, type RateLimitNext } from './httpRateLimiter.js';
import { createActionBudget } from './rateBuckets.js';
import { readAbuseLimits } from './serverConfig.js';

type Budget = { limit?: number; windowMs?: number };
type Limits = Record<string, Budget>;

// Closed family labels for the Admin Desk rejection counters. A budget name never becomes a label
// unless it appears here, so no identity-derived key can reach telemetry.
export const SOCKET_BUDGET_FAMILIES = Object.freeze({
  authAttempt: 'account_auth',
  usernameCheck: 'username_check',
  joinFailure: 'join_failure',
  roomCreate: 'room_create',
  accountWrite: 'account_write',
  accountExport: 'account_export',
});

type BudgetHook = { onReject?: ((name: string) => void) | null };

// The socket budgets. Each one is created once per runtime and shared by every socket, so a reconnect cannot reset it.
export function createAbuseBudgets(limits: Limits = readAbuseLimits({}), { onReject }: BudgetHook = {}) {
  const budgets: Record<string, ReturnType<typeof createActionBudget>> = {};
  for (const [name, budget] of Object.entries(limits)) {
    const { limit, windowMs } = budget;
    budgets[name] = createActionBudget({ limit, windowMs, onReject: typeof onReject === 'function' ? () => onReject(name) : null });
  }
  return budgets;
}

// HTTP route budgets: the global per-IP limiter still applies on top of these. A route is matched by path prefix, case-insensitively,
// because Express routing is case-insensitive by default.
const HTTP_ROUTE_BUDGETS = Object.freeze({
  recoveryRequest: ['/account/recovery/request'],
  recoveryVerify: ['/account/recovery/verify', '/account/recovery/reset'],
  accountExport: ['/account/export'],
  profileWrite: ['/account/profile'],
  internalToken: ['/internal/maintenance', '/internal/retention/run'],
  analytics: ['/admin/analytics/summary', '/admin/analytics/balance', '/admin/analytics/drilldown'],
});

export const HTTP_ROUTE_BUDGET_FAMILIES = Object.freeze({
  recoveryRequest: 'recovery_request',
  recoveryVerify: 'recovery_verify',
  accountExport: 'account_export',
  profileWrite: 'profile_write',
  internalToken: 'internal_token',
  analytics: 'analytics',
});

function matchesRoute(requestPath: string, prefix: string) {
  return requestPath === prefix || requestPath.startsWith(`${prefix}/`);
}

export function createHttpRouteBudgets({ limits = readAbuseLimits({}), trustProxy = false, onReject }: { limits?: Limits; trustProxy?: boolean } & BudgetHook = {}) {
  const routes = Object.entries(HTTP_ROUTE_BUDGETS).flatMap(([name, prefixes]) => {
    const budget = limits[name] || {};
    const limiter = createHttpRateLimiter({ max: budget.limit, windowMs: budget.windowMs, trustProxy, onReject: typeof onReject === 'function' ? () => onReject(name) : null });
    return prefixes.map(prefix => ({ prefix, limiter }));
  });
  return function httpRouteBudget(req: RateLimitRequest & { path?: string }, res: RateLimitResponse, next: RateLimitNext) {
    const requestPath = String(req.path || '').toLowerCase();
    const route = routes.find(({ prefix }) => matchesRoute(requestPath, prefix));
    if (!route) return next();
    return route.limiter(req, res, next);
  };
}
