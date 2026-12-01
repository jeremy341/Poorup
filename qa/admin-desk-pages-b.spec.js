// Visual and state coverage for the Admin Desk pages restyled in the Orchard pass: Providers, Diagnostics,
// Release, Audit log and NotFound. Every API answer is mocked from the desk fixtures; the page is served by the
// real server with throwaway data directories (qa/admin-desk-run.mjs). PNGs land in qa-artifacts/admin-desk-pages-b.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { degradedStatus, emptyStatus, healthyStatus, opsReads } from './admin-desk-fixtures.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'qa-artifacts', 'admin-desk-pages-b');
fs.mkdirSync(OUT, { recursive: true });

const SIZES = [[1920, 1080], [1366, 1024], [1024, 768], [944, 656]];
const STATES = ['degraded', 'unavailable', 'denied', 'loading', 'empty', 'stale'];
const PAGES = [
  { id: 'providers', path: '/admin/providers', heading: 'Provider settings', states: STATES },
  { id: 'diagnostics', path: '/admin/diagnostics', heading: 'Diagnostics', states: STATES },
  { id: 'release', path: '/admin/release', heading: 'Release', states: STATES },
  { id: 'audit', path: '/admin/audit', heading: 'Audit log', states: STATES },
  { id: 'not-found', path: '/admin/no-such-page', heading: 'This desk page does not exist', states: [] },
];

const now = () => new Date().toISOString();
const profile = (overrides) => ({
  id: 'fixture', label: 'Fixture provider', baseUrl: 'https://example.invalid/v1', model: 'fixture-model', protocol: 'chat',
  detectedProtocol: 'chat', timeoutMs: 4000, maxDecisionsPerGame: 240, keyConfigured: true, ...overrides,
});

function providersBody(scenario) {
  if (scenario === 'empty') return { success: true, providers: [], active: null, provider: null };
  if (scenario === 'degraded') {
    const failing = profile({ lastTest: { ok: false, testedAt: now(), latencyMs: 1500, reason: 'HTTP 401' } });
    return { success: true, active: failing, provider: { state: 'degraded' }, providers: [
      failing,
      profile({ id: 'backup', label: 'Backup profile', keyConfigured: false, lastTest: null }),
    ] };
  }
  const active = profile({ lastTest: { ok: true, testedAt: now(), latencyMs: 212 } });
  return { success: true, active, provider: { state: 'healthy' }, providers: [
    active,
    profile({ id: 'env', label: 'Environment', readOnly: true, keyConfigured: false, lastTest: null }),
  ] };
}

function opsBody(name, scenario) {
  const withAuditLog = (body) => ({ ...body, generatedAt: now() });
  switch (name) {
    case 'status':
      if (scenario === 'degraded') return withAuditLog({ ...degradedStatus, maintenance: { ...degradedStatus.maintenance, lockout: true } });
      if (scenario === 'empty') return withAuditLog(emptyStatus);
      return withAuditLog(healthyStatus);
    case 'audit':
      if (scenario === 'degraded') return { ...opsReads.audit, lastWriteOk: false, health: { state: 'unreadable', since: null, preservedAs: null, message: 'The audit log state could not be read.' } };
      if (scenario === 'empty') return { ...opsReads.audit, total: 0, entries: [] };
      return opsReads.audit;
    case 'health-history':
      if (scenario === 'degraded') return { ...opsReads['health-history'], samples: [
        { at: '2026-11-24T09:01:00.000Z', mode: 'normal', releaseId: 'fixture-2.4', state: 'down', checks: {} },
        { at: '2026-11-24T09:02:00.000Z', mode: 'draining', releaseId: 'fixture-2.4', state: 'degraded', checks: {} },
      ], markers: [{ at: '2026-11-24T09:01:30.000Z', kind: 'release-change', releaseId: 'fixture-2.4', mode: 'draining' }] };
      if (scenario === 'empty') return { ...opsReads['health-history'], samples: [], markers: [] };
      return opsReads['health-history'];
    case 'rate-limits':
      if (scenario === 'degraded') return { windowCoverageSeconds: { '1h': 1200, '24h': 3600 }, limiters: [
        { limiter: 'http', family: 'public', label: 'Public HTTP', rejections: { '1h': 6, '24h': 11, processLifetime: 11 } },
        { limiter: 'socket', family: 'room', label: 'Room actions', rejections: { '1h': null, '24h': null, processLifetime: 2 } },
      ] };
      if (scenario === 'empty') return { windowCoverageSeconds: { '1h': 0, '24h': 0 }, limiters: [] };
      return opsReads['rate-limits'];
    case 'analytics-pipeline':
      if (scenario === 'degraded') return { pipelineHealth: 'degraded', rollupLagSeconds: 900, lastGameplayActivityAt: null, rollup: {
        loaded: true, fresh: false, empty: false, pendingWrites: null, rejectedEvents: 0, oldestAt: null } };
      if (scenario === 'empty') return { pipelineHealth: 'unknown', rollupLagSeconds: null, lastGameplayActivityAt: null, rollup: {
        loaded: false, fresh: null, empty: null, pendingWrites: null, rejectedEvents: null, oldestAt: null } };
      return { ...opsReads['analytics-pipeline'], lastGameplayActivityAt: now() };
    default:
      return null;
  }
}

