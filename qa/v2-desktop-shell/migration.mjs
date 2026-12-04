#!/usr/bin/env node
// Compare the same ordinary desktop journeys in independent local copies of
// the exact baseline and the typed shell candidate. No production services,
// accounts, dates, assets, tokens, or arbitrary route injection in screenshots.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { expect as playwrightExpect } from '@playwright/test';
import { repo, serverFixture } from '../client-parity/fixture.mjs';

const expect = playwrightExpect.configure({ timeout: 15_000 });
const { values } = parseArgs({ options: {
  before: { type: 'string' },
  'baseline-revision': { type: 'string' },
  after: { type: 'string', default: repo },
  out: { type: 'string', default: 'qa-artifacts/desktop-shell-migration' },
  width: { type: 'string', multiple: true },
} });
assert(values.before, 'Pass --before with a clean checkout of the baseline.');
const before = resolve(values.before), after = resolve(values.after), output = resolve(values.out);
assert.notEqual(before, after, 'Baseline and candidate need separate checkouts');
const revision = checkout => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: checkout, encoding: 'utf8' }).trim();
const baseline = revision(before), candidate = revision(after);
if (values['baseline-revision']) {
  assert(baseline.startsWith(values['baseline-revision']), 'The baseline checkout does not match the requested revision');
}
for (const checkout of [before, after]) {
  const clean = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: checkout, encoding: 'utf8' });
  assert.equal(clean.trim(), '', 'Capture from committed source trees; ignored build outputs can remain');
}

const viewports = [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }].filter(v => !values.width || values.width.includes(String(v.width)));
assert(viewports.length > 0, 'Choose a supported desktop width');

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const errors = [];
const captures = [];
const stamp = '2026-12-02T18:09:00Z';
const design = '?client=react&design=parlor';

async function openPage(server, viewport, label) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin === server.url ? route.continue() : route.abort();
  });
  await context.addInitScript(() => {
    window.qaCopied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async text => { window.qaCopied.push(text); },
    } });
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(stamp));
  page.on('pageerror', err => errors.push({ label, viewport, error: err.message }));
  return { page, context };
}

