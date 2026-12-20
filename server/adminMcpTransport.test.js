import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import http from 'node:http';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { registerAdminMcpTransport } from './typed/adminMcpTransport.js';

const principalFor = authorization => {
  if (authorization === 'Bearer read-test') return { accountId: 'acct-read', tokenId: 'token-read', scope: 'read' };
  if (authorization === 'Bearer operate-test') return { accountId: 'acct-operate', tokenId: 'token-operate', scope: 'operate' };
  return null;
};

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return `http://127.0.0.1:${address.port}`;
}

async function rawRequest(base, { method = 'GET', headers = {}, body } = {}) {
  const url = new URL('/mcp', base);
  return new Promise((resolve, reject) => {
    const request = http.request({ hostname: url.hostname, port: url.port, path: url.pathname, method, headers }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({
        status: response.statusCode,
        headers: { get: name => response.headers[name.toLowerCase()] ?? null },
        body: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    request.once('error', reject);
    if (body !== undefined) request.write(body);
    request.end();
  });
}

async function startHarness({ allowedHosts, allowedOrigins = ['https://trusted.example'], requireHttps = false, maxRequestBodySize, rateLimits, authenticate = async authorization => principalFor(authorization) } = {}) {
  const app = express();
  const server = http.createServer(app);
  const base = await listen(server);
  const host = new URL(base).host;
  const transport = registerAdminMcpTransport(app, {
    authenticate,
    allowedOrigins,
    allowedHosts: typeof allowedHosts === 'function' ? allowedHosts(host) : (allowedHosts ?? ['127.0.0.1']),
    requireHttps,
    maxRequestBodySize,
    rateLimits,
    registerTools(mcpServer, principal) {
      mcpServer.registerTool('principal', { description: 'Returns the authenticated principal.' }, async () => ({
        content: [{ type: 'text', text: `${principal.accountId}|${principal.scope}` }],
      }));
    },
  });
  return {
    base,
    host,
    async close() {
      await transport.close();
      await new Promise(resolve => server.close(resolve));
    },
  };
}

function clientFor(base, token, versionNegotiation) {
  const client = new Client(
    { name: 'poorup-admin-transport-test', version: '1.0.0' },
    versionNegotiation ? { versionNegotiation } : undefined,
  );
  const transport = new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
  });
  return { client, transport };
}

test('serves official legacy and modern stateless MCP client lifecycles with per-request principals', async () => {
  const registrations = [];
  const app = express();
  const server = http.createServer(app);
  const base = await listen(server);
  const transport = registerAdminMcpTransport(app, {
    allowedHosts: [new URL(base).host],
    allowedOrigins: ['https://trusted.example'],
    authenticate: async authorization => principalFor(authorization),
    registerTools(mcpServer, principal) {
      registrations.push(`${principal.accountId}|${principal.scope}`);
      mcpServer.registerTool('principal', { description: 'Returns the authenticated principal.' }, async () => ({
        content: [{ type: 'text', text: `${principal.accountId}|${principal.scope}` }],
      }));
    },
  });

  try {
    for (const { token, expected, versionNegotiation } of [
      { token: 'read-test', expected: 'acct-read|read' },
      { token: 'operate-test', expected: 'acct-operate|operate', versionNegotiation: { mode: 'auto' } },
    ]) {
      const { client, transport: clientTransport } = clientFor(base, token, versionNegotiation);
      try {
        await client.connect(clientTransport);
        const tools = await client.listTools();
        assert.deepEqual(tools.tools.map(tool => tool.name), ['principal']);
        const result = await client.callTool({ name: 'principal', arguments: {} });
        assert.equal(result.isError, undefined);
        assert.equal(result.content[0]?.text, expected);
      } finally {
        await client.close();
        await clientTransport.close();
      }
    }
    assert.ok(registrations.includes('acct-read|read'));
    assert.ok(registrations.includes('acct-operate|operate'));
    assert.ok(registrations.length >= 6, 'SDK builds a fresh server and tool catalog for each request');
  } finally {
    await transport.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('auth, origin, host, and HTTPS gates run before SDK parsing and every response is no-store', async () => {
  const authHeaders = [];
  const harness = await startHarness({
    authenticate: async authorization => {
      authHeaders.push(authorization);
      return principalFor(authorization);
    },
  });
  try {
    const missingAuth = await fetch(`${harness.base}/mcp`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{not-json',
    });
    assert.equal(missingAuth.status, 401);
    assert.equal(missingAuth.headers.get('cache-control'), 'no-store');
    assert.equal(authHeaders.at(-1), undefined);

    const foreignOrigin = await fetch(`${harness.base}/mcp`, {
      method: 'POST',
      headers: { authorization: 'Bearer read-test', origin: 'https://evil.example', 'content-type': 'application/json' },
      body: '{not-json',
    });
    assert.equal(foreignOrigin.status, 403);
    assert.equal(foreignOrigin.headers.get('cache-control'), 'no-store');

    const foreignHost = await rawRequest(harness.base, {
      method: 'POST',
      headers: { authorization: 'Bearer read-test', host: `evil.example:${new URL(harness.base).port}`, 'content-type': 'application/json' },
      body: '{not-json',
    });
    assert.equal(foreignHost.status, 421);
    assert.equal(foreignHost.headers.get('cache-control'), 'no-store');

    const httpsHarness = await startHarness({ requireHttps: true });
    try {
      const insecure = await fetch(`${httpsHarness.base}/mcp`, { headers: { authorization: 'Bearer read-test' } });
      assert.equal(insecure.status, 403);
      assert.equal(insecure.headers.get('cache-control'), 'no-store');
    } finally {
      await httpsHarness.close();
    }
  } finally {
    await harness.close();
  }
});

test('supports bare host allowlists, enforces explicit ports, and checks auth for legacy GET and DELETE', async () => {
  const calls = [];
  const harness = await startHarness({
    allowedHosts: ['127.0.0.1'],
    authenticate: async authorization => {
      calls.push(authorization);
      return principalFor(authorization);
    },
  });
  try {
    const validPort = await fetch(`${harness.base}/mcp`, { method: 'GET', headers: { authorization: 'Bearer read-test' } });
    assert.equal(validPort.status, 405, 'stateless legacy GET is rejected by the SDK');
    assert.equal(validPort.headers.get('cache-control'), 'no-store');

    const noAuthorization = await fetch(`${harness.base}/mcp`, { method: 'DELETE' });
    assert.equal(noAuthorization.status, 401);

    const explicitPortHarness = await startHarness({
      allowedHosts: ['127.0.0.1:80'],
      authenticate: async authorization => {
        calls.push(authorization);
        return principalFor(authorization);
      },
    });
    try {
      const explicitWrongPort = await rawRequest(explicitPortHarness.base, {
        method: 'DELETE', headers: { authorization: 'Bearer read-test', host: '127.0.0.1:1' },
      });
      assert.equal(explicitWrongPort.status, 421);
    } finally {
      await explicitPortHarness.close();
    }
    assert.deepEqual(calls, ['Bearer read-test', undefined, 'Bearer read-test']);
  } finally {
    await harness.close();
  }
});

test('enforces the SDK body limit after authentication and applies bounded token/IP budgets', async () => {
  let registrations = 0;
  const app = express();
  const server = http.createServer(app);
  const base = await listen(server);
  const transport = registerAdminMcpTransport(app, {
    allowedHosts: ['127.0.0.1'],
    maxRequestBodySize: 64,
    rateLimits: { perToken: { limit: 1, windowMs: 60_000 }, perIp: { limit: 10, windowMs: 60_000 } },
    authenticate: async authorization => principalFor(authorization),
    registerTools(mcpServer) {
      registrations += 1;
      mcpServer.registerTool('principal', { description: 'No-op.' }, async () => ({ content: [{ type: 'text', text: 'ok' }] }));
    },
  });
  try {
    const oversized = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { authorization: 'Bearer operate-test', 'content-type': 'application/json' },
      body: 'x'.repeat(128),
    });
    assert.equal(oversized.status, 413);
    assert.equal(oversized.headers.get('cache-control'), 'no-store');
    assert.equal(registrations, 0, 'oversized bodies are rejected before server construction');

    const first = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { authorization: 'Bearer read-test', 'content-type': 'application/json' },
      body: '{',
    });
    assert.notEqual(first.status, 429);
    const registrationsAfterFirst = registrations;
    const second = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { authorization: 'Bearer read-test', 'content-type': 'application/json' },
      body: '{',
    });
    assert.equal(second.status, 429);
    assert.equal(second.headers.get('cache-control'), 'no-store');
    assert.equal(second.headers.get('retry-after'), '60');
    assert.equal(registrations, registrationsAfterFirst, 'rate limited bodies are not parsed or dispatched');
  } finally {
    await transport.close();
    await new Promise(resolve => server.close(resolve));
  }
});
