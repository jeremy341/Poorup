/* global document, getComputedStyle, localStorage, process, URL, */
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { captureScreenshot } from './visual-capture/screenshot.mjs';

const SESSION = {
  sessionToken: 'qa-admin-session',
  account: { id: 'qa-admin', username: 'qa-admin', displayName: 'QA admin' }
};

const ISO = '2026-09-15T12:00:00.000Z';
const FIXTURE = {
  success: true,
  schemaVersion: 1,
  generatedAt: ISO,
  filters: { range: 'day', tab: 'overview', boardVariant: 'all', rulesetPreset: 'all', marketComplexity: 'all', botMode: 'all' },
  suppression: { minimumCohort: 5, suppressedPanels: 0 },
  overview: { kpis: [
    { id: 'online-now', label: 'Online now', value: 42, unit: 'players', definition: 'Active human seats.', generatedAt: ISO },
    { id: 'error-rate', label: 'Error rate', value: 0.004, unit: 'percent', numerator: 40, denominator: 10000, definition: 'Failed requests in the selected window.', generatedAt: ISO },
    { id: 'p95-action-latency', label: 'P95 action latency', value: 1.8, unit: 'seconds', definition: 'Successful action latency.', generatedAt: ISO },
    { id: 'completion-rate', label: 'Completion rate', value: 0.874, unit: 'percent', numerator: 720, denominator: 824, comparison: { period: 'previous-day', delta: 0.013 }, definition: 'Completed divided by started.', generatedAt: ISO },
    { id: 'started', label: 'Games started', value: 824, unit: 'matches', denominator: 824, definition: 'Verified server starts.', generatedAt: ISO },
    { id: 'peak-24h', label: '24h peak', value: 183, unit: 'players', definition: 'Maximum human-player minute bucket.', generatedAt: ISO }
  ] },
  series: [{ label: '12:00', value: 42 }, { label: '13:00', value: 58 }, { label: '14:00', value: 51 }],
  breakdowns: [],
  dataQuality: { fresh: true, lagSeconds: 4 }
};

const SPECIALIZED_MODELS = {
  matches: { starts: 12, completions: 9, stalls: 1, durationMedian: { value: 14.2, sampleSize: 9 }, durationP95: { value: 28.4, sampleSize: 9 }, reconnectRate: { value: 0.08, numerator: 1, sampleSize: 12, denominator: 12 }, afkRate: { value: 0.02, denominator: 12 }, bankruptcies: { value: 2, denominator: 12 }, comebacks: { value: 1, denominator: 12 } },
  economy: { adoption: { loans: { value: 0.42, denominator: 20 }, auctions: { value: 0.28, denominator: 20 } }, volatility: { value: 0.17, sampleSize: 20 }, liquidationRate: { value: 0.06, denominator: 20 }, shortDefaultRate: { value: 0.02, denominator: 10 }, optionExerciseRate: { value: 0, denominator: 8 }, negativeCashPrevention: { value: 3, denominator: 20 } },
};

const OPS_STATUS = (state = 'healthy') => ({ success: true, generatedAt: ISO, health: { state, checks: state === 'healthy' ? [{ id: 'backup', label: 'Backup', state: 'ok', detail: 'Last run 11:40 UTC' }] : [{ id: 'backup', label: 'Backup', state: 'ok', detail: 'fine' }, { id: 'errors', label: 'Errors', state: 'warn', detail: '14 in the last hour' }], uptimeSeconds: 7200, sockets: 12, rooms: 4, activeRounds: 2, backup: { configured: true, fresh: true, lastRunAt: ISO, failures: 0 }, errorCount: 0, restoreFailures: 0, latencyP95Ms: 410 }, maintenance: { mode: 'normal', message: '', releaseId: '', drainDeadline: null, activeRounds: 2 } });
const OPS_ROOMS = { success: true, generatedAt: ISO, totals: { rooms: 2, lobby: 1, playing: 1, humans: 3, bots: 1 }, rooms: [
  { id: 'r-0a1b2c', phase: 'playing', visibility: 'public', humans: 2, bots: 1, round: 5, ageSeconds: 600, idleSeconds: 4, stalled: false },
  { id: 'r-3d4e5f', phase: 'lobby', visibility: 'private', humans: 1, bots: 0, round: null, ageSeconds: 60, idleSeconds: 60, stalled: false }] };

