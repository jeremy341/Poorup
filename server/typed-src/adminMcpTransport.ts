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
type ParsedHost = Readonly<{ hostname: string; port: string | null }>;
type RequestBudgets = Readonly<{
  tokens: ReturnType<typeof createActionBudget>;
  peers: ReturnType<typeof createActionBudget>;
}>;
type NodeMcpHandler = ReturnType<typeof toNodeHandler>;
type RequestWithMcpAuth = Request & { auth?: NonNullable<McpRequestContext['authInfo']> };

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

const DEFAULT_TOKEN_RATE_LIMIT: RateBudgetConfig = { limit: 120, windowMs: 60_000 };
const DEFAULT_IP_RATE_LIMIT: RateBudgetConfig = { limit: 600, windowMs: 60_000 };
const MCP_SERVER_INFO = Object.freeze({ name: 'poorup-admin', version: '1.0.0' });
const QUIET_LOGGER = Object.freeze({ debug: () => undefined, warn: () => undefined });
const PRINCIPAL_CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const INVALID_HOST_CHARACTERS = /[\\/?#@\s]/;

function isPrincipalIdentifier(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length < 1) return false;
  if (value.length > 200) return false;
  return !PRINCIPAL_CONTROL_CHARACTERS.test(value);
}

function isPrincipalScope(value: unknown): value is AdminMcpPrincipal['scope'] {
  return value === 'read' || value === 'operate';
}

