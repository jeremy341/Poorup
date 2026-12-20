// Same-origin typed client. Every call is abortable, has its own timeout, and classifies failures so the
// shell can show "denied", "rate limited", "unavailable", "refused", "network" and "malformed" as different states.
import type {
  ApiFailure, ApiFailureKind, AnalyticsBalance, OpsAudit, OpsRooms, OpsStatus, ActionOutcome, BotsReport, JoinFunnel, McpCredential, McpCredentialScope,
} from './types';

const DEFAULT_TIMEOUT_MS = 8_000;

export class ApiError extends Error {
  readonly outcomes: ActionOutcome | undefined;
  readonly kind: ApiFailureKind;
  readonly status: number | null;
  readonly retryAfterSeconds: number | null;
  // The parsed body of a failed answer, when there was one. A failed provider test answers non-2xx and
  // still carries the measured result, which the page needs in order to report it.
  readonly payload: Record<string, unknown> | undefined;

  constructor(failure: ApiFailure, outcomes?: ActionOutcome, payload?: Record<string, unknown>) {
    super(failure.message);
    this.name = 'ApiError';
    this.kind = failure.kind;
    this.status = failure.status;
    this.retryAfterSeconds = failure.retryAfterSeconds;
    this.outcomes = outcomes;
    this.payload = payload;
  }

  toFailure(): ApiFailure {
    return {
      kind: this.kind,
      message: this.message,
      status: this.status,
      retryAfterSeconds: this.retryAfterSeconds,
    };
  }
}

export function toApiFailure(error: unknown): ApiFailure {
  if (error instanceof ApiError) return error.toFailure();
  if (error instanceof DOMException && error.name === 'AbortError') {
    return { kind: 'network', message: 'The request timed out.', status: null, retryAfterSeconds: null };
  }
  if (error instanceof TypeError) {
    return { kind: 'network', message: 'The server could not be reached.', status: null, retryAfterSeconds: null };
  }
  return { kind: 'malformed', message: 'The response could not be read.', status: null, retryAfterSeconds: null };
}

// 4xx answers are the server saying "no, this request did not take effect". 401/403 are access, 404 and
// 429 keep their own kinds, and 5xx means the outcome is unknown.
function statusKind(status: number): ApiFailureKind {
  if (status === 401 || status === 403) return 'denied';
  if (status === 429) return 'rate-limited';
  if (status === 404 || status >= 500) return 'unavailable';
  if (status >= 400 && status < 500) return 'refused';
  return 'malformed';
}

function retryAfter(response: Response): number | null {
  const raw = response.headers.get('Retry-After');
  if (!raw) return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : null;
}

interface RequestOptions {
  signal?: AbortSignal;
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: Record<string, unknown>;
  timeoutMs?: number;
}

function actionOutcome(body: Record<string, unknown>): ActionOutcome | undefined {
  if (!body.outcomes || typeof body.outcomes !== 'object') return undefined;
  const outcomes = body.outcomes as Record<string, unknown>;
  const measured = (value: unknown) => typeof value === 'boolean' ? value : null;
  return {
    success: body.success === true,
    effective: measured(outcomes.effective),
    persisted: measured(outcomes.persisted),
    audited: measured(outcomes.auditRecorded),
    ...(typeof body.error === 'string' ? { error: body.error } : {}),
  };
}

async function parseBody(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    throw new ApiError({ kind: 'malformed', message: 'The server answered with invalid JSON.', status: response.status, retryAfterSeconds: null });
  }
  if (!body || typeof body !== 'object') {
    throw new ApiError({ kind: 'malformed', message: 'The server answered with an empty response.', status: response.status, retryAfterSeconds: null });
  }
  return body as Record<string, unknown>;
}

async function readResponse<T>(response: Response): Promise<T> {
  const body = await parseBody(response);
  if (response.ok && body.success !== false) return body as T;
  const message = typeof body.error === 'string' && body.error ? body.error : `The server answered with ${response.status}.`;
  throw new ApiError(
    { kind: statusKind(response.status), message, status: response.status, retryAfterSeconds: retryAfter(response) },
    actionOutcome(body),
    body,
  );
}

function requestInit(options: RequestOptions, signal: AbortSignal): RequestInit {
  const payload = options.body;
  return {
    method: options.method ?? 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json', ...(payload ? { 'Content-Type': 'application/json' } : {}) },
    body: payload ? JSON.stringify(payload) : undefined,
    signal,
  };
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const external = options.signal;
  const onExternalAbort = (): void => timeout.abort();
  external?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const response = await fetch(path, requestInit(options, timeout.signal));
    return await readResponse<T>(response);
  } catch (error) {
    if (external?.aborted) throw new ApiError({ kind: 'cancelled', message: 'Cancelled.', status: null, retryAfterSeconds: null });
    if (error instanceof ApiError) throw error;
    throw new ApiError(toApiFailure(error));
  } finally {
    clearTimeout(timer);
    external?.removeEventListener('abort', onExternalAbort);
  }
}