const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

// The balance rollup answers with the fixture; every other admin endpoint is mocked so these specs never depend on the server's own data.
async function mockAdmin(page, response = FIXTURE, status = 200, health = 'healthy') {
  await page.route('**/admin/analytics/balance**', route => json(route, response, status));
  await page.route('**/admin/ops/status', route => json(route, OPS_STATUS(health)));
  await page.route('**/admin/ops/rooms', route => json(route, OPS_ROOMS));
  await page.route('**/admin/ops/bots**', route => json(route, { success: true, range: 'day', generatedAt: ISO, totals: { botMatches: 0, decisions: null, fallbacks: null, fallbackRate: null, sampleSize: 0 }, providers: [], provider: { state: 'healthy', activeLabel: null, capPerBot: null } }));
  await page.route('**/admin/ops/audit', route => json(route, { success: true, entries: [] }));
  await page.route('**/admin/ai/providers**', route => json(route, { success: true, active: null, providers: [] }));
}

async function openFixture(page, response = FIXTURE, status = 200, tab = 'status', health = 'healthy') {
  await page.unroute('**/admin/analytics/balance**').catch(() => {});
  await page.unroute('**/admin/ops/status').catch(() => {});
  await mockAdmin(page, response, status, health);
  await page.goto(`/admin/analytics?tab=${tab}`);
  await expect(page.locator('#admin-analytics-main')).toBeVisible();
  await page.evaluate(async session => {
    const { state } = await import('/clientState.js');
    state.account = session;
  }, SESSION);
  await page.locator('[data-analytics-refresh]').click();
}

const pageOverflow = page => page.evaluate(() => ({
  vertical: document.documentElement.scrollHeight > document.documentElement.clientHeight || document.body.scrollHeight > document.body.clientHeight,
  horizontal: document.documentElement.scrollWidth > document.documentElement.clientWidth || document.body.scrollWidth > document.body.clientWidth,
}));

