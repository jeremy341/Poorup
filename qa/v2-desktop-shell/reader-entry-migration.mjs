#!/usr/bin/env node
// From the candidate checkout: POORUP_QA_BROWSER=/path/to/chromium node
// qa/v2-desktop-shell/reader-entry-migration.mjs --before /path/to/baseline --out /path/to/evidence
// Route/focus/markup evidence only; visible reader states were captured earlier.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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
  out: { type: 'string', default: 'qa-artifacts/desktop-reader-entry' },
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
const initial = 'wallet-items', next = 'loans';
const anchors = RULES_SECTIONS.map(section => `rules-${section.id}`).sort();
const runs = [], errors = [];
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const markupHash = async locator => createHash('sha256').update(await locator.evaluate(node => node.innerHTML)).digest('hex');

async function run(checkout, label, viewport, renderer) {
  const server = await serverFixture({ checkout });
  let context;
  try {
    context = await browser.newContext({ viewport, locale: 'en-US', timezoneId: 'UTC', deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await context.route('**/*', route => new URL(route.request().url()).origin === server.url ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(13_000);
    await page.clock.setFixedTime(new Date(stamp));
    page.on('pageerror', err => errors.push({ label, viewport, renderer, error: err.message }));
    const initialAddress = `/rules?client=${renderer}#rules-${initial}`;
    await page.goto(server.url + initialAddress, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    const rules = page.locator('#rules-page-content');
    const ruleHeading = rules.locator('#rules-book-page-heading');
    const index = rules.getByRole('navigation', { name: 'Rules chapters' });
    const optional = index.locator('details.rules-more');
    const location = () => page.evaluate(() => window.location.pathname + window.location.search + window.location.hash);
    const active = id => index.locator(`button[data-rules-section="${id}"][aria-current="page"]`);
    const readAnchors = () => rules.locator('[id^="rules-"]').evaluateAll((nodes, ids) => nodes.map(node => node.id).filter(id => ids.includes(id)).sort(), anchors);
    await expect(ruleHeading).toHaveText('Keep, use, or sell an item');
    await expect(ruleHeading).toBeFocused();
    await expect(active(initial)).toHaveCount(1);
    await expect(optional).toHaveAttribute('open', '');
    assert.deepEqual(await readAnchors(), anchors);
    const initialMarkup = await markupHash(rules);
    await page.evaluate(() => { window.qaPublicReaderDocument = document; });
    const sameDocument = () => page.evaluate(() => window.qaPublicReaderDocument === document);

    const advance = rules.locator(`.rules-book-page-footer [data-rules-section="${next}"]`);
    await expect(advance).toHaveAccessibleName('NEXT · BANK LOANS');
    await advance.press('Enter');
    await expect(ruleHeading).toHaveText('Borrow when you need cash');
    await expect(ruleHeading).toBeFocused();
    await expect(active(next)).toHaveCount(1);
    await expect(optional).toHaveAttribute('open', '');
    assert.equal(await location(), initialAddress, 'chapter changes preserve the original document fragment');
    const nextMarkup = await markupHash(rules);

    const settings = page.locator('#view-rules [data-settings-toggle]');
    await settings.press('Enter');
    await page.locator('#view-rules [data-settings-menu] [data-about-link]').press('Enter');
    const about = page.locator('#about-page-content');
    const aboutHeading = about.locator('#about-heading');
    await expect(aboutHeading).toBeFocused();
    assert.equal(await location(), '/about');
    assert.equal(await sameDocument(), true);
    const aboutTitle = await page.title();
    const contents = about.getByRole('navigation', { name: 'About sections' });
    const faq = about.locator('#about-faq');
    await contents.locator('a[href="#about-faq"]').press('Enter');
    await expect(faq).toBeFocused();
    assert.equal(await location(), '/about', 'section jumps preserve the public About route');
    const question = faq.locator('details.about-question').filter({ hasText: 'Do I need an account to play?' });
    const summary = question.locator('summary');
    await summary.press('Enter');
    await expect(summary).toBeFocused();
    await expect(question).toHaveAttribute('open', '');
    const aboutExpandedMarkup = await markupHash(about);

    await page.locator('#view-about [data-about-back]').press('Enter');
    await expect(ruleHeading).toBeVisible();
    await expect(ruleHeading).toHaveText('Borrow when you need cash');
    await expect(active(next)).toHaveCount(1);
    assert.equal(await location(), initialAddress);
    assert.equal(await sameDocument(), true);
    assert.deepEqual(await readAnchors(), anchors);
    assert.equal(await markupHash(rules), nextMarkup);
    // Same-document fragment traversal can apply its own focus after popstate.
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const rulesReturnFocus = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
    await page.goForward();
    await expect(aboutHeading).toBeFocused();
    await expect(question).toHaveAttribute('open', '');
    assert.equal(await location(), '/about');
    assert.equal(await sameDocument(), true);
    assert.equal(await markupHash(about), aboutExpandedMarkup);
    runs.push({ label, viewport, renderer, initialAddress, initial, next, ruleAnchors: anchors.length, aboutTitle,
      initialMarkup, nextMarkup, aboutExpandedMarkup, rulesReturnFocus, aboutForwardFocus: 'about-heading',
      faqPreserved: true, documentRetained: true });
    console.log(`PASS ${label} ${renderer} ${viewport.width}x${viewport.height}: direct Rules anchor, keyboard chapter, About FAQ, Back/Forward, unchanged HTML and focus`);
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
  await writeFile(join(output, 'reader-entry-coverage.json'), JSON.stringify({ before: baseline, after: candidate,
    stamp, browser: 'Chromium', browserVersion: browser.version(),
    fixture: 'public content on isolated localhost; no browser reload, application state injection, accounts, or external navigation', runs, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
