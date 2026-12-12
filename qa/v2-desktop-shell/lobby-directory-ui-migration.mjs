#!/usr/bin/env node
// Compare a real mixed room directory and existing setup behavior on localhost.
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
  out: { type: 'string', default: 'qa-artifacts/desktop-lobby-directory-ui' },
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
const privateRoomCode = 'NITEQA';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];

async function run(checkout, label, viewport, renderer) {
  const local = await serverFixture({ checkout });
  const contexts = [];
  const rooms = page => page.locator('#rooms-modal');
  const list = page => rooms(page).locator('#rooms-list');
  const rows = page => list(page).locator('.room-row');
  const row = (page, name) => rows(page).filter({ has: page.locator('.room-name', { hasText: name }) });
  const status = page => rooms(page).locator('#rooms-results-status');
  const filter = (page, key) => rooms(page).locator('.rooms-filter[data-filter="' + key + '"]');
  const settings = page => page.locator('#lobby-settings-body');
  const setup = page => page.locator('#setup-wrap');
  const planned = page => page.locator('#setup-active-card');
  const field = (page, key) => settings(page).locator('[data-setting="' + key + '"]');

  try {
    async function pageFor(alias) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
      contexts.push(context);
      await context.route('**/*', route => new URL(route.request().url()).origin === local.url ? route.continue() : route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(13_000);
      page.on('pageerror', err => errors.push({ label, viewport, renderer, alias, error: err.message }));
      await page.clock.setFixedTime(new Date(time));
      await page.goto(local.url + '/?client=' + renderer, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
      await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
      await page.locator('#home-alias').fill(alias);
      return page;
    }
    async function create(page, name, privateCode = '') {
      await page.locator('#open-create-btn').click();
      await expect(rooms(page)).toBeVisible();
      await expect(rooms(page).locator('[data-vis="public"]')).toHaveAttribute('aria-pressed', 'true');
      if (privateCode) {
        await rooms(page).locator('[data-vis="private"]').click();
        await rooms(page).locator('#room-create-code').fill(privateCode);
      }
      await rooms(page).locator('#room-create-name').fill(name);
      await rooms(page).locator('#room-create-btn').click();
      await expect(setup(page)).toBeVisible();
      await expect(page.locator('#topnav-turn-label')).toHaveText('SETUP');
    }
    async function seat(page, choice) {
      if (choice !== undefined) await page.locator('#setup-grid [data-app="' + choice + '"]').click();
      await page.locator('#setup-start-btn').click();
      await expect(setup(page)).toBeHidden();
      await expect(page.locator('#topnav-turn-label')).toHaveText('LOBBY');
    }
    async function browse(page) {
      await page.locator('[data-home-signal="lobbies"]').click();
      await expect(rooms(page)).toBeVisible();
      await expect(rooms(page).locator('#rooms-tab-browse')).toHaveAttribute('aria-selected', 'true');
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

    const alpha = await pageFor('ALPHA HOST');
    await create(alpha, 'ALPHA LIVE');
    await seat(alpha);
    await expect(field(alpha, 'boardVariant')).toHaveValue('standard-40');
    const max = settings(alpha).locator('[data-step="maxPlayers"][data-dir="-1"]');
    const capacity = max.locator('..').locator('.stepper-val');
    await expect(capacity).toHaveText('4');
    await max.click();
    await expect(capacity).toHaveText('3');
    await max.click();
    await expect(capacity).toHaveText('2');

    const player = await pageFor('ALPHA GUEST');
    await browse(player);
    await row(player, 'ALPHA LIVE').getByRole('button', { name: 'JOIN', exact: true }).click();
    await expect(setup(player)).toBeVisible();
    await seat(player, 1);
    await expect(alpha.locator('#topnav-online')).toHaveText('2 ONLINE');
    await expect(alpha.locator('#lobby-start-btn')).toBeEnabled();
    await alpha.locator('#lobby-start-btn').click();
    await expect(alpha.locator('#topnav-turn-label')).toHaveText('ALPHA HOST');
    await expect(alpha.locator('#roll-btn')).toBeVisible();

    const beta = await pageFor('BETA HOST');
    await create(beta, 'BETA OPEN');
    await beta.locator('#setup-grid [data-app="1"]').click();
    await expect(planned(beta)).toContainText('THIS TABLE ONLY');
    assert.equal(await beta.evaluate(() => localStorage.getItem('poorup.active-design.v1')), null);
    await beta.locator('#setup-reset-btn').click();
    await expect(planned(beta)).not.toContainText('THIS TABLE ONLY');
    await expect(beta.locator('#setup-start-btn')).toBeEnabled();
    await beta.locator('#setup-grid [data-app="2"]').click();
    await beta.locator('#setup-make-active-btn').click();
    await expect(planned(beta)).not.toContainText('THIS TABLE ONLY');
    await expect(beta.locator('#setup-start-btn')).toBeEnabled();
    assert.equal(await beta.evaluate(() => localStorage.getItem('poorup.active-design.v1')), '2');
    await seat(beta);
    await expect(field(beta, 'boardVariant')).toHaveValue('standard-40');
    await field(beta, 'boardVariant').selectOption('metro-52');
    await expect(beta.locator('#topnav-lobby')).toContainText('METRO-52');
    await expect(field(beta, 'rulesProfile')).toHaveValue('standard');

    const night = await pageFor('NIGHT HOST');
    await create(night, 'NIGHT PRIVATE', privateRoomCode);
    await seat(night);
    await expect(night.locator('#topnav-room')).toHaveText(privateRoomCode);

    const reader = await pageFor('DIRECTORY QA');
    await expect(reader.locator('#home-signal-lobbies-value')).toHaveText('2 LOBBIES');
    const skyline = await reader.evaluate(() => [
      '#home-skyline', '#home-skyline-copy', '#home-skyline-copy-2', '#home-skyline-copy-3',
    ].map(selector => document.querySelector(selector)?.innerHTML));
    assert(skyline[0]?.includes('<rect'));
    assert(skyline.every(copy => copy === skyline[0]));
    await browse(reader);
    await expect(status(reader)).toHaveText('2 public tables shown.');
    await expect(status(reader)).toHaveAttribute('role', 'status');
    await expect(rows(reader)).toHaveCount(2);
    await expect(row(reader, 'ALPHA LIVE')).toContainText('SEATS 2/2');
    await expect(row(reader, 'ALPHA LIVE').locator('.room-state-tag')).toContainText('live');
    await expect(row(reader, 'ALPHA LIVE').getByRole('button', { name: 'FULL', exact: true })).toBeDisabled();
    await expect(row(reader, 'BETA OPEN')).toContainText('METRO-52');
    await expect(row(reader, 'BETA OPEN').getByRole('button', { name: 'JOIN', exact: true })).toBeEnabled();
    await expect(list(reader)).not.toContainText('NIGHT PRIVATE');
    await expect(list(reader)).not.toContainText(privateRoomCode);
    await shot(reader, 'directory-all-with-live-full-and-open-metro');

    await filter(reader, 'live').click();
    await expect(filter(reader, 'live')).toHaveAttribute('aria-pressed', 'true');
    await expect(status(reader)).toHaveText('1 public table shown.');
    await expect(rows(reader)).toHaveCount(1);
    await expect(rows(reader).first()).toContainText('ALPHA LIVE');
    await shot(reader, 'directory-live-filter-shows-full-table');

    await filter(reader, 'open').click();
    await expect(filter(reader, 'open')).toHaveAttribute('aria-pressed', 'true');
    await expect(status(reader)).toHaveText('1 public table shown.');
    await expect(rows(reader)).toHaveCount(1);
    await expect(rows(reader).first()).toContainText('BETA OPEN');
    await shot(reader, 'directory-open-filter-shows-metro-with-seats');

    await filter(reader, 'all').click();
    const search = rooms(reader).locator('#rooms-search');
    await search.fill(privateRoomCode);
    await expect(status(reader)).toHaveText('No public tables match.');
    await expect(rows(reader)).toHaveCount(0);
    await search.fill('beta');
    await expect(status(reader)).toHaveText('1 public table shown.');
    await expect(row(reader, 'BETA OPEN').getByRole('button', { name: 'JOIN', exact: true })).toBeEnabled();
    await row(reader, 'BETA OPEN').getByRole('button', { name: 'JOIN', exact: true }).click();
    await expect(setup(reader)).toBeVisible();
    await seat(reader, 1);
    await expect(reader.locator('#topnav-room')).toHaveText('PUBLIC');
    await expect(field(reader, 'boardVariant')).toHaveValue('metro-52');
    await expect(field(reader, 'boardVariant')).toBeDisabled();
    await expect(beta.locator('#topnav-online')).toHaveText('2 ONLINE');

    console.log('PASS ' + label + ' ' + renderer + ' ' + viewport.width + 'x' + viewport.height + ': setup reset/promotion, live and open directory, private excluded, Metro public seat, and skyline');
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
    before: baseline, after: candidate, fixture: 'disposable localhost guest rooms: one full live, one open Metro, one private not listed',
    browser: 'Chromium', browserVersion: browser.version(), day: time, captures, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
