#!/usr/bin/env node
// Compare the signed-in desktop Social workflow with disposable local peers.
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
  out: { type: 'string', default: 'qa-artifacts/desktop-social-actions' },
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
const fixtures = [
  { username: 'qa_amber_peer', displayName: 'AMBER LEDGER' },
  { username: 'qa_cedar_peer', displayName: 'CEDAR BANKER' },
];
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];

async function run(checkout, label, viewport, renderer) {
  const server = await serverFixture({ checkout });
  const contexts = [];
  try {
    async function dismiss(page, text) {
      const toast = page.locator('#toast-stack .parlor-toast', { hasText: text }).first();
      await expect(toast).toBeVisible();
      await clearToasts(page);
    }
    async function clearToasts(page) {
      // Use the existing dismissal controls just to settle the capture.
      // Toast layering and auto-expiry are not part of this interaction test.
      await page.locator('#toast-stack .parlor-toast-close').evaluateAll(buttons => buttons.forEach(button => button.click()));
    }
    const root = page => page.locator('#social-page-content');
    const feed = page => root(page).locator('.social-feed');
    const tab = (page, key) => root(page).locator(`[data-social-tab="${key}"]`);
    const friend = (page, name) => feed(page).locator('.social-player-row').filter({ hasText: name });

    async function create(fixture) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
      contexts.push(context);
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        return url.origin === server.url ? route.continue() : route.abort();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(12_000);
      await page.clock.setFixedTime(new Date(stamp));
      page.on('pageerror', err => errors.push({ label, viewport, renderer, actor: fixture.username, error: err.message }));
      await page.goto(server.url + '/?client=' + renderer, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
      await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
      await page.locator('#home-social-tab').click();
      await expect(page.locator('#view-social')).toBeVisible();
      await root(page).locator('[data-social-action=account]').click();
      const username = page.locator('#account-username-input'), display = page.locator('#account-display-input');
      await expect(username).toBeFocused();
      await username.fill(fixture.username);
      await display.fill(fixture.displayName);
      await expect(username).toHaveValue(fixture.username);
      await expect(display).toHaveValue(fixture.displayName);
      await page.locator('#account-password-input').fill('Poorup Loopback Fixture 22');
      await expect(page.locator('#account-username-status')).toContainText('Username is available');
      await page.locator('#account-form button[type=submit]').click();
      await expect(page.locator('#account-modal')).toBeHidden();
      await dismiss(page, 'Account created.');
      await expect.poll(() => page.evaluate(async () => {
        const response = await fetch('/account/session', { credentials: 'include' });
        return response.ok ? (await response.json()).account?.username : null;
      })).toBe(fixture.username);
      // The form's account update can leave the already-open guest surface
      // in place until the normal navigation performs a signed-in refresh.
      await page.locator('#view-social [data-top-back="home"]').click();
      await expect(page.locator('#view-home')).toBeVisible();
      await page.locator('#home-social-tab').click();
      await expect(root(page)).toContainText('ACCOUNT SYNC');
      await expect(feed(page)).toContainText('NO FRIENDS YET');
      return page;
    }
    async function shot(page, key) {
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
    const modal = page => page.locator('#player-modal');
    function friendAction(page) {
      return modal(page).locator('[data-player-action="friend"]');
    }
    async function lookup(page, fixture) {
      const social = root(page);
      await social.locator('[data-social-search-input]').fill(fixture.username);
      await social.locator('[data-social-search-form] button[type=submit]').click();
      const result = social.locator('[data-social-search-results] .social-player-row').filter({ hasText: fixture.displayName });
      await expect(result).toHaveCount(1);
      return result;
    }
    async function toCard(page, row, fixture) {
      await row.getByRole('button', { name: 'VIEW' }).click();
      await expect(modal(page)).toBeVisible();
      await expect(modal(page)).toContainText(fixture.displayName);
    }
    async function closeCard(page) {
      await modal(page).locator('#player-modal-close').click();
      await expect(modal(page)).toBeHidden();
    }
    async function send(page, fixture) {
      await toCard(page, await lookup(page, fixture), fixture);
      await expect(friendAction(page)).toHaveText('SEND FRIEND REQUEST');
      await friendAction(page).click();
      await expect(friendAction(page)).toHaveText('REQUEST SENT');
      await closeCard(page);
      await dismiss(page, 'Friend request sent.');
    }
    async function noRequests(page) {
      await expect(feed(page)).toContainText('NO PENDING REQUESTS.');
      await expect(feed(page).locator('[data-friendship-id]')).toHaveCount(0);
    }

    const [amberFixture, cedarFixture] = fixtures;
    const amber = await create(amberFixture), cedar = await create(cedarFixture);
    await shot(amber, 'signed-in-friends-empty');
    const search = await lookup(amber, cedarFixture);
    await shot(amber, 'account-search-result');
    await toCard(amber, search, cedarFixture);
    await expect(friendAction(amber)).toHaveText('SEND FRIEND REQUEST');
    await friendAction(amber).click();
    await expect(friendAction(amber)).toHaveText('REQUEST SENT');
    await closeCard(amber);
    await dismiss(amber, 'Friend request sent.');
    await tab(amber, 'requests').click();
    await tab(cedar, 'requests').click();
    await expect(feed(amber)).toContainText('REQUEST SENT');
    await expect(feed(amber)).toContainText(cedarFixture.displayName);
    const cancel = feed(amber).locator('[data-social-request-cancel]');
    const accept = feed(cedar).locator('[data-social-request="accept"]');
    await expect(cancel).toBeEnabled();
    await expect(accept).toBeEnabled();
    await expect(feed(cedar)).toContainText(amberFixture.displayName);
    await clearToasts(cedar);
    await shot(amber, 'friend-request-outgoing');
    await shot(cedar, 'friend-request-incoming');
    await expect(accept).toBeEnabled();
    await accept.focus();
    await cedar.keyboard.press('Enter');
    await noRequests(cedar);
    await noRequests(amber);
    await dismiss(cedar, 'Friend request accepted.');
    await clearToasts(amber);
    await tab(amber, 'friends').click();
    await tab(cedar, 'friends').click();
    await expect(friend(amber, cedarFixture.displayName)).toBeVisible();
    await expect(friend(cedar, amberFixture.displayName)).toBeVisible();
    await shot(amber, 'synced-friends-after-accept');

    await tab(amber, 'notifications').click();
    const unread = feed(amber).locator('.social-notification-row.is-unread', { hasText: 'accepted your friend request' });
    await expect(unread).toBeVisible();
    await unread.locator('[data-notification-read]').click();
    await expect(unread).toHaveCount(0);
    await expect(feed(amber).locator('.social-notification-row', { hasText: 'accepted your friend request' })).toBeVisible();
    await tab(amber, 'friends').click();
    await toCard(amber, friend(amber, cedarFixture.displayName), cedarFixture);
    await expect(friendAction(amber)).toHaveText('REMOVE FRIEND');
    await shot(amber, 'friend-card-after-accept');
    await friendAction(amber).click();
    await expect(friendAction(amber)).toHaveText('SEND FRIEND REQUEST');
    await closeCard(amber);
    await dismiss(amber, 'Friend removed.');
    await expect(friend(amber, cedarFixture.displayName)).toHaveCount(0);
    await expect(friend(cedar, amberFixture.displayName)).toHaveCount(0);

    await send(amber, cedarFixture);
    await tab(amber, 'requests').click();
    await tab(cedar, 'requests').click();
    await expect(cancel).toBeEnabled();
    await expect(accept).toBeEnabled();
    await cancel.focus();
    await amber.keyboard.press('Enter');
    await noRequests(amber);
    await dismiss(amber, 'Friend request canceled.');
    await shot(amber, 'outgoing-request-canceled');
    // Withdrawal updates the caller immediately; the recipient's unchanged
    // baseline path refreshes this list when they next open Social.
    await cedar.locator('#view-social [data-top-back="home"]').click();
    await expect(cedar.locator('#view-home')).toBeVisible();
    await cedar.locator('#home-social-tab').click();
    await tab(cedar, 'requests').click();
    await noRequests(cedar);

    // A withdrawn request creates a directional cooldown. The independent
    // reverse request follows the ordinary server rules without bypasses.
    await send(cedar, amberFixture);
    await tab(amber, 'requests').click();
    await tab(cedar, 'requests').click();
    const decline = feed(amber).locator('[data-social-request="decline"]');
    await expect(decline).toBeEnabled();
    await decline.click();
    await noRequests(amber);
    await noRequests(cedar);
    await dismiss(amber, 'Friend request declined.');

    await tab(amber, 'recent').click();
    await expect(feed(amber)).toContainText('NO RECENT PLAYERS YET');
    await feed(amber).locator('[data-social-clear-recent]').click();
    await dismiss(amber, 'Recent player history cleared.');
    await expect(feed(amber)).toContainText('NO RECENT PLAYERS YET');
    console.log(`PASS ${label} ${renderer} ${viewport.width}x${viewport.height}: real sign-in/search, peer send/cancel/accept/remove/decline, inbox read, recent clear`);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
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
    before: baseline, after: candidate, fixture: 'two disposable signed-in peers on isolated loopback servers', browser: 'Chromium',
    browserVersion: browser.version(), day: stamp, captures, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
