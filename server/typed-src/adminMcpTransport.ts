import type { Express, Request, Response } from 'express';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler, DEFAULT_MAX_REQUEST_BODY_SIZE, McpServer, type McpRequestContext } from '@modelcontextprotocol/server';
import { createActionBudget, peerBucketKey } from './rateBuckets.js';
import { isAllowedSocketOrigin } from './serverConfig.js';

export type AdminMcpPrincipal = Readonly<{
  accountId: string;
  tokenId: string;
  scope: 'read' | 'operate';
}>;

type RateBudgetConfig = Readonly<{ limit: number; windowMs: number }>;
type RateBudgetOptions = Readonly<{
  perToken?: RateBudgetConfig;
  perIp?: RateBudgetConfig;
}>;

export type AdminMcpTransportOptions = Readonly<{
  authenticate(authorizationHeader: string | undefined): AdminMcpPrincipal | null | Promise<AdminMcpPrincipal | null>;
  registerTools(server: McpServer, principal: AdminMcpPrincipal): void;
  allowedOrigins?: readonly string[];
  allowedHosts?: readonly string[];
  requireHttps?: boolean;
  maxRequestBodySize?: number;
  rateLimits?: RateBudgetOptions;
  now?: () => number;
}>;

type RequestWithMcpAuth = Request & { auth?: NonNullable<McpRequestContext['authInfo']> };

const DEFAULT_TOKEN_RATE_LIMIT: RateBudgetConfig = { limit: 120, windowMs: 60_000 };
const DEFAULT_IP_RATE_LIMIT: RateBudgetConfig = { limit: 600, windowMs: 60_000 };
const MCP_SERVER_INFO = Object.freeze({ name: 'poorup-admin', version: '1.0.0' });
const QUIET_LOGGER = Object.freeze({ debug: () => undefined, warn: () => undefined });

function normalizedPrincipal(value: unknown): AdminMcpPrincipal | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const accountId = record.accountId;
  const tokenId = record.tokenId;
  const scope = record.scope;
  if (
    typeof accountId !== 'string' || accountId.length < 1 || accountId.length > 200 || /[\u0000-\u001f\u007f]/.test(accountId) ||
    typeof tokenId !== 'string' || tokenId.length < 1 || tokenId.length > 200 || /[\u0000-\u001f\u007f]/.test(tokenId) ||
    (scope !== 'read' && scope !== 'operate')
  ) return null;
  return Object.freeze({ accountId, tokenId, scope });
}

function principalFromContext(context: McpRequestContext): AdminMcpPrincipal {
  const principal = normalizedPrincipal(context.authInfo?.extra?.poorupAdminPrincipal);
  if (!principal) throw new Error('Authenticated principal context is unavailable.');
  return principal;
}

