#!/usr/bin/env node
// Use only disposable guest storage. The served Profile UI reads the original
// data shapes without migrating them or proving an achievement was earned.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { expect as baseExpect } from '@playwright/test';
import { chromium } from 'playwright';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 14_000 });
const { values } = parseArgs({ options: {
  checkout: { type: 'string', default: '.' }, output: { type: 'string' },
  width: { type: 'string' }, height: { type: 'string' },
} });
assert(values.output);
const viewport = { width: Number(values.width), height: Number(values.height) };
assert([[1920, 1080], [2560, 1440]].some(([w, h]) => w === viewport.width && h === viewport.height));
const output = resolve(values.output);
await mkdir(output, { recursive: true });
const server = await serverFixture({ checkout: resolve(values.checkout) });
const captures = [], errors = [], warnings = [];
const key = 'poorup.achievements.v1';
const iconHash = 'c10791dfcc04406ba332cb33edc71e7edd3e924f784c01cb3b8797576467708c';
const now = new Date('2026-04-04T12:00:00.000Z');
const dated = {
  'bubble-survivor': '2026-03-29T14:00:00.000Z', 'moral-hazard': '2026-03-31T12:00:00.000Z',
  'treasure-map': '2026-03-09T12:00:00.000Z', 'debt-free': 'undated synthetic text', 'patrol-rookie': null,
};
const versionedRaw = JSON.stringify({ version: 2, records: { ...dated, 'unknown-fixture-id': 'ignore me' } });
const legacyRaw = JSON.stringify(['full-street', 'no-floor', 'patrol-regular', 'unknown-fixture-id', 'full-street']);
let browser, missingBundle = 0;

