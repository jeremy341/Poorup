// Visual and state coverage for the Admin Desk pages restyled in the "pages A" pass: Overview, Rooms,
// Match health, Economy and Bot usage. Every API response is mocked from the shared desk fixtures (or a
// small override of them below). Each page is captured in six states, in light and dark, at four widths.
// PNGs go to qa-artifacts/admin-desk-pages-a/<profile>/. Run through qa/admin-desk-run.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { balanceTabs, degradedStatus, emptyBalance, emptyStatus, healthyBalance, healthyStatus, opsReads } from './admin-desk-fixtures.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(repoRoot, 'qa-artifacts', 'admin-desk-pages-a');
const PROFILES = ['ipad-944x656', 'ipad-1024x768', 'ipad-1366x1024', 'desktop-1920x1080'];
const SCHEMES = ['light', 'dark'];
const STATES = ['healthy', 'degraded', 'unavailable', 'denied', 'loading', 'empty'];
const PAGES = [
  { id: 'overview', path: '/admin/overview', heading: 'Overview', tab: 'overview' },
  { id: 'rooms', path: '/admin/rooms', heading: 'Rooms', tab: null },
  { id: 'match-health', path: '/admin/analytics/match-health?range=day', heading: 'Match health', tab: 'match-health' },
  { id: 'economy', path: '/admin/analytics/economy?range=day', heading: 'Economy', tab: 'economy' },
  { id: 'bots', path: '/admin/bots', heading: 'Bots & AI', tab: null },
];

// A full 24-hour rollup window ending at the fixture's generatedAt. Hours without matches are simply absent,
// as the server writes them, so the chart must fill the gaps itself.
const HOURLY = [
  ['11-22 11:00', 2], ['11-22 12:00', 4], ['11-22 14:00', 3], ['11-22 17:00', 6], ['11-22 18:00', 9],
  ['11-22 21:00', 5], ['11-22 22:00', 7], ['11-23 00:00', 4], ['11-23 03:00', 2], ['11-23 07:00', 6],
  ['11-23 08:00', 8], ['11-23 09:00', 5], ['11-23 10:00', 3],
].map(([label, value]) => ({ label, value, unit: 'matches' }));
const dayBalance = { ...healthyBalance, series: HOURLY };

const hold = () => new Promise(() => { /* never answers: the loading state is captured while the request is open */ });
const denied = { success: false, error: 'Forbidden.' };
const unavailable = { success: false, error: 'Temporarily unavailable.' };

function balanceFor(tab, state) {
  const base = { ...(tab === 'overview' ? dayBalance : (balanceTabs[tab] ?? dayBalance)), series: HOURLY };
  if (state === 'empty') return { ...emptyBalance, breakdowns: tab === 'overview' ? undefined : [] };
  if (state !== 'degraded') return base;
  if (tab === 'overview') return { ...base, dataQuality: { ...base.dataQuality, stale: true, suppressionCount: 2 } };
  return {
    ...base,
    dataQuality: { ...base.dataQuality, stale: true, pendingWrites: 3, suppressionCount: 1 },
    suppression: { minimumCohort: 8, suppressedPanels: 1 },
    breakdowns: tab === 'economy'
      ? [{ ...base.breakdowns[0], adoption: { ...base.breakdowns[0].adoption, contracts: { suppressed: true, suppressionReason: 'MIN_COHORT' } } }]
      : base.breakdowns,
  };
}

function scenarioAnswer(route, state, body) {
  if (state === 'loading') return hold();
  if (state === 'denied') return route.fulfill({ status: 403, json: denied });
  if (state === 'unavailable') return route.fulfill({ status: 503, json: unavailable });
  return route.fulfill({ json: body() });
}

const OVERVIEW_STATUS = { degraded: degradedStatus, empty: emptyStatus };
const OPS_FIXTURE_PAGE = { rooms: 'rooms', 'join-funnel': 'rooms', bots: 'bots' };
const EMPTY_OPS = {
  rooms: { total: 0, returned: 0, limit: 3, totals: { rooms: 0, lobby: 0, playing: 0, humans: 0, bots: 0 }, rooms: [] },
  'join-funnel': { windows: {} },
  bots: { totals: { botMatches: 0, decisions: 0, fallbacks: 0, fallbackRate: null, sampleSize: 0 }, providers: [] },
};

function opsFixture(name, state) {
  const base = opsReads[name];
  if (state === 'empty') return { ...base, ...EMPTY_OPS[name] };
  if (state === 'degraded' && name === 'bots') return { ...base, provider: { ...base.provider, state: 'degraded' } };
  return base;
}

function opsScenario(name, state) {
  // Rooms exercises partial failure in both directions: the list and funnel fail separately.
  if (state === 'degraded' && name === 'join-funnel') return 'unavailable';
  if (state === 'unavailable' && name === 'join-funnel') return 'healthy';
  return state;
}

function mockOpsRead(route, target, state) {
  const name = new URL(route.request().url()).pathname.split('/').at(-1);
  if (route.request().method() !== 'GET' || !Object.hasOwn(opsReads, name)) return route.fallback();
  if (OPS_FIXTURE_PAGE[name] !== target) return route.fulfill({ json: opsReads[name] });
  return scenarioAnswer(route, opsScenario(name, state), () => opsFixture(name, state));
}

