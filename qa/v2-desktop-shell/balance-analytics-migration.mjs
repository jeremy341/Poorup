#!/usr/bin/env node
// Use the original operator page and synthetic balance response windows, never real admin records.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { expect as playwrightExpect } from '@playwright/test';
import { repo, serverFixture } from '../client-parity/fixture.mjs';

const expect = playwrightExpect.configure({ timeout: 12_000 });
const { values } = parseArgs({ options: {
  before: { type: 'string' }, after: { type: 'string', default: repo },
  out: { type: 'string', default: 'qa-artifacts/desktop-balance-analytics' },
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

const stamp = '2026-12-03T19:00:00Z';
const expectedQuery = (tab, range = 'month') => ({ range, boardVariant: 'metro-52', marketComplexity: 'all', botMode: 'all', tab });
const healthy = { success: true, generatedAt: stamp, health: { state: 'healthy', checks: [] }, maintenance: { mode: 'normal', activeRounds: 0 } };
const tiles = [
  { id: 'peak-24h', label: '24h peak', value: 318, unit: 'players', definition: 'Maximum active human-player minute.' },
  { id: 'completion-rate', label: 'Completion rate', value: 0.9, unit: 'percent', numerator: 108, denominator: 120, comparison: { period: 'previous-week', delta: 0.032 }, definition: 'Completed divided by started.' },
  { id: 'online-now', label: 'Online now', value: 61, unit: 'players', definition: 'Visible synthetic seats.' },
  { id: 'error-rate', label: 'Error rate', value: 0.014, unit: 'percent', numerator: 14, denominator: 1000, state: 'warn', definition: 'Failed operations.' },
  { id: 'p95-action-latency', label: 'P95 action latency', value: 480, unit: 'milliseconds', definition: 'Synthetic action latency.' },
  { id: 'started', label: 'Games started', value: 120, unit: 'matches', definition: 'Verified starts.' },
];
const observations = Array.from({ length: 10 }, (_, index) => ({
  label: 'Day ' + String(index + 1), value: 15 + (index * 17) % 35, sampleSize: 120,
}));
const matches = {
  starts: 120, completions: 108, stalls: 4, bankruptcies: 2, comebacks: 8,
  reconnectRate: { value: 0.083, numerator: 10, denominator: 120 }, afkRate: { value: 0.05, numerator: 6, denominator: 120 },
};
const adoption = {
  loans: { value: 0.41, numerator: 41, denominator: 100 }, auctions: { value: 28, denominator: 100 },
  stock_market: { value: 0.35, numerator: 35, denominator: 100 },
  room_code: 'PRIVATE_FIXTURE_CODE', accountId: 'PRIVATE_FIXTURE_ACCOUNT',
};
const economy = {
  adoption, volatility: { value: 1.04, observations: 84 },
  liquidationRate: { value: 0, denominator: 12 }, optionExerciseRate: { value: 0.26, denominator: 50 },
  negativeCashPrevention: { value: 9, denominator: 100 },
};
const association = { label: 'Association, not causation', exposed: 0.62, control: 0.51, relativeRateDelta: 0.21 };
function report(tab, range, mode) {
  const snapshot = {
    success: true, schemaVersion: 1, generatedAt: stamp,
    filters: { tab, range, boardVariant: 'metro-52' },
    suppression: { minimumCohort: 5, suppressedPanels: 0 },
    overview: { kpis: tiles },
    series: tab === 'overview' ? observations : [],
    breakdowns: tab === 'match-health' ? [matches] : tab === 'economy' ? [economy] : [],
    association: tab === 'match-health' ? association : null,
    dataQuality: { fresh: true, lagSeconds: 30, queueDepth: 0 },
  };
  if (mode === 'stale') return { ...snapshot, dataQuality: { stale: true, fresh: false, lagSeconds: 322 } };
  if (mode === 'suppressed') return { ...snapshot, suppression: { minimumCohort: 5, suppressedPanels: 1 }, breakdowns: [] };
  if (mode === 'empty') return {
    ...snapshot, overview: { kpis: tiles.map(kpi => ({ ...kpi, value: kpi.id === 'started' ? 0 : null, comparison: null, state: null })) },
    series: [], breakdowns: [], dataQuality: { empty: true, fresh: true },
  };
  return snapshot;
}

async function installBalanceRoute(context, { server, reads, writeAttempts, state, hold }) {
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== server.url) return route.abort();
    if (request.method() !== 'GET') {
      if (url.pathname.startsWith('/admin/')) writeAttempts.push([request.method(), url.pathname]);
      return route.abort();
    }
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/admin/ops/status') return json(healthy);
    if (url.pathname !== '/admin/analytics/balance') return route.continue();
    const query = Object.fromEntries(url.searchParams);
    reads.push(query);
    if (state.holdNextMatch && query.tab === 'match-health') {
      state.holdNextMatch = false;
      state.heldUrl = request.url();
      await hold;
      // The real browser canceled the fetch; a late fixture reply cannot replace the Economy view.
      await json(report(query.tab, query.range, 'verified')).catch(() => undefined);
      return;
    }
    if (state.mode === 'unavailable') return json({ success: false, error: 'Fixture rollup temporarily unavailable.' }, 503);
    if (state.mode === 'denied') return json({ success: false, error: 'Fixture access was removed.' }, 403);
    return json(report(query.tab, query.range, state.mode));
  });
}

