#!/usr/bin/env node
// Compare new Social states from the real room-menu entry in both renderers.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { expect as playwrightExpect } from '@playwright/test';
import { repo } from '../client-parity/fixture.mjs';
import { friend, owner, password, socialViewFixture } from './social-view-fixture.mjs';

const expect = playwrightExpect.configure({ timeout: 12_000 });
const { values } = parseArgs({ options: {
  before: { type: 'string' }, after: { type: 'string', default: repo },
  out: { type: 'string', default: 'qa-artifacts/desktop-social-view' },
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

const time = '2026-12-03T19:00:00Z';
const code = 'SOCIAL';
const forbidden = new Set(['send-friend-request', 'respond-friend-request', 'cancel-friend-request',
  'send-room-invite', 'respond-room-invite', 'remove-friend', 'block-player', 'report-player',
  'clear-recent-players', 'room-votekick-start', 'room-votekick-cast']);
const tracked = new Set([...forbidden, 'get-social-data', 'mark-notification-read']);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];

async function run(checkout, label, viewport, renderer) {
  const local = await socialViewFixture(checkout);
  const contexts = [];
  const observed = [];
  const modal = page => page.locator('#social-modal');
  const panel = page => modal(page).locator('#social-card');
  const feed = root => root.locator('.social-feed');
  const tab = (root, key) => root.locator(`[data-social-tab="${key}"]`);
  const count = (root, key) => tab(root, key).locator('.social-tab-count');
  const stat = (root, key) => root.locator('.social-hero-stats > div').filter({ hasText: key }).locator('strong');
  const notice = (root, title) => feed(root).locator('.social-notification-row').filter({ hasText: title });
  try {
    async function pageFor(person, role) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
      contexts.push(context);
      await context.route('**/*', route => new URL(route.request().url()).origin === local.url ? route.continue() : route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(15_000);
      await page.clock.setFixedTime(new Date(time));
      page.on('pageerror', err => errors.push({ label, viewport, renderer, role, error: err.message }));
      page.on('websocket', socket => socket.on('framesent', ({ payload }) => {
        if (typeof payload !== 'string') return;
        const packet = /^42\d*(\[.*\])$/.exec(payload);
        if (!packet) return;
        const [event] = JSON.parse(packet[1]);
        if (tracked.has(event)) observed.push([role, event]);
      }));
      await page.goto(local.url + '/?client=' + renderer, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
      await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
      if (!person) return page;
      await page.locator('#home-profile-tab').click();
      await page.locator('#profile-tab-account').click();
      await page.locator('#account-login-btn').click();
      const form = page.locator('#account-form');
      await form.locator('#account-username-input').fill(person.username);
      await form.locator('#account-password-input').fill(password);
      await form.locator('button[type=submit]').click();
      await expect(page.locator('#account-modal')).toBeHidden();
      await expect.poll(() => page.evaluate(async () => {
        const response = await fetch('/account/session', { credentials: 'include' });
        return response.ok ? (await response.json()).account?.username : null;
      })).toBe(person.username);
      await page.locator('#profile-back-btn').click();
      await expect(page.locator('#view-home')).toBeVisible();
      return page;
    }

    async function seated(page, avatar) {
      await expect(page.locator('#setup-start-btn')).toBeVisible();
      await page.locator(`#setup-grid [data-app="${avatar}"]`).click();
      await page.locator('#setup-start-btn').click();
      await expect(page.locator('#setup-wrap')).toBeHidden();
      await expect(page.locator('#view-game')).toBeVisible();
      await expect(page.locator('#topnav-room')).toHaveText(code);
    }

    async function joinRoom(page, avatar, guest = '') {
      await page.locator('#open-join-btn').click();
      await page.locator('#room-join').fill(code);
      if (guest) await page.locator('#join-nickname').fill(guest);
      await page.locator('#join-room-submit').click();
      await seated(page, avatar);
    }

    async function openSocial(page) {
      await page.locator('#panels-btn').click();
      await expect(page.locator('#panel-menu')).toBeVisible();
      await page.locator('#game-social-btn').click();
      await expect(modal(page)).toBeVisible();
      await expect(panel(page).locator('#social-close')).toHaveAccessibleName(/Back to table.*seat and the game keep running/);
    }

    async function returnToTable(page) {
      await panel(page).locator('#social-close').click();
      await expect(modal(page)).toBeHidden();
      await expect(page.locator('#view-game')).toBeVisible();
      await expect(page.locator('#topnav-room')).toHaveText(code);
      await expect(page.locator('#topnav-turn-label')).toHaveText('LOBBY');
    }

    async function shot(page, key) {
      const file = [viewport.width + 'x' + viewport.height, renderer, label, key].join('-') + '.png';
      await page.bringToFront();
      await page.locator('#toast-stack .parlor-toast-close').evaluateAll(buttons => buttons.forEach(button => button.click()));
      await page.mouse.move(1, viewport.height - 1);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].filter(img => img.complete && img.naturalWidth).map(img => img.decode().catch(() => undefined)));
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      });
      await page.screenshot({ path: join(output, file), animations: 'disabled', caret: 'hide' });
      captures.push({ ...viewport, label, renderer, state: key, file });
    }

    const host = await pageFor(owner, 'host'), peer = await pageFor(friend, 'friend');
    const guest = await pageFor(null, 'guest');
    await host.locator('#open-create-btn').click();
    await host.locator('#room-create-name').fill('SOCIAL QA PARLOR');
    await host.locator('#room-create-visibility-selector [data-vis="private"]').click();
    await host.locator('#room-create-code').fill(code);
    await host.locator('#room-create-btn').click();
    await seated(host, 0);
    await joinRoom(peer, 1);
    await joinRoom(guest, 2, 'GUEST WATCH');
    await expect(host.locator('#player-list [data-player-id]')).toHaveCount(3);

    await openSocial(guest);
    const guestPanel = panel(guest), gate = guestPanel.locator('[data-social-guest-gate]');
    const guestContent = guestPanel.locator('[data-social-guest-content]');
    await expect(gate).toHaveAttribute('role', 'status');
    await expect(gate).toHaveAccessibleName('YOU DO NOT HAVE AN ACCOUNT');
    await expect(gate.getByRole('button', { name: 'CREATE ACCOUNT' })).toBeEnabled();
    await expect(guestContent).toHaveAttribute('aria-hidden', 'true');
    assert(await guestContent.evaluate(element => element.inert));
    await expect(guestPanel).not.toContainText('LANTERN <CLUB>');
    await shot(guest, 'room-social-guest-inert-gate');
    await returnToTable(guest);

    await openSocial(host);
    const hostPanel = panel(host);
    await expect(stat(hostPanel, 'FRIENDS')).toHaveText('2');
    await expect(stat(hostPanel, 'PENDING')).toHaveText('2');
    await expect(stat(hostPanel, 'INBOX')).toHaveText('3');
    await expect(count(hostPanel, 'requests')).toHaveText('3');
    await expect(count(hostPanel, 'invites')).toHaveText('2');
    await expect(count(hostPanel, 'recent')).toHaveText('2');
    await expect(feed(hostPanel)).toHaveAccessibleName('FRIENDS');
    await expect(feed(hostPanel).locator('.social-player-row')).toHaveCount(2);
    await expect(hostPanel.locator('.social-context-roster')).toContainText('MINT PEER');
    await expect(hostPanel.locator('.social-context-roster')).toContainText('GUEST WATCH');
    await expect(hostPanel.locator('.social-context-stats')).toContainText(code);
    const mintRow = feed(hostPanel).locator('.social-player-row').filter({ hasText: 'MINT PEER' });
    await expect(mintRow).toContainText('@qasv_mint · 1 MUTUAL');
    const mintButton = mintRow.getByRole('button', { name: 'VIEW' });
    await mintButton.focus();

    // A second isolated browser session for the fictional owner changes inbox
    // read status. The actual live snapshot must preserve the main tab's focus.
    const observer = await pageFor(owner, 'observer');
    await observer.locator('#home-social-tab').click();
    await expect(observer.locator('#view-social')).toBeVisible();
    const observerPanel = observer.locator('#social-page-content');
    await expect(stat(observerPanel, 'INBOX')).toHaveText('3');
    await tab(observerPanel, 'notifications').click();
    await expect(feed(observerPanel)).toHaveAccessibleName('INBOX');
    await notice(observerPanel, 'FIRST BULLETIN').getByRole('button', { name: 'READ' }).click();
    await expect(stat(hostPanel, 'INBOX')).toHaveText('2');
    await expect(mintButton).toBeFocused();
    await shot(host, 'room-social-friends-with-mutual-and-live-focus');

    await tab(hostPanel, 'requests').click();
    await expect(tab(hostPanel, 'requests')).toHaveAttribute('aria-pressed', 'true');
    await expect(feed(hostPanel)).toHaveAccessibleName('REQUESTS');
    const requestRows = feed(hostPanel).locator('.social-request-row');
    await expect(requestRows).toHaveCount(2);
    await expect(requestRows.first()).toContainText('FLINT IN');
    await expect(requestRows.last()).toContainText('DUSK OUT');
    await expect(requestRows.last()).toContainText('REQUEST SENT');
    await expect(requestRows.last().getByRole('button', { name: 'CANCEL' })).toBeEnabled();
    const decline = requestRows.first().getByRole('button', { name: 'DECLINE' });
    await decline.focus();
    await notice(observerPanel, 'SECOND BULLETIN').getByRole('button', { name: 'READ' }).click();
    await expect(stat(hostPanel, 'INBOX')).toHaveText('1');
    await expect(decline).toBeFocused();
    await shot(host, 'room-social-mixed-request-feed-focus-after-update');

    await tab(hostPanel, 'invites').click();
    await expect(feed(hostPanel)).toHaveAccessibleName('INVITES');
    const invites = feed(hostPanel).locator('.social-invite-row');
    await expect(invites).toHaveCount(2);
    await expect(invites.first()).toContainText('GOLDEN <HOUR>');
    await expect(invites.first()).toContainText('PRIVATE ROOM · EXPIRES DEC 5, 5:10 AM');
    await expect(invites.last()).toContainText('LANTERN & CO');
    await expect(invites.last()).toContainText('PUBLIC ROOM · EXPIRES DEC 5, 6:35 AM');
    await expect(invites.first().getByRole('button', { name: 'JOIN' })).toBeEnabled();
    await expect(invites.last().getByRole('button', { name: 'DECLINE' })).toBeEnabled();
    await shot(host, 'room-social-private-and-public-invite-expiry');

    await tab(hostPanel, 'recent').click();
    await expect(feed(hostPanel)).toHaveAccessibleName('RECENT');
    const recent = feed(hostPanel).locator('.social-player-row');
    await expect(recent).toHaveCount(2);
    await expect(recent.first()).toContainText('MINT PEER');
    await expect(recent.last()).toContainText('IVORY PEER');
    await expect(recent.first().getByRole('button', { name: 'REVISIT' })).toBeEnabled();
    await expect(feed(hostPanel)).toContainText('LAST 30 DAYS · 20 PLAYERS MAX');
    await expect(feed(hostPanel)).toContainText('Removes this list only; friends stay.');
    await shot(host, 'room-social-recent-two-real-projected-peers');

    await tab(hostPanel, 'notifications').click();
    await expect(feed(hostPanel)).toHaveAccessibleName('INBOX');
    await expect(count(hostPanel, 'notifications')).toHaveText('1');
    await expect(feed(hostPanel).locator('.social-notification-row')).toHaveCount(4);
    await expect(feed(hostPanel).locator('.social-notification-row.is-unread')).toHaveCount(1);
    const unread = notice(hostPanel, 'LANTERN <CLUB>');
    await expect(unread).toHaveClass(/is-unread/);
    await expect(unread).toContainText('Guest information & a fictional welcome.');
    await expect(unread).toContainText('DEC 3, 9:10 AM');
    await expect(unread.getByRole('button', { name: 'READ' })).toBeEnabled();
    await expect(notice(hostPanel, 'PAST TABLE').getByRole('button', { name: 'READ' })).toHaveCount(0);
    await shot(host, 'room-social-mixed-inbox-unread-count-and-dates');
    await returnToTable(host);
    await expect(host.locator('#player-list [data-player-id]')).toHaveCount(3);
    await expect(host.locator('#lobby-start-btn')).toBeEnabled();

    assert(observed.some(([role, event]) => role === 'host' && event === 'get-social-data'));
    assert.equal(observed.filter(([role, event]) => role === 'observer' && event === 'mark-notification-read').length, 2);
    assert.deepEqual(observed.filter(([, event]) => forbidden.has(event)), []);
    console.log('PASS ' + label + ' ' + renderer + ' ' + viewport.width + 'x' + viewport.height + ': Social through room menu, inert guest gate, all feeds, actual refresh/focus, return to same lobby');
  } finally {
    await Promise.all(contexts.map(context => context.close()));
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
    before: baseline, after: candidate, fixture: 'fictional localhost accounts, actual social snapshot and two inbox read actions; no other social mutations',
    browser: 'Chromium', browserVersion: browser.version(), day: time, captures, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
