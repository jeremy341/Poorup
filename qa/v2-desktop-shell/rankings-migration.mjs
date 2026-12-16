#!/usr/bin/env node
// Compare the ordinary Home → Rankings UI with bounded synthetic ledger replies.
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
  out: { type: 'string', default: 'qa-artifacts/desktop-rankings' },
  width: { type: 'string', multiple: true }, renderer: { type: 'string', multiple: true },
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
const username = 'qa_ledger_olive';
const viewerName = 'OLIVE LEDGER';

function rankingFixture(viewer) {
  const players = Array.from({ length: 23 }, (_, i) => ({
    accountId: i === 12 ? viewer.id : 'rank-fixture-' + i,
    username: i === 12 ? username : `qa_rank_${i + 1}`,
    displayName: i === 12 ? viewerName : `LEDGER PLAYER ${String(i + 1).padStart(2, '0')}`,
    wins: 24 - i, games: 31 + i,
    trend: { direction: i % 3 === 0 ? 'up' : i % 3 === 1 ? 'down' : 'flat', delta: i % 3 === 0 ? 2 : i % 3 === 1 ? -1 : 0 },
    color: ['#286ea1', '#d74438', '#35a653', '#d9a62f'][i % 4],
  }));
  return {
    wins: players.map((row, i) => ({ ...row, value: 24 - i })),
    rate: players.map((row, i) => ({ ...row, value: 76 - i })),
    market: players.map((row, i) => ({ ...row, value: 6_200 - i * 537 })),
  };
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];

async function verifyPagingAndRefresh({ ranks, reply, heading, rows, paging, previous, shot, next, picker }) {
  await expect(ranks).toContainText('LOADING VERIFIED RANKINGS');
  await reply('wins', 'all');
  await expect(heading).toHaveText('WINS standings');
  await expect(rows).toHaveCount(10);
  await expect(rows.first()).toContainText('LEDGER PLAYER 01');
  await expect(rows.first()).toContainText('TREND UP · +2');
  await expect(ranks.locator('.rankings-hero-stats')).toContainText('#13');
  await expect(ranks.locator('.rankings-hero-stats')).toContainText('12 · WINS');
  await expect(paging).toContainText('PAGE 1 OF 3 · 23 PLAYERS');
  await expect(previous).toBeDisabled();
  await shot('wins-first-page-self-outside');

  await next.click();
  await expect(next).toBeFocused();
  await expect(paging).toContainText('PAGE 2 OF 3 · 23 PLAYERS');
  await expect(rows).toHaveCount(10);
  await expect(rows.nth(2)).toContainText(viewerName);
  await expect(rows.nth(2).locator('.ranking-place')).toHaveText('13');
  await shot('wins-second-page-self-row');
  await next.click();
  await expect(previous).toBeFocused();
  await expect(next).toBeDisabled();
  await expect(rows).toHaveCount(3);
  await expect(paging).toContainText('PAGE 3 OF 3 · 23 PLAYERS');

  await picker.selectOption('market');
  await expect(picker).toBeFocused();
  await expect(heading).toHaveText('MARKET PROFIT standings');
  await expect(paging).toContainText('PAGE 1 OF 3 · 23 PLAYERS');
  await expect(rows.first().locator('.ranking-value')).toHaveText('$6,200');
  await expect(ranks.locator('[data-ranking-status]')).toHaveText('REFRESHING… LAST VERIFIED SNAPSHOT SHOWN.');
  await shot('market-refresh-retains-verified-rows');
  await reply('market', 'all', { success: false, error: 'Fixture ledger temporarily unavailable.' });
  await expect(picker).toBeFocused();
  await expect(ranks.locator('.ranking-error')).toContainText('Fixture ledger temporarily unavailable. LAST VERIFIED SNAPSHOT SHOWN.');
  await expect(ranks).toContainText('STALE · LAST SYNC');
  await expect(rows.first().locator('.ranking-value')).toHaveText('$6,200');
  await shot('market-stale-after-error');
  await ranks.locator('[data-ranking-retry]').click();
  await reply('market', 'all');
  await expect(ranks.locator('.ranking-error')).toHaveCount(0);
}

async function verifyKeyboardAndScopes({ ranks, page, step, reply, heading, rows, shot, scope, metrics }) {
  const stage = ranks.locator('[data-ranking-stage]');
  await stage.focus();
  await page.keyboard.press('Home');
  await expect(step(-1)).toBeFocused();
  await reply('wins', 'all');
  // The existing snapshot redraw replaces step buttons, whereas a select
  // change explicitly retains the picker. Test the direction before ACK.
  await stage.focus();
  await page.keyboard.press('ArrowRight');
  await expect(step(1)).toBeFocused();
  await reply('rate', 'all');
  await expect(heading).toHaveText('WIN RATE standings');
  await expect(rows.first().locator('.ranking-value')).toHaveText('76%');
  await shot('rate-keyboard-and-percent');

  await scope('month').click();
  await reply('rate', 'month', { success: true, metrics: { rate: [] } });
  await expect(scope('month')).toHaveAttribute('aria-pressed', 'true');
  await expect(ranks).toContainText('NO VERIFIED MATCHES IN THE LAST 30 DAYS.');
  await expect(rows).toHaveCount(0);
  await shot('empty-thirty-day-scope');
  await ranks.getByRole('button', { name: 'SHOW ALL-TIME RANKINGS' }).click();
  await reply('rate', 'all');
  await expect(rows).toHaveCount(10);

  await scope('friends').click();
  await reply('rate', 'friends', { success: true, metrics: { rate: metrics.rate.slice(0, 2) } });
  await expect(scope('friends')).toHaveAttribute('aria-pressed', 'true');
  await expect(rows).toHaveCount(2);
  await expect(ranks.locator('.rankings-hero-stats')).toContainText('NOT RANKED YET');
  await shot('friends-scope-viewer-unranked');
}

