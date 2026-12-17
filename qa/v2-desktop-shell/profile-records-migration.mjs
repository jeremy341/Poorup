#!/usr/bin/env node
// Exercise the real Profile statistics and achievement controls on isolated
// loopback servers. Accounts, rounds and badge dates are synthetic fixtures.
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
  before: { type: 'string' },
  after: { type: 'string', default: repo },
  out: { type: 'string', default: 'qa-artifacts/desktop-profile-records' },
  width: { type: 'string', multiple: true },
  renderer: { type: 'string', multiple: true },
} });
assert(values.before, 'Pass --before with the exact clean baseline checkout.');
const before = resolve(values.before), after = resolve(values.after), output = resolve(values.out);
assert.notEqual(before, after, 'Baseline and candidate need separate checkouts');
const git = (checkout, args) => execFileSync('git', args, { cwd: checkout, encoding: 'utf8' }).trim();
const baseline = git(before, ['rev-parse', 'HEAD']), candidate = git(after, ['rev-parse', 'HEAD']);
for (const checkout of [before, after]) {
  assert.equal(git(checkout, ['status', '--porcelain', '--untracked-files=no']), '', 'Capture from committed source trees; ignored build outputs can remain');
}
const viewports = [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }].filter(v => !values.width || values.width.includes(String(v.width)));
const renderers = ['react', 'legacy'].filter(r => !values.renderer || values.renderer.includes(r));
assert(viewports.length > 0 && renderers.length > 0, 'Choose a requested desktop width and renderer');

const stamp = '2026-12-03T17:00:00Z';
const ownerId = 'qa_records_marlowe';
const history = Array.from({ length: 14 }, (_, index) => {
  const n = 14 - index, bankrupt = n === 13;
  return {
    matchId: 'statistics-round-' + n, completedAt: `2026-11-${String(n).padStart(2, '0')}T12:00:00Z`,
    participants: [
      { accountId: 'qa_records_rival', endingCash: 909090, propertyCount: 20 },
      { accountId: ownerId, finalPlacement: n % 2 ? 3 : n % 4 === 0 ? 2 : 1, endingCash: bankrupt ? 0 : 100 + 200 * n, propertyCount: (n % 8) + 1, bankrupt },
    ],
  };
});
const earned = [
  ['first-deed', '2026-12-01T14:00:00Z'],
  ['full-street', '2026-11-21T14:00:00Z'],
  ['41st-tile', '2026-10-19T14:00:00Z'],
  ['patrol-rookie', null],
];

async function profileFixture({ page, kind }) {
  await page.evaluate(async ({ kind, ownerId, history, earned }) => {
    const { state } = await import('/clientState.js');
    const { renderProfileSummary } = await import('/clientProfileRender.js');
    const hasRecords = kind === 'owner';
    state.account = kind === 'guest' ? null : { account: {
      id: ownerId, displayName: 'MARLOWE', username: 'qa_marlowe', createdAt: '2026-03-01T12:00:00Z',
      stats: hasRecords ? {
        gamesPlayed: 17, wins: 7, bankruptcies: 2, casinoNet: -120, marketProfit: 65, bankLoanRepayments: 0,
        eventSurvival: 4, auctionWins: 0, playerLoansGiven: null, patrolVerifiedBest: 125, patrolBest: 900,
      } : {},
      matchHistory: hasRecords ? history : [],
    } };
    state.profileSubject = null;
    state.achievementRecords = new Map(hasRecords ? earned : []);
    state.unlockedAchievements = new Set(state.achievementRecords.keys());
    renderProfileSummary();
  }, { kind, ownerId, history, earned });
  await expect(page.locator('#profile-hero-state')).toContainText(kind === 'guest' ? 'LOCAL PLAYER' : 'ACCOUNT PLAYER');
}

async function expectClientRenderer(target, label, renderer) {
  if (label === 'after' && renderer === 'react') await expect(target).toHaveAttribute('data-client-renderer', 'react');
  else await expect(target).not.toHaveAttribute('data-client-renderer', 'react');
}

