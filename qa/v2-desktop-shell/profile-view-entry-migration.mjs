#!/usr/bin/env node
// From the candidate checkout: POORUP_QA_BROWSER=/path/to/chromium node
// qa/v2-desktop-shell/profile-view-entry-migration.mjs --before /path/to/baseline --out /path/to/evidence
// Real login to a disposable localhost store with fictional completed rounds.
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
  out: { type: 'string', default: 'qa-artifacts/desktop-profile-view-entry' },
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
const owner = actors[1];
const matchId = 'private-table-not-shared';
const state = 'signed-in-private-history-filter-and-detail-after-summary-rerender';
const captures = [], runs = [], errors = [];
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
async function accountSession(page) {
  return page.evaluate(async () => {
    const response = await fetch('/account/session', { credentials: 'include' });
    if (!response.ok) return null;
    const { account } = await response.json();
    return account ? { username: account.username, matches: account.matchHistory?.map(match => match.matchId) } : null;
  });
}

async function shot(page, viewport, label, renderer) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter(img => img.complete && img.naturalWidth).map(img => img.decode().catch(() => undefined)));
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  const file = `${viewport.width}x${viewport.height}-${renderer}-${label}-${state}.png`;
  await page.screenshot({ path: join(output, file), animations: 'disabled', caret: 'hide' });
  captures.push({ ...viewport, label, renderer, state, file });
}

async function verifyGuestHistoryAndLogin({ page, owner }) {
  const historyTab = page.locator('#profile-tab-history');
  const accountTab = page.locator('#profile-tab-account');
  await historyTab.click();
  await expect(page.locator('#profile-history-content')).toContainText('SIGN IN TO KEEP A SERVER-SYNCED ROUND HISTORY.');
  await accountTab.click();
  await page.locator('#account-login-btn').click();
  const form = page.locator('#account-form');
  await form.locator('#account-username-input').fill(owner.username);
  await form.locator('#account-password-input').fill(fixturePassword);
  await form.locator('button[type="submit"]').click();
  await expect(page.locator('#account-modal')).toBeHidden();
  await expect(page.locator('#account-panel-badge')).toHaveText('ACCOUNT ACTIVE');
  await expect(page.locator('#profile-hero-name')).toHaveText(owner.displayName);
  await page.locator('#toast-stack .parlor-toast-close').evaluateAll(buttons => buttons.forEach(button => button.click()));
  const signedIn = await accountSession(page);
  assert.equal(signedIn?.username, owner.username);
  assert(signedIn.matches.includes(matchId), 'The owner obtained a persisted match through the real local session');
  return signedIn;
}

async function verifyOwnerHistoryInteractions(scenario) {
  const { page, owner, signedIn, viewport, label, renderer } = scenario;
  const historyTab = page.locator('#profile-tab-history');
  const history = page.locator('#profile-history-content');
  const rows = history.locator('[data-profile-history-row]');
  const filter = history.locator('[data-profile-history-filter="result:win"]');
  await historyTab.click();
  await expect(rows).toHaveCount(signedIn.matches.length);
  await filter.click();
  await expect(filter).toBeFocused();
  await expect(filter).toHaveAttribute('aria-pressed', 'true');
  await expect(rows).toHaveCount(2);
  const historyRow = history.locator(`[data-profile-history-row="${matchId}"]`);
  const toggle = historyRow.locator('[data-profile-history-toggle]');
  const stableIndex = await historyRow.locator('.profile-history-index').innerText();
  assert.equal(stableIndex, String(signedIn.matches.length).padStart(2, '0'));
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAccessibleName(/Hide details.*WIN/);
  const detail = historyRow.locator('[data-profile-detail-source="owner"]');
  const detailTab = key => detail.locator(`[data-profile-history-detail-tab="${key}"]`);
  await detailTab('summary').focus();
  for (const key of ['players', 'worth', 'economy']) {
    await page.keyboard.press('ArrowRight');
    await expect(detailTab(key)).toBeFocused();
    await expect(detailTab(key)).toHaveAttribute('aria-selected', 'true');
  }
  const economy = detail.getByRole('tabpanel');
  await expect(economy).toContainText('$9,234,567');

  // A real local preference invokes the profile summary wiring from the audio
  // owner. The new row must retain filter, identity, expansion and panel.
  const oldDetail = await detail.elementHandle();
  const sound = page.locator('#profile-sound-toggle-btn');
  const pressed = await sound.getAttribute('aria-pressed');
  await sound.click();
  const soundEnabled = pressed !== 'true';
  await expect(sound).toHaveAttribute('aria-pressed', String(soundEnabled));
  await expect(sound).toBeFocused();
  assert.equal(await oldDetail.evaluate(element => element.isConnected), false);
  await oldDetail.dispose();
  await expect(filter).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(detailTab('economy')).toHaveAttribute('aria-selected', 'true');
  await expect(economy).toContainText('$9,234,567');
  await detail.scrollIntoViewIfNeeded();
  await page.mouse.move(1, viewport.height - 1);
  await shot(page, viewport, label, renderer);
  return { soundEnabled, stableIndex };
}

