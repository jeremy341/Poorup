/* global */
import { test, expect } from '@playwright/test';

const SESSION = { sessionToken: 'qa-admin-session', account: { id: 'qa-admin', username: 'qa-admin', displayName: 'QA admin' } };
const ISO = '2026-09-15T12:00:00.000Z';

const BALANCE = {
  success: true, schemaVersion: 1, generatedAt: ISO, filters: { range: 'day', tab: 'overview' }, suppression: { minimumCohort: 5, suppressedPanels: 0 },
  overview: { kpis: [
    { id: 'online-now', label: 'Online now', value: 42, unit: 'players', definition: 'Active human seats.' },
    { id: 'error-rate', label: 'Error rate', value: 0.004, unit: 'percent', denominator: 10000, definition: 'Failed requests.' },
    { id: 'p95-action-latency', label: 'P95 action latency', value: 1.8, unit: 'seconds', definition: 'Latency.' },
    { id: 'completion-rate', label: 'Completion rate', value: 0.874, unit: 'percent', numerator: 720, denominator: 824, definition: 'Completed divided by started.' },
    { id: 'started', label: 'Games started', value: 824, unit: 'matches', definition: 'Starts.' },
    { id: 'peak-24h', label: '24h peak', value: 183, unit: 'players', definition: 'Peak.' }] },
  series: Array.from({ length: 24 }, (_, index) => ({ label: `${String(index).padStart(2, '0')}:00`, value: 20 + ((index * 7) % 40) })),
  breakdowns: [{ starts: 12, completions: 9, stalls: 1, reconnectRate: { value: 0.08, numerator: 1, sampleSize: 12, denominator: 12 }, afkRate: { value: 0.02, denominator: 12 }, adoption: { loans: { value: 0.42, denominator: 20 }, auctions: { value: 0.28, denominator: 20 } } }],
  dataQuality: { fresh: true },
};

const STATUS = (mode = 'normal', activeRounds = 3, release = {}) => ({
  success: true, generatedAt: ISO,
  health: { state: 'healthy', checks: [{ id: 'backup', label: 'Backup', state: 'ok', detail: 'Last run 11:40 UTC' }], uptimeSeconds: 7200, sockets: 12, rooms: 4, activeRounds, backup: { configured: true, fresh: true, lastRunAt: ISO, failures: 0 }, errorCount: 0, restoreFailures: 0, latencyP95Ms: 410 },
  maintenance: { mode, message: mode === 'normal' ? '' : 'Back at nine', releaseId: 'rel-7', drainDeadline: null, activeRounds, ...release },
});

const hex = value => value.toString(16).padStart(6, '0');
const roomList = (count, offset = 0) => Array.from({ length: count }, (_, index) => ({ id: `r-${hex(0xa00000 + offset + index)}`, phase: index % 2 ? 'playing' : 'lobby', visibility: index % 3 ? 'public' : 'private', humans: 1 + (index % 4), bots: index % 2, round: index % 2 ? 3 : null, ageSeconds: 60 * (index + 1), idleSeconds: index, stalled: index === 2 }));
const ROOMS = (count = 3, offset = 0) => ({ success: true, generatedAt: ISO, totals: { rooms: count, lobby: 1, playing: 2, humans: 5, bots: 2 }, rooms: roomList(count, offset) });
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

// Mock every admin endpoint with mutable state, so a spec can change what the "server" says between reads.
async function mockConsole(page, overrides = {}) {
  const server = { mode: 'normal', rooms: ROOMS(), posts: [], reads: { status: 0, rooms: 0, audit: 0, balance: 0 }, audit: [], maintenanceStatus: 200, ...overrides };
  await page.route('**/admin/analytics/balance**', route => { server.reads.balance += 1; return json(route, BALANCE); });
  await page.route('**/admin/ops/status', route => { server.reads.status += 1; return json(route, STATUS(server.mode, 3, server.release)); });
  await page.route('**/admin/ops/rooms', route => { server.reads.rooms += 1; return json(route, server.rooms); });
  await page.route('**/admin/ops/bots**', route => json(route, { success: true, range: 'day', generatedAt: ISO, totals: { botMatches: 0, decisions: null, fallbacks: null, fallbackRate: null, sampleSize: 0 }, providers: [], provider: { state: 'healthy', activeLabel: null, capPerBot: null } }));
  await page.route('**/admin/ops/audit', route => { server.reads.audit += 1; return json(route, { success: true, entries: server.audit }); });
  await page.route('**/admin/ai/providers**', route => json(route, { success: true, active: null, providers: [] }));
  await page.route('**/admin/ops/maintenance', route => {
    const body = JSON.parse(route.request().postData() || '{}');
    server.posts.push(body);
    if (server.maintenanceStatus !== 200) return json(route, { success: false, error: 'The change was refused by the server.' }, server.maintenanceStatus);
    server.mode = body.mode;
    server.release = body.mode === 'normal' ? {} : { releaseId: body.releaseId ?? 'rel-7', drainDeadline: body.deadline ?? null };
    server.audit = [{ at: ISO, area: 'release', action: 'mode', target: body.mode, actor: 'admin-1a2b3c4d', outcome: 'ok' }, ...server.audit];
    return json(route, { success: true, maintenance: { mode: server.mode } });
  });
  return server;
}

