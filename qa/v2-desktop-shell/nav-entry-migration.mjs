#!/usr/bin/env node
// From the candidate checkout: POORUP_QA_BROWSER=/path/to/chromium node
// qa/v2-desktop-shell/nav-entry-migration.mjs --before /path/to/baseline --out /path/to/evidence
// Ordinary guest navigation and a disposable localhost table. A short local
// transport interruption checks the live header and announcement fallbacks.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { expect as playwrightExpect } from '@playwright/test';
import { repo, serverFixture } from '../client-parity/fixture.mjs';

const expect = playwrightExpect.configure({ timeout: 15_000 });
const { values } = parseArgs({ options: {
  before: { type: 'string' }, after: { type: 'string', default: repo },
  out: { type: 'string', default: 'qa-artifacts/desktop-nav-entry' },
  width: { type: 'string', multiple: true }, renderer: { type: 'string', multiple: true },
} });
assert(values.before, 'Pass --before with the exact clean baseline checkout');
const before = resolve(values.before), after = resolve(values.after), output = resolve(values.out);
assert.notEqual(before, after, 'Baseline and candidate need separate checkouts');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const baseline = git(before, 'rev-parse', 'HEAD'), candidate = git(after, 'rev-parse', 'HEAD');
for (const checkout of [before, after]) assert.equal(git(checkout, 'status', '--porcelain', '--untracked-files=no'), '');
const viewports = [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }]
  .filter(viewport => !values.width || values.width.includes(String(viewport.width)));
const renderers = ['legacy', 'react'].filter(renderer => !values.renderer || values.renderer.includes(renderer));
assert(viewports.length && renderers.length, 'Choose a requested desktop width and renderer');

const stamp = '2026-12-03T19:00:00Z';
const expectedAnnouncements = ['Table connection reconnecting….', 'Table connection offline.', 'Live table connection restored.'];
const captures = [], runs = [], errors = [];
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });

async function installNavigationRoute(context, server, connection) {
  await context.route('**/*', route => {
    const address = new URL(route.request().url());
    if (address.origin !== server.url || (connection.offline && address.pathname === '/socket.io/')) return route.abort();
    return route.continue();
  });
}

function header(page, name) {
  return page.locator(`#view-${name} > header[data-page-header="${name}"]`);
}

function activeNavigation(page, name) {
  return header(page, name).locator('[data-global-nav] [aria-current="page"]');
}

