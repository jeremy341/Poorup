#!/usr/bin/env node
// Compare actual Profile views on isolated local servers. All records below
// are invented fixtures; never sign into or view an existing account.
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
  out: { type: 'string', default: 'qa-artifacts/desktop-profile-history' },
  width: { type: 'string', multiple: true },
  renderer: { type: 'string', multiple: true },
} });
assert(values.before, 'Pass --before with the exact clean baseline checkout.');
const before = resolve(values.before), after = resolve(values.after), output = resolve(values.out);
assert.notEqual(before, after, 'Baseline and candidate need separate checkouts');
const revision = checkout => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: checkout, encoding: 'utf8' }).trim();
const baseline = revision(before), candidate = revision(after);
for (const checkout of [before, after]) {
  const clean = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: checkout, encoding: 'utf8' });
  assert.equal(clean.trim(), '', 'Capture from committed source trees; ignored build outputs can remain');
}
const viewports = [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }].filter(v => !values.width || values.width.includes(String(v.width)));
const renderers = ['react', 'legacy'].filter(r => !values.renderer || values.renderer.includes(r));
assert(viewports.length > 0 && renderers.length > 0, 'Choose a requested desktop width and renderer');

const ownerId = 'qa_history_owner';
const stamp = '2026-12-02T18:09:00Z';
function round(n, cash, placement, { bankrupt, overrides, board = 'standard-40' } = {}) {
  const ratio = index => (index + 1) / 6;
  return {
    matchId: `round-${n}`, completedAt: `2026-10-${10 + n}T12:00:00.000Z`,
    durationSeconds: 620 + n * 60, roundCount: 6 + n, boardVariant: board,
    result: placement === 1 ? 'WIN' : 'ROUND', rulesetOverrides: overrides || [],
    globalEvents: ['Market Rush'], tradesCompleted: 1, auctionsCompleted: 2,
    casino: [{ accountId: ownerId, net: -10 * n }], market: [{ accountId: ownerId, net: 5 * n }],
    playerContracts: [], netWorthTimeline: Array.from({ length: 6 }, (_, index) => ({
      round: index + 1,
      worth: [Math.round(1500 + (cash - 1500) * ratio(index)), Math.round(1500 + (1000 - cash / 3) * ratio(index))],
    })),
    participants: [
      { accountId: ownerId, displayNameAtMatch: 'MARLOWE', finalPlacement: placement, endingCash: cash, propertyCount: 4, bankrupt: Boolean(bankrupt), itemsHeld: 2 },
      { accountId: 'qa_rival', displayNameAtMatch: 'RIVAL', finalPlacement: placement === 1 ? 2 : 1, endingCash: 500, propertyCount: 2 },
    ],
  };
}
const history = [
  round(5, 900, 1), round(4, 1500, 1),
  round(3, 400, 2, { board: 'metro-52', overrides: [{ key: 'startingCash', value: 2000 }] }),
  round(2, 0, 3, { bankrupt: true }), round(1, 1100, 2),
];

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

    async function shot(key) {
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
    const root = page.locator('#profile-history-content');
    const rows = root.locator('.profile-history-row');
    const count = root.locator('.section-title [role="status"]');
    const filter = value => root.locator(`[data-profile-history-filter="${value}"]`);
    const main = page.locator('.profile-main');
    const top = () => main.evaluate(node => { node.scrollTop = 0; });

    async function fixture(records, ownerRecords, gamesPlayed, subject = null) {
      await page.evaluate(async ({ records, ownerRecords, gamesPlayed, ownerId, subject }) => {
        const { state } = await import('/clientState.js');
        const { renderProfileSummary } = await import('/clientProfileRender.js');
        state.account = { sessionToken: '', account: {
          id: ownerId, username: 'qa_marlowe', displayName: 'MARLOWE', createdAt: '2026-03-01T12:00:00.000Z',
          stats: { gamesPlayed, wins: Math.min(gamesPlayed, 2), bankruptcies: Math.min(gamesPlayed, 1),
            casinoNet: -120, marketProfit: 65, bankLoanRepayments: 1 },
          history: records, matchHistory: ownerRecords,
        } };
        state.profileSubject = subject ? { ...subject, unlockedIds: new Set() } : null;
        renderProfileSummary();
      }, { records, ownerRecords, gamesPlayed, ownerId, subject });
      await expect(page.locator('#profile-hero-state')).toContainText(subject ? 'COMPUTER PLAYER' : 'ACCOUNT PLAYER');
      await top();
    }
    async function rerender() {
      await page.evaluate(async () => (await import('/clientProfileRender.js')).renderProfileHistory());
    }

    await page.locator('#profile-tab-history').click();
    await expect(root).toContainText('SIGN IN TO KEEP A SERVER-SYNCED ROUND HISTORY');
    await shot('guest-empty');
    await fixture([], [], 0);
    await expect(root).toContainText('NO COMPLETED ROUNDS YET');
    await shot('account-empty');

    await fixture(history, history, 9);
    await expect(rows).toHaveCount(5);
    await expect(count).toHaveText('5 OF 9 ROUNDS LISTED');
    await expect(root.locator('.profile-history-strip')).toContainText('2 · 40%');
    await expect(root.locator('.profile-history-strip svg.pc-spark')).toHaveCount(1);
    await expect(rows.nth(1)).toContainText('BEST CASH');
    await shot('owner-overview');

    await filter('result:win').click();
    await expect(rows).toHaveCount(2);
    await expect(filter('result:win')).toBeFocused();
    await expect(count).toHaveText('SHOWING 2 OF 5');
    await expect(rows.first().locator('.profile-history-index')).toHaveText('05');
    await shot('owner-wins-filter');
    await filter('houseRules').click();
    await expect(root.locator('.profile-history-empty')).toContainText('NO ROUNDS MATCH THESE FILTERS.');
    await shot('owner-no-matching-rounds');
    await filter('clear').click();
    await expect(rows).toHaveCount(5);
    await filter('board').selectOption('metro-52');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('METRO-52');
    await expect(rows.first()).toContainText('HOUSE RULES');
    await shot('owner-board-filter');
    await filter('board').selectOption('all');
    await expect(rows).toHaveCount(5);

    await root.locator('[data-profile-history-bulk="expand"]').click();
    await expect(root.locator('.profile-history-details:visible')).toHaveCount(5);
    await root.locator('[data-profile-history-bulk="collapse"]').click();
    await expect(root.locator('.profile-history-details:visible')).toHaveCount(0);
    const toggles = root.locator('.profile-history-toggle');
    await toggles.first().focus();
    await page.keyboard.press('ArrowDown');
    await expect(toggles.nth(1)).toBeFocused();
    await page.keyboard.press('End');
    await expect(toggles.last()).toBeFocused();
    await page.keyboard.press('Home');
    await expect(toggles.first()).toBeFocused();
    await page.keyboard.press('Enter');
    const details = root.locator('#profile-history-details-round-5');
    await expect(details).toBeVisible();
    await expect(toggles.first()).toHaveAttribute('aria-expanded', 'true');
    await details.scrollIntoViewIfNeeded();
    await shot('owner-match-summary');

    const tab = key => details.locator(`[data-profile-history-detail-tab="${key}"]`);
    const select = async key => {
      await tab(key).click();
      await expect(tab(key)).toHaveAttribute('aria-selected', 'true');
      await details.scrollIntoViewIfNeeded();
    };
    await tab('summary').focus();
    await page.keyboard.press('ArrowRight');
    await expect(tab('players')).toBeFocused();
    await expect(tab('players')).toHaveAttribute('aria-selected', 'true');
    await expect(details.locator('.profile-history-player.is-you')).toContainText('YOU');
    await shot('owner-match-players');
    const chart = details.locator('.profile-history-chart');
    await expect(chart.locator('.pc-svg')).toHaveCount(0);
    await select('worth');
    await expect(chart.locator('path.pc-line')).toHaveCount(2);
    await expect(chart.locator('.pc-legend')).toContainText('MARLOWE (you)');
    await expect(chart.locator('.pc-legend')).toContainText('RIVAL');
    await rerender();
    await expect(toggles.first()).toHaveAttribute('aria-expanded', 'true');
    await expect(tab('worth')).toHaveAttribute('aria-selected', 'true');
    await expect(chart.locator('path.pc-line')).toHaveCount(2);
    await details.scrollIntoViewIfNeeded();
    await shot('owner-match-net-worth');
    await chart.focus();
    await page.keyboard.press('ArrowRight');
    await expect(chart.locator('.pc-readout')).toBeVisible();
    await expect(chart.locator('.pc-live')).toContainText('R1');
    await shot('owner-match-net-worth-point');
    await page.keyboard.press('Escape');
    await expect(chart.locator('.pc-readout')).toHaveCount(0);

    await select('economy');
    await expect(chart.locator('.pc-svg')).toHaveCount(0);
    await expect(details.locator('[role="tabpanel"]:visible')).toContainText('ENDING CASH');
    await expect(details.locator('[role="tabpanel"]:visible')).toContainText('-$50');
    await shot('owner-match-economy');
    await select('events');
    await expect(details.locator('[role="tabpanel"]:visible')).toContainText('Market Rush');
    await shot('owner-match-events');

    await page.locator('#profile-tab-stats').click();
    const results = page.locator('[data-profile-stat-tab="results"]');
    const economy = page.locator('[data-profile-stat-tab="economy"]');
    await results.focus();
    await page.keyboard.press('ArrowRight');
    await expect(economy).toBeFocused();
    await expect(economy).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#profile-stat-panel-economy')).toBeVisible();
    await shot('statistics-keyboard-economy');
    await page.locator('#profile-tab-history').click();
    await expect(root).toBeVisible();

    const redacted = [{ completedAt: '2026-10-01T12:00:00.000Z', result: 'WIN', endingCash: 321987 }];
    await fixture(redacted, [], 1);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('DETAILS NOT RECORDED');
    await expect(root).not.toContainText('321,987');
    await expect(root.locator('.profile-history-toggle')).toHaveCount(0);
    await shot('legacy-no-private-details');

    await fixture(history, history, 9, {
      name: 'HOUSE BOT', difficulty: 'table', gamesPlayed: 4, wins: 1,
      matches: [{ completedAt: '2026-09-10', placement: 1, players: 4, events: 2 }],
    });
    await expect(root.locator('.player-profile-match')).toHaveCount(1);
    await expect(root).toContainText('4 PLAYERS · 2 EVENTS');
    await expect(root.locator('.profile-history-chart')).toHaveCount(0);
    await expect(root).not.toContainText('MARLOWE');
    await shot('computer-public-history');

    console.log(`PASS ${label} ${renderer} ${viewport.width}x${viewport.height}: guest/account/legacy/owner histories, filters, keyboard, chart lifecycle, and limited computer history`);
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
  assert.equal(revision(before), baseline);
  assert.equal(revision(after), candidate);
  await writeFile(join(output, 'profile-coverage.json'), JSON.stringify({ before: baseline, after: candidate, stamp, captures, errors }, null, 2));
} finally {
  await browser.close();
}
