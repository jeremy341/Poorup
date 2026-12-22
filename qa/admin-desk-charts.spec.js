// Visual and state coverage for the Admin Desk chart panels (Bklit UI, SVG): Overview match activity, Match health
// (24H and 7D), Economy feature adoption and Bot usage. Each is captured healthy and empty, in light and dark,
// at 944x656 and 1920x1080. Every API response is mocked from the shared desk fixtures, with a 7-day series here
// so the week axis is exercised. PNGs go to qa-artifacts/admin-desk-charts/<profile>/. Run through
// qa/admin-desk-run.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { captureScreenshot } from './visual-capture/screenshot.mjs';
import { balanceTabs, emptyBalance, healthyBalance, healthyStatus, opsReads } from './admin-desk-fixtures.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = process.env.POORUP_VISUAL_CAPTURE_DIR
  ? path.join(process.env.POORUP_VISUAL_CAPTURE_DIR, 'admin-desk-charts')
  : path.join(repoRoot, 'qa-artifacts', 'admin-desk-charts');
const PROFILES = ['ipad-944x656', 'desktop-1920x1080'];
const SCHEMES = ['light', 'dark'];
const STATES = ['healthy', 'empty'];

// 24 hours ending at the fixture's generatedAt (11-23 10:30 UTC). Hours with no matches are absent, as the server
// writes them, so the chart must draw them as gaps labelled not recorded.
const HOURLY = [
  ['11-22 11:00', 2], ['11-22 12:00', 4], ['11-22 14:00', 3], ['11-22 17:00', 6], ['11-22 18:00', 9],
  ['11-22 21:00', 5], ['11-22 22:00', 7], ['11-23 00:00', 4], ['11-23 03:00', 2], ['11-23 07:00', 6],
  ['11-23 08:00', 8], ['11-23 09:00', 5], ['11-23 10:00', 3],
].map(([label, value]) => ({ label, value, unit: 'matches' }));

// 7 daily buckets ending 11-23. 11-18 and 11-21 are missing, so they must read as not recorded, not zero.
const WEEKLY = [
  ['11-17', 14], ['11-19', 22], ['11-20', 9], ['11-22', 31], ['11-23', 12],
].map(([label, value]) => ({ label, value, unit: 'matches' }));

const SERIES = { day: HOURLY, week: WEEKLY };
const PAGES = [
  { id: 'overview', path: '/admin/overview', heading: 'Overview', range: 'day', chart: 'matches started' },
  { id: 'match-health-24h', path: '/admin/analytics/match-health?range=day', heading: 'Match health', range: 'day', tab: 'match-health', chart: 'matches started' },
  { id: 'match-health-7d', path: '/admin/analytics/match-health?range=week', heading: 'Match health', range: 'week', tab: 'match-health', chart: 'matches started' },
  { id: 'economy', path: '/admin/analytics/economy?range=day', heading: 'Economy', range: 'day', tab: 'economy', chart: 'Feature adoption' },
  { id: 'bots', path: '/admin/bots', heading: 'Bots & AI', range: 'day', chart: 'AI decisions attempted' },
];

function balanceFor(page, state) {
  const tab = page.tab ?? 'overview';
  const series = SERIES[page.range];
  if (state === 'empty') return { ...emptyBalance, breakdowns: tab === 'overview' ? undefined : [] };
  // The window's own series goes last: the tab fixtures spread the default hourly series in after the base.
  return { ...healthyBalance, ...(tab === 'overview' ? {} : balanceTabs[tab] ?? {}), series };
}

async function mockApis(page, target, state) {
  await page.route('**/admin/ops/status', route => route.fulfill({ json: healthyStatus }));
  await page.route('**/admin/analytics/balance*', route => {
    const tab = new URL(route.request().url()).searchParams.get('tab');
    if (tab !== (target.tab ?? 'overview')) return route.fulfill({ json: healthyBalance });
    return route.fulfill({ json: balanceFor(target, state) });
  });
  await page.route(/\/admin\/ops\//, route => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1);
    if (name === 'bots' && state === 'empty') {
      return route.fulfill({ json: { ...opsReads.bots, totals: { botMatches: 0, decisions: 0, fallbacks: 0, fallbackRate: null, sampleSize: 0 }, providers: [] } });
    }
    if (Object.hasOwn(opsReads, name)) return route.fulfill({ json: opsReads[name] });
    return route.fallback();
  });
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
}

