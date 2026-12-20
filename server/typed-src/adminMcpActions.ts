import type { AdminRequest } from './adminOpsGuard.js';
import type { RouteHandler, RouteResponse } from './httpRouteContracts.js';

interface McpAction {
  method: 'GET' | 'POST';
  path: string;
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
  params?: Record<string, string>;
}

type ActionRequest = AdminRequest & { params: Record<string, string>; adminAccountId: string };
type ActionHandler = RouteHandler<ActionRequest>;
export type RegisterMcpAction = (method: McpAction['method'], path: string, ...handlers: ActionHandler[]) => void;

// Register only the operator actions exposed by the MCP catalog. In particular,
// no browser session, credential management, or actor drilldown handler is callable.
const ROUTES = new Set([
  'GET /admin/ops/status',
  'GET /admin/ops/rooms',
  'GET /admin/ops/bots',
  'GET /admin/ops/audit',
  'GET /admin/ops/health-history',
  'GET /admin/ops/join-funnel',
  'GET /admin/ops/rate-limits',
  'GET /admin/ops/analytics-pipeline',
  'GET /admin/ops/metric-definitions',
  'GET /admin/ai/status',
  'GET /admin/ai/providers',
  'POST /admin/ops/maintenance',
  'POST /admin/ops/lockout',
  'POST /admin/ai/providers/:id/test',
  'POST /admin/ai/providers/:id/activate',
]);

export function captureMcpActions<R extends object>(router: R, prefix: string, capture?: RegisterMcpAction): R {
  if (!capture) return router;
  return new Proxy(router, {
    get(target, property, receiver) {
      const original: unknown = Reflect.get(target, property, receiver);
      if ((property !== 'get' && property !== 'post') || typeof original !== 'function') return original;
      const method = property === 'get' ? 'GET' : 'POST';
      return (path: string, ...handlers: ActionHandler[]) => {
        capture(method, prefix + path, ...handlers);
        return Reflect.apply(original, target, [path, ...handlers]);
      };
    },
  });
}

function createActionResponse() {
  let status = 200;
  let body: object | string | undefined;
  let retryAfterSeconds: number | undefined;
  const response: RouteResponse = {
    setHeader(name, value) {
      if (name.toLowerCase() !== 'retry-after') return;
      const seconds = Number(value);
      if (Number.isSafeInteger(seconds) && seconds > 0) retryAfterSeconds = seconds;
    },
    status(code) { status = code; return response; },
    type() { return response; },
    json(value) { body = value; return response; },
    send(value) { body = value; return response; },
  };
  return {
    response,
    result: () => body === undefined ? null : {
      status, body, ...(status === 429 && retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    },
  };
}

async function invokeHandlers(handlers: ActionHandler[], accountId: string, action: McpAction) {
  const request: ActionRequest = {
    adminAccountId: accountId, method: action.method, path: action.path, headers: {},
    get: () => undefined, is: () => false, query: action.query, body: action.body, params: action.params ?? {},
  };
  const { response, result } = createActionResponse();
  // These are the route-specific handlers, including the same shared write
  // limiter used by the dashboard. The MCP transport has already authenticated
  // the credential and verified that its account is still an active admin.
  for (const handle of handlers) {
    let proceed = false;
    await handle(request, response, error => {
      if (error) throw error;
      proceed = true;
    });
    const answer = result();
    if (answer) return answer;
    if (!proceed) break;
  }
  return { status: 500, body: { success: false, error: 'The operator action returned no result.' } };
}

export function createAdminMcpActions() {
  const actions = new Map<string, ActionHandler[]>();
  const register: RegisterMcpAction = (method, path, ...handlers) => {
    const key = `${method} ${path}`;
    if (ROUTES.has(key)) actions.set(key, handlers);
  };
  return {
    register,
    invoke(accountId: string, action: McpAction) {
      const handlers = actions.get(`${action.method} ${action.path}`);
      return handlers
        ? invokeHandlers(handlers, accountId, action)
        : Promise.resolve({ status: 404, body: { success: false, error: 'Tool action is unavailable.' } });
    },
  };
}
