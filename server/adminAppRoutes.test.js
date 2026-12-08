// Fixture-based HTTP tests for the Admin Desk shell. Every path lives in a throwaway temp directory.
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { registerAdminAppRoutes, ADMIN_DESK_PAGES } from './adminAppRoutes.js';
import { buildContentSecurityPolicy } from './securityHeaders.js';

async function check(name, run) {
  try {
    await run();
    console.log(`PASS - ${name}`);
  } catch (error) {
    console.error(`FAIL - ${name}:`, error.message);
    process.exitCode = 1;
  }
}

function fixtures() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'poorup-admin-desk-'));
  const publicPath = path.join(root, 'public');
  const adminDist = path.join(root, 'admin-dist');
  fs.mkdirSync(path.join(adminDist, 'assets'), { recursive: true });
  fs.mkdirSync(publicPath, { recursive: true });
  fs.writeFileSync(path.join(publicPath, 'index.html'), '<!doctype html><html><head><meta name="robots" content="noindex,nofollow"></head><body>legacy console</body></html>');
  fs.writeFileSync(path.join(adminDist, 'index.html'), '<!doctype html><html><head><meta name="robots" content="noindex, nofollow"></head><body>admin desk</body></html>');
  fs.writeFileSync(path.join(adminDist, 'theme-init.js'), 'document.documentElement.dataset.theme="light";');
  fs.writeFileSync(path.join(adminDist, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  fs.writeFileSync(path.join(adminDist, 'assets', 'index-a1b2c3d4.js'), 'export const desk = true;');
  // Names as Vite really emits them: the hash is base64url-style, not hex.
  fs.writeFileSync(path.join(adminDist, 'assets', 'index-Dljg3yWT.js'), 'export const vite = true;');
  fs.writeFileSync(path.join(adminDist, 'assets', 'index-B-PAfVJt.css'), 'body{margin:0}');
  return {
    root, publicPath, adminDist,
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

function harness({ mode = 'desk', withDesk = true } = {}) {
  const files = fixtures();
  if (!withDesk) fs.rmSync(files.adminDist, { recursive: true, force: true });
  const app = express();
  // The global CSP and security headers are applied before any route in server.js.
  app.use((_req, res, next) => {
    res.setHeader('Content-Security-Policy', buildContentSecurityPolicy());
    next();
  });
  registerAdminAppRoutes(app, { publicPath: files.publicPath, adminDistPath: files.adminDist, mode });
  // Stubs stand in for the real API routers so a intercepted request is unmistakable.
  app.get('/admin/ops/status', (_req, res) => res.json({ success: true, api: 'ops' }));
  app.get('/admin/ai/providers', (_req, res) => res.json({ success: true, api: 'ai' }));
  app.get('/admin/analytics/balance', (_req, res) => res.json({ success: true, api: 'analytics' }));
  app.get('/admin/analytics', (_req, res) => res.type('html').send('<html><body>metadata router</body></html>'));
  return { files, app };
}

await check('desk mode serves every shell route with noindex, no-store and the unchanged CSP', async () => {
  const { files, app } = harness();
  const { base, close } = await listen(app);
  try {
    for (const page of ADMIN_DESK_PAGES) {
      const response = await fetch(`${base}${page}`);
      const body = await response.text();
      assert.equal(response.status, 200, page);
      assert.match(body, /admin desk/, page);
      assert.match(response.headers.get('content-security-policy') || '', /script-src 'self'/, page);
      assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive', page);
      assert.equal(response.headers.get('cache-control'), 'no-store', page);
    }
  } finally {
    close();
    files.cleanup();
  }
});

await check('API paths and analytics JSON endpoints are never captured by the HTML shell', async () => {
  const { files, app } = harness();
  const { base, close } = await listen(app);
  try {
    for (const [url, expected] of [
      ['/admin/ops/status', 'ops'], ['/admin/ai/providers', 'ai'], ['/admin/analytics/balance', 'analytics'],
    ]) {
      const response = await fetch(`${base}${url}`);
      assert.deepEqual(await response.json(), { success: true, api: expected });
    }
  } finally {
    close();
    files.cleanup();
  }
});

await check('every nested desk route opens on a direct request', async () => {
  const { files, app } = harness();
  const { base, close } = await listen(app);
  try {
    for (const route of ['/admin/analytics/match-health', '/admin/analytics/economy', '/admin/bots', '/admin/providers', '/admin/diagnostics']) {
      const response = await fetch(`${base}${route}`);
      assert.equal(response.status, 200, route);
      assert.match(await response.text(), /admin desk/, route);
    }
  } finally {
    close();
    files.cleanup();
  }
});

await check('old bot and provider links open their React pages', async () => {
  const { files, app } = harness();
  const { base, close } = await listen(app);
  try {
    for (const [source, destination] of [
      ['/admin/analytics?tab=bots', '/admin/bots'],
      ['/admin?admin=provider', '/admin/providers'],
    ]) {
      const response = await fetch(`${base}${source}`, { redirect: 'manual' });
      assert.equal(response.status, 302, source);
      assert.equal(response.headers.get('location'), destination, source);
      assert.equal(response.headers.get('cache-control'), 'no-store', source);
    }
  } finally {
    close();
    files.cleanup();
  }
});

await check('legacy mode keeps the metadata route in charge of /admin/analytics and serves /admin/legacy', async () => {
  const { files, app } = harness({ mode: 'legacy' });
  const { base, close } = await listen(app);
  try {
    const analytics = await fetch(`${base}/admin/analytics`);
    assert.match(await analytics.text(), /metadata router/);
    const overview = await fetch(`${base}/admin/overview`);
    assert.match(await overview.text(), /legacy console/);
    const legacy = await fetch(`${base}/admin/legacy`);
    assert.match(await legacy.text(), /legacy console/);
    assert.equal(legacy.headers.get('cache-control'), 'no-store');
  } finally {
    close();
    files.cleanup();
  }
});

await check('a packaged desk stays disabled until the operator explicitly opts in', async () => {
  const oldMode = process.env.POORUP_ADMIN_UI;
  delete process.env.POORUP_ADMIN_UI;
  const files = fixtures();
  const app = express();
  registerAdminAppRoutes(app, { publicPath: files.publicPath, adminDistPath: files.adminDist });
  const { base, close } = await listen(app);
  try {
    assert.match(await (await fetch(`${base}/admin/overview`)).text(), /legacy console/);
    assert.equal((await fetch(`${base}/admin/theme-init.js`)).status, 404);
  } finally {
    await close();
    files.cleanup();
    if (oldMode !== undefined) process.env.POORUP_ADMIN_UI = oldMode;
  }
});

await check('assets have content-hash caching and cannot escape the dist directory', async () => {
  const { files, app } = harness();
  const { base, close } = await listen(app);
  try {
    const hashed = await fetch(`${base}/admin/assets/index-a1b2c3d4.js`);
    assert.equal(hashed.status, 200);
    assert.match(hashed.headers.get('cache-control') || '', /immutable/);
    assert.equal(await hashed.text(), 'export const desk = true;');
    for (const url of ['/admin/assets/index-Dljg3yWT.js', '/admin/assets/index-B-PAfVJt.css']) {
      const vite = await fetch(`${base}${url}`);
      assert.equal(vite.status, 200, url);
      assert.match(vite.headers.get('cache-control') || '', /immutable/, `${url} is a hashed Vite bundle`);
    }
    const theme = await fetch(`${base}/admin/theme-init.js`);
    assert.equal(theme.status, 200);
    assert.equal(theme.headers.get('cache-control'), 'no-cache');
    const traversal = await fetch(`${base}/admin/assets/..%2findex.html`);
    assert.equal(traversal.status, 404);
    const missing = await fetch(`${base}/admin/assets/nope.js`);
    assert.equal(missing.status, 404);
  } finally {
    close();
    files.cleanup();
  }
});

await check('a checkout without admin/dist falls back to the legacy console instead of a 500', async () => {
  const { files, app } = harness({ withDesk: false });
  const { base, close } = await listen(app);
  try {
    const page = await fetch(`${base}/admin/overview`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /legacy console/);
    const asset = await fetch(`${base}/admin/theme-init.js`);
    assert.equal(asset.status, 404);
  } finally {
    close();
    files.cleanup();
  }
});