async function snap(page, profile, name) {
  const dir = path.join(outDir, profile);
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`), animations: 'disabled' });
}

for (const scheme of SCHEMES) {
  test.describe(`charts · ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    for (const target of PAGES) {
      for (const state of STATES) {
        test(`${target.id} · ${state}`, async ({ page }, testInfo) => {
          const profile = testInfo.project.name;
          test.skip(!PROFILES.includes(profile), 'chart profiles only');
          await mockApis(page, target, state);
          await page.goto(target.path);
          await expect(page.getByRole('heading', { name: target.heading, exact: true })).toBeVisible();

          if (state === 'healthy') {
            // The chart module is lazy-loaded: wait for its plot, then check its text alternative.
            const plot = page.locator('.chart-canvas[role="img"]').first();
            await expect(plot).toBeVisible();
            const label = await plot.getAttribute('aria-label');
            expect(label, 'the plot carries the summary as its label').toContain(target.chart);
            await expect(page.locator('.chart-region').first()).toHaveAttribute('aria-label', label ?? '');
            await expect(page.locator('.chart-summary').first()).toContainText(target.chart);
            await expect(page.locator('details.chart-table').first()).toBeVisible();
          } else {
            await expect(page.locator('.chart-canvas[role="img"]')).toHaveCount(0);
          }

          await expectNoDocumentOverflow(page);
          await snap(page, profile, `${target.id}-${state}-${scheme}`);
          // The chart panel itself, so a chart below the fold is still read at full size.
          if (state === 'healthy') {
            const dir = path.join(outDir, profile);
            await page.locator('.chart-figure').first().screenshot({ path: path.join(dir, `${target.id}-${state}-${scheme}-chart.png`), animations: 'disabled' });
          }
        });
      }
    }
  });
}

// ---- Marks, tooltips and layout under the server CSP ----

const hour = value => `11-23 ${String(value).padStart(2, '0')}:00`;
// The fixtures are stamped 10:30 UTC. Hours 04, 05 and 06 are not reported, hour 08 reported zero, and hour 09
// reported starts but no completions.
const DETAIL_SERIES = [
  ...[12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23].map((h, index) => ({ label: `11-22 ${h}:00`, value: 3 + (index % 5) * 2, completed: 2 + (index % 4), unit: 'matches' })),
  ...[0, 1, 2, 3, 7].map(h => ({ label: hour(h), value: 4 + h, completed: 3 + (h % 3), unit: 'matches' })),
  { label: hour(8), value: 0, completed: 0, unit: 'matches' },
  { label: hour(9), value: 7, unit: 'matches' },
  { label: hour(10), value: 5, completed: 4, unit: 'matches' },
];

async function mockDetail(page, { points = DETAIL_SERIES, providers = opsReads.bots.providers } = {}) {
  await page.addInitScript(() => {
    window.chartCspViolations = [];
    document.addEventListener('securitypolicyviolation', event => window.chartCspViolations.push(event.effectiveDirective));
  });
  await page.route('**/admin/ops/status', route => route.fulfill({ json: healthyStatus }));
  await page.route('**/admin/analytics/balance*', route => {
    const tab = new URL(route.request().url()).searchParams.get('tab');
    return route.fulfill({ json: { ...(balanceTabs[tab] ?? healthyBalance), series: points } });
  });
  await page.route(/\/admin\/ops\//, route => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1);
    if (route.request().method() !== 'GET' || !Object.hasOwn(opsReads, name)) return route.fallback();
    return route.fulfill({ json: name === 'bots' ? { ...opsReads.bots, providers } : opsReads[name] });
  });
  await page.route('**/admin/ai/providers', route => route.fulfill({ json: { success: true, active: null, providers: [] } }));
}

