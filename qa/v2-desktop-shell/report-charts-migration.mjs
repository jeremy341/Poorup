#!/usr/bin/env node
// Exercise chart paints from the ordinary Admin page, using only synthetic localhost reads.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { expect as playwrightExpect } from '@playwright/test';
import { repo, serverFixture } from '../client-parity/fixture.mjs';

const expect = playwrightExpect.configure({ timeout: 12_000 });
const { values } = parseArgs({ options: {
  before: { type: 'string' }, after: { type: 'string', default: repo },
  out: { type: 'string', default: 'qa-artifacts/desktop-report-charts' },
  width: { type: 'string', multiple: true }, renderer: { type: 'string', multiple: true },
} });
assert(values.before, 'Pass --before with the exact clean baseline checkout.');
const before = resolve(values.before), after = resolve(values.after), output = resolve(values.out);
assert.notEqual(before, after, 'Baseline and candidate need separate checkouts');
const git = (checkout, args) => execFileSync('git', args, { cwd: checkout, encoding: 'utf8' }).trim();
const baseline = git(before, ['rev-parse', 'HEAD']), candidate = git(after, ['rev-parse', 'HEAD']);
for (const checkout of [before, after]) {
  assert.equal(git(checkout, ['status', '--porcelain', '--untracked-files=no']), '', 'Capture from clean committed source trees');
}
const viewports = [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }].filter(v => !values.width || values.width.includes(String(v.width)));
const renderers = ['react', 'legacy'].filter(r => !values.renderer || values.renderer.includes(r));
assert(viewports.length > 0 && renderers.length > 0, 'Choose a requested desktop width and renderer');

async function checkPureChartOutputs() {
  const [stock, typed] = await Promise.all([before, after].map(checkout => import(pathToFileURL(join(checkout, 'public/clientChartRender.js')).href)));
  const scenarios = [
    { title: 'No data', series: [{ values: [] }] },
    { title: 'Gap and zero', labels: ['R1', 'R2', 'R3', 'R4'], series: [{ values: [0, null, 2, 8] }] },
    { title: 'Two net worth series', kind: 'area', unit: 'cash', labels: ['R1', 'R2', 'R3', 'R4'], series: [
      { name: 'Synthetic owner', values: [1200, 1700, 2000, 1900] }, { name: 'Synthetic peer', values: [1900, null, 1800, -50] },
    ] },
    { title: 'Market markers', kind: 'line', unit: 'dollars', labels: ['R1', 'R2', 'R3'], series: [{ values: [99.2, 111.05, 105] }],
      markers: [{ index: 1, kind: 'buy', label: 'Fixture purchase' }, { index: 2, kind: 'sell', label: 'Fixture sale' }] },
    { title: 'Full-share ratios', kind: 'bar', unit: 'percent', labels: ['Reconnect rate', 'AFK rate'], series: [{ values: [0.083, 0] }] },
    { title: 'Grouped counts', kind: 'bar', labels: ['A', 'B', 'C'], series: [{ values: [2, -3, 0] }, { values: [5, 1, 4] }] },
  ];
  for (const input of scenarios) {
    for (const width of [360, 968, 1700]) {
      const expected = stock.normalizeChartSpec(input);
      const actual = typed.normalizeChartSpec(input);
      assert.deepEqual(actual, expected, input.title + ' specification');
      const height = stock.preferredChartHeight(expected);
      const expectedLayout = stock.layoutChart(expected, { width, height });
      const actualLayout = typed.layoutChart(actual, { width, height });
      assert.deepEqual(actualLayout, expectedLayout, input.title + ' geometry');
      assert.equal(typed.chartSVG(actualLayout, actual), stock.chartSVG(expectedLayout, expected), input.title + ' SVG');
      for (let index = 0; index < expected.labels.length; index += 1) {
        assert.equal(typed.hoverMarkup(actualLayout, actual, index), stock.hoverMarkup(expectedLayout, expected, index), input.title + ' hover');
        assert.equal(typed.readoutText(actual, index), stock.readoutText(expected, index), input.title + ' spoken readout');
      }
    }
  }
  assert.equal(typed.sparklineSVG([0, null, 130, 120]), stock.sparklineSVG([0, null, 130, 120]));
  return scenarios.length;
}