function parseHost(value: string) {
  if (!value || value !== value.trim() || /[\\/?#@\s]/.test(value)) return null;
  try {
    const url = new URL(`http://${value}`);
    if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) return null;
    // URL drops the default port for its scheme, while an explicit port in the
    // allowlist must remain an exact match.
    const explicitPort = /:(\d+)$/.exec(value)?.[1];
    return { hostname: url.hostname.toLowerCase(), port: explicitPort === undefined ? null : String(Number(explicitPort)) };
  } catch {
    return null;
  }
}

function allowedHostKey(host: { hostname: string; port: string | null }) {
  return host.port ? `${host.hostname}:${host.port}` : host.hostname;
}

function normalizeRateBudget(value: RateBudgetConfig | undefined, fallback: RateBudgetConfig, name: string) {
  const limit = Number(value?.limit ?? fallback.limit);
  const windowMs = Number(value?.windowMs ?? fallback.windowMs);
  if (!Number.isFinite(limit) || limit < 1 || limit > 100_000 || !Number.isInteger(limit)) {
    throw new Error(`${name} limit must be a positive integer no greater than 100000.`);
  }
  if (!Number.isFinite(windowMs) || windowMs < 1_000 || windowMs > 86_400_000 || !Number.isInteger(windowMs)) {
    throw new Error(`${name} window must be an integer from 1000 to 86400000 milliseconds.`);
  }
  return { limit, windowMs };
}

function headerValue(value: string | string[] | undefined) {
  return typeof value === 'string' ? value : undefined;
}

function setNoStore(response: Response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Pragma', 'no-cache');
  response.setHeader('Expires', '0');
}

function sendError(response: Response, status: number, code: string, message: string, retryAfterMs?: number) {
  if (retryAfterMs !== undefined) response.setHeader('Retry-After', String(Math.max(1, Math.ceil(retryAfterMs / 1000))));
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.end(JSON.stringify({ error: message, code }));
}

function validBodyLimit(value: number | undefined) {
  const limit = value ?? DEFAULT_MAX_REQUEST_BODY_SIZE;
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('maxRequestBodySize must be a positive integer.');
  return limit;
}

/**
 * Mounts the stateless MCP endpoint at `/mcp`. Mount it before body parsers so
 * authorization and the SDK's bounded body reader run before JSON is parsed.
 */
export function registerAdminMcpTransport(app: Pick<Express, 'all'>, {
  authenticate,
  registerTools,
  allowedOrigins = [],
  allowedHosts = [],
  requireHttps = false,
  maxRequestBodySize,
  rateLimits,
  now = () => Date.now(),
}: AdminMcpTransportOptions) {
  const bodyLimit = validBodyLimit(maxRequestBodySize);
  const hosts = new Set<string>();
  for (const host of allowedHosts) {
    const parsed = parseHost(host);
    if (!parsed) throw new Error('allowedHosts must contain valid host names, optionally with ports.');
    hosts.add(allowedHostKey(parsed));
  }

  const tokenBudget = normalizeRateBudget(rateLimits?.perToken, DEFAULT_TOKEN_RATE_LIMIT, 'Per-token MCP rate');
  const ipBudget = normalizeRateBudget(rateLimits?.perIp, DEFAULT_IP_RATE_LIMIT, 'Per-IP MCP rate');
  const tokens = createActionBudget({ ...tokenBudget, now });
  const peers = createActionBudget({ ...ipBudget, now });

  const mcpHandler = createMcpHandler((context) => {
    const principal = principalFromContext(context);
    const server = new McpServer(MCP_SERVER_INFO);
    registerTools(server, principal);
    return server;
  }, {
    legacy: 'stateless',
    maxRequestBodySize: bodyLimit,
    logger: QUIET_LOGGER,
    onerror: () => undefined,
  });
  const nodeHandler = toNodeHandler(mcpHandler, {
    maxRequestBodySize: bodyLimit,
    onerror: () => undefined,
  });

  app.all('/mcp', async (request: RequestWithMcpAuth, response: Response) => {
    setNoStore(response);

    let principal: AdminMcpPrincipal | null;
    try {
      principal = normalizedPrincipal(await authenticate(headerValue(request.headers.authorization)));
    } catch {
      return sendError(response, 503, 'AUTHENTICATION_UNAVAILABLE', 'Authentication is temporarily unavailable.');
    }
    if (!principal) {
      response.setHeader('WWW-Authenticate', 'Bearer');
      return sendError(response, 401, 'UNAUTHORIZED', 'A valid bearer token is required.');
    }

    const origin = headerValue(request.headers.origin);
    if (!isAllowedSocketOrigin(origin, [...allowedOrigins])) {
      return sendError(response, 403, 'ORIGIN_FORBIDDEN', 'This origin is not allowed.');
    }

    if (hosts.size) {
      const requestHost = parseHost(headerValue(request.headers.host) || '');
      const hostnameAllowed = requestHost && hosts.has(requestHost.hostname);
      const portAllowed = requestHost?.port && hosts.has(allowedHostKey(requestHost));
      if (!requestHost || (!hostnameAllowed && !portAllowed)) {
        return sendError(response, 421, 'HOST_FORBIDDEN', 'This host is not allowed.');
      }
    }

    if (requireHttps && request.secure !== true) {
      return sendError(response, 403, 'HTTPS_REQUIRED', 'HTTPS is required.');
    }

    const nowValue = Number(now());
    const at = Number.isFinite(nowValue) ? nowValue : Date.now();
    const tokenWait = tokens.take(`${principal.accountId}:${principal.tokenId}`, at);
    const peerWait = peers.take(peerBucketKey(request.ip || request.socket.remoteAddress), at);
    const retryAfterMs = Math.max(tokenWait || 0, peerWait || 0);
    if (retryAfterMs > 0) {
      return sendError(response, 429, 'RATE_LIMITED', 'Too many MCP requests. Try again shortly.', retryAfterMs);
    }

    // The adapter reads `req.auth` and passes it through to the SDK factory.
    // The raw Authorization value is deliberately not retained or forwarded.
    request.auth = {
      token: principal.tokenId,
      clientId: principal.accountId,
      scopes: [principal.scope],
      extra: { poorupAdminPrincipal: principal },
    };

    try {
      await nodeHandler(request, response);
    } catch {
      if (!response.headersSent) sendError(response, 500, 'MCP_UNAVAILABLE', 'The MCP service is unavailable.');
    }
  });

  return Object.freeze({ close: () => mcpHandler.close() });
}