function normalizedPrincipal(value: unknown): AdminMcpPrincipal | null {
  if (value === null || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const accountId = record.accountId;
  if (!isPrincipalIdentifier(accountId)) return null;
  const tokenId = record.tokenId;
  if (!isPrincipalIdentifier(tokenId)) return null;
  const scope = record.scope;
  if (!isPrincipalScope(scope)) return null;
  return Object.freeze({ accountId, tokenId, scope });
}

function principalFromContext(context: McpRequestContext): AdminMcpPrincipal {
  const principal = normalizedPrincipal(context.authInfo?.extra?.poorupAdminPrincipal);
  if (!principal) throw new Error('Authenticated principal context is unavailable.');
  return principal;
}

function isValidHostInput(value: string) {
  if (value.length === 0) return false;
  if (value !== value.trim()) return false;
  return !INVALID_HOST_CHARACTERS.test(value);
}

function hasUnexpectedUrlParts(url: URL) {
  if (url.pathname !== '/') return true;
  if (url.search) return true;
  if (url.hash) return true;
  if (url.username) return true;
  return Boolean(url.password);
}

function parseHost(value: string): ParsedHost | null {
  if (!isValidHostInput(value)) return null;
  try {
    const url = new URL(`http://${value}`);
    if (hasUnexpectedUrlParts(url)) return null;
    // URL drops the default port for its scheme, while an explicit port in the
    // allowlist must remain an exact match.
    const explicitPort = /:(\d+)$/.exec(value)?.[1];
    return { hostname: url.hostname.toLowerCase(), port: explicitPort === undefined ? null : String(Number(explicitPort)) };
  } catch {
    return null;
  }
}

function allowedHostKey(host: ParsedHost) {
  return host.port ? `${host.hostname}:${host.port}` : host.hostname;
}

function isIntegerInRange(value: number, minimum: number, maximum: number) {
  return Number.isInteger(value) && value >= minimum && value <= maximum;
}

function normalizeRateBudget(value: RateBudgetConfig | undefined, fallback: RateBudgetConfig, name: string) {
  const limit = Number(value?.limit ?? fallback.limit);
  const windowMs = Number(value?.windowMs ?? fallback.windowMs);
  if (!isIntegerInRange(limit, 1, 100_000)) {
    throw new Error(`${name} limit must be a positive integer no greater than 100000.`);
  }
  if (!isIntegerInRange(windowMs, 1_000, 86_400_000)) {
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

async function authenticateMcpRequest(
  request: RequestWithMcpAuth,
  response: Response,
  authenticate: AdminMcpTransportOptions['authenticate'],
): Promise<AdminMcpPrincipal | null> {
  try {
    const principal = normalizedPrincipal(await authenticate(headerValue(request.headers.authorization)));
    if (principal) return principal;
  } catch {
    sendError(response, 503, 'AUTHENTICATION_UNAVAILABLE', 'Authentication is temporarily unavailable.');
    return null;
  }
  response.setHeader('WWW-Authenticate', 'Bearer');
  sendError(response, 401, 'UNAUTHORIZED', 'A valid bearer token is required.');
  return null;
}

function validateOrigin(request: RequestWithMcpAuth, response: Response, allowedOrigins: readonly string[]) {
  const origin = headerValue(request.headers.origin);
  if (isAllowedSocketOrigin(origin, [...allowedOrigins])) return true;
  sendError(response, 403, 'ORIGIN_FORBIDDEN', 'This origin is not allowed.');
  return false;
}

function isAllowedRequestHost(hostHeader: string | undefined, hosts: ReadonlySet<string>) {
  if (hosts.size === 0) return true;
  const requestHost = parseHost(hostHeader || '');
  if (!requestHost) return false;
  if (hosts.has(requestHost.hostname)) return true;
  if (!requestHost.port) return false;
  return hosts.has(allowedHostKey(requestHost));
}

function validateHost(request: RequestWithMcpAuth, response: Response, hosts: ReadonlySet<string>) {
  if (isAllowedRequestHost(headerValue(request.headers.host), hosts)) return true;
  sendError(response, 421, 'HOST_FORBIDDEN', 'This host is not allowed.');
  return false;
}

function validateHttps(request: RequestWithMcpAuth, response: Response, requireHttps: boolean) {
  if (!requireHttps || request.secure === true) return true;
  sendError(response, 403, 'HTTPS_REQUIRED', 'HTTPS is required.');
  return false;
}

function validateRequestPolicy(
  request: RequestWithMcpAuth,
  response: Response,
  allowedOrigins: readonly string[],
  hosts: ReadonlySet<string>,
  requireHttps: boolean,
) {
  if (!validateOrigin(request, response, allowedOrigins)) return false;
  if (!validateHost(request, response, hosts)) return false;
  return validateHttps(request, response, requireHttps);
}

function retryAfterForRequest(
  request: RequestWithMcpAuth,
  principal: AdminMcpPrincipal,
  budgets: RequestBudgets,
  now: () => number,
) {
  const nowValue = Number(now());
  const at = Number.isFinite(nowValue) ? nowValue : Date.now();
  const tokenWait = budgets.tokens.take(`${principal.accountId}:${principal.tokenId}`, at);
  const peerWait = budgets.peers.take(peerBucketKey(request.ip || request.socket.remoteAddress), at);
  return Math.max(tokenWait || 0, peerWait || 0);
}

function rejectRateLimitedRequest(
  request: RequestWithMcpAuth,
  response: Response,
  principal: AdminMcpPrincipal,
  budgets: RequestBudgets,
  now: () => number,
) {
  const retryAfterMs = retryAfterForRequest(request, principal, budgets, now);
  if (retryAfterMs <= 0) return false;
  sendError(response, 429, 'RATE_LIMITED', 'Too many MCP requests. Try again shortly.', retryAfterMs);
  return true;
}

async function dispatchMcpRequest(
  request: RequestWithMcpAuth,
  response: Response,
  principal: AdminMcpPrincipal,
  nodeHandler: NodeMcpHandler,
) {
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
}

async function handleMcpRequest(
  request: RequestWithMcpAuth,
  response: Response,
  options: {
    authenticate: AdminMcpTransportOptions['authenticate'];
    allowedOrigins: readonly string[];
    hosts: ReadonlySet<string>;
    requireHttps: boolean;
    budgets: RequestBudgets;
    now: () => number;
    nodeHandler: NodeMcpHandler;
  },
) {
  setNoStore(response);
  const principal = await authenticateMcpRequest(request, response, options.authenticate);
  if (!principal) return;
  if (!validateRequestPolicy(request, response, options.allowedOrigins, options.hosts, options.requireHttps)) return;
  if (rejectRateLimitedRequest(request, response, principal, options.budgets, options.now)) return;
  await dispatchMcpRequest(request, response, principal, options.nodeHandler);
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
  const budgets: RequestBudgets = {
    tokens: createActionBudget({ ...tokenBudget, now }),
    peers: createActionBudget({ ...ipBudget, now }),
  };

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

  const requestOptions = { authenticate, allowedOrigins, hosts, requireHttps, budgets, now, nodeHandler };
  app.all('/mcp', (request: RequestWithMcpAuth, response: Response) =>
    handleMcpRequest(request, response, requestOptions));

  return Object.freeze({ close: () => mcpHandler.close() });
}
