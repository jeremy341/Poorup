import http, { type IncomingHttpHeaders, type IncomingMessage, type RequestListener } from 'node:http';
import type { Stats } from 'node:fs';
import { Server } from 'socket.io';
import { assertProductionStoragePaths } from './serverStorePaths.js';
import {
  assertProductionCors, assertProxyPosture, assertTrustedProxyConfig, createCorsOrigin,
  expressTrustProxy, isAllowedSocketOrigin, parseAllowedOrigins, readAbuseLimits,
  readSocketEventLimits, readTrustedProxy, resolveClientAddress,
} from './serverConfig.js';
import { createSocketAdmission, createSocketRateLimiter } from './socketRateLimiter.js';
import { assertRateLimitConfig, createHttpRateLimiter, effectiveHttpLimit, type RateLimitRequest, type RateLimitResponse, type RateLimitNext } from './httpRateLimiter.js';
import { createHttpRouteBudgets, HTTP_ROUTE_BUDGET_FAMILIES } from './abuseBudgets.js';
import { noteRateLimit } from '../opsTelemetry.js';
import { createStaticAssets } from './staticAssets.js';
import {
  attachSocketHttpHeaders, createSecurityMiddleware, createSocketHttpGuard, hardenHttpServer, parseAllowedHosts,
} from './securityHeaders.js';

type ShellRequest = IncomingMessage & RateLimitRequest & { path: string; secure?: boolean };
type ShellResponse = RateLimitResponse & {
  getHeader(name: string): unknown;
  vary(name: string): unknown;
  status(code: number): ShellResponse;
  type(format: string): ShellResponse;
  json(body: object): unknown;
  send(body: unknown): unknown;
};
type ShellMiddleware = (req: ShellRequest, res: ShellResponse, next: RateLimitNext) => unknown;
type ExpressShell = RequestListener & {
  set(name: 'trust proxy', value: ReturnType<typeof expressTrustProxy>): unknown;
  disable(name: 'x-powered-by'): unknown;
  use(...middleware: ShellMiddleware[]): unknown;
};
type Dependencies<A> = {
  env: NodeJS.ProcessEnv;
  publicPath: string;
  createApp(): A;
  staticMiddleware(path: string, options: {
    etag: true;
    maxAge: string;
    index: false;
    setHeaders(response: RateLimitResponse, filePath: string, stat: Stats): unknown;
  }): ShellMiddleware;
  assertPersistenceMode(env: NodeJS.ProcessEnv): unknown;
  metadataConfig(options: { env: NodeJS.ProcessEnv; path: string }): { origin: string };
  indexingWarning(env: NodeJS.ProcessEnv): string;
  errorPage(title: string, message: string): string;
  noteAdmissionRejection(): void;
};
const CRAWLER_TEXT_PATHS = new Set(['/robots.txt', '/sitemap.xml', '/llms.txt', '/llms-full.txt', '/about.md', '/rules.md']);