async function verifyExactPlayerLookup({ ranks, shot, page }) {
  const searchToggle = ranks.locator('[data-ranking-search-toggle]');
  const input = ranks.locator('[data-ranking-search-input]');
  const form = ranks.locator('[data-ranking-search-form]');
  // Desktop renders the native search field directly. Its disclosure is
  // reserved for the existing narrower layout, outside this desktop test.
  await expect(searchToggle).toBeHidden();
  await expect(input).toBeVisible();
  await input.fill('qa_ledger');
  await form.getByRole('button', { name: 'FIND', exact: true }).click();
  await expect(form.locator('.rankings-search-results')).toContainText('NO EXACT USERNAME MATCH.');
  await shot('exact-lookup-no-prefix-match');
  await input.fill(username);
  await form.getByRole('button', { name: 'FIND', exact: true }).click();
  const publicResult = form.locator('.ranking-search-result');
  await expect(publicResult).toHaveCount(1);
  await expect(publicResult).toContainText(viewerName);
  await shot('exact-lookup-public-account');
  await publicResult.click();
  const playerCard = page.locator('#player-modal');
  await expect(playerCard).toBeVisible();
  await expect(playerCard).toContainText(viewerName);
  await playerCard.locator('#player-modal-close').click();
  await expect(playerCard).toBeHidden();
}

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

    // One ordinary registration on the real loopback service. The actual
    // exact-username lookup and its player card keep real socket routes.
    await page.locator('#home-profile-tab').click();
    await page.locator('#profile-hero-account-btn').click();
    const accountName = page.locator('#account-username-input');
    await expect(accountName).toBeFocused();
    await accountName.fill(username);
    await page.locator('#account-display-input').fill(viewerName);
    await page.locator('#account-password-input').fill('Poorup Loopback Fixture 21');
    await expect(page.locator('#account-username-status')).toContainText('Username is available');
    await page.locator('#account-form button[type=submit]').click();
    await expect(page.locator('#account-modal')).toBeHidden();
    const toast = page.locator('#toast-stack .parlor-toast', { hasText: 'Account created.' });
    await toast.getByRole('button', { name: 'Dismiss notification' }).click();
    const getViewer = () => page.evaluate(async () => {
      const response = await fetch('/account/session', { credentials: 'include' });
      if (!response.ok) return null;
      const { account } = await response.json();
      return account && { id: account.id, username: account.username };
    });
    await expect.poll(getViewer).toMatchObject({ username });
    const viewer = await getViewer();

    const metrics = rankingFixture(viewer);
    await page.evaluate(async () => {
      const { configureSocialSurfaces } = await import('/clientSocialSurfaces.js');
      const { emitServer } = await import('/clientSocketAdapter.js');
      window.__rankingLedgerQueue = [];
      configureSocialSurfaces({
        emitServer(event, payload, ack) {
          if (event === 'get-leaderboard-snapshot') window.__rankingLedgerQueue.push({ payload, ack });
          else emitServer(event, payload, ack);
        },
      });
    });
    async function reply(metric, scope, snapshot = { success: true, metrics }) {
      await expect.poll(() => page.evaluate(() => window.__rankingLedgerQueue.map(item => item.payload))).toEqual([{ metric, scope }]);
      await page.evaluate(({ metric, scope, snapshot, stamp }) => {
        const { ack } = window.__rankingLedgerQueue.shift();
        ack({ ...snapshot, metric, scope, generatedAt: stamp });
      }, { metric, scope, snapshot, stamp });
    }

    await page.locator('#profile-back-btn').click();
    await expect(page.locator('#view-home')).toBeVisible();
    await page.locator('#home-rankings-tab').click();
    await expect(page.locator('#view-rankings')).toBeVisible();
    const ranks = page.locator('#rankings-page-content'), rows = ranks.locator('.ranking-row');
    const picker = ranks.locator('[data-ranking-metric]');
    const step = direction => ranks.locator(`[data-ranking-step="${direction}"]`);
    const scope = value => ranks.locator(`.ranking-scopes [data-ranking-scope="${value}"]`);
    const next = ranks.locator('[data-ranking-page="1"]'), previous = ranks.locator('[data-ranking-page="-1"]');
    const heading = ranks.locator('#rankings-page-ledger-title');
    const paging = ranks.locator('.ranking-pagination');
    await verifyPagingAndRefresh({ ranks, reply, heading, rows, paging, previous, shot, next, picker });

    await verifyKeyboardAndScopes({ ranks, page, step, reply, heading, rows, shot, scope, metrics });

    await verifyExactPlayerLookup({ ranks, shot, page });
    assert.equal(await page.evaluate(() => window.__rankingLedgerQueue.length), 0);
    console.log(`PASS ${label} ${renderer} ${viewport.width}x${viewport.height}: Rankings pagination, native picker/arrow focus, scopes, stale/retry, real exact lookup and public card`);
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
    before: baseline, after: candidate, fixture: 'synthetic public ledger replies and one disposable account on loopback', browser: 'Chromium',
    browserVersion: browser.version(), day: stamp, captures, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