async function shot(page, key, viewport, label, renderer) {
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

async function disconnectLocalSocket(page) {
  await page.evaluate(async () => {
    const node = document.querySelector('#system-announcer');
    window.qaHeaderAnnouncements = [];
    new MutationObserver(() => window.qaHeaderAnnouncements.push(node.textContent)).observe(node, { childList: true, subtree: true, characterData: true });
    const { socket } = await import('/clientSocketAdapter.js');
    if (!socket?.connected || !socket.io.engine) throw Error('The local QA transport never connected');
    socket.io.engine.close();
  });
}

function allHeadersShowOffline(labels) {
  return labels.length >= 5 && labels.every(text => text === 'OFFLINE');
}

async function verifyRoomsNavigation(page) {
  const headerFor = name => header(page, name);
  const active = name => activeNavigation(page, name);
  const openRooms = headerFor('home').locator('[data-home-tab="rooms"]');
  const rooms = page.locator('#rooms-modal');
  const closeRooms = rooms.locator('#rooms-close');
  await expect(active('home')).toHaveText('PLAY');
  await openRooms.press('Enter');
  await expect(rooms).toBeVisible();
  await expect(closeRooms).toBeFocused();
  await expect(active('home')).toHaveText('ROOMS');
  await closeRooms.press('Enter');
  await expect(rooms).toBeHidden();
  await expect(openRooms).toBeFocused();
  await expect(active('home')).toHaveText('PLAY');
}

async function verifyProfileConnectionDrop({ page, connection, viewport, renderer, label }) {
  const headerFor = name => header(page, name);
  const active = name => activeNavigation(page, name);
  const openProfile = headerFor('home').locator('[data-home-tab="profile"]');
  await openProfile.press('Enter');
  await expect(headerFor('profile')).toBeVisible();
  await expect(active('profile')).toHaveText('PROFILE');
  await expect(page.locator('#profile-hero-name')).toBeFocused();
  const trigger = headerFor('profile').locator('[data-settings-toggle]');
  const settings = headerFor('profile').locator('[data-settings-menu]');
  const status = settings.locator('[data-global-connection-label]');
  await trigger.press('Enter');
  await expect(settings).toBeVisible();
  await expect(status).toHaveText('ONLINE');

  const note = page.locator('[data-home-signal=sync]');
  const spoken = () => page.evaluate(() => window.qaHeaderAnnouncements);
  connection.offline = true;
  await disconnectLocalSocket(page);
  await expect(status).toHaveText('OFFLINE');
  await expect(note).toHaveAttribute('data-connection', 'offline');
  await expect(note).toHaveAttribute('aria-label', 'SYNC: OFFLINE — refresh the live room directory');
  await expect.poll(spoken).toContain(expectedAnnouncements[1]);
  const labels = await page.locator('[data-global-connection-label]').allTextContents();
  assert(allHeadersShowOffline(labels));
  await expect(trigger).toBeFocused();
  await expect(active('profile')).toHaveText('PROFILE');
  const state = 'profile-settings-offline-after-local-connection-drop';
  await shot(page, state, viewport, label, renderer);

  const about = settings.locator('[data-about-link]');
  await about.press('Enter');
  await expect(headerFor('about')).toBeVisible();
  assert.equal(new URL(page.url()).pathname, '/about');
  await expect(page.locator('#about-heading')).toBeFocused();
  await expect(active('about')).toHaveCount(0);
  await headerFor('about').locator('[data-page-back]').press('Enter');
  assert.equal(new URL(page.url()).pathname, '/');
  await expect(headerFor('profile')).toBeVisible();
  await expect(trigger).toBeFocused();
  await expect(active('profile')).toHaveText('PROFILE');
  connection.offline = false;
  await expect(status).toHaveText('ONLINE');
  await expect.poll(spoken).toContain(expectedAnnouncements[2]);
  const announcements = (await spoken()).filter(line => expectedAnnouncements.includes(line));
  assert.deepEqual(announcements, expectedAnnouncements);
  await expect(trigger).toBeFocused();
  return announcements;
}

async function verifyPrivateLobbyHeader({ page, viewport, renderer, label }) {
  const headerFor = name => header(page, name);
  const active = name => activeNavigation(page, name);
  await headerFor('profile').locator('[data-page-back]').press('Enter');
  await expect(headerFor('home')).toBeVisible();
  await expect(active('home')).toHaveText('PLAY');
  await page.locator('#home-alias').fill('NAV QA');
  await page.locator('#open-create-btn').click();
  const rooms = page.locator('#rooms-modal');
  await rooms.locator('#room-create-name').fill('Navigation Fixture');
  await rooms.locator('[data-vis="private"]').click();
  await rooms.locator('#room-create-code').fill('HDRPRV');
  await expect(rooms.locator('#room-create-code-status')).toHaveText('READY');
  await rooms.locator('#room-create-btn').click();
  const setup = page.locator('#setup-start-btn');
  const turn = page.locator('#topnav-turn-label');
  const copy = page.locator('#topnav-room-copy');
  await expect(setup).toBeVisible();
  await expect(turn).toHaveAttribute('aria-label', 'Current turn: SETUP');
  await setup.click();
  await expect(turn).toHaveText('LOBBY');
  await expect(turn).toHaveAttribute('aria-label', 'Current turn: LOBBY');
  await expect(page.locator('#topnav-online')).toHaveText('1 ONLINE');
  await expect(copy).toHaveAccessibleName('Copy room code HDRPRV');
  await expect(copy).toBeEnabled();
}

async function run(checkout, label, viewport, renderer) {
  const server = await serverFixture({ checkout });
  let context;
  const connection = { offline: false };
  try {
    context = await browser.newContext({ viewport, locale: 'en-US', timezoneId: 'UTC', deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await installNavigationRoute(context, server, connection);
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    await page.clock.setFixedTime(new Date(stamp));
    page.on('pageerror', err => errors.push({ label, viewport, renderer, error: err.message }));
    await page.goto(server.url + '/?client=' + renderer, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');

    await verifyRoomsNavigation(page);
    const scenario = { page, connection, viewport, renderer, label };
    const announcements = await verifyProfileConnectionDrop(scenario);
    await verifyPrivateLobbyHeader(scenario);
    runs.push({ label, viewport, renderer, announcements, roomsReturnFocus: true,
      settingsFocusWhenOfflineAndReturned: true, aboutHeadingFocus: true, roomStatus: '1 ONLINE', roomTurn: 'LOBBY' });
    console.log(`PASS ${label} ${renderer} ${viewport.width}x${viewport.height}: Rooms focus, Profile/About navigation, transport drop/recovery copy, live private lobby header`);
  } finally {
    try { await context?.close(); } finally { await server.close(); }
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
  for (let i = 0; i < runs.length; i += 2) {
    const { label: first, ...reference } = runs[i];
    const { label: second, ...result } = runs[i + 1];
    assert.deepEqual([first, second], ['before', 'after']);
    assert.deepEqual(result, reference);
  }
  assert.equal(git(before, 'rev-parse', 'HEAD'), baseline);
  assert.equal(git(after, 'rev-parse', 'HEAD'), candidate);
  await writeFile(join(output, 'profile-coverage.json'), JSON.stringify({ before: baseline, after: candidate,
    stamp, browser: 'Chromium', browserVersion: browser.version(),
    fixture: 'same-origin localhost guest, private disposable table, interrupted only the tab’s real Socket.IO transport', captures, runs, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