const pureChartScenarios = await checkPureChartOutputs();
const stamp = '2026-12-03T22:00:00Z';
const healthy = { success: true, generatedAt: stamp, health: { state: 'healthy', checks: [] }, maintenance: { mode: 'normal', activeRounds: 0 } };
const trend = Array.from({ length: 24 }, (_, i) => ({
  label: i === 23 ? 'Hour 24 · final verified window' : 'Hour ' + String(i + 1).padStart(2, '0'),
  value: i === 1 ? 0 : i === 23 ? 58 : 21 + (i * 13) % 42,
  sampleSize: 160,
}));
const matchModel = {
  starts: 160, completions: 139, stalls: 6, bankruptcies: 7, comebacks: 9,
  reconnectRate: { value: 0.083, numerator: 13, denominator: 156 },
  afkRate: { value: 0, numerator: 0, denominator: 156 },
};
function chartReport(tab, range) {
  return {
    success: true, schemaVersion: 1, generatedAt: stamp,
    filters: { tab, range }, suppression: { minimumCohort: 5, suppressedPanels: 0 },
    overview: { kpis: [
      { id: 'online-now', label: 'Online now', value: 77, unit: 'players', definition: 'Synthetic human seats.' },
      { id: 'started', label: 'Games started', value: 160, unit: 'matches', definition: 'Synthetic starts.' },
    ] },
    series: tab === 'overview' ? trend : [],
    breakdowns: tab === 'match-health' ? [matchModel] : [],
    dataQuality: { fresh: true },
  };
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];

async function shot(page, key, viewport, label, renderer) {
  const file = [viewport.width + 'x' + viewport.height, renderer, label, key].join('-') + '.png';
  await page.mouse.move(1, viewport.height - 1);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter(img => img.complete && img.naturalWidth).map(img => img.decode().catch(() => undefined)));
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  await page.screenshot({ path: join(output, file), animations: 'disabled', caret: 'hide' });
  captures.push({ ...viewport, label, renderer, state: key, file });
}

async function verifyOverviewChart({ page, viewport, label, renderer }) {
  const overviewFigure = page.locator('#analytics-panel-status [data-analytics-chart] figure');
  const line = overviewFigure.locator('[data-chart-engine="svg"]');
  const spoken = line.locator('.pc-live');
  const readout = line.locator('.pc-readout');
  await expect(line.locator('path.pc-line')).toHaveCount(1);
  await expect(line.locator('rect.pc-dot')).toHaveCount(24);
  await expect(overviewFigure.locator('table caption')).toHaveText('Verified activity data table');
  await expect(overviewFigure.locator('table tbody tr')).toHaveCount(24);
  await expect(spoken).toHaveAttribute('aria-live', 'polite');

  await line.focus();
  await page.keyboard.press('Home');
  await expect(spoken).toHaveText('Hour 01, 21');
  await page.keyboard.press('ArrowRight');
  await expect(spoken).toHaveText('Hour 02, 0');
  await expect(readout).toBeVisible();
  await expect(line.locator('.pc-ring')).toHaveCount(1);
  await shot(page, 'overview-line-keyboard-zero', viewport, label, renderer);

  await page.keyboard.press('End');
  await expect(spoken).toHaveText('Hour 24 · final verified window, 58');
  await expect(readout).toContainText('Hour 24 · final verified window');
  const svg = line.locator('svg');
  const firstWidth = Number(await svg.getAttribute('width'));
  await page.setViewportSize({ width: viewport.width - 128, height: viewport.height });
  await expect.poll(async () => Number(await svg.getAttribute('width'))).toBeLessThan(firstWidth);
  await expect(readout).toContainText('Hour 24 · final verified window');
  await page.setViewportSize(viewport);
  await expect.poll(async () => Number(await svg.getAttribute('width'))).toBe(firstWidth);
  const [bounds, detail] = await Promise.all([svg.boundingBox(), readout.boundingBox()]);
  assert(bounds && detail && detail.x >= bounds.x && detail.x + detail.width <= bounds.x + bounds.width + 1);
  await shot(page, 'overview-line-final-point-after-resize', viewport, label, renderer);

  const dot = await line.locator('rect.pc-dot[data-i="3"]').boundingBox();
  assert(dot);
  await page.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2);
  await expect(readout).toContainText('Hour 04');
  await page.keyboard.press('End');
  await expect(spoken).toContainText('Hour 24');
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await expect(overviewFigure).toHaveAttribute('data-forced-colors', 'active');
  await expect(line.locator('path.pc-line')).toBeVisible();
  await shot(page, 'overview-forced-colors-line-readout', viewport, label, renderer);
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'reduce' });
  await expect(overviewFigure).toHaveAttribute('data-forced-colors', 'off');
  await page.keyboard.press('Escape');
  await expect(readout).toHaveCount(0);
  await expect(spoken).toBeEmpty();
}

