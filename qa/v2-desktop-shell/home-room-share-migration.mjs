#!/usr/bin/env node
// Real desktop route/copy paths; all clipboard data stays in browser memory.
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
  out: { type: 'string', default: 'qa-artifacts/desktop-home-room-share' },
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
const code = 'NAVQAZ';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];
const behavior = [];

function initializeClipboardFixture() {
  const fixture = window.qaRoomCopy = { modern: 'ok', legacy: 'ok', modernCalls: [], legacyCalls: [], delays: [], timer: null, holdNext: false };
  const clipboard = { async writeText(value) {
    fixture.modernCalls.push(value);
    if (fixture.modern === 'deny') throw new DOMException('Local clipboard denial', 'NotAllowedError');
    fixture.holdNext = true;
  } };
  Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => fixture.modern === 'absent' ? undefined : clipboard });
}

function installLegacyClipboardFixture() {
  const fixture = window.qaRoomCopy;
  const native = document.execCommand.bind(document);
  function legacyClipboardResult(command, ...args) {
    if (command !== 'copy') return native(command, ...args);
    const helper = [...document.querySelectorAll('textarea[readonly]')].find(element => element.style.position === 'fixed' && element.style.opacity === '0');
    fixture.legacyCalls.push(helper ? { value: helper.value, readonly: helper.readOnly, selected: [helper.selectionStart, helper.selectionEnd] } : null);
    if (fixture.legacy === 'error') throw new Error('Local clipboard fallback failure');
    fixture.holdNext = fixture.legacy === 'ok';
    return fixture.holdNext;
  }
  document.execCommand = legacyClipboardResult;
}

function installClipboardTimerFixture() {
  const fixture = window.qaRoomCopy;
  const originalTimer = window.setTimeout.bind(window);
  function fixtureTimer(run, delay, ...args) {
    // Hold only the next successful copy's one-second visual flash, then
    // discharge that same production callback once the screenshot is saved.
    if (fixture.holdNext && delay === 1000 && typeof run === 'function') {
      fixture.holdNext = false;
      fixture.delays.push(delay);
      fixture.timer = () => run(...args);
      return originalTimer(() => {}, 0);
    }
    return originalTimer(run, delay, ...args);
  }
  window.setTimeout = fixtureTimer;
}

async function installClipboard(page) {
  await page.evaluate(initializeClipboardFixture);
  await page.evaluate(installLegacyClipboardFixture);
  await page.evaluate(installClipboardTimerFixture);
}