// Mocks every read the five pages make. `stale` answers the first read and fails every later one, so the page keeps
// its last good snapshot and shows it muted. `loading` never answers. `denied` and `unavailable` answer errors.
async function mockDesk(page, scenario) {
  const calls = {};
  const failure = (name) => {
    if (scenario === 'denied') return { status: 403, json: { success: false, error: 'Forbidden.' } };
    if (scenario === 'unavailable') return { status: 503, json: { success: false, error: 'Service unavailable.' } };
    if (scenario === 'stale' && calls[name] > 1) return { status: 503, json: { success: false, error: 'Service unavailable.' } };
    return null;
  };
  await page.route(/\/admin\/ops\/[a-z-]+(\?.*)?$/, route => {
    if (route.request().method() !== 'GET') return route.fallback();
    const name = new URL(route.request().url()).pathname.split('/').at(-1);
    calls[name] = (calls[name] ?? 0) + 1;
    if (scenario === 'loading') return new Promise(() => { /* never answers: the loading state stays on screen */ });
    const error = failure(name);
    if (error) return route.fulfill(error);
    const body = opsBody(name, scenario);
    return body ? route.fulfill({ json: body }) : route.fallback();
  });
  await page.route(/\/admin\/ai\/providers(\?.*)?$/, route => {
    if (route.request().method() !== 'GET') return route.fallback();
    calls.providers = (calls.providers ?? 0) + 1;
    if (scenario === 'loading') return new Promise(() => { /* never answers */ });
    const error = failure('providers');
    return route.fulfill(error ?? { json: providersBody(scenario) });
  });
}

async function expectContentFits(page) {
  const overflow = await page.evaluate(() => {
    const pane = document.querySelector('.content');
    return pane ? pane.scrollWidth - pane.clientWidth : 0;
  });
  expect(overflow, 'the content pane must not scroll sideways').toBeLessThanOrEqual(1);
}

async function snap(page, name) {
  // Skeletons and loading lines fade in after 160ms; wait past that so the capture shows the settled state.
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
}

function name({ page, scenario, w, h, scheme }) {
  return `${page.id}-${scenario}-${w}x${h}-${scheme}`;
}

const combos = [];
for (const pageDef of PAGES) {
  for (const [w, h] of SIZES) {
    for (const scheme of ['light', 'dark']) combos.push({ page: pageDef, scenario: 'healthy', w, h, scheme });
  }
  for (const scenario of pageDef.states) {
    combos.push({ page: pageDef, scenario, w: 1366, h: 1024, scheme: 'light' });
    combos.push({ page: pageDef, scenario, w: 944, h: 656, scheme: 'dark' });
  }
}
for (const scheme of ['light', 'dark']) combos.push({ page: PAGES[2], scenario: 'healthy', w: 640, h: 360, scheme });
for (const [w, h, scheme] of [[1366, 1024, 'light'], [944, 656, 'dark'], [640, 360, 'light']]) {
  combos.push({ page: PAGES[2], scenario: 'confirm', w, h, scheme });
}

