#!/usr/bin/env node
// Compare normal anonymous navigation and a partial read-only fixture. No sessions, account data, or commands.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { expect as playwrightExpect } from '@playwright/test';
import { repo, serverFixture } from './fixture.mjs';

const expect = playwrightExpect.configure({ timeout: 12_000 });
const { values } = parseArgs({ options: {
  before: { type: 'string' }, after: { type: 'string', default: repo },
  out: { type: 'string', default: 'qa-artifacts/analytics-composition' },
  width: { type: 'string', multiple: true }, renderer: { type: 'string', multiple: true },
} });
assert(values.before, 'Pass --before with the exact clean comparison checkout.');
const before = resolve(values.before), after = resolve(values.after), output = resolve(values.out);
assert.notEqual(before, after, 'Baseline and candidate need separate checkouts');
const git = (checkout, args) => execFileSync('git', args, { cwd: checkout, encoding: 'utf8' }).trim();
const checkouts = { before: git(before, ['rev-parse', 'HEAD']), after: git(after, ['rev-parse', 'HEAD']) };
for (const checkout of [before, after]) {
  assert.equal(git(checkout, ['status', '--porcelain', '--untracked-files=no']), '', 'Capture from clean committed source trees');
}
const viewports = [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }]
  .filter(viewport => !values.width || values.width.includes(String(viewport.width)));
const renderers = ['react', 'legacy'].filter(renderer => !values.renderer || values.renderer.includes(renderer));
assert(viewports.length && renderers.length, 'Choose a requested desktop width and renderer');

const stamp = '2026-12-03T19:00:00Z';
const endpoint = '/admin/analytics/balance';
const health = { success: true, generatedAt: stamp, health: { state: 'healthy', checks: [] }, maintenance: { mode: 'normal', activeRounds: 0 } };
const weekly = {
  starts: 88, completions: 73, stalls: 4, bankruptcies: 5, comebacks: 8,
  reconnectRate: { value: 0.125, numerator: 11, denominator: 88 },
  afkRate: { value: 0.045, numerator: 4, denominator: 88 },
};
// A valid partial window: the absent categories must disappear, not turn into zero.
const hourly = { starts: 16, completions: 11, reconnectRate: { value: 0.125, numerator: 2, denominator: 16 } };
const query = range => ({ range, boardVariant: 'metro-52', marketComplexity: 'all', botMode: 'all', tab: 'match-health' });
const report = range => ({
  success: true, schemaVersion: 1, generatedAt: stamp,
  filters: { tab: 'match-health', range, boardVariant: 'metro-52' },
  suppression: { minimumCohort: 5, suppressedPanels: 0 },
  overview: { kpis: [{ id: 'started', label: 'Games started', value: (range === 'hour' ? hourly : weekly).starts, unit: 'matches' }] },
  breakdowns: [range === 'hour' ? hourly : weekly],
  dataQuality: { fresh: true, lagSeconds: 30, queueDepth: 0 },
});

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const observations = [];
const captures = [];
const errors = [];

function recordAnalyticsRequest(request, url, reads, authorization) {
  reads.push(Object.fromEntries(url.searchParams));
  if (request.headers()['x-poorup-session-token']) authorization.push('session token');
}

async function interceptAnalytics(context, { server, reads, writes, authorization, useFixture }) {
  await context.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== server.url) return route.abort();
    if (request.method() !== 'GET') {
      if (url.pathname.startsWith('/admin/')) writes.push([request.method(), url.pathname]);
      return route.abort();
    }
    if (url.pathname === endpoint) recordAnalyticsRequest(request, url, reads, authorization);
    if (!useFixture) return route.continue();
    if (url.pathname === '/admin/ops/status') return route.fulfill({ json: health });
    if (url.pathname === endpoint) return route.fulfill({ json: report(url.searchParams.get('range')) });
    return route.continue();
  });
}

async function captureAnalyticsSurface({ page, viewport, renderer, label, state }) {
  await page.mouse.move(1, viewport.height - 1);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter(img => img.complete && img.naturalWidth).map(img => img.decode().catch(() => undefined)));
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  const file = `${viewport.width}x${viewport.height}-${renderer}-${label}-${state}.png`;
  await page.screenshot({ path: join(output, file), animations: 'disabled', caret: 'hide' });
  captures.push({ ...viewport, label, renderer, state, file });
  const surface = await page.locator('#admin-analytics-main').evaluate(root => {
    const bounds = node => { const { x, y, width, height } = node.getBoundingClientRect(); return { x, y, width, height }; };
    const relevant = [...root.querySelectorAll('#admin-analytics-status,[data-section="report-matches"],.analytics-chart-engine')];
    return {
      focus: document.activeElement?.getAttribute('aria-label'), bounds: [bounds(root), ...relevant.map(bounds)],
      status: root.querySelector('#admin-analytics-status')?.outerHTML,
      rows: [...root.querySelectorAll('[data-section="report-matches"] tbody tr')].map(row => row.textContent),
    };
  });
  return { surface };
}

