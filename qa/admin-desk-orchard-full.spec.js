// Full-desk visual pass for the Orchard look: every Admin Desk page in a healthy and a degraded state, in light
// and dark, at 1920x1080, 1366x1024, 1024x768 and 944x656. All API answers come from the shared desk fixtures, the
// page is served by the real server with throwaway data directories (qa/admin-desk-run.mjs). PNGs land in
// qa-artifacts/admin-desk-orchard-full/ as <page>-<state>-<scheme>-<width>x<height>.png.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { balanceTabs, degradedStatus, healthyBalance, healthyStatus, opsReads } from './admin-desk-fixtures.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'qa-artifacts', 'admin-desk-orchard-full');
const SIZES = new Set(['desktop-1920x1080', 'ipad-1366x1024', 'ipad-1024x768', 'ipad-944x656']);
const SCHEMES = ['light', 'dark'];
const STATES = ['healthy', 'degraded'];
const PAGES = [
  { id: 'overview', path: '/admin/overview', heading: 'Overview' },
  { id: 'rooms', path: '/admin/rooms', heading: 'Rooms' },
  { id: 'match-health', path: '/admin/analytics/match-health?range=day', heading: 'Match health' },
  { id: 'economy', path: '/admin/analytics/economy?range=day', heading: 'Economy' },
  { id: 'bots', path: '/admin/bots', heading: 'Bots & AI' },
  { id: 'providers', path: '/admin/providers', heading: 'Provider settings' },
  { id: 'diagnostics', path: '/admin/diagnostics', heading: 'Diagnostics' },
  { id: 'release', path: '/admin/release', heading: 'Release' },
  { id: 'audit', path: '/admin/audit', heading: 'Audit log' },
  { id: 'not-found', path: '/admin/no-such-page', heading: 'This desk page does not exist' },
];

const now = () => new Date().toISOString();
const profile = overrides => ({
  id: 'fixture', label: 'Fixture provider', baseUrl: 'https://example.invalid/v1', model: 'fixture-model', protocol: 'chat',
  detectedProtocol: 'chat', timeoutMs: 4000, maxDecisionsPerGame: 240, keyConfigured: true, ...overrides,
});

function providersBody(state) {
  if (state === 'degraded') {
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

// Balance reads: the Overview and the analytics tabs. Degraded marks the data stale and suppresses a cohort.
function balanceBody(tab, state) {
  const base = tab && balanceTabs[tab] ? { ...healthyBalance, ...balanceTabs[tab] } : healthyBalance;
  if (state !== 'degraded') return base;
  return {
    ...base,
    dataQuality: { ...base.dataQuality, stale: true, pendingWrites: 3, suppressionCount: 1 },
    suppression: { minimumCohort: 8, suppressedPanels: 1 },
  };
}

function opsBody(name, state) {
  if (name === 'audit' && state === 'degraded') {
    return { ...opsReads.audit, lastWriteOk: false, health: { state: 'unreadable', since: null, preservedAs: null, message: 'The audit log state could not be read.' } };
  }
  if (name === 'bots' && state === 'degraded') {
    return { ...opsReads.bots, provider: { ...opsReads.bots.provider, state: 'degraded' } };
  }
  if (name === 'join-funnel' && state === 'degraded') return { success: false, error: 'Temporarily unavailable.' };
  return opsReads[name];
}

async function mockDesk(page, state) {
  await page.route(/\/admin\/ops\/status(\?.*)?$/, route => route.fulfill({
    json: state === 'degraded' ? degradedStatus : healthyStatus,
  }));
  await page.route(/\/admin\/analytics\/balance(\?.*)?$/, route => {
    const tab = new URL(route.request().url()).searchParams.get('tab');
    return route.fulfill({ json: balanceBody(tab, state) });
  });
  await page.route(/\/admin\/ops\/[a-z-]+(\?.*)?$/, route => {
    if (route.request().method() !== 'GET') return route.fallback();
    const name = new URL(route.request().url()).pathname.split('/').at(-1);
    const body = opsBody(name, state);
    return body ? route.fulfill({ json: body }) : route.fallback();
  });
  await page.route(/\/admin\/ai\/providers(\?.*)?$/, route => {
    if (route.request().method() !== 'GET') return route.fallback();
    return route.fulfill({ json: providersBody(state) });
  });
}

async function expectNoSidewaysScroll(page) {
  const overflow = await page.evaluate(() => {
    const pane = document.querySelector('.content');
    return pane ? pane.scrollWidth - pane.clientWidth : 0;
  });
  expect(overflow, 'the content pane must not scroll sideways').toBeLessThanOrEqual(1);
  // The document is clipped (overflow hidden) and cannot be scrolled: a programmatic scroll leaves it at 0.
  const movedTo = await page.evaluate(() => { window.scrollTo(0, 400); return window.scrollY; });
  expect(movedTo, 'the document itself never scrolls').toBe(0);
}

async function snap(page, name) {
  // Skeletons and loading lines fade in after 160ms: wait past that so the capture shows the settled state.
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), animations: 'disabled' });
}

for (const scheme of SCHEMES) {
  test.describe(`orchard full desk · ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    for (const target of PAGES) {
      for (const state of STATES) {
        test(`${target.id} · ${state}`, async ({ page }, testInfo) => {
          test.skip(!SIZES.has(testInfo.project.name), 'orchard full desk sizes only');
          fs.mkdirSync(OUT, { recursive: true });
          await mockDesk(page, state);
          if (target.id === 'not-found') {
            // The server answers unknown /admin paths with its own JSON 404, so the desk router is reached in-app.
            await page.goto('/admin/audit');
            await page.evaluate(() => { window.history.pushState({}, '', '/admin/no-such-page'); window.dispatchEvent(new PopStateEvent('popstate')); });
          } else {
            await page.goto(target.path);
          }
          const landing = target.id === 'not-found' ? page.getByText(target.heading) : page.getByRole('heading', { name: target.heading, exact: true });
          await expect(landing.first()).toBeVisible();
          await expectNoSidewaysScroll(page);
          const size = testInfo.project.name.replace(/^(ipad|desktop)-/, '');
          await snap(page, `${target.id}-${state}-${scheme}-${size}`);
        });
      }
    }
  });
}