try {
  browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
  async function seat(label, raw, fallback) {
    const context = await browser.newContext({
      viewport, locale: 'en-US', timezoneId: 'UTC', deviceScaleFactor: 1, reducedMotion: 'reduce', serviceWorkers: 'block',
      storageState: { cookies: [], origins: [{ origin: server.url, localStorage: [{ name: key, value: raw }] }] },
    });
    await context.route('**/*', route => {
      const target = new URL(route.request().url());
      if (target.origin !== server.url) return target.protocol === 'data:' || target.protocol === 'blob:' ? route.continue() : route.abort();
      if (fallback && target.pathname === '/client-v2-dist/entry.js') {
        missingBundle++;
        return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(now);
    page.setDefaultTimeout(14_000);
    page.on('pageerror', err => errors.push([label, err.message]));
    page.on('console', message => {
      if (message.type() === 'warning' && message.text().includes('React client could not start')) warnings.push(label);
    });
    const modules = [], icons = [];
    page.on('response', response => {
      const path = new URL(response.url()).pathname;
      if (['/main.js', '/clientAchievements.js', '/clientProfileAchievements.js'].includes(path)) modules.push([path, response.status()]);
      if (path === '/assets/achievements.svg') icons.push(response);
    });
    async function openCollection() {
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client', fallback ? 'legacy' : 'react');
      await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
      await page.locator('#home-profile-tab').click();
      await page.locator('#profile-tab-achievements').click();
      await expect(page.locator('#achievements-heading')).toBeVisible();
      await page.evaluate(async () => document.fonts.ready);
      assert.deepEqual(modules.splice(0).sort(), [['/clientAchievements.js', 200], ['/clientProfileAchievements.js', 200], ['/main.js', 200]]);
      await expect.poll(() => icons.length).toBeGreaterThan(0);
      const icon = icons.at(-1);
      assert.equal(icon.status(), 200);
      assert.equal(createHash('sha256').update(await icon.body()).digest('hex'), iconHash);
    }
    await page.goto(`${server.url}/?client=react`);
    await openCollection();
    return { page, openCollection };
  }
  async function shot(page, name, selector) {
    await page.bringToFront();
    await page.mouse.move(8, 8);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.locator(selector).screenshot({ path: resolve(output, `${name}.png`), animations: 'disabled', caret: 'hide' });
    captures.push(name);
  }
  const model = page => page.evaluate(async storageKey => {
    const { state } = await import('/clientState.js');
    return {
      guest: !state.account, records: [...state.achievementRecords], unlocked: [...state.unlockedAchievements],
      filters: [state.achievementFilter, state.achievementDateFilter, state.achievementRarityFilter],
      stored: localStorage.getItem(storageKey),
    };
  }, key);
  const card = (page, id) => page.locator(`#achievements-grid [data-achievement-id="${id}"]`);
  const modal = page => page.locator('#achievement-detail-card');
  const date = page => page.locator('#achievement-date-filter');
  const rarity = page => page.locator('#achievement-rarity-filter');
  const category = (page, kind) => page.locator(`#achievements-filters [data-achievement-filter="${kind}"]`);
  const cards = page => page.locator('#achievements-grid [data-achievement-id]').evaluateAll(nodes => nodes.map(node => node.dataset.achievementId));
  async function show(page, id, label) {
    await card(page, id).click();
    await expect(modal(page).locator('#achievement-detail-title')).toHaveText(label);
    await expect(modal(page).locator('svg use')).toHaveAttribute('href', '/assets/achievements.svg#achievement-' + id);
    await expect(page.locator('#achievement-detail-close')).toBeFocused();
  }
  async function close(page, id, useEscape = false) {
    if (useEscape) await page.keyboard.press('Escape');
    else await page.locator('#achievement-detail-close').click();
    await expect(page.locator('#achievement-modal')).toBeHidden();
    await expect(card(page, id)).toBeFocused();
  }

  const react = (await seat('React dated records', versionedRaw, false)).page;
  assert.deepEqual(await model(react), { guest: true, records: Object.entries(dated), unlocked: Object.keys(dated), filters: ['all', 'all', 'all'], stored: versionedRaw });
  await expect(react.locator('#achievements-progress-value')).toHaveText('5/49');
  await expect(react.locator('#achievements-grid')).toHaveAttribute('data-client-renderer', 'react');
  await expect(card(react, 'unknown-fixture-id')).toHaveCount(0);
  await expect(category(react, 'minigame')).toBeHidden();
  await expect(card(react, 'patrol-rookie')).toHaveAttribute('aria-label', /UNLOCKED\. LOCAL UNLOCK/);
  await expect(card(react, 'patrol-regular')).toHaveCount(0);
  await category(react, 'secret').click();
  await rarity(react).selectOption('epic');
  await date(react).selectOption('recent');
  await expect.poll(() => cards(react)).toEqual(['bubble-survivor', 'moral-hazard']);
  await shot(react, '01-react-epic-secrets-filtered-to-recent-records', '#profile-panel-achievements .achievements-panel');
  await show(react, 'moral-hazard', 'MORAL HAZARD');
  await expect(modal(react).locator('.achievement-detail-state')).toHaveText('UNLOCKED');
  await expect(modal(react).locator('.achievement-detail-note')).toHaveText('RECORDED · MAR 31');
  await expect(modal(react).locator('#achievement-detail-description')).toHaveText('Receive a Bank Run bailout while holding an active loan.');
  await shot(react, '02-react-authored-secret-detail-with-recorded-date', '#achievement-detail-card');
  await close(react, 'moral-hazard', true);
  await date(react).selectOption('newest');
  await expect.poll(async () => (await cards(react)).slice(0, 2)).toEqual(['moral-hazard', 'bubble-survivor']);
  await date(react).selectOption('oldest');
  await expect.poll(async () => (await cards(react)).slice(0, 2)).toEqual(['bubble-survivor', 'moral-hazard']);
  const reactAfter = await model(react);
  assert.equal(reactAfter.stored, versionedRaw);
  assert.deepEqual(reactAfter.records, Object.entries(dated));

  const stock = await seat('original legacy IDs', legacyRaw, true);
  const original = stock.page;
  const legacyRecords = [['full-street', null], ['no-floor', null], ['patrol-regular', null]];
  assert.deepEqual(await model(original), { guest: true, records: legacyRecords, unlocked: legacyRecords.map(([id]) => id), filters: ['all', 'all', 'all'], stored: legacyRaw });
  await expect(original.locator('#achievements-progress-value')).toHaveText('3/49');
  await expect(original.locator('#achievements-grid')).not.toHaveAttribute('data-client-renderer', 'react');
  await expect(category(original, 'minigame')).toBeHidden();
  await expect(card(original, 'patrol-regular')).toHaveAttribute('aria-label', /UNLOCKED\. LOCAL UNLOCK/);
  await expect(card(original, 'black-ledger')).toHaveAttribute('aria-label', 'SECRET ACHIEVEMENT, HIDDEN. Open details.');
  await show(original, 'black-ledger', 'SECRET ACHIEVEMENT');
  await expect(modal(original).locator('.achievement-detail-state')).toHaveText('HIDDEN');
  await expect(modal(original).locator('#achievement-detail-description')).toHaveText('The bank closed the book. Something inside kept counting.');
  await expect(modal(original).locator('.achievement-detail-note')).toHaveText('UNLOCK CONDITION HIDDEN');
  await expect(modal(original)).not.toContainText('Survive a curated crisis combination');
  await shot(original, '03-original-unearned-secret-keeps-only-its-clue', '#achievement-detail-card');
  await close(original, 'black-ledger');
  await show(original, 'no-floor', 'NO FLOOR');
  await expect(modal(original).locator('.achievement-detail-state')).toHaveText('UNLOCKED');
  await expect(modal(original).locator('.achievement-detail-note')).toHaveText('RECORDED IN YOUR PARLOR LOG');
  await shot(original, '04-original-legacy-unlock-has-no-invented-date', '#achievement-detail-card');
  await close(original, 'no-floor');
  await date(original).selectOption('recent');
  await expect(original.locator('#achievements-grid')).toHaveText('NO ACHIEVEMENTS IN THIS FILTER.');
  assert.equal((await model(original)).stored, legacyRaw);
  await original.reload({ waitUntil: 'domcontentloaded' });
  await stock.openCollection();
  await expect(card(original, 'no-floor')).toHaveAttribute('aria-label', 'NO FLOOR, UNLOCKED. Open details.');
  assert.deepEqual(await model(original), { guest: true, records: legacyRecords, unlocked: legacyRecords.map(([id]) => id), filters: ['all', 'all', 'all'], stored: legacyRaw });
  assert.equal(missingBundle, 2);
  assert.deepEqual(warnings, ['original legacy IDs', 'original legacy IDs']);
  assert.deepEqual(errors, []);
  const summary = {
    viewport, captures, errors, servedSameEntry: true, missingBundle, originalIconBytes: iconHash,
    matchedDatedFiltersAndBothSorts: true, preservedRecordedDate: true, maskedSecretKeptClueOnly: true,
    originalUndatedBadgeNotGivenADate: true, legacyBadgeRetainedThroughReload: true,
    earlierPatrolRecordsVisibleWhileFeatureHidden: true, viewedAsGuest: true, noFixtureWasRewritten: true,
  };
  await writeFile(resolve(output, 'trace.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(`PASS ${viewport.width}x${viewport.height}: real Profile filters, dated and historical badge details, hidden clue, unchanged storage and original SVG asset.`);
} finally {
  await browser?.close();
  await server.close();
}