function analyticsControls(page) {
  const grid = page.locator('#admin-analytics-grid');
  const section = key => page.locator('[data-section="report-' + key + '"]');
  return {
    grid,
    kpi: id => grid.locator('[data-kpi-id="' + id + '"]'),
    windowButton: range => page.locator('[data-analytics-range="' + range + '"]'),
    tab: key => page.locator('[data-analytics-tab="' + key + '"]'),
    section,
    chart: key => section(key).locator('[data-analytics-chart]'),
    state: page.locator('#admin-analytics-status'),
    refresh: page.locator('[data-analytics-refresh]'),
  };
}

async function shot(scenario, key) {
  const { page, viewport, renderer, label } = scenario;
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

async function verifyOverview(scenario) {
  const { reads, controls } = scenario;
  const { grid, kpi, windowButton, tab, chart, state } = controls;
  await expect(tab('status')).toHaveAttribute('aria-selected', 'true');
  await expect(windowButton('month')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => reads[0]).toEqual(expectedQuery('overview'));
  await expect(grid.locator('li')).toHaveCount(6);
  await expect(grid.locator('li').first()).toHaveAttribute('data-kpi-id', 'online-now');
  await expect(kpi('completion-rate')).toHaveAttribute('title', 'Completed divided by started. · 108 of 120');
  await expect(kpi('completion-rate').locator('.admin-kpi-delta')).toHaveText('+3.2pp vs previous week');
  await expect(kpi('error-rate')).toHaveAttribute('data-kpi-state', 'warn');
  await expect(chart('status').locator('svg')).toBeVisible();
  await expect(state).toHaveAttribute('data-analytics-state', 'verified');
  await shot(scenario, 'overview-monthly-kpis-and-verified-trend');
}

async function verifyMatchHealth(scenario) {
  const { page, reads, failedRequests, state, releaseHold } = scenario;
  const { tab, section, chart, state: status, refresh } = scenario.controls;
  await tab('status').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab('matches')).toBeFocused();
  await expect(tab('matches')).toHaveAttribute('tabindex', '0');
  await expect(tab('status')).toHaveAttribute('tabindex', '-1');
  await expect(section('matches')).toHaveAttribute('data-section-kind', 'ready');
  await expect.poll(() => reads.at(-1)).toEqual(expectedQuery('match-health'));
  const cleanLink = new URL(page.url());
  assert.equal(cleanLink.searchParams.get('tab'), 'matches');
  assert.equal(cleanLink.searchParams.get('range'), 'month');
  assert.equal(cleanLink.searchParams.get('client'), scenario.renderer);
  assert.equal(cleanLink.searchParams.has('view'), false);
  assert.equal(cleanLink.searchParams.has('provider'), false);
  assert.equal(cleanLink.hash, '#reports');
  await expect(chart('matches').locator('.analytics-chart-engine svg')).toHaveCount(2);
  const matchTable = chart('matches').locator('table');
  await expect(matchTable.locator('thead th')).toHaveText(['Label', 'Value', 'Unit', 'Numerator', 'Denominator']);
  await expect(matchTable.locator('tbody tr').filter({ hasText: 'Reconnect rate' })).toContainText('8.3%');
  await expect(section('matches').locator('[data-analytics-association]')).toContainText('EXPOSED 62% · CONTROL 51%');
  await shot(scenario, 'match-health-mixed-units-and-association');

  state.holdNextMatch = true;
  await refresh.click();
  await expect.poll(() => state.heldUrl).toContain('tab=match-health');
  await expect(status).toHaveAttribute('data-analytics-state', 'refreshing');
  await expect(status).toHaveAttribute('aria-busy', 'true');
  await expect(chart('matches').locator('svg').first()).toBeVisible();
  await shot(scenario, 'match-health-refreshing-keeps-chart');
  await tab('matches').focus();
  await page.keyboard.press('End');
  await expect(tab('economy')).toBeFocused();
  await expect(page.locator('#analytics-panel-economy')).toHaveAttribute('aria-labelledby', 'analytics-tab-economy');
  await expect.poll(() => failedRequests.includes(state.heldUrl)).toBe(true);
  releaseHold();
}

