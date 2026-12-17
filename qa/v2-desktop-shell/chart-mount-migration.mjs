#!/usr/bin/env node
// Compare chart lifecycle on ordinary local Analytics and Profile → History routes.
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
  out: { type: 'string', default: 'qa-artifacts/desktop-chart-mount' },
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

const stamp = '2026-12-03T23:00:00Z';
const healthy = { success: true, generatedAt: stamp, health: { state: 'healthy', checks: [] }, maintenance: { mode: 'normal', activeRounds: 0 } };
const ownerId = 'qa_chart_owner', matchId = 'chart-mount-local';
const record = {
  matchId, boardVariant: 'metro-52', completedAt: '2026-11-18T21:15:00Z', result: 'WIN', roundCount: 8, durationSeconds: 1240,
  globalEvents: ['Fixture auction'], rulesetOverrides: [], tradesCompleted: 2, auctionsCompleted: 1,
  participants: [
    { accountId: ownerId, displayNameAtMatch: 'CHART OWNER', finalPlacement: 1, endingCash: 875, propertyCount: 5 },
    { accountId: 'qa_chart_peer', displayNameAtMatch: 'CHART PEER', finalPlacement: 2, endingCash: 140, propertyCount: 4 },
  ],
  netWorthTimeline: [
    [1500, 1500], [1680, 1390], [1600, null], [1460, 1370], [1750, 1290], [1640, 1305], [1790, 1120], [1875, 930],
  ].map((worth, index) => ({ round: index + 1, worth })),
};
const account = {
  sessionToken: '',
  account: {
    id: ownerId, username: 'qa_chart_owner', displayName: 'CHART OWNER',
    createdAt: '2026-04-04T12:00:00Z', stats: { gamesPlayed: 1, wins: 1, bankruptcies: 0 },
    history: [record], matchHistory: [record],
  },
};

function balanceReport(range, refreshed) {
  const empty = range === 'week';
  const values = refreshed ? [33, 48, 65, 53] : [21, 17, 26, 19];
  return {
    success: true, schemaVersion: 1, generatedAt: stamp,
    filters: { tab: 'overview', range }, suppression: { minimumCohort: 5, suppressedPanels: 0 },
    overview: { kpis: [
      { id: 'online-now', label: 'Online now', value: empty ? 0 : values.at(-1), unit: 'players', definition: 'Last synthetic observation.' },
      { id: 'started', label: 'Games started', value: empty ? 0 : 44, unit: 'matches', definition: 'Synthetic starts.' },
    ] },
    series: empty ? [] : values.map((value, i) => ({ label: 'Observation ' + String(i + 1), value, unit: 'players' })),
    breakdowns: [], dataQuality: { fresh: true, empty },
  };
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];

async function shot({ page, viewport, renderer, label }, key, { leavePointer = false } = {}) {
  const file = [viewport.width + 'x' + viewport.height, renderer, label, key].join('-') + '.png';
  if (!leavePointer) await page.mouse.move(1, viewport.height - 1);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter(img => img.complete && img.naturalWidth).map(img => img.decode().catch(() => undefined)));
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  await page.screenshot({ path: join(output, file), animations: 'disabled', caret: 'hide' });
  captures.push({ ...viewport, label, renderer, state: key, file });
}

async function mounted(locator) {
  return locator.evaluate(async node => {
    const { isChartMounted } = await import('/clientChartMount.js');
    return [isChartMounted(node), node.getAttribute('tabindex'), node.getAttribute('data-chart-engine'), node.querySelectorAll('svg').length];
  });
}