async function verifyHistoryRetentionAfterRerender(page) {
  const historyTab = page.locator('#profile-tab-history');
  const historyRow = page.locator(`[data-profile-history-row="${matchId}"]`);
  await page.locator('#profile-tab-achievements').click();
  await expect(page.locator('#profile-achievement-count')).not.toBeEmpty();
  await historyTab.click();
  const economyTab = historyRow.locator('[data-profile-detail-source="owner"] [data-profile-history-detail-tab="economy"]');
  await expect(economyTab).toHaveAttribute('aria-selected', 'true');
  await expect(historyRow.getByRole('tabpanel')).toContainText('$9,234,567');
}

async function verifyRestoredHistoryAndPreference({ page, owner, soundEnabled }) {
  const sound = page.locator('#sound-toggle-btn');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
  await expect(page.locator('#home-you-name')).toHaveText(owner.displayName);
  await expect(sound).toHaveAttribute('aria-pressed', String(soundEnabled));
  await page.locator('#home-profile-tab').click();
  await expect(page.locator('#profile-tab-history')).toBeVisible();
}

async function verifyHistorySignOut(page) {
  const accountTab = page.locator('#profile-tab-account');
  const historyTab = page.locator('#profile-tab-history');
  const history = page.locator('#profile-history-content');
  const rows = history.locator('[data-profile-history-row]');
  const sound = page.locator('#profile-sound-toggle-btn');
  await accountTab.click();
  await page.locator('#account-logout-btn').click();
  await expect(page.locator('#account-guest-state')).toBeVisible();
  await expect.poll(() => accountSession(page)).toBeNull();
  await historyTab.click();
  await expect(history).toContainText('SIGN IN TO KEEP A SERVER-SYNCED ROUND HISTORY.');
  await expect(rows).toHaveCount(0);
  // Sign-out deliberately clears player-local settings, including table sound.
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
}

async function run(checkout, label, viewport, renderer) {
  const server = await playerViewFixture(checkout);
  let context;
  try {
    context = await browser.newContext({ viewport, locale: 'en-US', timezoneId: 'UTC', deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await context.route('**/*', route => new URL(route.request().url()).origin === server.url ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(stamp));
    page.on('pageerror', err => errors.push({ label, viewport, renderer, error: err.message }));
    await page.goto(server.url + '/?client=' + renderer, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
    await page.locator('#home-profile-tab').click();
    await expect(page.locator('#view-profile')).toBeVisible();

    const scenario = { page, owner, viewport, label, renderer };
    scenario.signedIn = await verifyGuestHistoryAndLogin(scenario);
    const { soundEnabled, stableIndex } = await verifyOwnerHistoryInteractions(scenario);
    await verifyHistoryRetentionAfterRerender(page);
    await verifyRestoredHistoryAndPreference({ page, owner, soundEnabled });
    await verifyHistorySignOut(page);
    runs.push({ label, renderer, viewport, signedInRows: scenario.signedIn.matches.length, filteredRows: 2, stableIndex,
      detailAfterSummaryRefresh: 'economy', retainedViaAchievements: true, ownerRowsAfterSignOut: 0,
      soundPreferenceRestoredWhileSignedIn: true, soundResetOnSignOut: true });
    console.log(`PASS ${label} ${renderer} ${viewport.width}x${viewport.height}: real local login, owner History, filter and keyboard details, audio-driven shared rerender, Achievements, logout and local preference restore`);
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
    stamp, browser: 'Chromium', browserVersion: browser.version(), fixture: 'real local login, seeded fictional MatchStore, no writes beyond local sign-in/out and a browser preference', captures, runs, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