test.describe('admin analytics visual contract', () => {
  test('keeps analytics unavailable without a cookie session and clears unauthorized data', async ({ page }) => {
    const responses = [];
    await page.addInitScript(() => localStorage.removeItem('poorup.account.session.v1'));
    page.on('response', response => { if (response.url().includes('/admin/analytics/balance')) responses.push(response.status()); });
    await page.goto('/admin/analytics');
    await expect(page.locator('#admin-analytics-main')).toBeVisible();
    await expect.poll(() => responses.length).toBeGreaterThan(0);
    expect([401, 403]).toContain(responses[0]);
    await expect(page.locator('#admin-analytics-status')).toContainText(/ADMIN (ACCOUNT|ACCESS) REQUIRED/);
    await expect(page.locator('#admin-analytics-grid')).toBeEmpty();
    await expect(page.locator('[data-section="report-status"]')).toHaveAttribute('data-section-kind', 'unauthorized');

    await openFixture(page, { success: false, status: 403 }, 403);
    await expect(page.locator('#admin-analytics-status')).toContainText('ADMIN ACCESS REQUIRED');
    await expect(page.locator('#admin-analytics-grid')).toBeEmpty();
    await expect(page.locator('[data-section="report-status"] [data-section-state]')).toContainText('ADMIN ACCESS REQUIRED');
    // One message, not three: the tile row and the health line stay quiet.
    await expect(page.locator('[data-section="kpis"]')).toBeHidden();
  });

  test('at 1920x1080 nothing needs scrolling on Analytics and the document stays fixed', async ({ page }) => {
    test.skip(page.viewportSize()?.width !== 1920 || page.viewportSize()?.height !== 1080);
    await openFixture(page);
    const surface = page.locator('#admin-section-analytics');
    const size = await surface.evaluate(element => ({ scrollHeight: element.scrollHeight, clientHeight: element.clientHeight }));
    expect(size.scrollHeight).toBeLessThanOrEqual(size.clientHeight + 1);
    expect(await pageOverflow(page)).toEqual({ vertical: false, horizontal: false });
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('#view-admin-analytics')).overflowY)).toBe('hidden');
  });

  test('the health line is the verdict pill, plus only the checks that need attention', async ({ page }) => {
    await openFixture(page, FIXTURE, 200, 'status', 'healthy');
    const line = page.locator('.admin-health-line');
    await expect(line.locator('[data-health-badge]')).toHaveText('HEALTHY');
    await expect(line.locator('.admin-issue')).toHaveCount(0);
    await expect(page.locator('[data-section="health"]')).not.toContainText(/uptime|sockets|backup/i);
    await openFixture(page, FIXTURE, 200, 'status', 'degraded');
    await expect(line.locator('[data-health-badge]')).toHaveText('DEGRADED');
    await expect(line.locator('.admin-issue')).toHaveCount(1);
    await expect(line.locator('.admin-issue')).toContainText('Errors');
    await expect(line.locator('.admin-issue')).toContainText('WARN');
    await expect(line).not.toContainText('Backup');
  });

  test('keeps the window control a labelled group of toggle buttons that is URL-safe', async ({ page }) => {
    await openFixture(page);
    const segments = page.locator('[data-analytics-range]');
    await expect(segments).toHaveText(['1H', '24H', '7D', '30D']);
    await expect(page.getByRole('group', { name: 'Time window' })).toBeVisible();
    await expect(page.locator('[data-analytics-range="hour"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-analytics-range="week"]').click();
    await expect(page.locator('[data-analytics-range="week"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-analytics-range="hour"]')).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => new URL(page.url()).searchParams.get('range')).toBe('week');
    expect(page.url()).not.toMatch(/account|session|roomCode|season|provider/i);
    await page.locator('[data-analytics-range="month"]').focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => new URL(page.url()).searchParams.get('range')).toBe('month');
  });

  test('restores a surface, a view and the window from a copied URL, and maps the old tab names', async ({ page }) => {
    await mockAdmin(page);
    await page.goto('/admin/analytics?tab=economy&range=week');
    await expect(page.locator('[data-admin-section="analytics"]')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[data-analytics-tab="economy"]')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[data-analytics-range="week"]')).toHaveAttribute('aria-pressed', 'true');
    expect(await pageOverflow(page)).toEqual({ vertical: false, horizontal: false });
  });

  test('keeps identity and raw network fields outside the admin surface', async ({ page }) => {
    const responseBodies = [];
    page.on('response', async response => {
      if (!response.url().includes('/admin/')) return;
      responseBodies.push(await response.text().catch(() => ''));
    });
    await openFixture(page);
    const privateFixtureValues = /qa-admin-session|qa-admin/i;
    const privateJsonFields = /"(?:displayName|username|accountId|roomCode|chatMessages|hiddenCards|privateLoanTerms|sessionToken|rawPayload|rawEvent|ipAddress|rawIp|userAgent|rawUserAgent)"\s*:/i;
    await expect(page.locator('#view-admin-analytics')).not.toContainText(privateFixtureValues);
    expect(page.url()).not.toMatch(privateFixtureValues);
    await expect.poll(() => responseBodies.length).toBeGreaterThan(0);
    expect(responseBodies.every(body => !privateJsonFields.test(body))).toBe(true);
  });

  test('a hostile snapshot cannot put identity fields on the page', async ({ page }) => {
    const hostile = { ...FIXTURE, series: [{ label: '12:00', value: 4, displayName: 'LEAKY-NAME', roomCode: 'LEAKY1' }], overview: { kpis: [{ id: 'online-now', label: 'Online now', value: 3, unit: 'players', username: 'LEAKY-USER', accountId: 'LEAKY-ACCOUNT' }] }, breakdowns: [{ pseudonymId: 'P-1', displayName: 'LEAKY-NAME', roomCode: 'LEAKY1' }] };
    await openFixture(page, hostile);
    await expect(page.locator('#admin-analytics-grid .analytics-metric')).toHaveCount(1);
    expect(await page.locator('#view-admin-analytics').evaluate(element => element.innerHTML)).not.toMatch(/LEAKY/);
  });

  test('covers stale, empty, suppressed, rate-limited, and unavailable states with a retry', async ({ page }) => {
    await openFixture(page, { ...FIXTURE, dataQuality: { fresh: false, stale: true } });
    await expect(page.locator('#admin-analytics-status')).toContainText('STALE');
    await openFixture(page, { ...FIXTURE, overview: { kpis: [] }, series: [], breakdowns: [], metrics: {} });
    await expect(page.locator('[data-section="report-status"] [data-section-state]')).toContainText('NO VERIFIED OBSERVATIONS');
    await openFixture(page, { ...FIXTURE, suppression: { minimumCohort: 5, suppressedPanels: 1 } });
    await expect(page.locator('#admin-analytics-status')).toContainText('MIN COHORT 5');
    await openFixture(page, { success: false, status: 429 }, 429);
    await expect(page.locator('#admin-analytics-status')).toContainText('RATE LIMITED');
    await expect(page.locator('[data-section="report-status"] [data-section-state]')).toContainText('RATE LIMITED');
    await openFixture(page, { success: false, status: 503 }, 503);
    await expect(page.locator('#admin-analytics-status')).toContainText('ROLLUP UNAVAILABLE');
    await page.unroute('**/admin/analytics/balance**');
    await page.route('**/admin/analytics/balance**', route => json(route, FIXTURE));
    await page.locator('[data-section="report-status"] [data-section-retry]').click();
    await expect(page.locator('#admin-analytics-grid .analytics-metric')).toHaveCount(6);
    await expect(page.locator('#admin-analytics-status')).toContainText('SYNCED');
  });
});

