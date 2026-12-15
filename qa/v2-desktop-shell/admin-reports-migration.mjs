#!/usr/bin/env node
// Compare the ordinary operator report route with disposable read-only replies.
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
  out: { type: 'string', default: 'qa-artifacts/desktop-admin-reports' },
  width: { type: 'string', multiple: true }, renderer: { type: 'string', multiple: true },
} });
assert(values.before, 'Pass --before with the exact clean baseline checkout.');
const before = resolve(values.before), after = resolve(values.after), output = resolve(values.out);
assert.notEqual(before, after, 'Baseline and candidate need separate checkouts');
const git = (checkout, args) => execFileSync('git', args, { cwd: checkout, encoding: 'utf8' }).trim();
const baseline = git(before, ['rev-parse', 'HEAD']), candidate = git(after, ['rev-parse', 'HEAD']);
for (const checkout of [before, after]) {
  assert.equal(git(checkout, ['status', '--porcelain', '--untracked-files=no']), '', 'Capture from committed source trees; ignored build outputs can remain');
}
const viewports = [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }].filter(v => !values.width || values.width.includes(String(v.width)));
const renderers = ['react', 'legacy'].filter(r => !values.renderer || values.renderer.includes(r));
assert(viewports.length > 0 && renderers.length > 0, 'Choose a requested desktop width and renderer');

const stamp = '2026-12-03T17:00:00Z';
const balance = {
  success: true, schemaVersion: 1, generatedAt: stamp, filters: { range: 'day', tab: 'overview' },
  suppression: { minimumCohort: 5, suppressedPanels: 0 },
  overview: { kpis: [
    { id: 'online-now', label: 'Online now', value: 42, unit: 'players', definition: 'Active human seats.' },
    { id: 'error-rate', label: 'Error rate', value: 0.004, unit: 'percent', denominator: 2000, definition: 'Failed requests.' },
    { id: 'p95-action-latency', label: 'P95 action latency', value: 1.8, unit: 'seconds', definition: 'Latency.' },
    { id: 'completion-rate', label: 'Completion rate', value: 0.874, unit: 'percent', numerator: 720, denominator: 824, definition: 'Completed divided by started.' },
    { id: 'started', label: 'Games started', value: 824, unit: 'matches', definition: 'Starts.' },
    { id: 'peak-24h', label: '24h peak', value: 183, unit: 'players', definition: 'Peak.' },
  ] },
  series: Array.from({ length: 12 }, (_, i) => ({ label: `${String(i * 2).padStart(2, '0')}:00`, value: 10 + ((i * 13) % 40) })),
  breakdowns: [{ starts: 12, completions: 9, stalls: 1, reconnectRate: { value: 0.08, numerator: 1, sampleSize: 12, denominator: 12 } }],
  dataQuality: { fresh: true },
};
const status = {
  success: true, generatedAt: stamp,
  health: { state: 'degraded', checks: [
    { id: 'backup', label: 'Backup window', state: 'warn', detail: 'The last synthetic backup is outside the expected window.' },
    { id: 'storage', label: 'Storage', state: 'bad', detail: 'The fixture storage check is failing.' },
    { id: 'latency', label: 'Healthy check omitted', state: 'ok', detail: 'No issue.' },
  ] },
  maintenance: { mode: 'normal', activeRounds: 12 },
};
const rooms = Array.from({ length: 38 }, (_, i) => ({
  id: 'r-' + (0xa00000 + i).toString(16), phase: i % 2 ? 'playing' : 'lobby',
  visibility: i % 3 ? 'public' : 'private', humans: 1 + (i % 4), bots: i % 2,
  round: i % 2 ? 3 + i : null, ageSeconds: 63 + i * 31, idleSeconds: i,
  stalled: i === 1, roomCode: 'PRIVATE_FIXTURE_CODE', roomName: 'PRIVATE_FIXTURE_NAME',
}));
const usage = range => ({
  success: true, range, generatedAt: stamp,
  totals: { botMatches: range === 'week' ? 28 : 12, decisions: range === 'week' ? 300 : 96, fallbacks: null, fallbackRate: 0.125, sampleSize: 96 },
  sinceStart: { fallbacks: 0 }, providers: [], provider: { state: 'healthy', capPerBot: null, activeLabel: null },
});
const audit = [
  { at: stamp, area: 'provider', action: 'test', target: 'Fixture desk', actor: 'admin-1a2b3c4d', outcome: 'failed' },
  { at: stamp, area: 'provider', action: 'update', target: 'Synthetic settings', actor: 'PRIVATE_FIXTURE_ACTOR', outcome: 'ok' },
  { at: stamp, area: 'release', action: 'mode', target: 'OTHER_AREA_MUST_NOT_RENDER', actor: 'admin-9a2b3c4d', outcome: 'ok' },
];

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];