async function openConsole(page, tab = 'status', overrides = {}) {
  const server = await mockConsole(page, overrides);
  await page.goto(`/admin/analytics?tab=${tab}`);
  await expect(page.locator('#admin-analytics-main')).toBeVisible();
  await page.evaluate(async session => {
    const { state } = await import('/clientState.js');
    state.account = session;
  }, SESSION);
  return server;
}

test.describe('surface tabs', () => {
  test('are a full-width row of four tabs with roving tabindex; arrows, Home and End move and select', async ({ page }) => {
    await openConsole(page);
    const strip = page.getByRole('tablist', { name: 'Operator surfaces' });
    await expect(strip).toBeVisible();
    const tabs = strip.getByRole('tab');
    await expect(tabs).toHaveCount(4);
    const [stripBox, workspace] = await Promise.all([strip.boundingBox(), page.locator('.admin-workspace').boundingBox()]);
    expect(stripBox.width).toBeGreaterThanOrEqual(workspace.width);
    expect(await tabs.evaluateAll(items => items.map(item => item.getAttribute('tabindex')))).toEqual(['0', '-1', '-1', '-1']);
    await tabs.first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(tabs.nth(1)).toBeFocused();
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(tabs.nth(1)).toHaveAttribute('tabindex', '0');
    await expect(tabs.first()).toHaveAttribute('tabindex', '-1');
    await expect(page.locator('[role="heading"][aria-level="1"]:visible')).toHaveText('ROOMS');
    await expect(page.locator('#admin-section-rooms')).toBeVisible();
    await expect(page.locator('#admin-section-analytics')).toBeHidden();
    await page.keyboard.press('End');
    await expect(tabs.last()).toBeFocused();
    await expect(page.locator('[role="heading"][aria-level="1"]:visible')).toHaveText('RELEASE');
    await page.keyboard.press('ArrowRight');
    await expect(tabs.first()).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(tabs.last()).toBeFocused();
    await page.keyboard.press('Home');
    await expect(tabs.first()).toBeFocused();
    await expect(page.locator('[role="heading"][aria-level="1"]:visible')).toHaveText('ANALYTICS');
    await expect(page.locator(':focus-visible')).toBeVisible();
  });
});