async function expectAchievementDialog({ modal, close, detail, label, renderer, title, state }) {
  await expect(modal).toBeVisible();
  await expect(modal).toHaveAttribute('aria-hidden', 'false');
  await expect(close).toBeFocused();
  await expect(modal.getByRole('heading', { name: title })).toBeVisible();
  await expect(modal.locator('.achievement-detail-state')).toHaveText(state);
  await expectClientRenderer(detail, label, renderer);
}

async function shot(page, key, viewport, label, renderer) {
  const file = `${viewport.width}x${viewport.height}-${renderer}-${label}-${key}.png`;
  await page.mouse.move(1, viewport.height - 1);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter(img => img.complete && img.naturalWidth).map(img => img.decode().catch(() => undefined)));
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  await page.screenshot({ path: join(output, file), animations: 'disabled', caret: 'hide' });
  captures.push({ ...viewport, label, renderer, state: key, file });
}

function profileControls(page) {
  const stats = page.locator('#profile-statistics-content');
  const grid = page.locator('#achievements-grid');
  const modal = page.locator('#achievement-modal');
  const buttons = grid.locator('[data-achievement-id]');
  return {
    statsSection: page.locator('#profile-tab-stats'),
    stats,
    statTab: id => stats.locator(`[data-profile-stat-tab="${id}"]`),
    statPanel: id => stats.locator('#profile-stat-panel-' + id),
    record: (panel, title) => panel.locator('.profile-stat-record').filter({ has: page.getByText(title, { exact: true }) }).locator('dd'),
    achievementSection: page.locator('#profile-tab-achievements'),
    grid,
    buttons,
    card: id => grid.locator(`[data-achievement-id="${id}"]`),
    filter: id => page.locator(`[data-achievement-filter="${id}"]`),
    date: page.locator('#achievement-date-filter'),
    rarity: page.locator('#achievement-rarity-filter'),
    progress: page.locator('#achievements-progress-value'),
    modal,
    detail: page.locator('#achievement-detail-card'),
    close: modal.getByRole('button', { name: 'CLOSE DETAILS' }),
    listed: () => buttons.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-achievement-id'))),
  };
}

async function verifyGuestStatistics({ controls, label, renderer, viewport, page }) {
  const { statsSection, stats, statPanel } = controls;
  await statsSection.click();
  await expect(statPanel('results')).toBeVisible();
  await expectClientRenderer(stats, label, renderer);
  await expect(stats.locator('.profile-stats-kpi strong')).toHaveText(['-', '-', '-', '-']);
  await expect(statPanel('results')).toContainText('ACCOUNT HISTORY UNAVAILABLE');
  await expect(statPanel('results')).toContainText('ACCOUNT ONLY');
  await shot(page, 'statistics-guest', viewport, label, renderer);
}

async function verifyGuestAchievements({ controls, label, renderer, viewport, page }) {
  const { achievementSection, grid, buttons, card, filter, progress, modal, detail, close } = controls;
  await achievementSection.click();
  await expect(progress).toHaveText('0/48');
  await expect(grid).toHaveAttribute('aria-label', 'Achievement collection, 48 items');
  await expect(card('first-deed')).toHaveAttribute('aria-label', 'FIRST DEED, LOCKED. Open details.');
  await expect(card('patrol-rookie')).toHaveCount(0);
  await shot(page, 'achievements-guest', viewport, label, renderer);
  await filter('secret').click();
  await expect(filter('secret')).toHaveAttribute('aria-pressed', 'true');
  await expect(buttons).toHaveCount(11);
  await expect(card('41st-tile')).toHaveAttribute('aria-label', 'SECRET ACHIEVEMENT, HIDDEN. Open details.');
  await card('41st-tile').click();
  await expectAchievementDialog({ modal, close, detail, label, renderer, title: 'SECRET ACHIEVEMENT', state: 'HIDDEN' });
  await expect(modal.locator('#achievement-detail-description')).toHaveText('There are forty tiles. You stepped on one more.');
  await expect(modal).not.toContainText('Trigger the hidden movement sequence');
  await expect(modal.locator('.achievement-detail-note')).toHaveText('UNLOCK CONDITION HIDDEN');
  await shot(page, 'achievement-locked-secret', viewport, label, renderer);
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await expect(card('41st-tile')).toBeFocused();
  await filter('all').click();
}