async function shootDetail(page, testInfo, surfaceId) {
  const figure = page.locator('.chart-figure').first();
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.locator('.chart-canvas svg rect').first()).toBeAttached();
  await captureScreenshot(page, testInfo, { group: 'admin-desk', surfaceId, label: surfaceId });
  expect(await page.evaluate(() => window.chartCspViolations)).toEqual([]);
}

for (const scheme of ['light', 'dark']) {
  test.describe(`chart detail · ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test('match health draws gaps, a zero and a missing completion', async ({ page }, testInfo) => {
      await mockDetail(page);
      await page.goto('/admin/analytics/match-health');
      await shootDetail(page, testInfo, `chart-health-${scheme}`);
      const canvas = page.locator('.chart-canvas[role="img"]').first();
      await expect(canvas).toHaveAttribute('aria-label', /not recorded and shown as gaps/);
      await expect(canvas.locator('.chart-gap-text')).toHaveText('not recorded');
      await expect(canvas.locator('.chart-gap-tick')).toHaveCount(1);
      // The tooltip opens on the bars once they have finished growing.
      const box = await canvas.boundingBox();
      await expect.poll(async () => {
        await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6);
        await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.6);
        return page.locator('.chart-tip').count();
      }).toBeGreaterThan(0);
      await captureScreenshot(page, testInfo, { group: 'admin-desk', surfaceId: `chart-tooltip-${scheme}`, label: `Chart tooltip · ${scheme}` });
    });

    test('overview activity', async ({ page }, testInfo) => {
      await mockDetail(page);
      await page.goto('/admin/overview');
      await shootDetail(page, testInfo, `chart-activity-${scheme}`);
    });

    test('economy adoption', async ({ page }, testInfo) => {
      await mockDetail(page);
      await page.goto('/admin/analytics/economy');
      await shootDetail(page, testInfo, `chart-adoption-${scheme}`);
    });

    test('one provider stays compact', async ({ page }, testInfo) => {
      await mockDetail(page);
      await page.goto('/admin/bots');
      await shootDetail(page, testInfo, `chart-bots-${scheme}`);
      const box = await page.locator('.chart-canvas').first().boundingBox();
      expect(box.height).toBeLessThan(100);
    });
  });
}

test('one bucket reads as a row, not a slab', async ({ page }, testInfo) => {
  await mockDetail(page);
  await page.goto('/admin/analytics/match-health?range=hour');
  await shootDetail(page, testInfo, 'chart-one-hour');
});

test('two providers, one with nothing recorded', async ({ page }, testInfo) => {
  await mockDetail(page, { providers: [...opsReads.bots.providers, { provider: 'Second provider', botMode: 'ai', matches: 2, decisions: null, fallbacks: null, fallbackRate: null }] });
  await page.goto('/admin/bots');
  await shootDetail(page, testInfo, 'chart-bots-gap');
  await expect(page.locator('.chart-row-value', { hasText: 'not recorded' }).first()).toBeAttached();
});

test('forced colors keeps both series', async ({ page }, testInfo) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await mockDetail(page);
  await page.goto('/admin/analytics/match-health');
  await shootDetail(page, testInfo, 'chart-forced-colors');
});

test('phone width keeps the chart inside the pane', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-1920x1080', 'one phone fixture');
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDetail(page);
  await page.goto('/admin/analytics/match-health');
  await shootDetail(page, testInfo, 'chart-phone');
  const pane = page.locator('.content');
  expect(await pane.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
});

// The rest of the suite runs with reduced motion; this covers the animated path under the same CSP.
test.describe('animated charts', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('grow and open a tooltip without a policy violation', async ({ page }) => {
    await mockDetail(page);
    await page.goto('/admin/analytics/match-health');
    const canvas = page.locator('.chart-canvas[role="img"]').first();
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    await expect.poll(async () => {
      await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6);
      await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.6);
      return page.locator('.chart-tip').count();
    }).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.chartCspViolations)).toEqual([]);
  });
});
