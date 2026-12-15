#!/usr/bin/env node
// Ordinary Bots & AI UI with all provider effects intercepted and kept in memory.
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
  out: { type: 'string', default: 'qa-artifacts/desktop-admin-provider' },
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

const time = '2026-12-03T23:10:00Z';
const healthy = { success: true, generatedAt: time, health: { state: 'healthy', checks: [] }, maintenance: { mode: 'normal', activeRounds: 0 } };
const analytics = { success: true, generatedAt: time, dataQuality: { fresh: true, empty: true } };
const usage = { success: true, generatedAt: time, totals: { botMatches: 12, decisions: 37, fallbacks: 0, fallbackRate: 0, sampleSize: 37 }, provider: { state: 'healthy' } };
const environment = {
  id: 'fixture-environment', source: 'environment', readOnly: true, keyConfigured: true,
  label: 'Environment fixture', model: 'env-model', baseUrl: 'https://environment.invalid/v1/?fixture=true',
  protocol: 'chat', timeoutMs: 3700, maxDecisionsPerGame: 200,
  lastTest: { ok: true, protocol: 'chat', latencyMs: 16, testedAt: time },
  apiKey: 'fixture-redaction-marker-not-a-credential',
};
const fixtureDraft = {
  id: 'fixture-draft', source: 'profile', readOnly: false, keyConfigured: true,
  label: 'Workshop relay', model: 'sandbox-model', baseUrl: 'https://relay.invalid/v1',
  protocol: 'auto', timeoutMs: 4200, maxDecisionsPerGame: 220, lastTest: null,
};
const staleText = 'The profile changed while the test ran; run the test again.';
const auditWarning = 'Done, but the audit log could not be saved. Check the audit log file.';

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];

