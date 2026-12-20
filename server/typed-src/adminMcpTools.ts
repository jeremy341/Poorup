import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';

export type AdminMcpPrincipal = {
  accountId: string;
  tokenId: string;
  scope: 'read' | 'operate';
};

export type AdminMcpAction = {
  method: 'GET' | 'POST';
  path: string;
  query?: Record<string, unknown>;
  params?: Record<string, string>;
  body?: Record<string, unknown>;
};

export type AdminMcpInvoke = (action: AdminMcpAction) => Promise<{ status: number; body: unknown; retryAfterSeconds?: number }>;

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

const READ_ANNOTATIONS = Object.freeze({
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
});

const CHANGE_ANNOTATIONS = Object.freeze({
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false,
});

const PROVIDER_TEST_ANNOTATIONS = Object.freeze({
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
});

const EMPTY_INPUT = z.object({});
const RANGE = z.enum(['hour', 'day', 'week', 'month']);
const BOT_INPUT = z.object({ range: RANGE.optional().describe('Optional reporting range: hour, day, week, or month.') });
const AUDIT_INPUT = z.object({ limit: z.number().int().min(1).max(500).optional().describe('Number of newest entries to return; defaults to 50 and is capped at 500.') });
const ANALYTICS_INPUT = z.object({
  range: RANGE.optional().describe('Optional reporting range: hour, day, week, or month.'),
  includeStale: z.boolean().default(true).describe('Keep retained analytics visible when the rollup is stale; defaults to the Admin Desk behavior.'),
});

type SimpleReadTool = { name: string; title: string; description: string; path: string };

const STATUS_READ_TOOLS = [
  { name: 'poorup_admin_status', title: 'Poorup admin status', description: 'Read the Admin Desk operational overview and process status.', path: '/admin/ops/status' },
  { name: 'poorup_admin_rooms', title: 'Poorup rooms', description: 'Read the existing Admin Desk room overview.', path: '/admin/ops/rooms' },
] as const satisfies readonly SimpleReadTool[];

const OPERATIONAL_READ_TOOLS = [
  { name: 'poorup_admin_readiness_history', title: 'Poorup readiness history', description: 'Read process readiness samples retained by the existing Admin Desk diagnostics route.', path: '/admin/ops/health-history' },
  { name: 'poorup_admin_join_funnel', title: 'Poorup join funnel', description: 'Read process-local join funnel telemetry from the Admin Desk.', path: '/admin/ops/join-funnel' },
  { name: 'poorup_admin_rate_limits', title: 'Poorup rate limits', description: 'Read process-local rate limit telemetry from the Admin Desk.', path: '/admin/ops/rate-limits' },
  { name: 'poorup_admin_analytics_pipeline', title: 'Poorup analytics pipeline', description: 'Read analytics rollup pipeline health and lag from the Admin Desk.', path: '/admin/ops/analytics-pipeline' },
  { name: 'poorup_admin_metric_catalog', title: 'Poorup metric catalog', description: 'Read the Admin Desk metric definitions and measurement guidance.', path: '/admin/ops/metric-definitions' },
  { name: 'poorup_admin_provider_list', title: 'Poorup AI provider list', description: 'Read configured AI provider profiles and active provider metadata. Credential fields are redacted from MCP output.', path: '/admin/ai/providers' },
  { name: 'poorup_admin_provider_status', title: 'Poorup AI provider status', description: 'Read the active AI provider health and configuration storage status. Credential fields are redacted from MCP output.', path: '/admin/ai/status' },
] as const satisfies readonly SimpleReadTool[];

const ANALYTICS_TOOLS = [
  { name: 'poorup_admin_analytics_overview', title: 'Poorup analytics overview', tab: 'overview' },
  { name: 'poorup_admin_analytics_match_health', title: 'Poorup match health analytics', tab: 'match-health' },
  { name: 'poorup_admin_analytics_economy', title: 'Poorup economy analytics', tab: 'economy' },
] as const;

const CREDENTIAL_FIELDS = new Set([
  'key', 'apikey', 'keycipher', 'token', 'accesstoken', 'refreshtoken', 'sessiontoken', 'bearertoken',
  'secret', 'clientsecret', 'password', 'credential', 'authorization', 'privatekey',
]);

function isCredentialField(key: string) {
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  return CREDENTIAL_FIELDS.has(normalized);
}