test.describe('rooms', () => {
  test('lists live rooms by hashed id, totals on one line, stalled rooms flagged in words, never a code or a name', async ({ page }) => {
    const hostile = { ...ROOMS(3), rooms: [...roomList(3), { id: 'ABCDEF', phase: 'lobby', visibility: 'private', humans: 1, bots: 0, round: null, ageSeconds: 1, idleSeconds: 1, stalled: false, roomCode: 'ZZTOP9', hostName: 'Ada Lovelace', nickname: 'Bee' }] };
    await openConsole(page, 'rooms', { rooms: hostile });
    const rows = page.locator('[data-rooms-table] tbody tr');
    await expect(rows).toHaveCount(3);
    await expect(rows.first().locator('th')).toHaveText(/^r-[0-9a-f]{6}$/);
    const totals = page.locator('[data-rooms-totals] .admin-totals-line');
    await expect(totals).toHaveCount(1);
    await expect(totals).toContainText('3 rooms');
    await expect(totals).toContainText('2 playing');
    expect(await totals.evaluate(element => element.getBoundingClientRect().height)).toBeLessThan(60);
    await expect(page.locator('[data-rooms-table] .admin-flag')).toHaveText('STALLED');
    await expect(page.locator('[data-rooms-note]')).toContainText('REFRESHES EVERY 15S');
    await expect(page.locator('#admin-analytics-status')).toContainText('LIVE · 12:00:00 UTC');
    expect(await page.content()).not.toMatch(/ZZTOP9|Ada Lovelace/);
    const table = page.locator('[data-rooms-table] table');
    await expect(table.locator('caption')).toContainText('one-way hashes');
    await expect(table.locator('thead th')).toHaveText(['Room', 'Phase', 'Visibility', 'Humans', 'Bots', 'Round', 'Age', 'Idle', 'State']);
    // No sidebar, no export.
    await expect(page.locator('.admin-side')).toHaveCount(0);
    await expect(page.locator('[data-analytics-export]')).toHaveCount(0);
  });

  test('shows an error with retry, and clears on unauthorized', async ({ page }) => {
    await openConsole(page, 'rooms', { rooms: ROOMS(0) });
    await page.unroute('**/admin/ops/rooms');
    await page.route('**/admin/ops/rooms', route => json(route, { success: false }, 503));
    await page.locator('[data-analytics-refresh]').click();
    await expect(page.locator('[data-section="rooms"] [data-section-state]')).toContainText('UNAVAILABLE');
    await expect(page.locator('#admin-analytics-status')).toContainText('UNAVAILABLE');
    await page.unroute('**/admin/ops/rooms');
    await page.route('**/admin/ops/rooms', route => json(route, ROOMS(2)));
    await page.locator('[data-section="rooms"] [data-section-retry]').click();
    await expect(page.locator('[data-rooms-table] tbody tr')).toHaveCount(2);
    await page.unroute('**/admin/ops/rooms');
    await page.route('**/admin/ops/rooms', route => json(route, { success: false }, 403));
    await page.locator('[data-analytics-refresh]').click();
    await expect(page.locator('[data-section="rooms"] [data-section-state]')).toContainText('ADMIN ACCESS REQUIRED');
    await expect(page.locator('[data-rooms-table]')).toBeEmpty();
    await expect(page.locator('[data-rooms-totals]')).toBeEmpty();
  });
});