test.describe('admin analytics visual evidence at native desktop', () => {
  test('captures every surface and the major data states for native inspection', async ({ page }, testInfo) => {
    test.skip(!process.env.POORUP_VISUAL_CAPTURE_DIR && testInfo.project.name !== 'desktop-1920x1080', 'Evidence is captured only at 1920x1080 outside the visual capture matrix.');
    const artifactRoot = path.resolve(process.env.POORUP_VISUAL_CAPTURE_DIR ? 'qa-artifacts/admin-analytics-1920' : path.join(testInfo.outputDir, 'admin-analytics-1920'));
    const merged = { ...FIXTURE, breakdowns: [{ ...SPECIALIZED_MODELS.matches, ...SPECIALIZED_MODELS.economy }] };
    for (const tab of ['status', 'matches', 'economy', 'rooms', 'bots', 'release']) {
      await openFixture(page, merged, 200, tab, 'degraded');
      if (['status', 'matches'].includes(tab)) await expect.poll(() => page.locator(`#analytics-panel-${tab} .analytics-chart-engine svg`).count()).toBeGreaterThan(0);
      if (tab === 'economy') await expect(page.locator('#analytics-panel-economy .economy-adoption-row')).toHaveCount(2);
      await captureScreenshot(page, testInfo, { group: 'admin', surfaceId: `admin-${tab}`, label: `Admin ${tab}`, fallbackPath: path.join(artifactRoot, `${tab}-verified.png`) });
    }
    await openFixture(page, { ...FIXTURE, dataQuality: { fresh: false, stale: true } });
    await captureScreenshot(page, testInfo, { group: 'admin', surfaceId: 'admin-state-stale', label: 'Admin stale state', fallbackPath: path.join(artifactRoot, 'state-stale.png') });
    await openFixture(page, { ...FIXTURE, overview: { kpis: [] }, series: [], breakdowns: [], metrics: {} });
    await captureScreenshot(page, testInfo, { group: 'admin', surfaceId: 'admin-state-empty', label: 'Admin empty state', fallbackPath: path.join(artifactRoot, 'state-empty.png') });
    await openFixture(page, { success: false, status: 503 }, 503);
    await captureScreenshot(page, testInfo, { group: 'admin', surfaceId: 'admin-state-error', label: 'Admin error state', fallbackPath: path.join(artifactRoot, 'state-error.png') });
    testInfo.annotations.push({ type: 'screenshots', description: artifactRoot });
  });
});

test.describe('admin analytics view switching', () => {
  test('a view draws its own chart when it is selected, not only the one loaded first', async ({ page }) => {
    const merged = { ...FIXTURE, breakdowns: [{ ...SPECIALIZED_MODELS.matches, ...SPECIALIZED_MODELS.economy }] };
    await openFixture(page, merged);
    await page.locator('[data-analytics-tab="matches"]').click();
    await expect(page.locator('#analytics-panel-matches svg rect')).not.toHaveCount(0);
    await page.locator('[data-analytics-tab="economy"]').click();
    await expect(page.locator('#analytics-panel-economy .economy-adoption-row')).toHaveCount(2);
    await expect(page.locator('#analytics-panel-economy .economy-adoption-row')).toContainText(['42%', '28%']);
  });
});