function redactInlineCredentials(value: string) {
  return value
    .replace(/pupmcp_[A-Za-z0-9_-]{43}/g, '[REDACTED]')
    .replace(/\b(https?:\/\/)[^/\s@]+@/gi, '$1[REDACTED]@')
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*/gi, '$1 [REDACTED]')
    .replace(/\b(api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|authorization)=([^&\s]+)/gi, '$1=[REDACTED]');
}

function primitiveJson(value: unknown): JsonValue | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return redactInlineCredentials(value);
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'bigint') return value.toString(10);
  if (typeof value !== 'object') return null;
  return undefined;
}

function jsonObject(value: object, seen: WeakSet<object>, depth: number): JsonValue {
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map(item => toJson(item, seen, depth + 1));
    return Object.fromEntries(Object.entries(value).map(([key, nested]) => [
      key, isCredentialField(key) ? '[REDACTED]' : toJson(nested, seen, depth + 1),
    ]));
  } catch {
    return '[Unserializable]';
  } finally {
    seen.delete(value);
  }
}

function toJson(value: unknown, seen = new WeakSet<object>(), depth = 0): JsonValue {
  const primitive = primitiveJson(value);
  if (primitive !== undefined) return primitive;
  if (depth >= 20) return '[Truncated]';
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  const object = value as object;
  if (seen.has(object)) return '[Circular]';
  return jsonObject(object, seen, depth);
}

function mcpJsonResult(statusInput: unknown, body: unknown, retryAfterInput?: unknown) {
  const candidate = Number(statusInput);
  const status = Number.isInteger(candidate) && candidate >= 100 && candidate <= 599 ? candidate : 500;
  const retryAfterCandidate = Number(retryAfterInput);
  const retryAfterSeconds = status === 429 && Number.isFinite(retryAfterCandidate) && retryAfterCandidate > 0
    ? Math.ceil(retryAfterCandidate)
    : undefined;
  const structuredContent = {
    status,
    body: toJson(body),
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
  };
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(structuredContent) }],
    structuredContent,
    ...(status >= 400 ? { isError: true } : {}),
  };
}

async function invokeTool(invoke: AdminMcpInvoke, action: AdminMcpAction) {
  try {
    const response = await invoke(action);
    return mcpJsonResult(response?.status, response?.body, response?.retryAfterSeconds);
  } catch {
    return mcpJsonResult(502, { success: false, error: 'Admin tool invocation failed.' });
  }
}

function confirmationRequired() {
  return mcpJsonResult(400, { success: false, error: 'Set confirm to true to run this operation.' });
}

function registerSimpleReadTools(server: McpServer, invoke: AdminMcpInvoke, tools: readonly SimpleReadTool[]) {
  for (const tool of tools) {
    server.registerTool(tool.name, {
      title: tool.title,
      description: tool.description,
      inputSchema: EMPTY_INPUT,
      annotations: READ_ANNOTATIONS,
    }, async () => invokeTool(invoke, { method: 'GET', path: tool.path }));
  }
}

function registerActivityReadTools(server: McpServer, invoke: AdminMcpInvoke) {
  server.registerTool('poorup_admin_bots', {
    title: 'Poorup bot activity',
    description: 'Read the Admin Desk bot activity report for one of its supported ranges.',
    inputSchema: BOT_INPUT,
    annotations: READ_ANNOTATIONS,
  }, async ({ range }) => invokeTool(invoke, {
    method: 'GET',
    path: '/admin/ops/bots',
    ...(range ? { query: { range } } : {}),
  }));

  server.registerTool('poorup_admin_audit', {
    title: 'Poorup audit log',
    description: 'Read the newest bounded page of the Admin Desk operator audit log.',
    inputSchema: AUDIT_INPUT,
    annotations: READ_ANNOTATIONS,
  }, async ({ limit }) => invokeTool(invoke, {
    method: 'GET',
    path: '/admin/ops/audit',
    query: { limit: limit ?? 50 },
  }));
}

function registerAnalyticsTools(server: McpServer, invoke: AdminMcpInvoke) {
  for (const tool of ANALYTICS_TOOLS) {
    server.registerTool(tool.name, {
      title: tool.title,
      description: `Read the existing ${tool.tab} analytics report. Only the Admin Desk range and retained-data option are exposed.`,
      inputSchema: ANALYTICS_INPUT,
      annotations: READ_ANNOTATIONS,
    }, async ({ range, includeStale }) => invokeTool(invoke, {
      method: 'GET',
      path: '/admin/analytics/balance',
      query: {
        tab: tool.tab,
        includeStale: includeStale ? 'true' : 'false',
        ...(range ? { range } : {}),
      },
    }));
  }
}