async function verifyMatchCharts({ page, viewport, label, renderer }) {
  await page.locator('[data-analytics-tab="matches"]').click();
  const matches = page.locator('#analytics-panel-matches [data-analytics-chart] figure');
  const groups = matches.locator('[data-chart-engine="svg"]');
  await expect(groups).toHaveCount(2);
  const counts = groups.nth(0), shares = groups.nth(1);
  await expect(counts).toHaveAttribute('aria-label', /Match reliability, matches/);
  await expect(shares).toHaveAttribute('aria-label', /Match reliability, percent/);
  await expect(matches.locator('table thead th')).toHaveText(['Label', 'Value', 'Unit', 'Numerator', 'Denominator']);
  const ratio = matches.locator('table tbody tr').filter({ hasText: 'Reconnect rate' });
  await expect(ratio.locator('td')).toHaveText(['8.3%', 'percent', '13', '156']);

  await counts.focus();
  await page.keyboard.press('End');
  await expect(counts.locator('.pc-live')).toHaveText('Comebacks, 9');
  await expect(counts.locator('.pc-bars rect.is-active')).toHaveCount(1);
  await expect(counts.locator('.pc-ticks .pc-cat').last()).toContainText('Comebacks');
  await shot(page, 'match-health-horizontal-count-readout', viewport, label, renderer);

  await shares.focus();
  await page.keyboard.press('Home');
  await expect(shares.locator('.pc-live')).toHaveText('Reconnect rate, 8.3%');
  await page.keyboard.press('ArrowDown');
  await expect(shares.locator('.pc-live')).toHaveText('AFK rate, 0%');
  await expect(shares.locator('.pc-ticks')).toContainText('100%');
  const zero = shares.locator('.pc-bars rect.is-active');
  await expect(zero).toHaveCount(1);
  await expect(zero).toHaveAttribute('width', '1');
  await shot(page, 'match-health-full-share-scale-zero-readout', viewport, label, renderer);

  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await expect(matches).toHaveAttribute('data-forced-colors', 'active');
  await expect(shares.locator('.pc-readout')).toBeVisible();
  await expect(matches.locator('table tbody tr')).toHaveCount(7);
  await shot(page, 'match-health-forced-colors-mixed-charts', viewport, label, renderer);
}

async function run(checkout, label, viewport, renderer) {
  const server = await serverFixture({ checkout });
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    const writeAttempts = [];
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== server.url) return route.abort();
      if (request.method() !== 'GET') {
        if (url.pathname.startsWith('/admin/')) writeAttempts.push([request.method(), url.pathname]);
        return route.abort();
      }
      const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
      if (url.pathname === '/admin/ops/status') return json(healthy);
      if (url.pathname === '/admin/analytics/balance') return json(chartReport(url.searchParams.get('tab'), url.searchParams.get('range')));
      return route.continue();
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(stamp));
    page.on('pageerror', err => errors.push({ label, viewport, renderer, error: err.message }));
    await page.goto(server.url + '/admin/analytics?tab=status&range=day&client=' + renderer, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('#admin-analytics-main')).toBeVisible();

    await verifyOverviewChart({ page, viewport, label, renderer });
    await verifyMatchCharts({ page, viewport, label, renderer });

    assert.deepEqual(writeAttempts, [], 'No Admin writes were allowed or attempted');
    console.log('PASS ' + label + ' ' + renderer + ' ' + viewport.width + 'x' + viewport.height + ': readouts, scaled ratios, resize and forced colors');
  } finally {
    await context.close();
    await server.close();
  }
}

try {
  for (const viewport of viewports) {
    for (const renderer of renderers) {
      await run(before, 'before', viewport, renderer);
      await run(after, 'after', viewport, renderer);
    }
  }
  assert.deepEqual(errors, [], 'Browser emitted application errors');
  assert.equal(git(before, ['rev-parse', 'HEAD']), baseline);
  assert.equal(git(after, ['rev-parse', 'HEAD']), candidate);
  await writeFile(join(output, 'profile-coverage.json'), JSON.stringify({
    before: baseline, after: candidate, fixture: 'synthetic read-only Analytics charts on loopback; all writes blocked',
    browser: 'Chromium', browserVersion: browser.version(), day: stamp, pureChartScenarios, captures, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