async function run(checkout, label, viewport, renderer) {
  const local = await serverFixture({ checkout });
  const contexts = [];
  const rooms = page => page.locator('#rooms-modal');
  const home = page => page.locator('#view-home');
  const badge = page => page.locator('#topnav-room-copy');
  const copyText = page => page.locator('#system-announcer');
  try {
    async function pageFor(path = '/', seen = []) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
      contexts.push(context);
      await context.route('**/*', route => new URL(route.request().url()).origin === local.url ? route.continue() : route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(13_000);
      page.on('pageerror', err => errors.push({ label, viewport, renderer, error: err.message }));
      page.on('websocket', socket => socket.on('framesent', ({ payload }) => {
        if (typeof payload !== 'string') return;
        const packet = /^42\d*(\[.*\])$/.exec(payload);
        if (!packet) return;
        const [event] = JSON.parse(packet[1]);
        if (event === 'list-rooms' || event === 'leave-room') seen.push(event);
      }));
      await page.clock.setFixedTime(new Date(time));
      await page.goto(local.url + path + '?client=' + renderer, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
      return page;
    }

    async function createRoom(page, visibility, name) {
      await home(page).locator('#open-create-btn').click();
      await rooms(page).locator('#room-create-name').fill(name);
      await rooms(page).locator('[data-vis="' + visibility + '"]').click();
      if (visibility === 'private') await rooms(page).locator('#room-create-code').fill(code.toLowerCase());
      await rooms(page).locator('#room-create-btn').click();
      await expect(page.locator('#setup-start-btn')).toBeVisible();
      await page.locator('#setup-start-btn').click();
      await expect(page.locator('#topnav-turn-label')).toHaveText('LOBBY');
    }

    const observed = page => page.evaluate(() => {
      const fixture = window.qaRoomCopy;
      return {
        modern: fixture.modernCalls, legacy: fixture.legacyCalls, delays: fixture.delays,
        focus: document.activeElement?.id || document.activeElement?.tagName || null,
        remainingHelpers: [...document.querySelectorAll('textarea[readonly]')].filter(element => element.style.position === 'fixed' && element.style.opacity === '0').length,
      };
    });
    async function setClipboard(page, modern, legacy) {
      await page.evaluate(({ modern, legacy }) => Object.assign(window.qaRoomCopy, { modern, legacy }), { modern, legacy });
    }
    async function finishFlash(page) {
      await page.evaluate(() => {
        const fixture = window.qaRoomCopy;
        const done = fixture.timer;
        fixture.timer = null;
        done();
      });
      await expect(badge(page)).not.toHaveClass(/is-copied/);
    }
    async function copyByKeyboard(page) {
      await badge(page).focus();
      await page.keyboard.press('Enter');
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

    const admin = await pageFor('/admin/analytics');
    await expect(admin.locator('#view-admin-analytics')).toBeVisible();
    await admin.locator('#view-admin-analytics [data-top-back="home"]').click();
    await expect(home(admin)).toBeVisible();
    assert.equal(new URL(admin.url()).pathname, '/');

    const publicPage = await pageFor();
    await expect(publicPage.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
    await home(publicPage).locator('#home-alias').fill('PUBLIC QA');
    await createRoom(publicPage, 'public', 'ROUTING QA HALL');
    await expect(badge(publicPage)).toBeDisabled();
    await expect(publicPage.locator('#topnav-room')).toHaveText('PUBLIC');

    const events = [];
    const primary = await pageFor('/', events);
    await expect(primary.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
    await expect(primary.locator('#home-signal-lobbies-value')).toHaveText('1 LOBBY');
    const beforeRefresh = events.filter(event => event === 'list-rooms').length;
    await home(primary).locator('[data-home-signal="sync"]').click();
    await expect.poll(() => events.filter(event => event === 'list-rooms').length).toBe(beforeRefresh + 1);
    await home(primary).locator('[data-home-signal="lobbies"]').click();
    await expect(rooms(primary)).toBeVisible();
    await expect(rooms(primary).locator('#rooms-tab-browse')).toHaveAttribute('aria-selected', 'true');
    await expect(rooms(primary).locator('#rooms-list')).toContainText('ROUTING QA HALL');
    await rooms(primary).locator('#rooms-close').click();
    await expect(rooms(primary)).toBeHidden();
    const roomsTab = home(primary).locator('#home-nav [data-home-tab="rooms"]');
    await roomsTab.click();
    await expect(roomsTab).toHaveAttribute('aria-current', 'page');
    await expect(rooms(primary).locator('#rooms-tab-browse')).toHaveAttribute('aria-selected', 'true');
    await rooms(primary).locator('#rooms-close').click();
    await expect(rooms(primary)).toBeHidden();

    await home(primary).locator('[data-home-signal="entry"]').click();
    await expect(primary.locator('#profile-panel-designs')).toBeVisible();
    await expect(primary.locator('#profile-hero-name')).toBeFocused();
    await primary.locator('#profile-back-btn').click();
    await expect(home(primary)).toBeVisible();
    await home(primary).locator('[data-top-surface="rules"]').click();
    await expect(primary.locator('#view-rules')).toBeVisible();
    await primary.locator('#rules-index-nav [data-rules-section="cash-bank"]').click();
    await expect(primary.locator('#rules-book-page-heading')).toHaveText('Money comes in and goes out');
    await expect(primary.locator('#rules-book-page-heading')).toBeFocused();
    await primary.locator('#view-rules [data-top-back="home"]').click();
    await expect(home(primary)).toBeVisible();

    await home(primary).locator('#home-alias').fill('KEYBOARD QA');
    await createRoom(primary, 'private', 'COPIED QA TABLE');
    await expect(badge(primary)).toHaveAccessibleName('Copy room code ' + code);
    await primary.locator('#panels-btn').click();
    await primary.locator('#game-social-btn').click();
    await expect(primary.locator('#social-modal')).toBeVisible();
    await primary.locator('#social-modal #social-close').click();
    await expect(primary.locator('#social-modal')).toBeHidden();
    await expect(primary.locator('#topnav-room')).toHaveText(code);
    assert.deepEqual(events.filter(event => event === 'leave-room'), []);

    await installClipboard(primary);
    await copyByKeyboard(primary);
    await expect(badge(primary)).toHaveClass(/is-copied/);
    await expect(badge(primary)).toBeFocused();
    await expect(copyText(primary)).toHaveText('ROOM CODE ' + code + ' COPIED');
    const modern = await observed(primary);
    assert.deepEqual(modern, { modern: [code], legacy: [], delays: [1000], focus: 'topnav-room-copy', remainingHelpers: 0 });
    await shot(primary, 'private-room-keyboard-copy-success-flash');
    await finishFlash(primary);

    const legacyEvent = { value: code, readonly: true, selected: [0, code.length] };
    await setClipboard(primary, 'deny', 'ok');
    await copyByKeyboard(primary);
    await expect(badge(primary)).toHaveClass(/is-copied/);
    const rejectedModern = await observed(primary);
    assert.deepEqual(rejectedModern.legacy, [legacyEvent]);
    assert.deepEqual(rejectedModern.modern, [code, code]);
    assert.deepEqual(rejectedModern.delays, [1000, 1000]);
    assert.equal(rejectedModern.remainingHelpers, 0);
    await finishFlash(primary);

    await setClipboard(primary, 'absent', 'ok');
    await copyByKeyboard(primary);
    await expect(badge(primary)).toHaveClass(/is-copied/);
    const absentModern = await observed(primary);
    assert.deepEqual(absentModern.legacy, [legacyEvent, legacyEvent]);
    assert.deepEqual(absentModern.modern, [code, code]);
    assert.equal(absentModern.remainingHelpers, 0);
    await finishFlash(primary);

    await setClipboard(primary, 'deny', 'error');
    await copyByKeyboard(primary);
    await expect(copyText(primary)).toHaveText('ROOM CODE COULD NOT BE COPIED');
    await expect(badge(primary)).not.toHaveClass(/is-copied/);
    const bothDenied = await observed(primary);
    assert.deepEqual(bothDenied.legacy, [legacyEvent, legacyEvent, legacyEvent]);
    assert.deepEqual(bothDenied.modern, [code, code, code]);
    assert.deepEqual(bothDenied.delays, [1000, 1000, 1000]);
    assert.equal(bothDenied.remainingHelpers, 0);
    await expect(primary.locator('#topnav-room')).toHaveText(code);
    behavior.push({ label, viewport, renderer, modern, rejectedModern, absentModern, bothDenied });
    console.log('PASS ' + label + ' ' + renderer + ' ' + viewport.width + 'x' + viewport.height + ': routes, directory/keyboard focus, public guard, async and fallback clipboard, and cleanup');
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
      const [old, candidate] = behavior.slice(-2);
      assert.deepEqual({ ...candidate, label: old.label }, old, 'Compared clipboard behavior differs');
    }
  }
  assert.deepEqual(errors, [], 'Browser emitted application errors');
  assert.equal(git(before, ['rev-parse', 'HEAD']), baseline);
  assert.equal(git(after, ['rev-parse', 'HEAD']), candidate);
  await writeFile(join(output, 'profile-coverage.json'), JSON.stringify({
    before: baseline, after: candidate, fixture: 'disposable localhost guest rooms, clipboard stubs and no outside destinations',
    browser: 'Chromium', browserVersion: browser.version(), day: time, captures, behavior, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
