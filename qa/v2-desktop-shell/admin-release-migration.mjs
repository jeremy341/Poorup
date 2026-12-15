#!/usr/bin/env node
// Compare the real Release form against an in-memory operator console fixture.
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
  out: { type: 'string', default: 'qa-artifacts/desktop-admin-release' },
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

const stamp = '2026-12-04T00:00:00Z';
const epoch = Date.parse(stamp);
const intendedDeadline = '2026-12-04T00:30:05.000Z';
const healthy = { state: 'healthy', checks: [] };
const warning = 'Done, but the audit log could not be saved. Check the audit log file.';

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];

async function run(checkout, label, viewport, renderer) {
  const local = await serverFixture({ checkout });
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  let releaseDrain;
  const drainGate = new Promise(done => { releaseDrain = done; });
  try {
    let now = epoch, denyResume = true;
    let maintenance = { mode: 'normal', activeRounds: 3, operatorPassword: true, lockout: false };
    const reads = { status: 0, audit: 0 };
    const writes = [], unexpectedWrites = [];
    const entries = [{ at: stamp, area: 'provider', action: 'test', target: 'OTHER_AREA_MUST_NOT_RENDER', actor: 'admin-1133aabb', outcome: 'ok' }];
    const append = (action, target, outcome = 'ok') => entries.unshift({ at: new Date(now).toISOString(), area: 'release', action, target, actor: 'admin-aabb1100', outcome });
    function serveRead(path, json, route) {
      if (path === '/admin/ops/audit') { reads.audit++; return json({ success: true, entries }); }
      if (path === '/admin/ops/status') {
        reads.status++;
        // Simulate the server reaching the deadline, rather than a browser changing mode.
        if (maintenance.mode === 'draining' && now >= Date.parse(maintenance.drainDeadline)) {
          maintenance = { ...maintenance, mode: 'maintenance' };
          append('mode', 'deadline-reached');
        }
        return json({ success: true, generatedAt: new Date(now).toISOString(), health: healthy, maintenance });
      }
      return route.continue();
    }

    async function writeMaintenance(body, json) {
      if (body.mode === 'normal' && denyResume) {
        denyResume = false;
        append('mode', 'normal', 'failed');
        return json({ success: false, error: 'Fixture operator access for resume was removed.' }, 403);
      }
      if (body.mode === 'draining') await drainGate;
      maintenance = {
        mode: body.mode, activeRounds: 3, operatorPassword: true, lockout: false,
        message: body.message, releaseId: body.releaseId, drainDeadline: body.deadline,
      };
      append('mode', body.mode);
      return json({ success: true, maintenance });
    }

    await context.routeWebSocket('**/*', socket => socket.close());
    await context.route('**/*', async route => {
      const http = route.request(), url = new URL(http.url());
      if (url.origin !== local.url) return route.abort();
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      const path = url.pathname, method = http.method();
      if (path === '/socket.io/' && url.searchParams.has('transport')) return route.abort();
      if (method === 'GET') return serveRead(path, json, route);
      if (method !== 'POST' || !['/admin/ops/maintenance', '/admin/ops/lockout'].includes(path)) {
        unexpectedWrites.push([method, path]);
        return route.abort();
      }
      const body = JSON.parse(http.postData() || '{}');
      writes.push({ path, body });
      if (path === '/admin/ops/maintenance') return writeMaintenance(body, json);
      if (body.enabled) {
        maintenance = {
          mode: 'maintenance', activeRounds: 3, operatorPassword: false, lockout: true,
          message: body.message, releaseId: body.releaseId,
        };
        return json({ success: true, audited: false, maintenance });
      }
      maintenance = { mode: 'normal', activeRounds: 3, operatorPassword: false, lockout: false };
      append('lockout', 'reopen');
      return json({ success: true, maintenance });
    });

    const page = await context.newPage();
    const clock = async ms => {
      now = ms;
      await page.clock.setFixedTime(new Date(ms));
    };
    await clock(epoch);
    page.on('pageerror', err => errors.push({ label, viewport, renderer, error: err.message }));
    await page.goto(local.url + '/admin/analytics?tab=release&range=day&client=' + renderer, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('[data-admin-section="release"]')).toHaveAttribute('aria-selected', 'true');

    async function shot(key) {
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

    const control = page.locator('[data-section="control"]');
    const summary = control.locator('[data-release-summary]');
    const badge = summary.locator('[data-release-badge]');
    const countdown = summary.locator('[data-release-countdown]');
    const id = control.locator('[data-release-id]');
    const minutes = control.locator('[data-release-minutes]');
    const until = control.locator('[data-release-at]');
    const message = control.locator('[data-release-message]');
    const action = mode => control.locator('[data-release-action="' + mode + '"]');
    const lockout = control.locator('[data-lockout-action]');
    const panelBadge = control.locator('[data-lockout-badge]');
    const status = control.locator('[data-release-status]');
    const log = page.locator('[data-section="log-release"]');
    const confirm = page.locator('#confirm-modal');
    const cancel = page.locator('#confirm-cancel');
    const accept = page.locator('#confirm-accept');

    await expect(badge).toHaveText('OPEN');
    await expect(summary).toContainText('3 active rounds');
    await expect(action('normal')).toBeDisabled();
    await expect(lockout).toHaveAttribute('aria-pressed', 'false');
    await expect(control.locator('[data-lockout-note]')).toContainText('Operator password is set');
    await expect(log).not.toContainText('OTHER_AREA_MUST_NOT_RENDER');

    await id.fill('bad release');
    await minutes.fill('30');
    await action('draining').click();
    await expect(id).toHaveAttribute('aria-invalid', 'true');
    await expect(id).toBeFocused();
    await expect(status).toHaveAttribute('role', 'alert');
    await expect(status).toContainText('The release ID may use');
    await expect(confirm).toBeHidden();
    assert.equal(writes.length, 0);
    await shot('release-invalid-id-focus');

    await id.fill('rel-fixture-7');
    await until.fill('2026-12-04T01:00');
    await message.fill('Fixture table pause');
    await action('draining').click();
    await expect(id).not.toHaveAttribute('aria-invalid', 'true');
    await expect(minutes).toHaveAttribute('aria-invalid', 'true');
    await expect(minutes).toBeFocused();
    await expect(status).toContainText('not both');
    await expect(confirm).toBeHidden();
    assert.equal(writes.length, 0);
    await shot('release-conflicting-deadline-fields');

    await until.fill('');
    await action('draining').click();
    await expect(confirm).toContainText('Start draining?');
    await expect(confirm).toContainText('Release rel-fixture-7.');
    await expect(confirm).toContainText('2026-12-04 00:30 UTC');
    await expect(cancel).toBeFocused();
    assert.equal(writes.length, 0);
    await shot('release-drain-confirmation-cancel-focused');
    await cancel.click();
    await expect(confirm).toBeHidden();
    assert.equal(writes.length, 0, 'Cancel cannot send a mode change');

    const beforeDrain = { ...reads };
    await action('draining').click();
    await expect(cancel).toBeFocused();
    await clock(epoch + 5_000);
    await accept.click();
    await expect(status).toHaveText('APPLYING…');
    await expect(badge).toHaveText('OPEN');
    await expect(action('maintenance')).toBeDisabled();
    await expect(lockout).toBeDisabled();
    await expect.poll(() => writes.length).toBe(1);
    assert.deepEqual(writes[0], {
      path: '/admin/ops/maintenance',
      body: { mode: 'draining', message: 'Fixture table pause', releaseId: 'rel-fixture-7', deadline: intendedDeadline },
    });
    releaseDrain();
    await expect(badge).toHaveText('DRAINING');
    await expect(status).toHaveText('DRAIN APPLIED · CONFIRMED BY SERVER');
    await expect(countdown).toHaveText('30m 00s');
    assert(reads.status > beforeDrain.status && reads.audit > beforeDrain.audit);
    await clock(epoch + 125_000);
    await expect(countdown).toHaveText('28m 00s');
    await expect(action('draining')).toBeDisabled();
    await shot('release-drain-verified-countdown');

    const beforeDeadline = reads.status;
    await clock(Date.parse(intendedDeadline));
    await expect(badge).toHaveText('MAINTENANCE');
    await expect(countdown).toHaveCount(0);
    await expect(summary).toContainText('drain deadline');
    assert.equal(reads.status, beforeDeadline + 1);
    assert.equal(writes.length, 1, 'A deadline causes a read, not a browser mode change');
    await shot('release-deadline-readback-maintenance');

    await action('normal').click();
    await expect(confirm).toContainText('Resume normal service?');
    await accept.click();
    await expect(status).toHaveText('NOT APPLIED · ADMIN ACCESS REQUIRED');
    await expect(status).toHaveAttribute('role', 'alert');
    await expect(badge).toHaveText('MAINTENANCE');
    await expect(action('normal')).toBeEnabled();
    await shot('release-resume-rejected');

    await action('normal').click();
    await expect(cancel).toBeFocused();
    await accept.click();
    await expect(badge).toHaveText('OPEN');
    await expect(status).toHaveText('RESUME APPLIED · CONFIRMED BY SERVER');

    await id.fill('rel-lockout-qa');
    await message.fill('Fixture public notice');
    await lockout.click();
    await expect(confirm).toContainText('Show the maintenance panel?');
    await expect(confirm).toContainText('Release rel-lockout-qa.');
    await expect(confirm).toContainText('Visitors read: Fixture public notice');
    await expect(cancel).toBeFocused();
    assert.equal(writes.length, 3, 'Opening confirmation cannot send lockout');
    await shot('release-public-panel-activation-confirm');
    await accept.click();
    await expect(panelBadge).toHaveAttribute('data-lockout-state', 'on');
    await expect(lockout).toHaveAttribute('aria-pressed', 'true');
    await expect(status).toHaveText(warning);
    await expect(status).toHaveAttribute('role', 'alert');
    await expect(summary).toContainText('Fixture public notice');
    await expect(control.locator('[data-lockout-note]')).toContainText('only admin accounts can pass the lockout');
    await shot('release-public-panel-on-audit-warning');

    await lockout.click();
    await expect(confirm).toContainText('Turn the maintenance panel off?');
    await expect(accept).toHaveText('TURN OFF AND REOPEN');
    await expect(cancel).toBeFocused();
    await accept.click();
    await expect(panelBadge).toHaveAttribute('data-lockout-state', 'off');
    await expect(lockout).toHaveAttribute('aria-pressed', 'false');
    await expect(badge).toHaveText('OPEN');
    await expect(status).toHaveText('PANEL OFF · SITE OPEN · CONFIRMED BY SERVER');
    await expect(log).toContainText('reopen');
    await shot('release-panel-off-reopens-confirmed');

    // Direct Maintenance is separate from auto-expiry and must ignore both drain inputs.
    await until.fill('2026-12-04T02:00');
    await action('maintenance').click();
    await expect(confirm).toContainText('Enter maintenance?');
    await expect(confirm).not.toContainText('starts by itself');
    await accept.click();
    await expect(badge).toHaveText('MAINTENANCE');
    await expect(status).toHaveText('MAINTENANCE APPLIED · CONFIRMED BY SERVER');

    assert.deepEqual(writes.slice(1), [
      { path: '/admin/ops/maintenance', body: { mode: 'normal' } },
      { path: '/admin/ops/maintenance', body: { mode: 'normal' } },
      { path: '/admin/ops/lockout', body: { enabled: true, message: 'Fixture public notice', releaseId: 'rel-lockout-qa' } },
      { path: '/admin/ops/lockout', body: { enabled: false, reopen: true } },
      { path: '/admin/ops/maintenance', body: { mode: 'maintenance', message: 'Fixture public notice', releaseId: 'rel-lockout-qa' } },
    ]);
    assert.deepEqual(unexpectedWrites, [], 'Every mutation was trapped by its in-memory fixture');
    console.log('PASS ' + label + ' ' + renderer + ' ' + viewport.width + 'x' + viewport.height + ': invalid fields, drain, read-only countdown, refused resume and intercepted panel switches');
  } finally {
    releaseDrain();
    await context.close();
    await local.close();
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
    before: baseline, after: candidate, fixture: 'synthetic local operator UI; all Release and panel-switch mutations intercepted in memory',
    browser: 'Chromium', browserVersion: browser.version(), day: stamp, captures, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