export function createRuntimeTransport<A extends ExpressShell>({
  env, publicPath, createApp, staticMiddleware, assertPersistenceMode,
  metadataConfig, indexingWarning, errorPage, noteAdmissionRejection,
}: Dependencies<A>) {
  // Before any stateful service opens a file, validate the hosted deployment posture.
  assertProductionStoragePaths(env);
  assertPersistenceMode(env);
  assertProductionCors(env);
  assertProxyPosture(env);

  const app = createApp();
  const server = hardenHttpServer(http.createServer(app));
  assertTrustedProxyConfig(env);
  const trustedProxy = readTrustedProxy(env);
  if (trustedProxy.enabled) app.set('trust proxy', expressTrustProxy(trustedProxy));
  app.disable('x-powered-by');
  const configuredSocketOrigins = parseAllowedOrigins(env);
  const productionRuntime = String(env.NODE_ENV || '').trim().toLowerCase() === 'production';
  const httpsDeployment = productionRuntime || String(env.POORUP_COOKIE_SECURE || '').toLowerCase() === 'true';
  const configuredPublicOrigin = metadataConfig({ env, path: '/' }).origin;
  const indexingNote = indexingWarning(env);
  if (indexingNote) console.warn(indexingNote);
  const connectSources = configuredPublicOrigin
    ? ["'self'", configuredPublicOrigin]
    : (productionRuntime ? ["'self'"] : ["'self'", 'ws:', 'wss:']);
  assertRateLimitConfig(env);
  const allowedHosts = parseAllowedHosts(env.POORUP_ALLOWED_HOSTS);

  // The HTTP policy runs first. Static files are served before the budget,
  // so a cold load of scripts, fonts and other assets doesn't exhaust it.
  app.use(...createSecurityMiddleware({
    connectSources, allowedHosts: env.POORUP_ALLOWED_HOSTS, errorPage, forceHsts: httpsDeployment,
  }));
  const staticAssets = createStaticAssets({ root: publicPath });
  app.use(staticAssets.compressHtml);
  app.use(staticAssets.compressedText);
  app.use(staticMiddleware(publicPath, {
    etag: true,
    maxAge: '1h',
    index: false, // The page router adds route-specific metadata for "/".
    setHeaders: (response, filePath, stat) => staticAssets.setStaticHeaders(response, filePath, stat),
  }));
  const httpRateLimit = createHttpRateLimiter({
    max: effectiveHttpLimit(env), windowMs: env.POORUP_HTTP_RATE_WINDOW_MS, trustProxy: trustedProxy.enabled,
    onReject: () => noteRateLimit('http_global', 'all_http'),
  });
  app.use((req, res, next) => {
    if (req.path === '/healthz' || req.path === '/readyz' || CRAWLER_TEXT_PATHS.has(req.path)) return next();
    return httpRateLimit(req, res, next);
  });
  app.use(createHttpRouteBudgets({
    limits: readAbuseLimits(env), trustProxy: trustedProxy.enabled,
    onReject: name => noteRateLimit('route_budget', HTTP_ROUTE_BUDGET_FAMILIES[name as keyof typeof HTTP_ROUTE_BUDGET_FAMILIES] || 'other'),
  }));

  const socketRateLimiter = createSocketRateLimiter({
    ...readSocketEventLimits(env),
    onReject: kind => noteRateLimit('socket_event', kind === 'blocked' ? 'peer_blocked' : 'per_socket_or_peer'),
  });
  const socketAdmission = createSocketAdmission({
    maxConnections: env.POORUP_SOCKET_MAX_CONNECTIONS,
    maxPerPeer: env.POORUP_SOCKET_MAX_PER_PEER,
    maxHandshakes: env.POORUP_SOCKET_HANDSHAKE_RATE,
    windowMs: env.POORUP_SOCKET_HANDSHAKE_WINDOW_MS,
    onReject: () => noteRateLimit('socket_handshake', 'admission'),
  });
  if (env.NODE_ENV === 'production' && !String(env.POORUP_ALLOWED_ORIGINS || '').trim()) {
    console.warn('POORUP_ALLOWED_ORIGINS is unset; browser-origin Socket.IO requests are blocked until an allow-list is configured.');
  }
  function isOriginAllowedForSocket(origin?: string) {
    if (configuredSocketOrigins.length) return isAllowedSocketOrigin(origin, configuredSocketOrigins);
    if (!productionRuntime) return true;
    return !origin;
  }

  // The handshake uses the same resolved address as the connection lifecycle.
  const peerSocketCounts = new Map<string, number>();
  function socketPeerKey(request?: IncomingMessage | null, handshake?: { address?: string; headers?: IncomingHttpHeaders }) {
    return request
      ? resolveClientAddress({ request }, trustedProxy)
      : resolveClientAddress({ address: handshake?.address, headers: handshake?.headers }, trustedProxy);
  }
  function isPeerAllowedForSocket(request: IncomingMessage) {
    const peerKey = resolveClientAddress({ request }, trustedProxy);
    return socketAdmission.allow(peerKey, io?.engine?.clientsCount || 0, peerSocketCounts.get(peerKey) || 0);
  }
  const io = new Server(server, {
    cors: { origin: createCorsOrigin(env) },
    allowRequest: (request, callback) => {
      const allowed = isOriginAllowedForSocket(request?.headers?.origin) && isPeerAllowedForSocket(request);
      if (!allowed) noteAdmissionRejection();
      callback(null, allowed);
    },
    maxHttpBufferSize: 100_000,
  });
  attachSocketHttpHeaders(server);
  io.engine.use(createSocketHttpGuard({
    allowedHosts, httpRateLimit,
    resolveAddress: request => resolveClientAddress({ request }, trustedProxy),
  }));

  return {
    app, server, io, trustedProxy, productionRuntime, httpsDeployment, configuredPublicOrigin,
    socketRateLimiter, peerSocketCounts, socketPeerKey,
  };
}
