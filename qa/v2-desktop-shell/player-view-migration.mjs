#!/usr/bin/env node
// Compare the Player Card from the real room lobby and actual authorized history reads.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { expect as playwrightExpect } from '@playwright/test';
import { repo } from '../client-parity/fixture.mjs';
import { actors, fixturePassword, playerViewFixture } from './player-view-fixture.mjs';

const expect = playwrightExpect.configure({ timeout: 12_000 });
const { values } = parseArgs({ options: {
  before: { type: 'string' }, after: { type: 'string', default: repo },
  out: { type: 'string', default: 'qa-artifacts/desktop-player-view' },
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
const code = 'CARDSX';
const readEvents = new Set(['get-public-player-card', 'get-match-history']);
const socialMutations = new Set(['send-room-invite', 'send-friend-request', 'remove-friend', 'block-player', 'report-player', 'room-votekick-start', 'room-votekick-cast']);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];

async function run(checkout, label, viewport, renderer) {
  const local = await playerViewFixture(checkout);
  const contexts = [];
  const observed = [];
  try {
    async function login(person) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
      contexts.push(context);
      await context.route('**/*', route => new URL(route.request().url()).origin === local.url ? route.continue() : route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(15_000);
      await page.clock.setFixedTime(new Date(time));
      page.on('pageerror', err => errors.push({ label, viewport, renderer, actor: person.username, error: err.message }));
      page.on('websocket', socket => socket.on('framesent', ({ payload }) => {
        if (typeof payload !== 'string') return;
        const packet = /^42\d*(\[.*\])$/.exec(payload);
        if (!packet) return;
        const [event] = JSON.parse(packet[1]);
        if (readEvents.has(event) || socialMutations.has(event)) observed.push([person.username, event]);
      }));
      await page.goto(local.url + '/?client=' + renderer, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
      await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
      await page.locator('#home-profile-tab').click();
      await expect(page.locator('#view-profile')).toBeVisible();
      await page.locator('#profile-tab-account').click();
      await page.locator('#account-login-btn').click();
      const form = page.locator('#account-form');
      await form.locator('#account-username-input').fill(person.username);
      await form.locator('#account-password-input').fill(fixturePassword);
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

    async function finishSeat(page, appearance) {
      const setup = page.locator('#setup-start-btn');
      await expect(setup).toBeVisible();
      const icon = page.locator('#setup-grid [data-app="' + appearance + '"]');
      await expect(icon).toBeEnabled();
      await icon.click();
      await setup.click();
      await expect(page.locator('#setup-wrap')).toBeHidden();
      await expect(page.locator('#view-game')).toBeVisible();
    }

    async function joinRoom(page, appearance) {
      await page.locator('#open-join-btn').click();
      await expect(page.locator('#join-room-description')).toContainText('Your account display name');
      await page.locator('#room-join').fill(code);
      await page.locator('#join-room-submit').click();
      await finishSeat(page, appearance);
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

    const [viewer, publicPeer, privatePeer] = actors;
    const host = await login(viewer), peer = await login(publicPeer);
    await host.locator('#open-create-btn').click();
    await host.locator('#room-create-name').fill('QA HISTORY ROOM');
    await host.locator('#room-create-visibility-selector [data-vis="private"]').click();
    await host.locator('#room-create-code').fill(code);
    await host.locator('#room-create-btn').click();
    await finishSeat(host, 0);
    await joinRoom(peer, 1);

    const seat = person => host.locator('#player-list [data-player-id]').filter({ hasText: person.displayName });
    const modal = host.locator('#player-modal');
    const card = modal.locator('#player-card');
    const heading = modal.locator('#player-modal-title');
    const action = key => card.locator('[data-player-action="' + key + '"]');
    const historyRows = card.locator('.player-history-row');
    const scope = key => card.locator('[data-player-history-scope="' + key + '"]');
    const close = async () => {
      await modal.locator('#player-modal-close').click();
      await expect(modal).toBeHidden();
    };

    await expect(seat(publicPeer)).toHaveCount(1);
    await seat(publicPeer).click();
    await expect(modal).toBeVisible();
    await expect(heading).toHaveText(publicPeer.displayName);
    // The true account acknowledgement enriches the selected seat without replacing its room id.
    await expect.poll(() => host.evaluate(async () => {
      const { state } = await import('/clientState.js');
      return { account: state.selectedPlayer?.accountId, stillRoomSeat: state.selectedPlayer?.id !== state.selectedPlayer?.accountId && Boolean(state.selectedPlayer?.serverId) };
    })).toEqual({ account: publicPeer.username, stillRoomSeat: true });
    await expect(card).toContainText('PRIVATE');
    await expect(card.locator('.player-profile-facts')).toContainText('WINS4');
    await expect(card.locator('.player-profile-recent .player-profile-match')).toHaveCount(3);
    await expect(action('history')).toBeEnabled();
    await expect(action('vote-kick')).toBeDisabled();
    await expect(card.locator('#player-votekick-help')).toContainText('at least three human seats');
    await expect(card).not.toContainText('2026-11-29');
    await shot(host, 'public-seat-card-with-recent-matches');

    await action('history').click();
    await expect(card).toContainText('PLAYER RECORD · SHARED VIEW');
    await expect(scope('all')).toHaveAttribute('aria-selected', 'true');
    await expect(historyRows).toHaveCount(4);
    await expect(historyRows.nth(0)).toContainText('MATCH 04');
    await expect(historyRows.nth(0)).toContainText('WIN');
    await expect(historyRows.nth(1)).toHaveClass(/is-bankrupt/);
    await expect(historyRows.nth(1)).toContainText('0 DEEDS');
    await expect(historyRows.nth(1)).toContainText('NOT RECORDED COMBOS');
    await expect(historyRows.nth(2)).toContainText('PLACE 2');
    await expect(historyRows.nth(3)).toContainText('RESULT NOT RECORDED');
    await expect(card).not.toContainText('NOV 29, 2026');
    await expect(card).not.toContainText('9,234,567');
    await shot(host, 'shared-history-all-keeps-private-room-hidden');

    await scope('with-me').click();
    await expect(scope('with-me')).toHaveAttribute('aria-selected', 'true');
    await expect(historyRows).toHaveCount(1);
    await expect(historyRows.first()).toContainText('MATCH 04');
    await expect(historyRows.first()).toContainText('2 EVENTS');
    await shot(host, 'shared-history-only-viewer-match-stable-number');

    await scope('global').click();
    await expect(scope('global')).toHaveAttribute('aria-selected', 'true');
    await expect(historyRows).toHaveCount(2);
    await expect(historyRows.last()).toContainText('MATCH 03');
    await expect(historyRows.last()).toContainText('BANKRUPT');
    await shot(host, 'shared-history-only-global-events');
    await card.locator('#player-modal-back').click();
    await expect(action('history')).toBeVisible();
    await close();

    await seat(viewer).click();
    await expect(heading).toHaveText(viewer.displayName);
    await expect(card).toContainText('THIS IS YOUR PLAYER CARD');
    await expect(action('block')).toHaveCount(0);
    await expect(action('history')).toHaveCount(0);
    await expect(action('vote-kick')).toHaveCount(0);
    await shot(host, 'own-room-seat-card-no-social-actions');
    await close();

    const guest = await login(privatePeer);
    await joinRoom(guest, 2);
    await expect(seat(privatePeer)).toHaveCount(1);
    await seat(privatePeer).click();
    await expect(heading).toHaveText(privatePeer.displayName);
    await expect(card).toContainText('FRIENDS ONLY');
    await expect(action('history')).toBeDisabled();
    await expect(card.locator('.player-profile-recent')).toContainText('NO PUBLIC MATCHES YET');
    await expect(action('vote-kick')).toBeEnabled();
    await expect(card).not.toContainText('2026-11-20');
    await shot(host, 'private-history-disabled-on-third-seat');
    await close();

    assert(observed.some(([actor, event]) => actor === viewer.username && event === 'get-public-player-card'));
    assert.equal(observed.filter(([actor, event]) => actor === viewer.username && event === 'get-match-history').length, 1);
    assert.deepEqual(observed.filter(([, event]) => socialMutations.has(event)), []);
    console.log('PASS ' + label + ' ' + renderer + ' ' + viewport.width + 'x' + viewport.height + ': real signed-in seats, public card readback, shared history scopes, private history and self/vote guards');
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
    before: baseline, after: candidate, fixture: 'three disposable localhost accounts, seeded fictional history, real lobby and authorized public-card/history reads; no social mutation',
    browser: 'Chromium', browserVersion: browser.version(), day: time, captures, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
