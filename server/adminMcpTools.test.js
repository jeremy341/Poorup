import assert from 'node:assert/strict';
import test from 'node:test';
import { registerAdminMcpTools } from './typed-src/adminMcpTools.ts';

function buildHarness(scope = 'operate', invoke = async () => ({ status: 200, body: { success: true } })) {
  const tools = new Map();
  const server = {
    registerTool(name, config, handler) {
      tools.set(name, { config, handler });
      return {};
    },
  };
  registerAdminMcpTools(server, { accountId: 'acct-test', tokenId: 'token-test', scope }, invoke);
  return tools;
}

async function call(tools, name, input = {}) {
  const tool = tools.get(name);
  assert.ok(tool, `Expected tool ${name} to be registered.`);
  const parsed = tool.config.inputSchema.parse(input);
  return tool.handler(parsed);
}

test('read credentials only receive fixed read tools with read-only annotations', async () => {
  const actions = [];
  const tools = buildHarness('read', async action => {
    actions.push(action);
    return { status: 200, body: { success: true, mode: 'normal' } };
  });

  assert.ok(tools.has('poorup_admin_status'));
  assert.ok(tools.has('poorup_admin_analytics_match_health'));
  assert.ok(tools.has('poorup_admin_provider_list'));
  assert.equal(tools.has('poorup_admin_set_release_mode'), false);
  assert.equal(tools.has('poorup_admin_set_lockout'), false);
  assert.equal(tools.has('poorup_admin_test_provider'), false);
  assert.equal(tools.has('poorup_admin_activate_provider'), false);
  assert.equal([...tools.keys()].some(name => name.includes('drilldown')), false);

  const status = await call(tools, 'poorup_admin_status');
  assert.deepEqual(actions, [{ method: 'GET', path: '/admin/ops/status' }]);
  assert.deepEqual(status.structuredContent, { status: 200, body: { success: true, mode: 'normal' } });
  assert.equal(JSON.parse(status.content[0].text).body.mode, 'normal');
  assert.deepEqual(tools.get('poorup_admin_status').config.annotations, {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  });
});

test('analytics tools preserve includeStale and send only fixed bounded dashboard filters', async () => {
  const actions = [];
  const tools = buildHarness('read', async action => {
    actions.push(action);
    return { status: 200, body: { success: true } };
  });

  await call(tools, 'poorup_admin_analytics_match_health', { range: 'week' });
  await call(tools, 'poorup_admin_analytics_economy', { includeStale: false });
  assert.deepEqual(actions, [
    {
      method: 'GET',
      path: '/admin/analytics/balance',
      query: { tab: 'match-health', includeStale: 'true', range: 'week' },
    },
    {
      method: 'GET',
      path: '/admin/analytics/balance',
      query: { tab: 'economy', includeStale: 'false' },
    },
  ]);
});

test('provider output redacts structured and inline credential values', async () => {
  const tools = buildHarness('read', async () => ({
    status: 200,
    body: {
      providers: [{ id: 'provider-1', apiKey: 'raw-secret', keyCipher: 'encrypted-secret', label: 'main' }],
      status: 'Authorization=raw-auth',
      url: 'https://user:password@provider.example/v1?token=raw-token',
    },
  }));

  const result = await call(tools, 'poorup_admin_provider_list');
  const text = result.content[0].text;
  assert.equal(text.includes('raw-secret'), false);
  assert.equal(text.includes('encrypted-secret'), false);
  assert.equal(text.includes('raw-auth'), false);
  assert.equal(text.includes('raw-token'), false);
  assert.equal(result.structuredContent.body.providers[0].apiKey, '[REDACTED]');
  assert.equal(result.structuredContent.body.providers[0].id, 'provider-1');
});

test('operate tools require confirmation and use fixed route templates with separate params', async () => {
  const actions = [];
  const tools = buildHarness('operate', async action => {
    actions.push(action);
    return { status: 200, body: { success: true } };
  });

  const blocked = await call(tools, 'poorup_admin_set_lockout', { enabled: true, confirm: false });
  assert.equal(blocked.isError, true);
  assert.equal(actions.length, 0);

  await call(tools, 'poorup_admin_set_release_mode', { mode: 'draining', deadline: '2030-01-01T00:00:00.000Z', confirm: true });
  await call(tools, 'poorup_admin_set_lockout', { enabled: false, reopen: true, confirm: true });
  await call(tools, 'poorup_admin_test_provider', { id: 'provider-1', confirm: true });
  await call(tools, 'poorup_admin_activate_provider', { id: 'provider-1', confirm: true });

  assert.deepEqual(actions, [
    { method: 'POST', path: '/admin/ops/maintenance', body: { mode: 'draining', deadline: '2030-01-01T00:00:00.000Z' } },
    { method: 'POST', path: '/admin/ops/lockout', body: { enabled: false, reopen: true } },
    { method: 'POST', path: '/admin/ai/providers/:id/test', params: { id: 'provider-1' } },
    { method: 'POST', path: '/admin/ai/providers/:id/activate', params: { id: 'provider-1' } },
  ]);
  assert.deepEqual(tools.get('poorup_admin_test_provider').config.annotations, {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  });
});

test('thrown adapter errors become bounded JSON errors without exposing exception text', async () => {
  const tools = buildHarness('read', async () => { throw new Error('apiKey=never-display'); });
  const result = await call(tools, 'poorup_admin_rooms');

  assert.equal(result.isError, true);
  assert.deepEqual(result.structuredContent, {
    status: 502,
    body: { success: false, error: 'Admin tool invocation failed.' },
  });
  assert.equal(result.content[0].text.includes('never-display'), false);
});

test('429 responses retain a positive retryAfterSeconds value in structured and text JSON', async () => {
  const tools = buildHarness('read', async () => ({
    status: 429,
    body: { success: false, error: 'Too many changes.' },
    retryAfterSeconds: 12,
  }));
  const result = await call(tools, 'poorup_admin_rooms');

  assert.deepEqual(result.structuredContent, {
    status: 429,
    body: { success: false, error: 'Too many changes.' },
    retryAfterSeconds: 12,
  });
  assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
});