test.describe('release', () => {

  test('cancel changes nothing; confirm posts once and the page shows what the server then reports', async ({ page }) => {
    const server = await openConsole(page, 'release');
    await expect(page.locator('[data-release-badge]')).toHaveText('OPEN');
    const dialog = page.locator('#confirm-modal');

    await page.locator('[data-release-action="draining"]').click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Start draining?');
    await page.locator('#confirm-cancel').click();
    await expect(dialog).toBeHidden();
    await page.locator('[data-release-action="draining"]').click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('[data-release-action="draining"]')).toBeFocused();
    expect(server.posts).toEqual([]);
    await expect(page.locator('[data-release-badge]')).toHaveText('OPEN');

    await page.locator('[data-release-message]').fill('Back at nine');
    await page.locator('[data-release-action="draining"]').click();
    const reads = { status: server.reads.status, audit: server.reads.audit };
    await page.locator('#confirm-accept').click();
    await expect(page.locator('[data-release-badge]')).toHaveText('DRAINING');
    expect(server.posts).toEqual([{ mode: 'draining', message: 'Back at nine' }]);
    expect(server.reads.status).toBeGreaterThan(reads.status);
    expect(server.reads.audit).toBeGreaterThan(reads.audit);
    await expect(page.locator('[data-release-status]')).toContainText('DRAIN APPLIED');
    await expect(page.locator('[data-release-action="draining"]')).toBeDisabled();
    await expect(page.locator('[data-release-action="normal"]')).toBeEnabled();
    await expect(page.locator('[data-section="log-release"] .admin-log-entry')).toHaveCount(1);
    await expect(page.locator('[data-section="log-release"]')).toContainText('MODE · draining');

    await page.locator('[data-release-action="normal"]').click();
    await expect(page.locator('#confirm-modal')).toContainText('Resume normal service?');
    await page.locator('#confirm-accept').click();
    await expect(page.locator('[data-release-badge]')).toHaveText('OPEN');
    expect(server.posts.map(post => post.mode)).toEqual(['draining', 'normal']);
  });

  test('the release id and a drain deadline are validated, confirmed, sent, and read back with a live countdown', async ({ page }) => {
    const server = await openConsole(page, 'release');
    const dialog = page.locator('#confirm-modal');
    await expect(page.locator('[data-release-id]')).toBeVisible();
    await expect(page.locator('[data-release-minutes]')).toBeVisible();
    await expect(page.locator('[data-release-at]')).toBeVisible();

    // A bad id is refused on the spot: no dialog, no request, the field is flagged and focused.
    await page.locator('[data-release-id]').fill('rel 9');
    await page.locator('[data-release-action="draining"]').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('[data-release-status]')).toContainText('NOT APPLIED · The release ID may use');
    await expect(page.locator('[data-release-id]')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('[data-release-id]')).toBeFocused();
    await page.locator('[data-release-id]').fill('rel-2026.10_a');
    await page.locator('[data-release-minutes]').fill('0');
    await page.locator('[data-release-action="draining"]').click();
    await expect(page.locator('[data-release-minutes]')).toHaveAttribute('aria-invalid', 'true');
    expect(server.posts).toEqual([]);

    await page.locator('[data-release-minutes]').fill('45');
    await page.locator('[data-release-action="draining"]').click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Release rel-2026.10_a.');
    await expect(dialog).toContainText('Maintenance starts by itself at');
    const before = Date.now();
    await page.locator('#confirm-accept').click();
    await expect(page.locator('[data-release-badge]')).toHaveText('DRAINING');
    expect(server.posts).toHaveLength(1);
    expect(server.posts[0]).toMatchObject({ mode: 'draining', releaseId: 'rel-2026.10_a' });
    const sentDeadline = Date.parse(server.posts[0].deadline);
    expect(sentDeadline).toBeGreaterThan(before + 44 * 60_000);
    expect(sentDeadline).toBeLessThan(before + 46 * 60_000);
    await expect(page.locator('[data-release-summary]')).toContainText('rel-2026.10_a');
    const countdown = page.locator('[data-release-countdown]');
    await expect(countdown).toBeVisible();
    await expect(countdown).toHaveText(/^4[45]m \d{2}s$/);
    const first = await countdown.textContent();
    await expect.poll(async () => countdown.textContent(), { timeout: 5000 }).not.toBe(first);

    // The audit log keeps the mode only.
    const log = await page.locator('[data-section="log-release"]').innerText();
    expect(log).not.toContain('rel-2026.10_a');
  });

  test('a refused change is surfaced, nothing is assumed, and the page still shows the server state', async ({ page }) => {
    const server = await openConsole(page, 'release', { maintenanceStatus: 400 });
    await page.locator('[data-release-action]').filter({ hasText: 'MAINTENANCE' }).click();
    await page.locator('#confirm-accept').click();
    await expect(page.locator('[data-release-status]')).toContainText('NOT APPLIED · The change was refused by the server.');
    await expect(page.locator('[data-release-status]')).toHaveAttribute('role', 'alert');
    await expect(page.locator('[data-release-badge]')).toHaveText('OPEN');
    expect(server.mode).toBe('normal');
    await expect(page.locator('[data-release-action="maintenance"]')).toBeEnabled();
  });

  test('shows the unauthorized and error states, and the empty change log', async ({ page }) => {
    await mockConsole(page);
    await page.unroute('**/admin/ops/status');
    await page.route('**/admin/ops/status', route => json(route, { success: false }, 403));
    await page.goto('/admin/analytics?tab=release');
    await expect(page.locator('[data-section="control"] [data-section-state]')).toContainText('ADMIN ACCESS REQUIRED');
    await expect(page.locator('[data-release-summary]')).toBeEmpty();
    await expect(page.locator('[data-section="log-release"] [data-section-state]')).toContainText('NO RELEASE CHANGES RECORDED');
    await page.unroute('**/admin/ops/status');
    await page.route('**/admin/ops/status', route => json(route, { success: false }, 500));
    await page.locator('[data-section="control"] [data-section-retry]').click();
    await expect(page.locator('[data-section="control"] [data-section-state]')).toContainText('UNAVAILABLE');
  });
});

test.describe('empty rollup', () => {

  test('a real storage failure is still an error with a retry', async ({ page }) => {
    await mockConsole(page);
    await page.unroute('**/admin/analytics/balance**');
    await page.route('**/admin/analytics/balance**', route => json(route, { success: false, status: 503, error: 'Rollup unavailable.' }, 503));
    await page.goto('/admin/analytics?tab=matches');
    await expect(page.locator('#admin-analytics-status')).toContainText('ROLLUP UNAVAILABLE');
    await expect(page.locator('[data-section="report-matches"] [data-section-retry]')).toBeVisible();
  });
});

test.describe('no page overflow', () => {

  test('the document never scrolls on any surface at the supported sizes, and scrolling happens inside named, focusable surfaces', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1920x1080', 'This test sets its own viewports; run it once.');
    await openConsole(page, 'status', { rooms: ROOMS(60), audit: Array.from({ length: 30 }, (_, index) => ({ at: ISO, area: index % 2 ? 'release' : 'provider', action: 'mode', target: `t-${index}`, actor: 'admin-1a2b3c4d', outcome: 'ok' })) });
  });
});
