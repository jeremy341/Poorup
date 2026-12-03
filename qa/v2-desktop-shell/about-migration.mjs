#!/usr/bin/env node
// Compare newly affected About content views through the ordinary browser entry.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { expect as playwrightExpect } from '@playwright/test';
import { repo, serverFixture } from '../client-parity/fixture.mjs';

const expect = playwrightExpect.configure({ timeout: 12_000 });
const { values } = parseArgs({ options: {
  before: { type: 'string' }, after: { type: 'string', default: repo },
  out: { type: 'string', default: 'qa-artifacts/desktop-about' },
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

async function exactContent(checkout) {
  const localImport = module => import(pathToFileURL(join(checkout, module)).href);
  const [{ ABOUT_FAQ, renderAboutContent }, { renderAboutPage }, { aboutMarkdown }, { MUSIC_MANIFEST }] = await Promise.all([
    localImport('public/clientAboutContent.js'), localImport('server/aboutPage.js'),
    localImport('server/seoFiles.js'), localImport('public/clientMusicData.js'),
  ]);
  assert(Object.isFrozen(ABOUT_FAQ));
  const editorial = renderAboutContent();
  const indexed = renderAboutPage({ origin: 'https://poorup-about.invalid', indexPolicy: 'index,follow',
    indexHtml: '<html><head><title>Poorup</title></head><body><!-- about-content --></body></html>' });
  const alternate = aboutMarkdown();
  assert(indexed.includes(editorial));
  assert.match(indexed, /FAQPage/);
  const credited = Object.values(MUSIC_MANIFEST.tracks).filter(track => track.status === 'approved').map(({ title, source, artist, license }) => ({ title, source, artist, license }));
  return { editorial, indexed, alternate, faq: ABOUT_FAQ, credited };
}
const original = await exactContent(before);
const migrated = await exactContent(after);
assert.deepEqual(migrated, original, 'About HTML, indexed SSR/FAQ, Markdown and credited data stay byte-identical');
const digests = Object.fromEntries(['editorial', 'indexed', 'alternate'].map(key => [key, createHash('sha256').update(original[key]).digest('hex')]));
console.log('PASS byte-identical editorial About HTML, indexed server page, and Markdown alternate');

const time = '2026-12-03T19:00:00Z';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];

async function run(checkout, label, viewport, renderer) {
  const local = await serverFixture({ checkout });
  const contexts = [];
  const root = page => page.locator('#about-page-content');
  const contents = page => root(page).getByRole('navigation', { name: 'About sections' });
  const article = page => root(page).locator('.about-document');
  const nativeTitle = 'About Poorup – Free Online Property Trading Board Game';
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
    async function stableMarkup(page) {
      return article(page).evaluate(node => {
        const clone = node.cloneNode(true);
        clone.querySelectorAll('noscript').forEach(element => element.remove());
        return clone.outerHTML;
      });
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
    async function enter(page, button) {
      await button.focus();
      await page.keyboard.press('Enter');
    }
    async function section(page, id) {
      await enter(page, contents(page).locator('a[href="#about-' + id + '"]'));
      const target = root(page).locator('#about-' + id);
      await expect(target).toBeFocused();
      await expect.poll(() => root(page).evaluate(element => ({ scrolled: element.scrollTop > 0, outer: window.scrollY }))).toEqual({ scrolled: true, outer: 0 });
      assert.equal(new URL(page.url()).hash, '');
      return target;
    }
    async function disclosure(page, details) {
      await expect(details).not.toHaveAttribute('open', '');
      const summary = details.locator('summary');
      await enter(page, summary);
      await expect(details).toHaveAttribute('open', '');
      await expect(summary).toBeFocused();
    }

    const noJS = await pageFor(false);
    const directURL = local.url + '/about?client=' + renderer;
    await noJS.goto(directURL, { waitUntil: 'domcontentloaded' });
    await expect(noJS).toHaveTitle(nativeTitle);
    await expect(root(noJS).locator('noscript .about-static-note')).toBeVisible();
    await expect(contents(noJS).locator('a')).toHaveCount(4);
    await expect(root(noJS).locator('.about-question')).toHaveCount(original.faq.length);
    const served = await stableMarkup(noJS);

    const reader = await pageFor();
    await reader.goto(directURL, { waitUntil: 'domcontentloaded' });
    await expect(reader.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(reader).toHaveTitle(nativeTitle);
    await expect(root(reader).getByRole('heading', { name: 'About Poorup' })).toBeVisible();
    assert.equal(await stableMarkup(reader), served, 'direct browser startup keeps server About markup');

    const page = await pageFor();
    await page.goto(local.url + '/?client=' + renderer, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
    await page.locator('#home-menu-btn').click();
    const settings = page.locator('#home-menu');
    await expect(settings).toBeVisible();
    await settings.locator('[data-about-link]').click();
    await expect(page.locator('#view-about')).toBeVisible();
    await expect(page).toHaveTitle('Poorup | About');
    await expect(root(page).getByRole('heading', { name: 'About Poorup' })).toBeFocused();
    assert.equal(new URL(page.url()).pathname, '/about');
    assert.equal(await stableMarkup(page), served, 'in-app About and SSR use the same content');

    const features = await section(page, 'features');
    const steps = features.locator('details.about-basics');
    await disclosure(page, steps);
    await expect(steps.locator('ol > li')).toHaveCount(5);
    await expect(steps.locator('ol > li').last()).toContainText('Outlast the table.');
    await shot(page, 'about-features-expanded-five-step-guide');

    const credits = await section(page, 'credits');
    const tracks = credits.locator('details.about-music-credits');
    await disclosure(page, tracks);
    assert.deepEqual(await tracks.locator('li').evaluateAll(items => items.map(item => ({
      title: item.querySelector('a').textContent, source: item.querySelector('a').getAttribute('href'),
      artist: item.querySelector('span').textContent, license: item.querySelector('small').textContent,
    }))), original.credited);
    for (const link of await tracks.locator('a').all()) {
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
    await shot(page, 'about-credits-expanded-with-approved-licenses');

    const faq = await section(page, 'faq');
    const questions = faq.locator('details.about-question');
    await expect(questions).toHaveCount(original.faq.length);
    await disclosure(page, questions.filter({ hasText: 'Do I need an account to play?' }));
    await disclosure(page, questions.filter({ hasText: 'How many people can play?' }));
    await expect(faq.locator('details[open]')).toHaveCount(2);
    await expect(questions.filter({ hasText: 'How many people can play?' }).locator('p')).toContainText('up to six');
    await shot(page, 'about-faq-access-and-player-count-expanded');

    await page.locator('#view-about [data-about-back]').click();
    await expect(page.locator('#view-home')).toBeVisible();
    await expect(page.locator('#home-menu-btn')).toBeFocused();
    assert.equal(new URL(page.url()).pathname, '/');
    await page.goForward({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#view-about')).toBeVisible();
    await expect(root(page).getByRole('heading', { name: 'About Poorup' })).toBeFocused();
    await expect(faq.locator('details[open]')).toHaveCount(2);

    await reader.locator('#about-page-content .about-rules-link').click();
    await expect(reader.locator('#view-rules')).toBeVisible();
    await expect(reader.locator('#rules-book-page-heading')).toBeFocused();
    console.log('PASS ' + label + ' ' + renderer + ' ' + viewport.width + 'x' + viewport.height + ': same SSR/in-app About, keyboard disclosures/anchors, Back/Forward, Rules entry');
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
    before: baseline, after: candidate, fixture: 'public About via direct route and Home settings in a fresh loopback app; external credit destinations were never opened',
    browser: 'Chromium', browserVersion: browser.version(), day: time, contentSha256: digests, captures, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
