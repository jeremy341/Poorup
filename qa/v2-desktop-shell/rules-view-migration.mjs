#!/usr/bin/env node
// Compare changed Rules reader states without changing any public prose, route or SSR.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { expect as playwrightExpect } from '@playwright/test';
import { RULES_SECTIONS } from '../../public/rulesSections.js';
import { repo, serverFixture } from '../client-parity/fixture.mjs';

const expect = playwrightExpect.configure({ timeout: 12_000 });
const { values } = parseArgs({ options: {
  before: { type: 'string' }, after: { type: 'string', default: repo },
  out: { type: 'string', default: 'qa-artifacts/desktop-rules-view' },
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
const deepSection = 'lobby-settings';
const allAnchors = RULES_SECTIONS.map(chapter => 'rules-' + chapter.id);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];

async function run(checkout, label, viewport, renderer) {
  const local = await serverFixture({ checkout });
  const contexts = [];
  const root = page => page.locator('#rules-page-content');
  const scroller = page => root(page).locator('#rules-book-page-scroll');
  const heading = page => root(page).locator('#rules-book-page-heading');
  const index = page => root(page).getByRole('navigation', { name: 'Rules chapters' });
  const folder = page => index(page).locator('details.rules-more');
  const chapter = (page, id) => index(page).locator(`button[data-rules-section="${id}"]`);
  const footer = page => root(page).locator('.rules-book-page-footer');
  const previous = page => footer(page).locator('button').first();
  const next = page => footer(page).locator('button').last();
  try {
    async function pageFor(javaScriptEnabled = true) {
      const context = await browser.newContext({ viewport, javaScriptEnabled, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
      contexts.push(context);
      await context.route('**/*', route => new URL(route.request().url()).origin === local.url ? route.continue() : route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(13_000);
      if (javaScriptEnabled) await page.clock.setFixedTime(new Date(time));
      page.on('pageerror', err => errors.push({ label, viewport, renderer, error: err.message }));
      return page;
    }

    async function active(page, id, { focused = true } = {}) {
      const selected = RULES_SECTIONS.find(section => section.id === id);
      assert(selected, id);
      await expect(heading(page)).toHaveText(selected.title);
      await expect(chapter(page, id)).toHaveAttribute('aria-current', 'page');
      await expect(index(page).locator('button[aria-current="page"]')).toHaveCount(1);
      await expect(root(page).locator('.rules-book-extra .rules-book-section')).toHaveCount(RULES_SECTIONS.length - 1);
      if (focused) await expect(heading(page)).toBeFocused();
    }

    async function settle(page) {
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].filter(img => img.complete && img.naturalWidth).map(img => img.decode().catch(() => undefined)));
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      });
    }

    async function shot(page, key) {
      const file = [viewport.width + 'x' + viewport.height, renderer, label, key].join('-') + '.png';
      await page.bringToFront();
      await page.locator('#toast-stack .parlor-toast-close').evaluateAll(buttons => buttons.forEach(button => button.click()));
      await page.mouse.move(1, viewport.height - 1);
      await settle(page);
      await page.screenshot({ path: join(output, file), animations: 'disabled', caret: 'hide' });
      captures.push({ ...viewport, label, renderer, state: key, file });
    }

    const noJS = await pageFor(false);
    const nativeURL = local.url + '/rules#rules-' + deepSection;
    await noJS.goto(nativeURL, { waitUntil: 'load' });
    await expect(root(noJS).locator('.rules-book-page-head')).toContainText('FULL RULES · ALL 21 CHAPTERS');
    const nativeAnchors = await root(noJS).locator('.rules-chapter').evaluateAll(nodes => nodes.map(node => node.id));
    assert.deepEqual(nativeAnchors, allAnchors);
    await expect(index(noJS).locator(`a[href="#rules-${deepSection}"]`)).toHaveCount(1);
    // The safe loopback fixture intentionally has no public SEO origin.
    await expect(noJS.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex,nofollow');
    await expect(noJS.locator('link[rel=canonical]')).toHaveCount(0);
    const markdown = await noJS.request.get(local.url + '/rules.md');
    assert.equal(markdown.status(), 404);

    const deep = await pageFor();
    let releaseBundle = () => {};
    try {
      if (renderer === 'react') {
        const bundleGate = new Promise(resolve => { releaseBundle = resolve; });
        await deep.route('**/client-v2-dist/entry.js', async route => {
          await bundleGate;
          await route.continue();
        });
      }
      const url = local.url + '/rules?client=' + renderer + '#rules-' + deepSection;
      await deep.goto(url, { waitUntil: 'commit' });
      if (renderer === 'react') {
        await expect(root(deep).locator('.rules-book-page-head')).toContainText('FULL RULES');
        await expect(root(deep).locator('#rules-' + deepSection)).toHaveClass('rules-chapter');
        releaseBundle();
      }
      await expect(deep.locator('html')).toHaveAttribute('data-poorup-client', renderer);
      await active(deep, deepSection);
      await expect(folder(deep)).toHaveAttribute('open', '');
      await expect(root(deep).locator('.rules-book-page-head')).toHaveCount(0);
      assert.deepEqual((await root(deep).locator('[id^="rules-"]').evaluateAll(nodes => (
        nodes.map(node => node.id).filter(id => id).sort()
      ))).filter(id => allAnchors.includes(id)), [...allAnchors].sort());
      await expect.poll(() => scroller(deep).evaluate((element, chapterId) => {
        const child = element.querySelector('#rules-' + chapterId);
        const delta = child.getBoundingClientRect().top - element.getBoundingClientRect().top;
        return { anchorInReadingPosition: delta >= -1 && delta <= 35, rootScroll: window.scrollY, hash: location.hash };
      }, deepSection)).toEqual({ anchorInReadingPosition: true, rootScroll: 0, hash: '#rules-' + deepSection });
      await shot(deep, 'direct-lobby-settings-anchor-after-bootstrap');
      // Both footer controls use their actual previous/next chapter IDs.
      await expect(previous(deep)).toHaveAccessibleName('PREVIOUS · ACHIEVEMENTS');
      await expect(next(deep)).toHaveAccessibleName('NEXT · RECONNECT & ACCESS');
      await next(deep).focus();
      await deep.keyboard.press('Enter');
      await active(deep, 'reconnect-accessibility');
      await expect.poll(() => scroller(deep).evaluate(element => element.scrollTop)).toBe(0);
      assert.equal(new URL(deep.url()).hash, '#rules-' + deepSection);
      await shot(deep, 'next-footer-reconnect-chapter-refocuses');
    } finally {
      releaseBundle();
    }

    const page = await pageFor();
    const base = local.url + '/?client=' + renderer;
    const home = page.locator('#view-home');
    const openFromHome = async () => {
      await home.locator('[data-top-surface="rules"]').click();
      await expect(page.locator('#view-rules')).toBeVisible();
      await active(page, 'start-here');
    };
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
    await openFromHome();
    await expect(previous(page)).toBeDisabled();
    await expect(previous(page)).toHaveAccessibleName('FIRST CHAPTER');
    await expect(index(page)).toBeVisible();
    await expect(root(page).getByRole('search')).toHaveCount(0);
    await chapter(page, 'board-tiles').click();
    await active(page, 'board-tiles');
    await expect(scroller(page).locator(':scope > .rules-inline-note')).toContainText('STANDARD-40 · 40 SPACES · 10 PER SIDE');
    await chapter(page, 'cash-bank').focus();
    await page.keyboard.press('Enter');
    await active(page, 'cash-bank');
    await expect(folder(page)).not.toHaveAttribute('open', '');
    await folder(page).locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(folder(page)).toHaveAttribute('open', '');
    await expect(folder(page).locator('summary')).toBeFocused();
    await shot(page, 'money-chapter-with-keyboard-expanded-optional-index');

    await chapter(page, 'global-events').focus();
    await page.keyboard.press('Enter');
    await active(page, 'global-events');
    await expect(folder(page)).toHaveAttribute('open', '');
    await expect(footer(page)).toContainText('14 / 21');
    await shot(page, 'optional-global-events-chapter-keeps-index-open');

    await chapter(page, 'rulesets-market').focus();
    await page.keyboard.press('Enter');
    await active(page, 'rulesets-market');
    await expect(next(page)).toBeDisabled();
    await expect(next(page)).toHaveAccessibleName('LAST CHAPTER');
    await expect(footer(page)).toContainText('21 / 21');
    await shot(page, 'last-presets-chapter-has-disabled-next');
    await page.locator('#view-rules [data-top-back="home"]').click();
    await expect(home).toBeVisible();

    // A real local Metro lobby, then the ordinary Home → Rules entry.
    // Leaving the disposable unstarted lobby keeps the last board reference.
    await home.locator('#home-alias').fill('RULES QA');
    await home.locator('#open-create-btn').click();
    const rooms = page.locator('#rooms-modal');
    await rooms.locator('#room-create-name').fill('QA RULES BOARD');
    await rooms.locator('#room-create-visibility-selector [data-vis="private"]').click();
    await rooms.locator('#room-create-code').fill('MANUAL');
    await rooms.locator('#room-create-btn').click();
    await expect(page.locator('#setup-start-btn')).toBeVisible();
    await page.locator('#setup-start-btn').click();
    await expect(page.locator('#topnav-turn-label')).toHaveText('LOBBY');
    const boardOption = page.locator('#lobby-settings-body [data-setting="boardVariant"]');
    await boardOption.selectOption('metro-52');
    await expect(page.locator('#topnav-lobby')).toContainText('METRO-52');
    await page.locator('#brand-home').click();
    await expect(page.locator('#confirm-modal')).toBeVisible();
    await page.locator('#confirm-modal').getByRole('button', { name: 'LEAVE ROOM', exact: true }).click();
    await expect(home).toBeVisible();
    await openFromHome();
    await chapter(page, 'board-tiles').click();
    await active(page, 'board-tiles');
    await expect(scroller(page).locator(':scope > .rules-inline-note')).toContainText('METRO-52 · 52 SPACES · 13 PER SIDE · CORNERS 0/13/26/39 · UP TO 6 PLAYERS');
    await shot(page, 'board-chapter-preserves-native-metro-note');
    console.log('PASS ' + label + ' ' + renderer + ' ' + viewport.width + 'x' + viewport.height + ': public anchors, native no-JavaScript SSR, normal Home Rules, keyboard chapters and actual Metro board note');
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
    before: baseline, after: candidate, fixture: 'public rules on disposable localhost; real guest Metro lobby, no hosted accounts or data',
    browser: 'Chromium', browserVersion: browser.version(), day: time, captures, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
