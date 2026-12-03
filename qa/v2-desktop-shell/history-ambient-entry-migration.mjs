#!/usr/bin/env node
// From the candidate checkout: POORUP_QA_BROWSER=/path/to/chromium node
// qa/v2-desktop-shell/history-ambient-entry-migration.mjs --before /path/to/baseline --out /path/to/evidence
// Uses stock Home navigation and only a disposable account with fictional matches.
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
  out: { type: 'string', default: 'qa-artifacts/desktop-history-ambient-entry' },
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

const locale = 'de-DE', timezoneId = 'Pacific/Kiritimati';
const start = new Date('2026-12-03T09:59:54.000Z');
const iso = seconds => new Date(start.valueOf() + 1_000 * seconds).toISOString();
const captures = [], runs = [], errors = [];
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });

async function run(checkout, label, viewport, renderer) {
  const server = await playerViewFixture(checkout);
  let context;
  try {
    context = await browser.newContext({ viewport, locale, timezoneId, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await context.route('**/*', route => new URL(route.request().url()).origin === server.url ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    page.on('pageerror', err => errors.push({ label, viewport, renderer, error: err.message }));
    await page.clock.install({ time: new Date(iso(-5)) });
    await page.clock.pauseAt(start);
    await page.goto(server.url + '/?client=' + renderer, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');

    const clock = page.locator('#home-local-time');
    const viewProfile = page.locator('#view-profile');
    const openProfile = page.locator('#home-profile-tab');
    const helicopter = page.locator('#home-helicopter');
    await expect(clock).toBeVisible();
    await expect(clock).toHaveText('23:59');
    await expect(clock).toHaveAttribute('datetime', iso(0));
    await expect(helicopter).toBeHidden();
    await expect(helicopter).toHaveAttribute('tabindex', '-1');
    await page.clock.runFor(15_000);
    await expect(clock).toHaveText('00:00');
    await expect(clock).toHaveAttribute('datetime', iso(15));
    await expect(helicopter).not.toHaveClass(/is-flying/);
    await openProfile.click();
    await expect(viewProfile).toBeVisible();
    await page.clock.runFor(15_000);
    await expect(clock).toHaveAttribute('datetime', iso(15));
    await page.locator('#profile-back-btn').click();
    await expect(clock).toBeVisible();
    await expect(clock).toHaveText('00:00');
    await expect(clock).toHaveAttribute('datetime', iso(30));
    await page.clock.runFor(15_000);
    await expect(clock).toHaveAttribute('datetime', iso(45));
    await expect(helicopter).toBeHidden();
    await expect(helicopter).toHaveAttribute('aria-hidden', 'true');
    const skyline = page.locator('.home-house-drift-track .skyline');
    await expect(skyline).toHaveCount(4);
    assert(await skyline.evaluateAll(layers => layers.every(layer => layer.querySelector('rect'))));

    async function shot(state) {
      const file = `${viewport.width}x${viewport.height}-${renderer}-${label}-${state}.png`;
      await page.mouse.move(1, viewport.height - 1);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].filter(img => img.complete && img.naturalWidth).map(img => img.decode().catch(() => undefined)));
      });
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      await page.screenshot({ path: join(output, file), animations: 'disabled', caret: 'hide' });
      captures.push({ ...viewport, label, renderer, state, file });
    }
    await page.clock.resume();
    await page.clock.setFixedTime(new Date(iso(45)));
    // The local socket uses real time. Let it settle after synthetic time jumped.
    await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
    await expect(clock).toHaveText('00:00');
    await shot('home-clock-local-midnight-after-profile-return');

    await openProfile.click();
    await page.locator('#profile-tab-account').click();
    await page.locator('#account-login-btn').click();
    const form = page.locator('#account-form');
    const owner = actors[1];
    await form.locator('#account-username-input').fill(owner.username);
    await form.locator('#account-password-input').fill(fixturePassword);
    await form.locator('button[type="submit"]').click();
    await expect(page.locator('#account-modal')).toBeHidden();
    await expect(page.locator('#profile-hero-name')).toHaveText(owner.displayName);
    await page.locator('#toast-stack .parlor-toast-close').evaluateAll(buttons => buttons.forEach(button => button.click()));
    await page.locator('#profile-tab-history').click();
    const row = page.locator('[data-profile-history-row="private-table-not-shared"]');
    const toggle = row.locator('[data-profile-history-toggle]');
    await expect(toggle).toHaveAccessibleName(/Show details.*NOV 30, 2026.*WIN/);
    await expect(row).toContainText('$9.234.567');
    await toggle.focus();
    await page.keyboard.press('Enter');
    const detail = row.locator('[data-profile-detail-source="owner"]');
    const completed = detail.getByRole('tabpanel').locator('.profile-history-detail-field').filter({ hasText: 'COMPLETED' }).locator('dd');
    await expect(completed).toHaveText('NOV 30, 2026 · 07:05 AM');
    await detail.scrollIntoViewIfNeeded();
    await shot('profile-history-local-day-and-german-cash');
    runs.push({ label, renderer, viewport, dialBeforeMidnight: '23:59', afterMidnight: '00:00',
      stoppedAt: iso(15), resumedAt: iso(30), nextTickAt: iso(45), patrolHidden: true,
      completed: await completed.innerText(), cash: '$9.234.567' });
    console.log(`PASS ${label} ${renderer} ${viewport.width}x${viewport.height}: local midnight and clock lifecycle, disabled Patrol, real local History date/time and cash`);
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
    stamp: start.toISOString(), locale, timezoneId, browser: 'Chromium', browserVersion: browser.version(),
    fixture: 'synthetic local match records and disposable sign-in; browser clock simulated at local midnight; stock Patrol guard unchanged', captures, runs, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