async function verifyEconomySummary(scenario) {
  const { reads } = scenario;
  const { section, state: status } = scenario.controls;
  const area = section('economy'), economyReport = area.getByRole('region', { name: 'Economy report' });
  scenario.economyArea = area;
  scenario.economyReport = economyReport;
  await expect(area).toHaveAttribute('data-section-kind', 'ready');
  await expect.poll(() => reads.at(-1)).toEqual(expectedQuery('economy'));
  await expect(economyReport.getByRole('progressbar', { name: 'Player loans adoption' })).toHaveAttribute('aria-valuenow', '41');
  await expect(economyReport).toContainText('41 of 100 eligible matches');
  await expect(economyReport).toContainText('84 volatility observations');
  const outcome = name => economyReport.locator('.economy-outcome-row').filter({ hasText: name });
  await expect(outcome('Margin liquidation rate')).toContainText('0%');
  await expect(outcome('Margin liquidation rate')).toContainText('12 margin positions');
  await expect(outcome('Short default rate')).toContainText('Not recorded');
  await expect(economyReport).not.toContainText('PRIVATE_FIXTURE_');
  await expect(status).toHaveAttribute('data-analytics-state', 'verified');
  await shot(scenario, 'economy-adoption-and-market-measures');
}

async function verifyStaleAndSuppressedEconomy(scenario) {
  const { state, controls, economyArea: area, economyReport } = scenario;
  const { windowButton, refresh } = controls;
  const status = controls.state;
  state.mode = 'stale';
  await windowButton('week').click();
  await expect(windowButton('week')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => scenario.reads.at(-1)?.range).toBe('week');
  await expect(status).toHaveAttribute('data-analytics-state', 'stale');
  await expect(status).toHaveAttribute('title', /LAG 322S/);
  await expect(economyReport).toBeVisible();
  await shot(scenario, 'economy-stale-week-window');

  state.mode = 'suppressed';
  await refresh.click();
  await expect(status).toHaveAttribute('data-analytics-state', 'suppressed');
  await expect(status).toContainText('MIN COHORT 5');
  await expect(controls.chart('economy')).toBeEmpty();
  await expect(area).toHaveAttribute('data-section-kind', 'empty');
  await shot(scenario, 'economy-suppressed-window');
}