async function run(checkout, label, viewport, renderer, useFixture) {
  const server = await serverFixture({ checkout });
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce', serviceWorkers: 'block' });
  try {
    const reads = [], writes = [], authorization = [];
    await interceptAnalytics(context, { server, reads, writes, authorization, useFixture });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(stamp));
    page.on('pageerror', error => errors.push({ label, viewport, renderer, useFixture, error: error.message }));
    const balanceReply = page.waitForResponse(response => new URL(response.url()).pathname === endpoint);
    const healthReply = page.waitForResponse(response => new URL(response.url()).pathname === '/admin/ops/status');
    await page.goto(`${server.url}/admin/analytics?tab=match-health&range=week&boardVariant=metro-52&client=${renderer}#report`, { waitUntil: 'domcontentloaded' });
    const statusCode = (await balanceReply).status();
    assert.equal(statusCode, useFixture ? 200 : 403);
    assert.equal((await healthReply).status(), useFixture ? 200 : 401);
    await expect(page.locator('[data-section="health"]')).toHaveAttribute('data-section-kind', useFixture ? 'ready' : 'unauthorized');
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('.view:not(.is-hidden)')).toHaveCount(1);
    await expect(page.locator('#admin-analytics-main')).toBeVisible();
    await expect(page.locator('#analytics-tab-matches')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('button', { name: 'Last 7 days' })).toHaveAttribute('aria-pressed', 'true');
    assert.deepEqual(reads[0], query('week'));

    const badge = page.locator('#admin-analytics-status');
    const section = page.locator('[data-section="report-matches"]');
    const table = section.locator('table');
    const chart = section.locator('[data-chart-engine="svg"]');
    const tiles = page.locator('#admin-analytics-grid li');
    let state;
    if (!useFixture) {
      await expect(badge).toHaveAttribute('data-analytics-state', 'unauthorized');
      await expect(badge).toHaveText('ADMIN ACCESS REQUIRED');
      await expect(section).toHaveAttribute('data-section-kind', 'unauthorized');
      await expect(section.locator('[role="alert"]')).toContainText('Sign in with an admin account, then check again.');
      await expect(tiles).toHaveCount(0);
      await expect(chart).toHaveCount(0);
      state = 'anonymous-match-health-refused';
    } else {
      await expect(badge).toHaveAttribute('data-analytics-state', 'verified');
      await expect(section).toHaveAttribute('data-section-kind', 'ready');
      await expect(chart).toHaveCount(2);
      await expect(table.locator('tbody tr')).toHaveCount(7);
      const hour = page.getByRole('button', { name: 'Last hour' });
      await hour.click();
      await expect(hour).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => reads.at(-1)).toEqual(query('hour'));
      await expect(table.locator('tbody th')).toHaveText(['Starts', 'Completions', 'Reconnect rate']);
      await expect(table.locator('tbody tr').filter({ hasText: 'Reconnect rate' }).locator('td')).toHaveText(['12.5%', 'percent', '2', '16']);
      await expect(tiles.filter({ hasText: 'Games started' }).locator('.admin-kpi-value')).toHaveText('16');
      await expect(chart).toHaveCount(2);
      const percent = chart.nth(1);
      await expect(percent).toHaveAttribute('aria-label', /Match reliability, percent/);
      await percent.focus();
      await page.keyboard.press('End');
      await expect(percent).toBeFocused();
      await expect(percent.locator('.pc-live')).toHaveText('Reconnect rate, 12.5%');
      await expect(percent.locator('.pc-bars rect.is-active')).toHaveCount(1);
      const deepLink = new URL(page.url());
      assert.deepEqual(Object.fromEntries(deepLink.searchParams), { client: renderer, range: 'hour', tab: 'matches', boardVariant: 'metro-52' });
      assert.equal(deepLink.hash, '#report');
      state = 'hourly-partial-match-chart';
    }
    const { surface } = await captureAnalyticsSurface({ page, viewport, renderer, label, state });
    if (useFixture) {
      const previousReads = reads.length;
      await page.goto(`${server.url}/?client=${renderer}`, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#view-home')).toBeVisible();
      await expect(page.locator('#view-admin-analytics')).toBeHidden();
      assert.equal(reads.length, previousReads, 'Home does not initiate a report read');
    }
    assert.deepEqual(writes, [], 'No Admin writes were allowed or attempted');
    assert.deepEqual(authorization, [], 'All requests came from a fresh anonymous browser');
    observations.push({ ...viewport, label, renderer, state, reads, statusCode, surface });
    console.log(`PASS ${label} ${renderer} ${viewport.width}x${viewport.height}: ${state}`);
  } finally {
    await context.close();
    await server.close();
  }
}

try {
  for (const viewport of viewports) {
    for (const renderer of renderers) {
      for (const useFixture of [false, true]) {
        await run(before, 'before', viewport, renderer, useFixture);
        await run(after, 'after', viewport, renderer, useFixture);
        const [original, migrated] = observations.slice(-2).map(({ reads, statusCode, surface }) => ({ reads, statusCode, surface }));
        assert.deepEqual(migrated, original, 'Read requests, layout, focus, copy, and data table must match');
      }
    }
  }
  assert.deepEqual(errors, [], 'Browser emitted application errors');
  assert.equal(git(before, ['rev-parse', 'HEAD']), checkouts.before);
  assert.equal(git(after, ['rev-parse', 'HEAD']), checkouts.after);
  await writeFile(join(output, 'coverage.json'), JSON.stringify({
    ...checkouts, browser: browser.version(), stamp, observations, captures, errors,
    fixture: 'Normal loopback 403 report refusal plus a synthetic GET-only fixture; no Admin sessions, writes or provider calls',
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