function withQuery(path: string, params: Record<string, string | number>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) search.set(key, String(value));
  return `${path}?${search.toString()}`;
}

type Shape = (body: Record<string, unknown>) => boolean;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// A 200 whose body is missing the fields a page renders from is a malformed answer. It is refused here,
// as a failure state, instead of throwing during render.
function checked<T>(payload: unknown, label: string, shape: Shape): T {
  if (!isRecord(payload) || !shape(payload)) {
    throw new ApiError({ kind: 'malformed', message: `The ${label} answer was missing fields the desk needs.`, status: 200, retryAfterSeconds: null });
  }
  return payload as T;
}

const statusShape: Shape = body => isRecord(body.health) && Array.isArray(body.health.checks) && isRecord(body.maintenance);
const roomsShape: Shape = body => isRecord(body.totals) && Array.isArray(body.rooms);
const auditShape: Shape = body => Array.isArray(body.entries);
const balanceShape: Shape = body => isRecord(body.overview);
const botsShape: Shape = body => isRecord(body.totals) && Array.isArray(body.providers);
const funnelShape: Shape = body => body.windows === undefined || isRecord(body.windows);

function read<T>(path: string, label: string, shape: Shape, signal?: AbortSignal): Promise<T> {
  return request<unknown>(path, { signal }).then(payload => checked<T>(payload, label, shape));
}

export type ReleaseChange = { mode: OpsStatus['maintenance']['mode']; releaseId?: string; deadline?: string; message?: string }
  | { enabled: boolean; reopen?: boolean; releaseId?: string; message?: string };

async function changeRelease(change: ReleaseChange): Promise<ActionOutcome> {
  try {
    const path = 'mode' in change ? '/admin/ops/maintenance' : '/admin/ops/lockout';
    const body = await request<Record<string, unknown>>(path, { method: 'POST', body: change });
    return actionOutcome(body) ?? {
      success: body.success === true,
      effective: null,
      persisted: body.persisted === false ? false : null,
      audited: typeof body.auditRecorded === 'boolean' ? body.auditRecorded : body.audited === false ? false : null,
    };
  } catch (error) {
    // A refusal means the write did not take effect, whatever the server measured about the rest of it.
    if (error instanceof ApiError && error.kind === 'refused') {
      const base: ActionOutcome = error.outcomes ?? { success: false, effective: null, persisted: null, audited: null };
      return { ...base, success: false, effective: false, error: error.message };
    }
    if (error instanceof ApiError && error.outcomes) return error.outcomes;
    throw error;
  }
}

const MCP_CREDENTIALS = '/admin/ops/mcp-credentials';
function isMcpCredential(value: unknown): value is McpCredential {
  return isRecord(value)
    && typeof value.id === 'string' && typeof value.name === 'string'
    && (value.scope === 'read' || value.scope === 'operate')
    && typeof value.createdAt === 'string' && typeof value.expiresAt === 'string';
}

export const api = {
  mcpCredentials: (signal?: AbortSignal): Promise<{ tokens: McpCredential[] }> =>
    read(MCP_CREDENTIALS, 'MCP credentials', body => Array.isArray(body.tokens) && body.tokens.every(isMcpCredential), signal),
  createMcpCredential: (input: { name: string; scope: McpCredentialScope; expiresInDays: number }): Promise<{ token: string; credential: McpCredential }> =>
    request<unknown>(MCP_CREDENTIALS, { method: 'POST', body: input }).then(payload =>
      checked(payload, 'new MCP credential', body => typeof body.token === 'string' && isMcpCredential(body.credential))),
  revokeMcpCredential: (id: string): Promise<{ success: boolean }> =>
    request(`${MCP_CREDENTIALS}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  status: (signal?: AbortSignal): Promise<OpsStatus> => read<OpsStatus>('/admin/ops/status', 'status', statusShape, signal),
  rooms: (signal?: AbortSignal): Promise<OpsRooms> => read<OpsRooms>('/admin/ops/rooms', 'rooms', roomsShape, signal),
  audit: (limit: number, signal?: AbortSignal): Promise<OpsAudit> => read<OpsAudit>(withQuery('/admin/ops/audit', { limit }), 'audit', auditShape, signal),
  balance: (tab: string, range: string, signal?: AbortSignal): Promise<AnalyticsBalance> =>
    read<AnalyticsBalance>(withQuery('/admin/analytics/balance', { tab, range, includeStale: 'true' }), 'analytics', balanceShape, signal),
  bots: (range: string, signal?: AbortSignal): Promise<BotsReport> =>
    read<BotsReport>(withQuery('/admin/ops/bots', { range }), 'bots', botsShape, signal),
  joinFunnel: (signal?: AbortSignal): Promise<JoinFunnel> =>
    read<JoinFunnel>('/admin/ops/join-funnel', 'join funnel', funnelShape, signal),
  logout: (signal?: AbortSignal): Promise<{ success: boolean }> =>
    request<{ success: boolean }>('/account/logout', { signal, method: 'POST', body: {} }),
  changeRelease,
};