async function mockApis(page, target, state) {
  await page.route('**/admin/ops/status', route => {
    // Status feeds the shell too; only the Overview page changes its state.
    const statusScenario = target === 'overview' ? state : 'healthy';
    return scenarioAnswer(route, statusScenario, () => OVERVIEW_STATUS[statusScenario] ?? healthyStatus);
  });
  await page.route('**/admin/analytics/balance*', route => {
    const tab = new URL(route.request().url()).searchParams.get('tab');
    if (tab !== target) return route.fulfill({ json: tab === 'bots' && target === 'bots' ? balanceFor(tab, state === 'healthy' || state === 'degraded' ? 'healthy' : state) : healthyBalance });
    return scenarioAnswer(route, state, () => balanceFor(tab, state));
  });
  await page.route(/\/admin\/ops\//, route => mockOpsRead(route, target, state));
  await page.route('**/admin/ai/providers', route => route.fulfill({ json: {
    success: true, active: null, provider: { state: 'healthy' }, providers: [],
  } }));
}

async function expectNoDocumentOverflow(page) {
  const metrics = await page.evaluate(() => ({
    viewport: [window.innerWidth, window.innerHeight],
    body: [document.body.scrollWidth, document.body.scrollHeight],
    overflow: getComputedStyle(document.documentElement).overflow,
  }));
  expect(metrics.body[1] <= metrics.viewport[1] + 1 && metrics.body[0] <= metrics.viewport[0] + 1
    && metrics.overflow.includes('hidden'), `only the content pane may scroll (${JSON.stringify(metrics)})`).toBe(true);
  const paneOverflow = await page.evaluate(() => {
    const pane = document.querySelector('.content');
    return pane ? pane.scrollWidth - pane.clientWidth : 0;
  });
  expect(paneOverflow, 'the content pane must not scroll sideways').toBeLessThanOrEqual(1);
}

// Sibling blocks on a page never sit closer than 16px. Zero-height siblings (hidden states) are skipped.
async function expectRhythm(page) {
  const gaps = await page.evaluate(() => {
    const stack = document.querySelector('.page-stack');
    if (!stack) return [];
    const boxes = [...stack.children].map(element => element.getBoundingClientRect()).filter(box => box.height > 0);
    return boxes.slice(1).map((box, index) => box.top - boxes[index].bottom);
  });
  for (const gap of gaps) expect(gap, 'stacked blocks keep a 16px rhythm').toBeGreaterThanOrEqual(15);
}

async function snap(page, profile, name) {
  const dir = path.join(outDir, profile);
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`), animations: 'disabled' });
}

// The content pane owns the scroll, so the lower half of a long page is captured by moving the pane.
async function snapSegments(page, profile, name) {
  await snap(page, profile, `${name}-top`);
  const scrollable = await page.evaluate(() => {
    const pane = document.querySelector('.content');
    return Boolean(pane && pane.scrollHeight > pane.clientHeight + 40);
  });
  if (!scrollable) return;
  await page.evaluate(() => { const pane = document.querySelector('.content'); pane.scrollTop = pane.scrollHeight; });
  await snap(page, profile, `${name}-bottom`);
  await page.evaluate(() => { document.querySelector('.content').scrollTop = 0; });
}

function marker(page, state) {
  return page.getByTestId(`state-${state}`).first();
}

const DEGRADED_MARKER = { overview: 'stale', rooms: 'unavailable', 'match-health': 'stale', economy: 'suppressed' };
const STATE_ASSERTIONS = {
  async healthy(page) {
    await expect(page.getByTestId('state-unavailable')).toHaveCount(0);
    await expect(page.getByTestId('stat-tile').first()).toBeVisible();
  },
  async loading(page) {
    await expect(marker(page, 'loading')).toBeVisible();
    await expect(page.locator('.skeleton').first()).toBeVisible();
  },
  async denied(page) {
    await expect(page.getByText('Admin access required').first()).toBeVisible();
    await expect(page.getByTestId('stat-tile')).toHaveCount(0);
    await expect(page.getByTestId('data-table')).toHaveCount(0);
  },
  unavailable: page => expect(marker(page, 'unavailable')).toBeVisible(),
  empty: page => expect(marker(page, 'empty')).toBeVisible(),
  degraded(page, target) {
    const state = DEGRADED_MARKER[target];
    const notice = state ? marker(page, state) : page.getByText('Degraded', { exact: true }).first();
    return expect(notice).toBeVisible();
  },
};

for (const scheme of SCHEMES) {
  test.describe(`pages A · ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    for (const target of PAGES) {
      for (const state of STATES) {
        test(`${target.id} · ${state}`, async ({ page }, testInfo) => {
          const profile = testInfo.project.name;
          test.skip(!PROFILES.includes(profile), 'pages A profiles only');
          await mockApis(page, target.id, state);
          await page.goto(target.path);
          await expect(page.getByRole('heading', { name: target.heading, exact: true })).toBeVisible();
          await STATE_ASSERTIONS[state](page, target.id);
          await expectNoDocumentOverflow(page);
          const name = `${target.id}-${state}-${scheme}`;
          if (state === 'healthy' || state === 'degraded') {
            await expectRhythm(page);
            await snapSegments(page, profile, name);
          } else {
            await snap(page, profile, name);
          }
        });
      }
    }
  });
}