async function verifyEmptyStatistics({ controls, viewport, label, renderer, page }) {
  const { statsSection, stats, statPanel } = controls;
  await statsSection.click();
  await expect(statPanel('results')).toContainText('NO COMPLETED ROUNDS YET');
  await expect(statPanel('results')).toContainText('NO ROUNDS');
  await expect(stats.locator('.profile-stats-kpi strong')).toHaveText(['0', '0', '0%', '0']);
  await shot(page, 'statistics-account-no-rounds', viewport, label, renderer);
}

async function verifyOwnerStatistics({ controls, viewport, label, renderer, page }) {
  const { stats, statTab, statPanel, record } = controls;
  const results = statPanel('results');
  const resultRows = results.locator('.profile-result-row');
  await expect(stats.locator('.profile-stats-kpi strong')).toHaveText(['17', '7', '41%', '2']);
  await expect(resultRows).toHaveCount(12);
  await expect(resultRows.first()).toContainText('NOV 3');
  await expect(resultRows.nth(10)).toContainText('BANKRUPT');
  await expect(resultRows.last()).toContainText('WIN');
  await expect(results).toContainText('$1,407');
  await expect(results).toContainText('$2,900');
  await expect(results).toContainText('14 ROUNDS');
  await expect(results).not.toContainText('909,090');
  await shot(page, 'statistics-owner-results', viewport, label, renderer);

  await statTab('results').focus();
  await page.keyboard.press('ArrowRight');
  await expect(statTab('economy')).toBeFocused();
  await expect(statTab('economy')).toHaveAttribute('aria-selected', 'true');
  const economy = statPanel('economy');
  await expect(economy).toBeVisible();
  await expect(record(economy, 'CASINO NET')).toHaveText('$-120');
  await expect(record(economy, 'MARKET P/L')).toHaveText('$65');
  await expect(record(economy, 'BANK LOANS REPAID')).toHaveText('0');
  await expect(economy).not.toContainText('PATROL');
  await page.keyboard.press('End');
  const activity = statPanel('deals-events');
  await expect(statTab('deals-events')).toBeFocused();
  await expect(statTab('deals-events')).toHaveAttribute('aria-selected', 'true');
  await expect(activity).toBeVisible();
  await expect(record(activity, 'EVENT SURVIVAL')).toHaveText('4');
  await expect(record(activity, 'AUCTION WINS')).toHaveText('0');
  await expect(record(activity, 'LOANS GIVEN')).toHaveText('NOT RECORDED');
  await expect(record(activity, 'EQUITY DEALS')).toHaveText('NOT RECORDED');
  await expect(economy).toBeHidden();
  await shot(page, 'statistics-deals-and-events', viewport, label, renderer);
  await page.keyboard.press('ArrowRight');
  await expect(statTab('results')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(statTab('deals-events')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(statTab('results')).toBeFocused();
  await statTab('economy').click();
  await expect(economy).toBeVisible();
  await page.evaluate(async () => (await import('/clientProfileRender.js')).renderProfileStatistics());
  await expect(results).toBeVisible();
  await expect(economy).toBeHidden();
}

async function verifyOwnerAchievements({ controls, label, renderer, viewport, page }) {
  const { achievementSection, grid, buttons, card, filter, date, rarity, progress, modal, detail, close, listed } = controls;
  const exactDate = 'RECORDED · OCT 19';
  await achievementSection.click();
  await expect(progress).toHaveText('4/49');
  await expect(grid).toHaveAttribute('aria-label', 'Achievement collection, 49 items');
  await expect(card('first-deed')).toHaveClass(/is-unlocked/);
  await expect(card('patrol-rookie')).toContainText('MAY INCLUDE LEGACY OR LOCAL UNLOCKS');
  await shot(page, 'achievements-owner', viewport, label, renderer);

  await date.selectOption('recent');
  assert.deepEqual(await listed(), ['first-deed']);
  await date.selectOption('month');
  assert.deepEqual(await listed(), ['first-deed', 'full-street']);
  await shot(page, 'achievements-last-30-days', viewport, label, renderer);
  await rarity.selectOption('epic');
  await expect(grid).toContainText('NO ACHIEVEMENTS IN THIS FILTER.');
  await expect(progress).toHaveText('4/49');
  await shot(page, 'achievements-empty-filter', viewport, label, renderer);
  await rarity.selectOption('all');
  await date.selectOption('newest');
  assert.deepEqual((await listed()).slice(0, 3), ['first-deed', 'full-street', '41st-tile']);
  await date.selectOption('oldest');
  assert.deepEqual((await listed()).slice(0, 3), ['41st-tile', 'full-street', 'first-deed']);
  await date.selectOption('all');

  await filter('secret').click();
  await rarity.selectOption('mythical');
  await expect(buttons).toHaveCount(3);
  await card('41st-tile').focus();
  await page.keyboard.press('Enter');
  await expectAchievementDialog({ modal, close, detail, label, renderer, title: 'THE 41ST TILE', state: 'UNLOCKED' });
  await expect(modal.locator('#achievement-detail-description')).toHaveText('Trigger the hidden movement sequence, then win the game.');
  await expect(modal.locator('.achievement-detail-note')).toHaveText(exactDate);
  await shot(page, 'achievement-unlocked-secret', viewport, label, renderer);
  await close.click();
  await expect(modal).toBeHidden();
  await expect(card('41st-tile')).toBeFocused();

  await rarity.selectOption('all');
  await filter('all').click();
  await card('patrol-rookie').click();
  await expectAchievementDialog({ modal, close, detail, label, renderer, title: 'PATROL ROOKIE', state: 'UNLOCKED' });
  await expect(modal.locator('.achievement-detail-note')).toHaveText('RECORDED IN YOUR PARLOR LOG · MAY INCLUDE LEGACY OR LOCAL UNLOCKS');
  await shot(page, 'achievement-earned-patrol', viewport, label, renderer);
  await page.mouse.click(viewport.width - 6, viewport.height - 6);
  await expect(modal).toBeHidden();
  await expect(card('patrol-rookie')).toBeFocused();
}

async function verifyComputerAchievements({ page, controls, viewport, label, renderer }) {
  const { statsSection, achievementSection, progress, card } = controls;
  await page.evaluate(async () => {
    const { showComputerProfile } = await import('/clientProfileBindings.js');
    showComputerProfile({ name: 'HOUSE BOT', difficulty: 'table', gamesPlayed: 8, wins: 2, matches: [], unlockedIds: new Set(['null-player']) });
  });
  await expect(statsSection).toBeHidden();
  await achievementSection.click();
  await expect(progress).toHaveText('1/48');
  await expect(card('null-player')).toHaveAttribute('aria-label', 'THE NULL PLAYER, UNLOCKED. Open details.');
  await expect(card('41st-tile')).toHaveAttribute('aria-label', 'SECRET ACHIEVEMENT, HIDDEN. Open details.');
  await expect(card('patrol-rookie')).toHaveCount(0);
  await shot(page, 'achievements-computer', viewport, label, renderer);
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];

async function run(checkout, label, viewport, renderer) {
  const server = await serverFixture({ checkout });
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === server.url ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(stamp));
    page.on('pageerror', err => errors.push({ label, viewport, renderer, error: err.message }));
    await page.goto(server.url + '/?client=' + renderer, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
    await page.locator('#home-alias').fill('MARLOWE');
    await page.locator('#home-profile-tab').click();
    await expect(page.locator('#view-profile')).toBeVisible();

    const controls = profileControls(page);
    const scenario = { page, controls, label, renderer, viewport };
    await verifyGuestStatistics(scenario);
    await verifyGuestAchievements(scenario);
    await profileFixture({ page, kind: 'empty' });
    await verifyEmptyStatistics(scenario);
    await profileFixture({ page, kind: 'owner' });
    await verifyOwnerStatistics(scenario);
    await verifyOwnerAchievements(scenario);
    await verifyComputerAchievements(scenario);
    console.log(`PASS ${label} ${renderer} ${viewport.width}x${viewport.height}: statistics results, keyboard and reset; achievement dates, rarity, secret and legacy details, focus, computer cards`);
  } finally {
    await context.close();
    await server.close();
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
    before: baseline, after: candidate, fixture: 'synthetic owner/computer round statistics and badge records',
    browser: 'Chromium', browserVersion: browser.version(), day: stamp, captures, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