test.describe('Admin Desk pages B: states, sizes and schemes', () => {
  // One browser project carries this suite; each combination sets its own viewport and colour scheme.
  // Playwright requires an object pattern as the first argument, even when no fixture is used.
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1920x1080', 'the viewport matrix runs once, in the desktop project');
  });

  for (const combo of combos) {
    const { page: pageDef, scenario, w, h, scheme } = combo;
    test(name(combo), async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await mockDesk(page, scenario === 'confirm' ? 'healthy' : scenario);
      if (pageDef.id === 'not-found') {
        // The server answers unknown /admin paths with its own JSON 404, so the desk router is reached in-app.
        await page.goto('/admin/audit');
        await page.evaluate(() => { window.history.pushState({}, '', '/admin/no-such-page'); window.dispatchEvent(new PopStateEvent('popstate')); });
      } else {
        await page.goto(pageDef.path);
      }
      if (pageDef.id === 'not-found') await expect(page.getByText(pageDef.heading)).toBeVisible();
      else await expect(page.getByRole('heading', { level: 1 })).toContainText(pageDef.heading);
      await expectContentFits(page);

      if (scenario === 'healthy' && pageDef.id === 'providers') {
        await expect(page.getByRole('button', { name: 'Create profile' })).toBeVisible();
        await expect(page.getByText('Configured · write-only')).toBeVisible();
      }
      if (scenario === 'healthy' && pageDef.id === 'diagnostics') {
        await expect(page.getByRole('table', { name: 'Readiness timeline' })).toBeVisible();
        await expect(page.getByText('Pipeline health')).toBeVisible();
      }
      if (scenario === 'healthy' && pageDef.id === 'release') {
        await expect(page.getByRole('button', { name: 'Start drain' })).toBeEnabled();
        await expect(page.getByRole('region', { name: 'Release controls' })).not.toHaveAttribute('aria-busy', 'true');
      }
      if (scenario === 'healthy' && pageDef.id === 'audit') {
        await expect(page.getByLabel('Filter by area')).toBeVisible();
      }
      if (scenario === 'healthy' && pageDef.id === 'not-found') {
        await expect(page.getByRole('link', { name: 'Go to Overview' })).toBeVisible();
        await expect(page.locator('.content').getByRole('link', { name: 'Legacy console' })).toHaveAttribute('href', '/admin/legacy');
      }

      if (scenario === 'degraded') {
        if (pageDef.id === 'providers') await expect(page.getByText('Degraded', { exact: true })).toBeVisible();
        if (pageDef.id === 'diagnostics') await expect(page.getByText('Partial: some counters not recorded')).toBeVisible();
        if (pageDef.id === 'release') await expect(page.getByText('Draining', { exact: true }).first()).toBeVisible();
        if (pageDef.id === 'audit') await expect(page.getByText('Audit store could not be read').first()).toBeVisible();
      }
      if (scenario === 'empty') {
        if (pageDef.id === 'providers') await expect(page.getByText('Not active', { exact: true })).toBeVisible();
        if (pageDef.id === 'diagnostics') await expect(page.getByText('No samples or markers recorded yet')).toBeVisible();
        if (pageDef.id === 'audit') await expect(page.getByText('No audit entries returned')).toBeVisible();
      }
      if (scenario === 'denied') {
        await expect(page.getByTestId('state-denied')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Create profile' })).toHaveCount(0);
        await expect(page.getByRole('table')).toHaveCount(0);
      }
      if (scenario === 'unavailable') await expect(page.getByText('Could not load this section').first()).toBeVisible();
      if (scenario === 'loading') await expect(page.getByTestId('state-loading').first()).toBeVisible();
      if (scenario === 'stale') {
        await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Refresh', exact: true }).click();
        await expect(page.getByText('Showing the last successful read').first()).toBeVisible();
      }

      if (scenario === 'confirm') {
        await page.getByRole('button', { name: 'Start drain' }).click();
        const dialog = page.getByRole('dialog');
        await expect(dialog).toBeVisible();
        await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
        await expect(dialog.getByRole('button', { name: 'Start drain' })).toBeVisible();
      }

      await snap(page, name(combo));
    });
  }

  test('Release at 640x360 keeps its header compact and content near the top', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1920x1080', 'the viewport matrix runs once, in the desktop project');
    await page.setViewportSize({ width: 640, height: 360 });
    await mockDesk(page, 'healthy');
    await page.goto('/admin/release');
    await expect(page.getByRole('heading', { name: 'Release controls' })).toBeVisible();
    const top = await page.getByRole('heading', { name: 'Current state' }).boundingBox();
    const title = await page.getByRole('heading', { level: 1 }).boundingBox();
    // One compact bar holds the tools (freshness, theme, back, sign-out); the title follows it and the first panel
    // starts in the upper part of a 360px-tall window. Thresholds guard this layout against regressions.
    expect(title.y, 'page title position').toBeLessThan(110);
    expect(top.y, 'first panel position').toBeLessThan(215);
  });
});
