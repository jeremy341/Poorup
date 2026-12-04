#!/usr/bin/env node
// Compare newly affected account-face adoption across actual independent browsers.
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
  out: { type: 'string', default: 'qa-artifacts/desktop-account-appearance' },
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
const username = 'qasv_mercury';
const displayName = 'MERCURY QA';
const password = 'Disposable Account Appearance Only';
const synced = { color: '#346a89', ink: '#c9ae6d', pixels: [[2, 1], [1, 2], [3, 2], [2, 3], [4, 4]] };
const alternate = { color: '#76456b', ink: '#eb9b43', pixels: [[1, 1], [2, 2], [3, 3]] };
const failure = { color: '#286ea1', ink: '#f0d9ac', pixels: [[6, 6], [7, 7]] };
const denial = 'The disposable server could not accept this face.';
const isFaceWrite = request => request.method() === 'POST' && new URL(request.url()).pathname === '/account/profile';

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];
const flows = [];

async function run(checkout, label, viewport, renderer) {
  const local = await serverFixture({ checkout });
  const contexts = [];
  const writes = new Map();
  try {
    async function pageFor(role) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
      contexts.push(context);
      await context.route('**/*', route => new URL(route.request().url()).origin === local.url ? route.continue() : route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(13_000);
      const watched = [];
      writes.set(role, watched);
      page.on('request', request => {
        if (isFaceWrite(request)) watched.push({ body: request.postDataJSON(), contentType: request.headers()['content-type'] });
      });
      page.on('pageerror', err => errors.push({ label, viewport, renderer, role, error: err.message }));
      await page.clock.setFixedTime(new Date(time));
      await page.goto(local.url + '/?client=' + renderer, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
      await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
      await page.locator('#home-profile-tab').click();
      await expect(page.locator('#profile-panel-designs')).toBeVisible();
      return page;
    }

    async function stored(page) {
      return page.evaluate(() => ({
        profiles: JSON.parse(localStorage.getItem('poorup.profiles.v1') || '[]'),
        active: localStorage.getItem('poorup.active-design.v1'),
      }));
    }

    async function cookieFace(page) {
      return page.evaluate(async () => {
        const response = await fetch('/account/session', { credentials: 'include' });
        if (!response.ok) return null;
        const { account } = await response.json();
        if (!account) return null;
        const { username, color, avatarGrid } = account;
        return { username, color, avatarGrid };
      });
    }

    async function signIn(page, register = false) {
      await page.locator('#profile-tab-account').click();
      await page.locator(register ? '#account-register-btn' : '#account-login-btn').click();
      const form = page.locator('#account-form');
      await expect(form.locator('#account-username-input')).toBeFocused();
      await form.locator('#account-username-input').fill(username);
      if (register) {
        await form.locator('#account-display-input').fill(displayName);
        await expect(form.locator('#account-username-status')).toContainText('Username is available');
      }
      await form.locator('#account-password-input').fill(password);
      await form.locator('button[type=submit]').click();
      await expect(page.locator('#account-modal')).toBeHidden();
      await expect(page.locator('#account-signed-state')).toBeVisible();
      await expect.poll(() => cookieFace(page)).toMatchObject({ username });
    }

    async function draw(page, name, look) {
      await page.locator('#profile-tab-designs').click();
      await page.locator('#profile-library-new-btn').click();
      await page.locator('#profile-name').fill(name);
      await page.locator('#profile-color-picker').fill(look.color);
      await page.locator('#face-clear-btn').click();
      await page.locator('#face-color-picker').fill(look.ink);
      for (const [x, y] of look.pixels) await page.locator('#face-canvas [data-x="' + x + '"][data-y="' + y + '"]').click();
      await expect(page.locator('#profile-preview-av svg rect')).toHaveCount(look.pixels.length);
      await page.locator('#profile-library-save-btn').click();
      await expect(page.locator('#profile-save-status')).toHaveText('Saved "' + name + '" as a new design.');
      const current = await stored(page);
      const design = current.profiles.find(row => row.designName === name);
      assert.equal(current.active, design.id);
      assert.equal(design.color, look.color);
      for (const [x, y] of look.pixels) assert.equal(design.avatarGrid[y][x], look.ink);
      return design;
    }

    async function reopenActive(page) {
      await page.locator('#profile-back-btn').click();
      await expect(page.locator('#view-home')).toBeVisible();
      await page.locator('#open-profile-btn').click();
      await expect(page.locator('#profile-panel-designs')).toBeVisible();
      await expect(page.locator('#profile-hero-name')).toBeFocused();
    }

    const tile = (page, name) => page.locator('#profile-library-list .profile-library-tile').filter({ has: page.getByText(name, { exact: true }) });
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

    const primary = await pageFor('owner');
    await signIn(primary, true);
    assert.deepEqual(writes.get('owner'), []);
    const accepted = primary.waitForResponse(response => isFaceWrite(response.request()) && response.ok());
    const ownerLook = await draw(primary, 'TIDAL GRID', synced);
    await accepted;
    const exactFace = { color: ownerLook.color, avatarGrid: ownerLook.avatarGrid };
    await expect.poll(() => cookieFace(primary)).toEqual({ username, ...exactFace });
    // The existing active-selection and editor-save callbacks both send this
    // same face today. Preserve the observed request shape and count.
    await expect.poll(() => writes.get('owner').length).toBe(2);
    assert.deepEqual(writes.get('owner'), Array(2).fill({ body: exactFace, contentType: 'application/json' }));

    const fresh = await pageFor('empty-library');
    assert.deepEqual((await stored(fresh)).profiles, []);
    await signIn(fresh);
    await expect.poll(() => stored(fresh)).toEqual({
      profiles: [{ id: 'pf_account', designName: 'MY FACE', ...exactFace }].map(row => expect.objectContaining(row)),
      active: 'pf_account',
    });
    const firstAdoption = await stored(fresh);
    await fresh.reload({ waitUntil: 'domcontentloaded' });
    await expect(fresh.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
    await fresh.locator('#open-profile-btn').click();
    await expect(fresh.locator('#profile-name')).toHaveValue('MY FACE');
    await expect(tile(fresh, 'MY FACE')).toHaveClass(/is-active/);
    await expect(fresh.locator('#profile-preview-av svg rect')).toHaveCount(synced.pixels.length);
    assert.deepEqual(await stored(fresh), firstAdoption);
    assert.deepEqual(writes.get('empty-library'), []);
    await shot(fresh, 'second-browser-adopts-and-keeps-server-face');

    const mirror = await pageFor('matching-library');
    const mirrorLook = await draw(mirror, 'LOCAL MIRROR', synced);
    const other = await draw(mirror, 'LOCAL OCHRE', alternate);
    const previous = await stored(mirror);
    assert.equal(previous.active, other.id);
    assert.deepEqual(writes.get('matching-library'), []);
    await signIn(mirror);
    await expect.poll(() => stored(mirror)).toEqual({ profiles: previous.profiles, active: mirrorLook.id });
    await reopenActive(mirror);
    await expect(mirror.locator('#profile-name')).toHaveValue('LOCAL MIRROR');
    await expect(tile(mirror, 'LOCAL MIRROR')).toHaveClass(/is-active/);
    await expect(tile(mirror, 'LOCAL OCHRE')).not.toHaveClass(/is-active/);
    await expect(tile(mirror, 'MY FACE')).toHaveCount(0);
    const designs = mirror.locator('#profile-tab-designs'), history = mirror.locator('#profile-tab-history');
    await designs.focus();
    await mirror.keyboard.press('ArrowRight');
    await expect(history).toBeFocused();
    await expect(history).toHaveAttribute('aria-selected', 'true');
    await mirror.keyboard.press('ArrowLeft');
    await expect(designs).toBeFocused();
    await expect(designs).toHaveAttribute('aria-selected', 'true');
    assert.deepEqual(writes.get('matching-library'), []);
    await shot(mirror, 'matching-existing-design-is-reused-without-a-copy');

    let rejected = 0;
    await primary.route('**/account/profile', route => {
      if (!isFaceWrite(route.request())) return route.continue();
      rejected++;
      return route.fulfill({ status: 409, json: { success: false, error: denial } });
    });
    const unsynced = await draw(primary, 'LOCAL ONLY', failure);
    await expect(primary.locator('#error-announcer')).toHaveText(denial);
    await expect.poll(() => rejected).toBe(2);
    assert.deepEqual(await cookieFace(primary), { username, ...exactFace });
    assert.equal((await stored(primary)).active, unsynced.id);
    assert.deepEqual(writes.get('owner').slice(2), Array(2).fill({
      body: { color: unsynced.color, avatarGrid: unsynced.avatarGrid }, contentType: 'application/json',
    }));
    flows.push({ label, viewport, renderer, acceptedWrites: 2, rejectedWritesIntercepted: rejected,
      adoptionWrites: writes.get('empty-library').length + writes.get('matching-library').length });
    console.log('PASS ' + label + ' ' + renderer + ' ' + viewport.width + 'x' + viewport.height + ': face-only save, fresh adoption/reload, matching local reuse, keyboard tabs, rejected sync keeps local edit');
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
    before: baseline, after: candidate, fixture: 'three isolated browsers, one fictional localhost account; only two successful face writes, rejected face writes intercepted',
    browser: 'Chromium', browserVersion: browser.version(), day: time, captures, flows, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