async function verifyUnavailableEconomy(scenario) {
  const { state, controls, economyArea: area, economyReport, page } = scenario;
  const { windowButton, refresh, grid } = controls;
  const status = controls.state;
  state.mode = 'verified';
  await windowButton('month').click();
  await expect(economyReport).toBeVisible();
  await expect(status).toHaveAttribute('data-analytics-state', 'verified');
  state.mode = 'unavailable';
  await refresh.click();
  const retry = area.locator('[data-section-retry]');
  await expect(retry).toHaveText('RETRY');
  await expect(status).toContainText('ROLLUP UNAVAILABLE');
  await expect(area).toHaveAttribute('data-section-kind', 'error');
  await expect(area).toHaveAttribute('data-has-data', 'true');
  // Stock Economy keeps the last report in the DOM, but the error layout may collapse its height.
  await expect(economyReport).toContainText('41 of 100 eligible matches');
  await expect(grid.locator('li')).toHaveCount(6);
  await shot(scenario, 'economy-unavailable-retry-and-kpis');
  scenario.retry = retry;
  scenario.retryButton = page.locator('[data-section-retry]');
}

async function verifyUnauthorizedEconomy(scenario) {
  const { state, controls, retryButton } = scenario;
  const { grid, chart } = controls;
  state.mode = 'denied';
  await retryButton.click();
  await expect(controls.state).toHaveAttribute('data-analytics-state', 'unauthorized');
  await expect(retryButton).toHaveText('CHECK AGAIN');
  await expect(grid).toBeEmpty();
  for (const key of ['status', 'matches', 'economy']) await expect(chart(key)).toBeEmpty();
  await shot(scenario, 'economy-access-required-clears-all');
}

async function verifyEmptyEconomy(scenario) {
  const { state, controls, retryButton, economyArea: area } = scenario;
  state.mode = 'empty';
  await retryButton.click();
  await expect(controls.state).toHaveAttribute('data-analytics-state', 'empty');
  await expect(controls.kpi('started').locator('.admin-kpi-value')).toHaveText('0');
  await expect(area.locator('[data-section-state]')).toContainText(/no completed matches in this window yet/i);
  await expect(retryButton).toHaveCount(0);
  await shot(scenario, 'economy-empty-window');
  assert.deepEqual(scenario.writeAttempts, [], 'No Admin writes were allowed or attempted');
  console.log('PASS ' + scenario.label + ' ' + scenario.renderer + ' ' + scenario.viewport.width + 'x' + scenario.viewport.height + ': deep link, ratios, keyboard tabs, cancellation, stale/suppressed/access/error and recovery');
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];

async function run(checkout, label, viewport, renderer) {
  const server = await serverFixture({ checkout });
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  let releaseHold;
  const hold = new Promise(done => { releaseHold = done; });
  try {
    const state = { mode: 'verified', holdNextMatch: false, heldUrl: '' };
    const reads = [];
    const writeAttempts = [];
    await installBalanceRoute(context, { server, reads, writeAttempts, state, hold });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(stamp));
    const failedRequests = [];
    page.on('requestfailed', request => failedRequests.push(request.url()));
    page.on('pageerror', err => errors.push({ label, viewport, renderer, error: err.message }));
    await page.goto(server.url + '/admin/analytics?view=overview&range=season&provider=retired-fixture&boardVariant=metro-52&client=' + renderer + '#reports', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('#admin-analytics-main')).toBeVisible();
    const scenario = { page, label, viewport, renderer, reads, writeAttempts, failedRequests, state, releaseHold };
    scenario.controls = analyticsControls(page);
    await verifyOverview(scenario);
    await verifyMatchHealth(scenario);
    await verifyEconomySummary(scenario);
    await verifyStaleAndSuppressedEconomy(scenario);
    await verifyUnavailableEconomy(scenario);
    await verifyUnauthorizedEconomy(scenario);
    await verifyEmptyEconomy(scenario);
  } finally {
    releaseHold();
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
    before: baseline, after: candidate, fixture: 'synthetic read-only balance snapshots on loopback; all writes blocked',
    browser: 'Chromium', browserVersion: browser.version(), day: stamp, captures, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