async function run(checkout, label, viewport, renderer) {
  const server = await serverFixture({ checkout });
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    let roomsMode = 'populated', auditEmpty = false;
    const reads = { rooms: 0, bots: [], audit: 0 };
    const adminWrites = [];
    function replyWithAudit(json) {
      reads.audit++;
      return json({ success: true, entries: auditEmpty ? [] : audit,
        health: auditEmpty ? { state: 'ok' } : { state: 'corrupt', message: 'Fixture change log restarted after a checksum failure.' } });
    }

    function replyWithRooms(json) {
      reads.rooms++;
      if (roomsMode === 'unavailable') return json({ success: false, error: 'Fixture rooms are temporarily unavailable.' }, 503);
      if (roomsMode === 'denied') return json({ success: false, error: 'Fixture operator access was removed.' }, 403);
      const active = roomsMode === 'empty' ? [] : rooms;
      return json({ success: true, generatedAt: stamp, rooms: active,
        totals: { rooms: active.length, lobby: active.length / 2, playing: active.length / 2, humans: active.length ? 95 : 0, bots: active.length / 2 },
        sinceStart: { reconnects: null } });
    }

    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== server.url) return route.abort();
      if (request.method() !== 'GET') {
        if (url.pathname.startsWith('/admin/')) adminWrites.push([request.method(), url.pathname]);
        return route.abort();
      }
      const json = (body, statusCode = 200) => route.fulfill({ status: statusCode, contentType: 'application/json', body: JSON.stringify(body) });
      switch (url.pathname) {
        case '/admin/analytics/balance': return json(balance);
        case '/admin/ops/status': return json(status);
        case '/admin/ops/rooms': return replyWithRooms(json);
        case '/admin/ops/bots': {
          const range = url.searchParams.get('range');
          reads.bots.push(range);
          return json(usage(range));
        }
        case '/admin/ops/audit': return replyWithAudit(json);
        case '/admin/ai/providers': return json({ success: true, active: null, providers: [] });
        default: return route.continue();
      }
    });
    const page = await context.newPage();
    await page.clock.install({ time: new Date(stamp) });
    page.on('pageerror', err => errors.push({ label, viewport, renderer, error: err.message }));
    await page.goto(server.url + '/admin/analytics?tab=status&range=day&client=' + renderer, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('#admin-analytics-main')).toBeVisible();

    async function shot(key) {
      const file = `${viewport.width}x${viewport.height}-${renderer}-${label}-${key}.png`;
      await page.mouse.move(1, viewport.height - 1);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].filter(img => img.complete && img.naturalWidth).map(img => img.decode().catch(() => undefined)));
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      });
      await page.screenshot({ path: join(output, file), animations: 'disabled', caret: 'hide' });
      captures.push({ ...viewport, label, renderer, state: key, file });
    }

    const tab = key => page.locator(`[data-admin-section="${key}"]`);
    const section = key => page.locator(`[data-section="${key}"]`);
    const refresh = page.locator('[data-analytics-refresh]');
    const health = section('health');
    await expect(health.locator('[data-health-badge]')).toHaveText('DEGRADED');
    await expect(health).toContainText('Backup window');
    await expect(health).toContainText('Storage');
    await expect(health).not.toContainText('Healthy check omitted');
    await expect(health.locator('.admin-issues li')).toHaveCount(2);
    await shot('analytics-degraded-health');

    await tab('analytics').focus();
    await page.keyboard.press('ArrowRight');
    await expect(tab('rooms')).toBeFocused();
    await expect(tab('rooms')).toHaveAttribute('aria-selected', 'true');
    const roomPanel = section('rooms');
    const table = roomPanel.locator('[data-rooms-table] table');
    const rows = table.locator('tbody tr');
    const retry = roomPanel.locator('[data-section-retry]');
    const scroll = roomPanel.locator('[data-rooms-scroll]');
    await expect(roomPanel).toHaveAttribute('data-section-kind', 'ready');
    await expect(rows).toHaveCount(38);
    await expect(rows.first()).toHaveAttribute('data-room-id', 'r-a00000');
    await expect(rows.nth(1)).toContainText('STALLED');
    await expect(roomPanel).not.toContainText('PRIVATE_FIXTURE_');
    await expect(roomPanel).toContainText('reconnects since start: not recorded yet');
    const overflowing = await scroll.evaluate(region =>
      region.scrollHeight > region.clientHeight + 1 || region.scrollWidth > region.clientWidth + 1);
    // The full fixture fits at the larger viewport; the cue must follow actual geometry.
    await expect(scroll).toHaveAttribute('data-overflow', String(overflowing));
    await expect(scroll).toHaveAttribute('tabindex', '0');
    await shot('live-rooms-table-and-totals');

    const beforePoll = reads.rooms;
    await page.clock.fastForward(15_100);
    await expect.poll(() => reads.rooms).toBeGreaterThan(beforePoll);
    await expect(rows).toHaveCount(38);
    roomsMode = 'unavailable';
    await refresh.click();
    await expect(roomPanel).toHaveAttribute('data-section-kind', 'error');
    await expect(retry).toHaveText('RETRY');
    await expect(rows).toHaveCount(38);
    await expect(table).toBeVisible();
    await shot('rooms-refresh-error-keeps-last-good-data');

    roomsMode = 'denied';
    await retry.click();
    await expect(roomPanel).toHaveAttribute('data-section-kind', 'unauthorized');
    await expect(roomPanel).toHaveAttribute('data-has-data', 'false');
    await expect(retry).toHaveText('CHECK AGAIN');
    await expect(rows).toHaveCount(0);
    await expect(roomPanel.locator('[data-rooms-totals]')).toBeEmpty();
    await shot('room-access-required-clears-private-data');

    roomsMode = 'empty';
    await retry.click();
    await expect(roomPanel).toHaveAttribute('data-section-kind', 'ready');
    await expect(roomPanel.locator('[data-rooms-empty]')).toBeVisible();
    await expect(scroll).toBeHidden();
    await expect(roomPanel).toContainText('NO ROOMS ARE OPEN RIGHT NOW');
    await shot('rooms-recovered-empty');

    await tab('bots').click();
    const bots = section('usage'), log = section('log-bots');
    await expect(tab('bots')).toHaveAttribute('aria-selected', 'true');
    await expect(bots).toHaveAttribute('data-section-kind', 'ready');
    await expect(bots).toContainText('BOT MATCHES12');
    await expect(bots).toContainText('FALLBACKSnot recorded');
    await expect(bots).toContainText('FALLBACK RATE12.5%');
    await expect(log.locator('.admin-log-entry')).toHaveCount(2);
    await expect(log).toContainText('Fixture change log restarted after a checksum failure.');
    await expect(log).toContainText('admin-1a2b3c4d');
    await expect(log).not.toContainText('OTHER_AREA_MUST_NOT_RENDER');
    await expect(log).not.toContainText('PRIVATE_FIXTURE_ACTOR');
    await shot('bots-day-usage-and-provider-audit');

    const roomsCountWhenLeft = reads.rooms;
    await page.clock.fastForward(15_100);
    assert.equal(reads.rooms, roomsCountWhenLeft, 'Rooms stops polling after leaving the tab');
    await page.locator('[data-analytics-range="week"]').click();
    await expect(page.locator('[data-analytics-range="week"]')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => reads.bots.at(-1)).toBe('week');
    await expect(bots).toContainText('BOT MATCHES28');
    await expect(bots).toContainText('AI DECISIONS300');
    await shot('bots-week-usage');

    auditEmpty = true;
    await refresh.click();
    await expect(log).toHaveAttribute('data-section-kind', 'empty');
    await expect(log).toContainText('NO PROVIDER CHANGES RECORDED');
    await expect(log.locator('.admin-log-entry')).toHaveCount(0);
    await shot('provider-audit-empty');
    assert.deepEqual(adminWrites, [], 'No write to any admin endpoint is allowed or attempted');
    console.log(`PASS ${label} ${renderer} ${viewport.width}x${viewport.height}: health, Rooms polling, stale/error, authorization clearing, Bots window and filtered audit`);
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
    before: baseline, after: candidate, fixture: 'synthetic read-only admin report responses on loopback; all writes blocked',
    browser: 'Chromium', browserVersion: browser.version(), day: stamp, captures, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