function registerReleaseTools(server: McpServer, invoke: AdminMcpInvoke) {
  server.registerTool('poorup_admin_set_release_mode', {
    title: 'Set Poorup release mode',
    description: 'Set the existing release mode to normal, draining, or maintenance. Requires explicit confirm=true; the route records outcomes and audit state.',
    inputSchema: z.object({
      mode: z.enum(['normal', 'draining', 'maintenance']),
      releaseId: z.string().max(80).optional().describe('Optional release identifier for a drain or maintenance mode.'),
      deadline: z.string().max(64).optional().describe('Optional drain deadline accepted by the existing route.'),
      message: z.string().max(2_000).optional().describe('Optional operator message accepted by the existing route.'),
      confirm: z.boolean().describe('Must be true to perform the requested mode change.'),
    }),
    annotations: CHANGE_ANNOTATIONS,
  }, async ({ mode, releaseId, deadline, message, confirm }) => {
    if (!confirm) return confirmationRequired();
    const body: Record<string, unknown> = { mode };
    if (releaseId !== undefined) body.releaseId = releaseId;
    if (deadline !== undefined) body.deadline = deadline;
    if (message !== undefined) body.message = message;
    return invokeTool(invoke, { method: 'POST', path: '/admin/ops/maintenance', body });
  });

  server.registerTool('poorup_admin_set_lockout', {
    title: 'Set Poorup public lockout',
    description: 'Use the existing lockout route to close or reopen the public site. Requires explicit confirm=true; the route records outcomes and audit state.',
    inputSchema: z.object({
      enabled: z.boolean(),
      reopen: z.boolean().optional().describe('Set true with enabled=false to return directly to normal mode.'),
      releaseId: z.string().max(80).optional().describe('Optional release identifier when enabling lockout.'),
      message: z.string().max(2_000).optional().describe('Optional operator message accepted by the existing route.'),
      confirm: z.boolean().describe('Must be true to perform the requested lockout change.'),
    }),
    annotations: CHANGE_ANNOTATIONS,
  }, async ({ enabled, reopen, releaseId, message, confirm }) => {
    if (!confirm) return confirmationRequired();
    const body: Record<string, unknown> = { enabled };
    if (reopen !== undefined) body.reopen = reopen;
    if (releaseId !== undefined) body.releaseId = releaseId;
    if (message !== undefined) body.message = message;
    return invokeTool(invoke, { method: 'POST', path: '/admin/ops/lockout', body });
  });
}

function registerProviderTools(server: McpServer, invoke: AdminMcpInvoke) {
  server.registerTool('poorup_admin_test_provider', {
    title: 'Test Poorup AI provider',
    description: 'Run the existing audited connection test for a saved AI provider. This makes an outbound request to that provider and requires explicit confirm=true.',
    inputSchema: z.object({
      id: z.string().min(1).max(120),
      confirm: z.boolean().describe('Must be true to run and record the provider connection test.'),
    }),
    annotations: PROVIDER_TEST_ANNOTATIONS,
  }, async ({ id, confirm }) => {
    if (!confirm) return confirmationRequired();
    return invokeTool(invoke, { method: 'POST', path: '/admin/ai/providers/:id/test', params: { id } });
  });

  server.registerTool('poorup_admin_activate_provider', {
    title: 'Activate Poorup AI provider',
    description: 'Activate an already tested saved AI provider through the existing audited route. Requires explicit confirm=true.',
    inputSchema: z.object({
      id: z.string().min(1).max(120),
      confirm: z.boolean().describe('Must be true to activate the provider.'),
    }),
    annotations: CHANGE_ANNOTATIONS,
  }, async ({ id, confirm }) => {
    if (!confirm) return confirmationRequired();
    return invokeTool(invoke, { method: 'POST', path: '/admin/ai/providers/:id/activate', params: { id } });
  });
}

/** Register the fixed Poorup admin tool catalog for the caller's credential scope. */
export function registerAdminMcpTools(server: McpServer, principal: AdminMcpPrincipal, invoke: AdminMcpInvoke): void {
  registerSimpleReadTools(server, invoke, STATUS_READ_TOOLS);
  registerActivityReadTools(server, invoke);
  registerAnalyticsTools(server, invoke);
  registerSimpleReadTools(server, invoke, OPERATIONAL_READ_TOOLS);
  if (principal.scope !== 'operate') return;
  registerReleaseTools(server, invoke);
  registerProviderTools(server, invoke);
}