async function verifyAnalyticsChartMount({ page, server, state, renderer, viewport, label }) {
  await page.goto(server.url + '/admin/analytics?tab=status&range=day&client=' + renderer, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
  const analytics = page.locator('#analytics-panel-status');
  const engine = analytics.locator('[data-chart-engine="svg"]');
  const live = engine.locator('.pc-live');
  const refresh = page.locator('[data-analytics-refresh]');
  await expect(engine.locator('svg')).toBeVisible();
  assert.deepEqual(await mounted(engine), [true, '0', 'svg', 1]);
  const oldEngine = await engine.elementHandle();
  assert(oldEngine);
  await engine.focus();
  await page.keyboard.press('End');
  await expect(live).toHaveText('Observation 4, 19');

  state.refreshed = true;
  await refresh.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#admin-analytics-grid [data-kpi-id="online-now"] .admin-kpi-value')).toHaveText('53');
  await expect(engine.locator('svg')).toHaveCount(1);
  await expect(refresh).toBeFocused();
  await expect(live).toBeEmpty();
  assert.deepEqual(await oldEngine.evaluate(async node => {
    const { isChartMounted } = await import('/clientChartMount.js');
    return [node.isConnected, isChartMounted(node), node.getAttribute('tabindex'), node.childElementCount];
  }), [false, false, null, 0]);
  await shot({ page, viewport, renderer, label }, 'analytics-refresh-replaces-mounted-chart');
  await engine.focus();
  await page.keyboard.press('End');
  await expect(live).toHaveText('Observation 4, 53');

  const lastEngine = await engine.elementHandle();
  assert(lastEngine);
  await page.locator('[data-analytics-range="week"]').click();
  await expect(page.locator('#admin-analytics-status')).toHaveAttribute('data-analytics-state', 'empty');
  await expect(analytics.locator('[data-section-state]')).toContainText('No matches in this window yet');
  await expect(engine).toHaveCount(0);
  await expect(analytics.locator('.pc-live')).toHaveCount(0);
  assert.deepEqual(await lastEngine.evaluate(async node => {
    const { isChartMounted } = await import('/clientChartMount.js');
    return [node.isConnected, isChartMounted(node), node.getAttribute('role')];
  }), [false, false, null]);
  await shot({ page, viewport, renderer, label }, 'analytics-empty-window-unmounts-chart');
}

async function verifyProfileChartMount({ page, server, account, matchId, viewport, renderer, label }) {
  // Navigate the normal Profile route; the local test tab owns its wholly fictional history.
  await page.goto(server.url + '/?client=' + renderer, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
  await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
  await page.locator('#home-alias').fill('CHART OWNER');
  await page.locator('#home-profile-tab').click();
  await expect(page.locator('#view-profile')).toBeVisible();
  await page.evaluate(async fixture => {
    const { state } = await import('/clientState.js');
    const { renderProfileSummary } = await import('/clientProfileRender.js');
    state.account = fixture;
    renderProfileSummary();
  }, account);
  await page.locator('#profile-tab-history').click();
  const history = page.locator('#profile-history-content');
  await expect(history.locator('.profile-history-row')).toHaveCount(1);
  await history.locator('[data-profile-history-toggle="' + matchId + '"]').click();
  const details = history.locator('#profile-history-details-' + matchId);
  const detail = key => details.locator('[data-profile-history-detail-tab="' + key + '"]');
  const chart = details.locator('.profile-history-chart');
  const chartLive = chart.locator('.pc-live');
  const readout = chart.locator('.pc-readout');
  assert.deepEqual(await mounted(chart), [false, null, null, 0]);
  await detail('worth').click();
  await expect(chart.locator('path.pc-line')).toHaveCount(2);
  assert.deepEqual(await mounted(chart), [true, '0', 'svg', 1]);

  await chart.focus();
  await page.keyboard.press('End');
  await expect(chartLive).toHaveText('R8, CHART OWNER (you) $1,875, CHART PEER $930');
  await expect(readout).toBeVisible();
  await expect(chart).toBeFocused();
  await shot({ page, viewport, renderer, label }, 'profile-based-final-point-keeps-focused-readout');
  await expect(readout).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(chart).toBeFocused();
  await expect(readout).toHaveCount(0);
  await expect(chartLive).toBeEmpty();

  await page.keyboard.press('Home');
  await expect(chartLive).toContainText('R1');
  await detail('players').focus();
  await expect(readout).toHaveCount(0);
  await expect(chartLive).toBeEmpty();
  await page.keyboard.press('Enter');
  await expect(detail('players')).toHaveAttribute('aria-selected', 'true');
  assert.deepEqual(await mounted(chart), [false, null, null, 0]);
  await page.keyboard.press('ArrowRight');
  await expect(detail('worth')).toBeFocused();
  await expect(detail('worth')).toHaveAttribute('aria-selected', 'true');
  await expect(chart.locator('path.pc-line')).toHaveCount(2);
  assert.deepEqual(await mounted(chart), [true, '0', 'svg', 1]);
  await expect(chartLive).toBeEmpty();

  // On the remounted chart, hover names the point without speech; clicking it announces both series.
  await chart.scrollIntoViewIfNeeded();
  const dot = await chart.locator('.pc-series').first().locator('.pc-dot[data-i="2"]').boundingBox();
  assert(dot);
  await page.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2);
  await expect(readout).toContainText('R3');
  await expect(chartLive).toBeEmpty();
  await page.mouse.click(dot.x + dot.width / 2, dot.y + dot.height / 2);
  await expect(chartLive).toHaveText('R3, CHART OWNER (you) $1,600, CHART PEER N/A');
  await shot({ page, viewport, renderer, label }, 'profile-remounted-chart-pointer-at-missing-peer', { leavePointer: true });

  await detail('summary').click();
  assert.deepEqual(await mounted(chart), [false, null, null, 0]);
}

async function run(checkout, label, viewport, renderer) {
  const server = await serverFixture({ checkout });
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    const state = { refreshed: false };
    const writes = [];
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== server.url) return route.abort();
      if (request.method() !== 'GET' && /^(?:\/admin\/|\/api\/account)/.test(url.pathname)) {
        writes.push([request.method(), url.pathname]);
        return route.abort();
      }
      const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
      if (url.pathname === '/admin/ops/status') return json(healthy);
      if (url.pathname === '/admin/analytics/balance') return json(balanceReport(url.searchParams.get('range'), state.refreshed));
      // Leave both normal page bootstrap and the disposable localhost socket alone.
      return route.continue();
    });

    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(stamp));
    page.on('pageerror', err => errors.push({ label, viewport, renderer, error: err.message }));

    const scenario = { page, server, viewport, renderer, label };
    await verifyAnalyticsChartMount({ ...scenario, state });
    await verifyProfileChartMount({ ...scenario, account, matchId });
    assert.deepEqual(writes, [], 'No Admin or account writes were allowed or attempted');
    console.log('PASS ' + label + ' ' + renderer + ' ' + viewport.width + 'x' + viewport.height + ': Analytics replacement + empty teardown; Profile focus, dismissal and remount');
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
    before: baseline, after: candidate, fixture: 'synthetic read-only localhost Analytics and browser-only Profile history; external traffic and Admin/account writes blocked',
    browser: 'Chromium', browserVersion: browser.version(), day: stamp, captures, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
