import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createAdminMcpTokenStore } from './typed/adminMcpCredentials.js';
import { registerAdminMcpCredentialRoutes } from './typed/adminMcpCredentialRoutes.js';
import { createAdminGuard, jsonBodyErrorHandler } from './adminOpsGuard.js';

async function check(name, run) {
  try {
    await run();
    console.log(`PASS - ${name}`);
  } catch (error) {
    console.error(`FAIL - ${name}:`, error.message);
    process.exitCode = 1;
  }
}

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'poorup-admin-mcp-'));
  return {
    root,
    filePath: path.join(root, 'credentials.json'),
    cleanup: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

async function listen(app) {
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise(resolve => server.close(resolve)),
  };
}

function call(base, pathname, { cookie = 'poorup_session=admin', method = 'GET', body, headers = {} } = {}) {
  return fetch(`${base}${pathname}`, {
    method,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

await check('issues high-entropy expiring bearer credentials and stores only hashes', () => {
  const files = fixture();
  try {
    let now = Date.UTC(2026, 0, 1);
    const store = createAdminMcpTokenStore({ filePath: files.filePath, now: () => now });
    const issued = store.issue('acct-one', { name: '  Desktop client  ', scope: 'read', expiresInDays: 2 });
    assert.match(issued.token, /^pupmcp_[A-Za-z0-9_-]{43}$/);
    assert.equal(Buffer.from(issued.token.slice('pupmcp_'.length), 'base64url').length, 32);
    assert.deepEqual(issued.credential, {
      id: issued.credential.id,
      name: 'Desktop client',
      scope: 'read',
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 2 * 24 * 60 * 60 * 1000).toISOString(),
    });
    assert.deepEqual(Object.keys(issued.credential).sort(), ['createdAt', 'expiresAt', 'id', 'name', 'scope']);
    assert.equal(store.authenticate(`Bearer ${issued.token}`).accountId, 'acct-one');
    assert.deepEqual(store.authenticate(`Bearer ${issued.token}`), {
      accountId: 'acct-one', tokenId: issued.credential.id, scope: 'read',
    });
    assert.equal(store.authenticate(issued.token), null);
    assert.deepEqual(store.list('acct-two'), []);
    assert.deepEqual(Object.keys(store.list('acct-one')[0]).sort(), ['createdAt', 'expiresAt', 'id', 'name', 'scope']);
    const raw = fs.readFileSync(files.filePath, 'utf8');
    assert.equal(raw.includes(issued.token), false);
    const stored = JSON.parse(raw).tokens[0];
    assert.match(stored.tokenHash, /^[0-9a-f]{64}$/);
    assert.equal(stored.accountId, 'acct-one');
    now += 2 * 24 * 60 * 60 * 1000;
    assert.equal(store.authenticate(`Bearer ${issued.token}`), null);
  } finally {
    files.cleanup();
  }
});

await check('trims and caps names, validates exact scopes and expiry, and bounds active credentials', () => {
  const files = fixture();
  try {
    const store = createAdminMcpTokenStore({ filePath: files.filePath });
    assert.throws(() => store.issue('acct-one', { name: '  ', scope: 'read', expiresInDays: 1 }), /name/);
    assert.throws(() => store.issue('acct-one', { name: 'a'.repeat(81), scope: 'read', expiresInDays: 1 }), /name/);
    assert.throws(() => store.issue('acct-one', { name: 'x', scope: 'READ', expiresInDays: 1 }), /scope/);
    assert.throws(() => store.issue('acct-one', { name: 'x', scope: 'read', expiresInDays: '1' }), /Expiry/);
    assert.throws(() => store.issue('acct-one', { name: 'x', scope: 'read', expiresInDays: 366 }), /Expiry/);
    for (let index = 0; index < 20; index += 1) {
      store.issue('acct-one', { name: `Client ${index}`, scope: 'operate', expiresInDays: 1 });
    }
    assert.throws(() => store.issue('acct-one', { name: 'Client 21', scope: 'read', expiresInDays: 1 }), /at most 20/);
    assert.equal(store.list('acct-two').length, 0);
  } finally {
    files.cleanup();
  }
});

await check('revokes only the owning account and revokeAll is durable', () => {
  const files = fixture();
  try {
    const store = createAdminMcpTokenStore({ filePath: files.filePath });
    const first = store.issue('acct-one', { name: 'First', scope: 'read', expiresInDays: 10 });
    const other = store.issue('acct-two', { name: 'Other', scope: 'operate', expiresInDays: 10 });
    assert.equal(store.revoke('acct-two', first.credential.id), false);
    assert.equal(store.authenticate(`Bearer ${first.token}`).accountId, 'acct-one');
    assert.equal(store.revoke('acct-one', first.credential.id), true);
    assert.equal(store.authenticate(`Bearer ${first.token}`), null);
    const second = store.issue('acct-one', { name: 'Second', scope: 'operate', expiresInDays: 10 });
    assert.equal(store.revokeAll('acct-one'), 1);
    assert.equal(store.authenticate(`Bearer ${second.token}`), null);
    assert.equal(store.authenticate(`Bearer ${other.token}`).accountId, 'acct-two');
  } finally {
    files.cleanup();
  }
});

await check('refuses corrupt storage and rolls back an unsuccessful revokeAll write', () => {
  const files = fixture();
  try {
    fs.writeFileSync(files.filePath, '{ broken', 'utf8');
    assert.throws(() => createAdminMcpTokenStore({ filePath: files.filePath }), /corrupt|quarantined/i);
  } finally {
    files.cleanup();
  }

  const durable = fixture();
  try {
    const store = createAdminMcpTokenStore({ filePath: durable.filePath });
    const issued = store.issue('acct-one', { name: 'Retry me', scope: 'read', expiresInDays: 7 });
    const backupPath = `${durable.filePath}.backup`;
    fs.renameSync(durable.filePath, backupPath);
    fs.mkdirSync(durable.filePath);
    assert.throws(() => store.revokeAll('acct-one'));
    assert.equal(store.list('acct-one').length, 1);
    assert.equal(store.authenticate(`Bearer ${issued.token}`).accountId, 'acct-one');
  } finally {
    durable.cleanup();
  }
});

await check('admin credential routes enforce session, admin, origin, private listing, and revocation', async () => {
  const files = fixture();
  const app = express();
  const store = createAdminMcpTokenStore({ filePath: files.filePath });
  const resolveAccount = req => {
    if (req.headers.cookie === 'poorup_session=admin') return { id: 'mcp-test-admin' };
    if (req.headers.cookie === 'poorup_session=member') return { id: 'mcp-test-member' };
    return null;
  };
  registerAdminMcpCredentialRoutes(app, {
    store,
    accountResolver: resolveAccount,
    adminIds: ['mcp-test-admin'],
    createRouter: () => express.Router(),
    json: options => express.json(options),
    createAdminGuard,
    setAnalyticsNoStoreHeaders: res => res.setHeader('Cache-Control', 'no-store'),
    jsonBodyErrorHandler,
  });
  const server = await listen(app);
  try {
    const endpoint = `${server.base}/admin/ops/mcp-credentials`;
    assert.equal((await call(server.base, '/admin/ops/mcp-credentials', { cookie: null })).status, 401);
    assert.equal((await call(server.base, '/admin/ops/mcp-credentials', { cookie: 'poorup_session=member' })).status, 403);
    const originRefusal = await call(server.base, '/admin/ops/mcp-credentials', {
      method: 'POST', body: { name: 'CLI', scope: 'read', expiresInDays: 30 }, headers: { origin: 'https://foreign.example' },
    });
    assert.equal(originRefusal.status, 403);
    assert.equal(store.list('mcp-test-admin').length, 0);

    const createdResponse = await call(server.base, '/admin/ops/mcp-credentials', {
      method: 'POST', body: { name: 'CLI', scope: 'operate', expiresInDays: 30 }, headers: { origin: server.base },
    });
    assert.equal(createdResponse.status, 201);
    assert.equal(createdResponse.headers.get('cache-control'), 'no-store');
    const created = await createdResponse.json();
    assert.equal(created.success, true);
    assert.match(created.token, /^pupmcp_/);
    assert.deepEqual(Object.keys(created.credential).sort(), ['createdAt', 'expiresAt', 'id', 'name', 'scope']);

    const listed = await (await call(server.base, '/admin/ops/mcp-credentials')).json();
    assert.deepEqual(Object.keys(listed.tokens[0]).sort(), ['createdAt', 'expiresAt', 'id', 'name', 'scope']);
    assert.equal(JSON.stringify(listed).includes(created.token), false);
    const memberRevoke = await call(server.base, `${new URL(endpoint).pathname}/${created.credential.id}`, {
      method: 'DELETE', cookie: 'poorup_session=member', headers: { origin: server.base },
    });
    assert.equal(memberRevoke.status, 403);
    const revoked = await call(server.base, `${new URL(endpoint).pathname}/${created.credential.id}`, {
      method: 'DELETE', headers: { origin: server.base },
    });
    assert.equal(revoked.status, 200);
    assert.deepEqual(await revoked.json(), { success: true });
    assert.equal(store.authenticate(`Bearer ${created.token}`), null);
  } finally {
    await server.close();
    files.cleanup();
  }
});