async function start(page, server, path = '/') {
  await page.goto(server.url + path + design, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-poorup-client', 'react');
  await expect(page.locator('html')).toHaveAttribute('data-poorup-preview', 'parlor');
  assert.equal(await page.locator('body').evaluate(body => body.inert), false);
}

function header(page, name) {
  return page.locator('#view-' + name + ' > header');
}

async function run(checkout, label, viewport) {
  const server = await serverFixture({ checkout });
  const contexts = [];
  const browserPage = async () => {
    const { page, context } = await openPage(server, viewport, label);
    contexts.push(context);
    return page;
  };
  try {
    const page = await browserPage();
    await start(page, server);
    const home = header(page, 'home');
    await expect(home.locator('[data-global-you-name]')).toBeVisible();
    await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
    await expect(page.locator('#home-signal-lobbies-value')).toHaveText('0 LOBBIES');
    await page.locator('#home-alias').fill('ALEX');
    await expect(home.locator('[data-global-you-name]')).toHaveText('ALEX');

    async function shot(key, pageToCapture = page) {
      const file = `${viewport.width}x${viewport.height}-${label}-${key}.png`;
      await pageToCapture.mouse.move(1, viewport.height - 1);
      await pageToCapture.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].filter(img => img.complete && img.naturalWidth).map(img => img.decode().catch(() => undefined)));
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      });
      await pageToCapture.screenshot({ path: join(output, file), animations: 'disabled', caret: 'hide' });
      captures.push({ ...viewport, label, state: key, file });
    }

    await shot('home');
    await home.locator('[data-settings-toggle]').click();
    await expect(home.locator('[data-settings-menu]')).toBeVisible();
    await shot('home-settings-keys-on');
    await home.locator('[data-shortcut-toggle]').click();
    await expect(home.locator('[data-shortcut-toggle]')).toHaveText('KEYS: OFF');
    await shot('home-settings-keys-off');
    await page.keyboard.press('Escape');
    await expect(home.locator('[data-settings-toggle]')).toBeFocused();
    await expect(home.locator('[data-settings-menu]')).toBeHidden();

    for (const name of ['profile', 'rankings', 'social', 'rules']) {
      const action = home.locator(`[data-home-tab="${name}"],[data-top-surface="${name}"]`);
      await action.click();
      const h = header(page, name);
      await expect(h).toBeVisible();
      await expect(h.locator('[aria-current="page"]')).toHaveText(name.toUpperCase());
      if (name === 'rankings') await expect(h.locator('[data-global-connection-label]')).not.toHaveText('CONNECTING…');
      await shot(name + '-guest');

      await h.locator('[data-settings-toggle]').click();
      await expect(h.locator('[data-settings-menu]')).toBeVisible();
      await expect(h.locator('[data-global-connection-label]')).toHaveText('ONLINE');
      await shot(name + '-settings');
      if (name === 'profile') {
        await h.locator('[data-about-link]').click();
        const about = header(page, 'about');
        await expect(about).toBeVisible();
        await expect(page.locator('#about-heading')).toBeFocused();
        await expect(about.locator('[data-global-nav] [aria-current="page"]')).toHaveCount(0);
        await shot('about');
        await about.locator('[data-settings-toggle]').click();
        await expect(about.locator('[data-settings-menu]')).toBeVisible();
        await shot('about-settings');
        await page.keyboard.press('Escape');
        await expect(about.locator('[data-settings-toggle]')).toBeFocused();
        await about.locator('[data-page-back]').click();
        await expect(h).toBeVisible();
        await expect(h.locator('[data-settings-toggle]')).toBeFocused();
      } else {
        await page.keyboard.press('Escape');
        await expect(h.locator('[data-settings-toggle]')).toBeFocused();
      }
      if (name === 'rules') {
        // Supported desktops keep the index expanded; the toggle is only
        // part of unsupported narrow layouts.
        const index = page.locator('#rules-index-nav');
        await expect(index).toBeVisible();
        const next = index.locator('[data-rules-section]').nth(1);
        const chapter = await next.getAttribute('data-rules-section');
        await next.click();
        await expect(page.locator(`[data-rules-section="${chapter}"][aria-current="page"]`)).toHaveCount(1);
        await shot('rules-chapter-selected');
      }
      await h.locator('[data-page-back]').click();
      await expect(home).toBeVisible();
    }

    const rooms = page.locator('#rooms-modal');
    await home.locator('[data-home-tab="rooms"]').click();
    await expect(rooms).toBeVisible();
    await expect(page.locator('#rooms-list')).toContainText('NO PUBLIC TABLES RIGHT NOW');
    await expect(page.locator('#rooms-tab-browse')).toHaveAttribute('aria-selected', 'true');
    await shot('rooms-browse-empty');
    await page.locator('#rooms-search').fill('not found');
    await expect(page.locator('#rooms-list')).toContainText('NO TABLES MATCH "NOT FOUND"');
    await shot('rooms-browse-filter');
    await page.locator('#rooms-tab-join').click();
    await expect(rooms).toHaveAttribute('aria-describedby', 'join-room-description');
    await shot('rooms-join');
    await page.locator('#room-join').fill('ABC');
    await page.locator('#join-room-submit').click();
    await expect(page.locator('#join-form-error')).toHaveText('ENTER A 6-CHARACTER ROOM CODE.');
    await expect(page.locator('#room-join')).toBeFocused();
    await shot('rooms-join-invalid');
    await page.locator('#rooms-tab-create').click();
    await expect(rooms).toHaveAttribute('aria-describedby', 'rooms-description');
    await page.locator('#room-create-name').fill('Parity private');
    await shot('rooms-create-public');
    await page.locator('[data-vis="private"]').click();
    await page.locator('#room-create-code').fill('ABC');
    await page.locator('#room-create-name').focus();
    await expect(page.locator('#room-create-code')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#room-create-btn')).toBeDisabled();
    await shot('rooms-create-private-invalid');
    await page.locator('#room-create-code').fill('QASHEL');
    await expect(page.locator('#room-create-code-status')).toHaveText('READY');
    await shot('rooms-create-private-ready');
    await page.locator('#room-create-btn').click();
    await expect(page.locator('#setup-start-btn')).toBeVisible();
    await expect(page.locator('#topnav-turn-label')).toHaveText('SETUP');
    await shot('table-setup');
    await page.locator('#setup-start-btn').click();
    await expect(page.locator('#topnav-turn-label')).toHaveText('LOBBY');
    await expect(page.locator('#topnav-online')).toHaveText('1 ONLINE');
    await expect(page.locator('#topnav-room-copy')).toHaveAccessibleName('Copy room code QASHEL');
    await page.locator('#topnav-room-copy').click();
    await expect.poll(() => page.evaluate(() => window.qaCopied)).toEqual(['QASHEL']);
    await expect(page.locator('#topnav-room-copy')).not.toHaveClass(/is-copied/);
    await shot('table-private-lobby');

    async function leaveRoom() {
      await page.locator('#brand-home').click();
      await expect(page.locator('#confirm-modal')).toBeVisible();
      await page.locator('#confirm-modal').getByRole('button', { name: 'LEAVE ROOM', exact: true }).click();
      await expect(home).toBeVisible();
    }
    await page.locator('#brand-home').click();
    await expect(page.locator('#confirm-modal')).toBeVisible();
    await shot('table-leave-confirm');
    await page.keyboard.press('Escape');
    await expect(page.locator('#confirm-modal')).toBeHidden();
    await expect(page.locator('#brand-home')).toBeFocused();
    await leaveRoom();
    await page.locator('#open-create-btn').click();
    await page.locator('[data-vis="public"]').click();
    await page.locator('#room-create-name').fill('Parity public');
    await page.locator('#room-create-btn').click();
    await expect(page.locator('#topnav-turn-label')).toHaveText('LOBBY');
    await expect(page.locator('#topnav-room-copy')).toBeDisabled();
    await expect(page.locator('#topnav-room')).toHaveText('PUBLIC');
    await shot('table-public-lobby');

    const guest = await browserPage();
    await start(guest, server);
    await guest.locator('#home-alias').fill('MORGAN');
    await expect(guest.locator('#home-signal-lobbies-value')).toHaveText('1 LOBBY');
    await guest.locator('[data-home-signal="lobbies"]').click();
    await expect(guest.locator('#rooms-list .room-name')).toHaveText('PARITY PUBLIC');
    await guest.locator('.rooms-filter[data-filter="open"]').click();
    await expect(guest.locator('#rooms-list .room-actions button')).toBeEnabled();
    await shot('rooms-browse-public', guest);
    await guest.locator('#rooms-list .room-actions button').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(page.locator('#topnav-online')).toHaveText('2 ONLINE');
    await page.locator('#lobby-start-btn').click();
    await expect(page.locator('#topnav-turn-label')).toHaveText('ALEX');
    await expect(page.locator('#roll-btn')).toBeVisible();
    await shot('table-playing');

    const routes = await browserPage();
    await start(routes, server, '/rules');
    await expect(header(routes, 'rules')).toBeVisible();
    const servedTitle = await routes.title();
    const directRules = await browserPage();
    await directRules.goto(server.url + '/rules' + design + '#rules-trade-auction', { waitUntil: 'domcontentloaded' });
    await expect(directRules.locator('html')).toHaveAttribute('data-poorup-client', 'react');
    await expect(header(directRules, 'rules')).toBeVisible();
    assert.equal(await directRules.title(), servedTitle);
    await expect(directRules.locator('#rules-page-content [data-rules-section="trade-auction"][aria-current="page"]')).toHaveCount(1);
    await shot('direct-rules-link', directRules);
    await start(routes, server, '/admin/analytics');
    await expect(routes.locator('#view-admin-analytics')).toBeVisible();
    await expect(routes.locator('.view:not(.is-hidden)')).toHaveCount(1);
    await shot('admin-analytics-signed-out', routes);

    const rollback = await browserPage();
    await rollback.route('**/client-v2-dist/entry.js', route => route.abort());
    await rollback.goto(server.url + design, { waitUntil: 'domcontentloaded' });
    await expect(rollback.locator('html')).toHaveAttribute('data-poorup-client', 'legacy');
    await expect(rollback.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
    await rollback.locator('#home-alias').fill('ALEX');
    await rollback.locator('#open-join-btn').click();
    await expect(rollback.locator('#room-join')).toBeFocused();
    await shot('bundle-rollback-join', rollback);

  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await server.close();
  }
}

try {
  for (const viewport of viewports) {
    await run(before, 'before', viewport);
    await run(after, 'after', viewport);
  }
  assert.deepEqual(errors, [], 'No client exceptions on the original or migrated shell');
} finally {
  await browser.close();
  const grouped = Map.groupBy(captures, row => `${row.width}x${row.height}:${row.state}`);
  const completedPairs = [...grouped.values()].filter(rows => rows.length === 2).length;
  await writeFile(join(output, 'shell-coverage.json'), JSON.stringify({
    baseline, candidate, viewports, stamp, completedPairs,
    revisionsUnchanged: baseline === revision(before) && candidate === revision(after),
    scope: 'Desktop, loopback Chromium, React Parlor preview; separate isolated real servers and guest sessions.',
    unavailable: ['Real signed-in data and authorized operator analytics state were not used.', 'No phone or mobile browser scope; narrow-layout rules toggle is not visible on supported desktops. Parlor Patrol is disabled in both builds, so no in-app fly-by was captured. Three.js motion is independent of the shell.'],
    captures, errors,
  }, null, 2) + '\n');
  console.log(`Captured ${captures.length} screenshots across ${completedPairs} paired desktop states; ${errors.length} page errors.`);
}
