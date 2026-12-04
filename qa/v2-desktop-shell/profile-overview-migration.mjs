#!/usr/bin/env node
// Compare Profile Overview and identity with the original user entry points.
// Only disposable guest data, a test account and a built-in computer are used.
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
  out: { type: 'string', default: 'qa-artifacts/desktop-profile-overview' },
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
const username = 'qa_olive_ledger';
const password = 'QA Profile Fixture Only 53';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];

async function run(checkout, label, viewport, renderer) {
  const server = await serverFixture({ checkout });
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === server.url ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(stamp));
    page.on('pageerror', err => errors.push({ label, viewport, renderer, error: err.message }));
    await page.goto(server.url + '/?client=' + renderer, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');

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
    const home = page.locator('#view-home'), profile = page.locator('#view-profile');
    const alias = page.locator('#home-alias'), aliasForm = page.locator('#home-alias-form');
    const homeProfile = page.locator('#home-profile-tab'), profileBack = page.locator('#profile-back-btn');
    const Overview = page.locator('#profile-tab-overview'), openAccount = page.locator('#profile-tab-account');
    const accountPanel = page.locator('#profile-panel-account'), accountBadge = page.locator('#account-panel-badge');
    const panel = page.locator('#profile-panel-overview'), mode = page.locator('#profile-overview-mode');
    const hero = page.locator('#profile-hero-name'), heroStatus = page.locator('#profile-hero-state');
    const accountAction = page.locator('#profile-hero-account-btn'), modal = page.locator('#account-modal');
    const identity = page.locator('#home-you-name');

    await expect(alias).toHaveValue('');
    await page.locator('#play-vs-computer-btn').click();
    await expect(home).toBeVisible();
    await expect(alias).toBeFocused();
    await expect(alias).toHaveAttribute('aria-describedby', 'home-alias-error');
    await expect(page.locator('#home-alias-error')).toHaveText('CREATE AN ALIAS BEFORE JOINING A TABLE.');
    await shot('guest-alias-required');
    await alias.fill('River');
    await expect(identity).toHaveText('RIVER');
    await expect(alias).not.toHaveAttribute('aria-describedby', 'home-alias-error');

    await homeProfile.click();
    await expect(profile).toBeVisible();
    await page.locator('#profile-name').fill('blue ledger');
    await page.locator('#profile-swatches [data-color="#286ea1"]').click();
    await page.locator('#face-default-btn').click();
    await page.locator('#profile-library-save-btn').click();
    await expect(page.locator('#profile-save-status')).toContainText('Saved "BLUE LEDGER"');
    await Overview.click();
    await expect(panel).toBeVisible();
    await expect(hero).toHaveText('RIVER');
    await expect(page.locator('#profile-hero-handle')).toHaveText('GUEST MODE · BLUE LEDGER');
    await expect(heroStatus).toContainText('LOCAL PLAYER');
    await expect(mode).toHaveText('GUEST MODE');
    await expect(page.locator('#profile-overview-status')).toHaveText('READY');
    await expect(page.locator('#profile-overview-sync')).toHaveText('LOCAL ONLY');
    await expect(page.locator('#profile-overview-avatar rect[fill="#286ea1"]').first()).toBeVisible();
    await expect(accountAction).toHaveText('CREATE ACCOUNT');
    await shot('guest-local-design-overview');

    await accountAction.click();
    await expect(modal).toBeVisible();
    await page.locator('#account-username-input').fill(username);
    await page.locator('#account-display-input').fill('Olive Ledger');
    await page.locator('#account-password-input').fill(password);
    await expect(page.locator('#account-username-status')).toContainText('Username is available');
    await page.locator('#account-form button[type=submit]').click();
    await expect(modal).toBeHidden();
    const toast = page.locator('#toast-stack .parlor-toast', { hasText: 'Account created.' });
    await toast.getByRole('button', { name: 'Dismiss notification' }).click();
    const accountSnapshot = () => page.evaluate(async () => {
      const response = await fetch('/account/session', { credentials: 'include' });
      if (!response.ok) return null;
      const { account } = await response.json();
      return account && { username: account.username, displayName: account.displayName, pending: Boolean(account.accountDeactivated) };
    });
    await expect.poll(accountSnapshot).toMatchObject({ username, displayName: 'Olive Ledger', pending: false });
    await expect(Overview).toHaveAttribute('aria-selected', 'true');
    await expect(hero).toHaveText('OLIVE LEDGER');
    await expect(mode).toHaveText('@' + username);
    await expect(heroStatus).toContainText('ACCOUNT PLAYER');
    await expect(page.locator('#profile-overview-sync')).toHaveText('ACCOUNT SYNC');
    await expect(accountAction).toHaveText('EDIT ACCOUNT');
    await expect(aliasForm).toBeHidden();
    await shot('signed-in-profile-overview');

    await profile.locator('[data-top-surface="social"]').click();
    const social = page.locator('#social-page-content');
    await expect(page.locator('#view-social')).toBeVisible();
    await social.locator('[data-social-search-input]').fill('dice');
    await social.locator('[data-social-search-form] button[type=submit]').click();
    const bot = social.locator('[data-social-player="computer:dice-goblin"]');
    await expect(bot).toBeVisible();
    await bot.click();
    await expect(profile).toBeVisible();
    await expect(profile).toHaveAttribute('data-subject', 'computer');
    await expect(hero).toHaveText('DICE GOBLIN');
    await expect(heroStatus).toHaveText('COMPUTER PLAYER · RECORD KEPT APART FROM ACCOUNTS');
    await expect(page.locator('#profile-hero-handle')).toHaveText('COMPUTER · HOUSE');
    await expect(page.locator('#profile-overview-sync')).toBeHidden();
    await expect(accountAction).toBeHidden();
    await expect(openAccount).toBeHidden();
    await expect(panel.locator('.computer-profile-note')).toBeVisible();
    await expect(panel.locator('.computer-profile-note')).toHaveCount(1);
    await expect(page.locator('#profile-stat-joined')).toHaveText('COMPUTER');
    await shot('computer-overview-from-social-search');

    await profileBack.click();
    await expect(home).toBeVisible();
    await expect(identity).toHaveText('Olive Ledger');
    await homeProfile.click();
    await Overview.click();
    await expect(panel.locator('.computer-profile-note')).toHaveCount(0);
    await expect(mode).toHaveText('@' + username);
    await expect(accountAction).toBeVisible();

    await openAccount.click();
    await expect(accountPanel).toBeVisible();
    await expect(accountBadge).toHaveText('ACCOUNT ACTIVE');
    await expect(page.locator('[data-account-delete]')).toBeVisible();
    // Prepare real authenticated server state for this disposable account.
    // The pre-existing rights form drops the typed fields (bare IDs passed
    // to querySelector), which is outside the identity rendering migration.
    const lifecycle = (event, fields) => page.evaluate(async ({ event, fields }) => {
      const { emitServer } = await import('/clientSocketAdapter.js');
      return new Promise(resolve => emitServer(event, fields, resolve));
    }, { event, fields });
    const requested = await lifecycle('account-delete-request', {
      currentPassword: password, typedPhrase: 'DELETE ACCOUNT', requestId: 'overview-fixture',
    });
    assert.equal(requested.success, true, requested.error);
    await expect(accountBadge).toHaveText('DELETION PENDING');
    await expect.poll(accountSnapshot).toMatchObject({ username, pending: true });

    // Re-enter from a real cookie restore, not a local injected account object.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
    await expect(identity).toHaveText('Olive Ledger');
    await homeProfile.click();
    await expect(profile).toHaveAttribute('data-profile-tab', 'account');
    await expect(accountPanel).toBeVisible();
    await expect(accountBadge).toHaveText('DELETION PENDING');
    await expect(openAccount).toHaveAttribute('aria-selected', 'true');
    for (const id of ['overview', 'stats', 'designs', 'history', 'achievements']) {
      const tab = page.locator('#profile-tab-' + id);
      await expect(tab).toBeDisabled();
      await expect(tab).toHaveAttribute('aria-disabled', 'true');
    }
    await expect(page.locator('#account-edit-btn')).toBeDisabled();
    await expect(page.locator('#account-logout-btn')).toBeEnabled();
    await expect(page.locator('[data-account-export]')).toBeVisible();
    await expect(page.locator('[data-account-cancel-deletion]')).toBeVisible();
    await shot('restricted-account-after-reload');

    const restored = await lifecycle('account-delete-cancel', { currentPassword: password, requestId: requested.requestId });
    assert.equal(restored.success, true, restored.error);
    await expect(accountBadge).toHaveText('ACCOUNT ACTIVE');
    await expect.poll(accountSnapshot).toMatchObject({ username, pending: false });
    await expect(page.locator('#account-edit-btn')).toBeEnabled();
    await expect(Overview).toBeEnabled();
    await expect(Overview).not.toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('[data-account-cancel-deletion]')).toHaveCount(0);
    await expect(page.locator('[data-account-delete]')).toBeVisible();
    await shot('account-restored-after-cancellation');
    await Overview.click();
    await expect(panel).toBeVisible();
    await expect(mode).toHaveText('@' + username);
    console.log(`PASS ${label} ${renderer} ${viewport.width}x${viewport.height}: alias guard/identity, guest and signed-in Overview, actual computer search, persisted restriction and cancellation`);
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
    before: baseline, after: candidate, fixture: 'synthetic local appearance/alias, disposable test account, built-in computer persona',
    browser: 'Chromium', browserVersion: browser.version(), day: stamp, captures, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