async function run(checkout, label, viewport, renderer) {
  const local = await serverFixture({ checkout });
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  let releaseTest;
  const testGate = new Promise(done => { releaseTest = done; });
  try {
    let draft = { ...fixtureDraft }, added = null, active = environment, testAttempts = 0;
    const reads = { roster: 0, audit: 0 };
    const writes = [], unexpectedWrites = [], auditEntries = [];
    function serveRead(path, json, route) {
      if (path === '/admin/analytics/balance') return json(analytics);
      if (path === '/admin/ops/status') return json(healthy);
      if (path === '/admin/ops/bots') return json(usage);
      if (path === '/admin/ops/audit') { reads.audit++; return json({ success: true, entries: auditEntries }); }
      if (path === '/admin/ai/providers') {
        reads.roster++;
        // The extra fake field is a redaction sentinel, not a credential and never used.
        return json({ success: true, active, providers: [environment, draft, ...(added ? [added] : [])], provider: { state: 'healthy' } });
      }
      return route.continue();
    }

    async function handleProviderWrite({ method, path, body, json, route }) {
      if (method === 'PATCH' && path === '/admin/ai/providers/fixture-draft') {
        draft = { ...draft, ...body, lastTest: null };
        auditEntries.unshift({ at: time, area: 'provider', action: 'update', target: draft.label, actor: 'admin-aabb1100', outcome: 'ok' });
        return json({ success: true, profile: draft });
      }
      if (method === 'POST' && path === '/admin/ai/providers/fixture-draft/test') {
        if (++testAttempts === 1) return json({ success: false, code: 'PROFILE_CHANGED', error: staleText, test: { ok: false, reason: 'stale' } }, 409);
        await testGate;
        const test = { ok: true, protocol: 'responses', latencyMs: 32, testedAt: time };
        draft = { ...draft, detectedProtocol: 'responses', lastTest: test };
        return json({ success: true, audited: false, profile: draft, test });
      }
      if (method === 'POST' && path === '/admin/ai/providers/fixture-draft/activate') {
        active = draft;
        auditEntries.unshift({ at: time, area: 'provider', action: 'activate', target: draft.label, actor: 'admin-aabb1100', outcome: 'ok' });
        return json({ success: true, active, status: { provider: { state: 'healthy' } } });
      }
      if (method === 'POST' && path === '/admin/ai/providers') {
        added = { ...body, id: 'fixture-new', keyConfigured: false, source: 'profile', readOnly: false, lastTest: null };
        return json({ success: true, profile: added });
      }
      unexpectedWrites.push([method, path]);
      return route.abort();
    }

    await context.routeWebSocket('**/*', socket => socket.close());
    await context.route('**/*', async route => {
      const http = route.request(), url = new URL(http.url());
      if (url.origin !== local.url) return route.abort();
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      const path = url.pathname, method = http.method();
      // Block transport handshakes as well as WebSocket; leave the Socket.IO script available.
      if (path === '/socket.io/' && url.searchParams.has('transport')) return route.abort();
      if (method === 'GET') return serveRead(path, json, route);
      if (!path.startsWith('/admin/ai/providers')) {
        unexpectedWrites.push([method, path]);
        return route.abort();
      }
      const body = JSON.parse(http.postData() || '{}');
      writes.push({ method, path, body });
      return handleProviderWrite({ method, path, body, json, route });
    });

    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(time));
    page.on('pageerror', err => errors.push({ label, viewport, renderer, error: err.message }));
    await page.goto(local.url + '/admin/analytics?tab=status&range=day&client=' + renderer, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('#admin-analytics-status')).toHaveAttribute('data-analytics-state', 'empty');
    assert.equal(reads.roster, 0, 'Provider settings are not read before opening Bots & AI');
    await page.locator('[data-admin-section="bots"]').click();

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

    const roster = page.locator('[data-admin-provider-roster]');
    const rows = roster.locator('.admin-provider-row');
    const status = roster.locator('[data-admin-provider-test-status]');
    const selected = roster.locator('[data-admin-provider-active-label]');
    const field = key => roster.locator('[data-admin-provider-field="' + key + '"]');
    const row = id => roster.locator('.admin-provider-row[data-profile-id="' + id + '"]');
    const staged = row('fixture-draft');
    const action = key => staged.locator('[data-admin-provider-action="' + key + '"]');
    const save = roster.locator('[data-admin-provider-save]');
    const alert = page.locator('#confirm-modal');

    await expect(roster).toHaveAttribute('data-section-kind', 'ready');
    await expect(rows).toHaveCount(2);
    assert.equal(reads.roster, 1);
    await expect(selected).toHaveText(environment.label);
    await expect(roster.locator('[data-admin-provider-active-url]')).toHaveText('environment.invalid/v1');
    await expect(roster.locator('[data-admin-provider-active-key]')).toHaveText('CONFIGURED · WRITE-ONLY');
    await expect(roster.locator('[data-admin-provider-state]')).toHaveText('READY');
    await expect(row('fixture-environment')).toContainText('READ-ONLY');
    await expect(row('fixture-environment').locator('button')).toHaveCount(0);
    await expect(save).toBeDisabled();
    await expect(save).toHaveAttribute('aria-describedby', 'admin-provider-save-reason');
    await expect(field('apiKey')).toHaveValue('');
    await expect(field('apiKey')).toHaveAttribute('placeholder', 'Environment key is write-only');
    assert(!await page.content().then(html => html.includes(environment.apiKey)), 'Non-allowlisted fixture field is never rendered');
    await shot('provider-environment-readonly-active');

    await action('edit').click();
    await expect(field('label')).toBeFocused();
    await expect(save).toBeEnabled();
    await expect(field('apiKey')).toHaveValue('');
    await expect(field('apiKey')).toHaveAttribute('placeholder', 'Leave blank to keep the existing key');
    await field('label').fill('');
    await save.click();
    await expect(field('label')).toBeFocused();
    assert.equal(writes.length, 0, 'Invalid required fields cannot be submitted');

    const updatedLabel = 'Workshop relay QA';
    await field('label').fill(updatedLabel);
    await field('timeoutMs').fill('5100');
    await save.click();
    await expect(status).toHaveText('PROFILE SAVED · TEST CONNECTION BEFORE ACTIVATION');
    await expect(staged).toContainText(updatedLabel);
    await expect(field('apiKey')).toHaveValue('');
    assert.deepEqual(writes[0], {
      method: 'PATCH', path: '/admin/ai/providers/fixture-draft',
      body: { label: updatedLabel, model: fixtureDraft.model, baseUrl: fixtureDraft.baseUrl, protocol: 'auto', timeoutMs: '5100', maxDecisionsPerGame: '220' },
    });
    await expect(action('activate')).toBeDisabled();
    await expect(staged).toContainText('test this connection first');
    await shot('provider-edited-blank-key-untested');

    await action('test').click();
    await expect(status).toHaveText(staleText);
    await expect(status).toHaveClass(/warning/);
    await expect(action('activate')).toBeDisabled();
    await expect(staged).toContainText('NOT TESTED');
    await shot('provider-outdated-test-refuses-activation');

    await action('test').click();
    await expect.poll(() => testAttempts).toBe(2);
    await expect(action('test')).toBeDisabled();
    await expect(action('activate')).toBeDisabled();
    await expect(staged).toContainText('Activate unavailable while a test or save is running.');
    await shot('provider-test-running-disables-actions');

    releaseTest();
    await expect(status).toHaveText(auditWarning);
    await expect(status).toHaveClass(/warning/);
    await expect(staged).toContainText('RESPONSES');
    await expect(staged).toContainText('TESTED 32MS');
    await expect(action('activate')).toBeEnabled();
    await shot('provider-test-passed-audit-warning');

    await action('activate').click();
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('Activate ' + updatedLabel + '?');
    const cancel = page.locator('#confirm-cancel');
    await expect(cancel).toBeFocused();
    assert.equal(writes.length, 3, 'Opening confirmation cannot send activation');
    await shot('provider-activation-confirm-cancel-focused');
    await cancel.click();
    await expect(alert).toBeHidden();
    assert.equal(writes.length, 3, 'Cancel sends no activation request');
    await expect(selected).toHaveText(environment.label);

    await action('activate').click();
    await expect(cancel).toBeFocused();
    await page.locator('#confirm-accept').click();
    await expect(alert).toBeHidden();
    await expect(selected).toHaveText(updatedLabel);
    await expect(roster.locator('[data-admin-provider-active-format]')).toHaveText('RESPONSES');
    await expect(roster.locator('[data-admin-provider-active-note]')).toContainText('Last test passed in 32ms');
    await expect(status).toHaveText('PROVIDER ACTIVE · NEW AI DECISIONS USE THIS PROFILE');
    await expect(action('activate')).toBeDisabled();
    await expect(staged).toContainText('already the active provider');
    await expect(page.locator('[data-section="log-bots"]')).toContainText(updatedLabel);
    await shot('provider-activated-mocked-state');

    await roster.locator('[data-admin-provider-new]').click();
    await expect(field('label')).toBeFocused();
    await expect(field('label')).toHaveValue('');
    await expect(field('apiKey')).toHaveValue('');
    await field('label').fill('Unkeyed fixture draft');
    await field('baseUrl').fill('https://new-draft.invalid/v1');
    await field('model').fill('unconnected-fixture');
    await save.click();
    await expect(row('fixture-new')).toContainText('KEY MISSING');
    await expect(row('fixture-new').locator('[data-admin-provider-action="activate"]')).toBeDisabled();
    await expect(selected).toHaveText(updatedLabel);
    await expect(field('apiKey')).toHaveValue('');
    await shot('provider-new-profile-without-credential');

    assert.deepEqual(writes.map(({ method, path }) => [method, path]), [
      ['PATCH', '/admin/ai/providers/fixture-draft'],
      ['POST', '/admin/ai/providers/fixture-draft/test'],
      ['POST', '/admin/ai/providers/fixture-draft/test'],
      ['POST', '/admin/ai/providers/fixture-draft/activate'],
      ['POST', '/admin/ai/providers'],
    ]);
    assert(writes.every(write => !Object.hasOwn(write.body, 'apiKey')), 'No credential was present in any browser write');
    assert.deepEqual(unexpectedWrites, [], 'Every mutation was trapped by its in-memory fixture');
    assert(reads.audit > 1, 'Provider changes request a fresh audit display');
    console.log('PASS ' + label + ' ' + renderer + ' ' + viewport.width + 'x' + viewport.height + ': readonly provider, form validation, guarded test + confirm, mocked activation and draft');
  } finally {
    releaseTest();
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
    before: baseline, after: candidate, fixture: 'synthetic local operator UI; all provider mutations intercepted in memory; no credentials or provider calls',
    browser: 'Chromium', browserVersion: browser.version(), day: time, captures, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
