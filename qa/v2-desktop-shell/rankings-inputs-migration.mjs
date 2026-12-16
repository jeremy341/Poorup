#!/usr/bin/env node
// Disposable public UI and deferred test receipts. Nothing leaves loopback.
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
  out: { type: 'string', default: 'qa-artifacts/desktop-ranking-inputs' },
  width: { type: 'string', multiple: true }, renderer: { type: 'string', multiple: true },
} });
assert.ok(values.before, 'Pass the clean baseline with --before');
const before = resolve(values.before), after = resolve(values.after), out = resolve(values.out);
assert.notEqual(before, after);
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const pinned = { before: git(before, 'rev-parse', 'HEAD'), after: git(after, 'rev-parse', 'HEAD') };
for (const checkout of [before, after]) assert.equal(git(checkout, 'status', '--porcelain', '--untracked-files=no'), '');
const viewports = [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }].filter(v => !values.width || values.width.includes(String(v.width)));
const renderers = ['react', 'legacy'].filter(r => !values.renderer || values.renderer.includes(r));
assert.ok(viewports.length && renderers.length);
await mkdir(out, { recursive: true });

const time = '2026-12-03T17:00:00Z';
const username = 'qa_receipt_olive';
const viewerName = 'OLIVE RECEIPT QA';
const verified = { accountId: 'local-ledger-test', username: 'stable_fixture', displayName: 'LATEST VERIFIED ROW', value: 23, wins: 9, games: 23, color: '#286ea1' };
const rejected = { ...verified, accountId: 'other-test', username: 'outdated_fixture', displayName: 'REPLACED STALE ROW' };
const recovery = { ...verified, displayName: 'RETRY VERIFIED ROW', value: 25, games: 25 };
const captures = [];
const outcomes = [];
const errors = [];
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });

function rankingControls(page) {
  const root = page.locator('#rankings-page-content');
  return {
    root,
    picker: root.locator('[data-ranking-metric]'),
    rows: root.locator('.ranking-row'),
    heading: root.locator('#rankings-page-ledger-title'),
  };
}

async function waitForWire({ page, trace }, expected) {
  await expect.poll(() => page.evaluate(() => window.__rankingInputReceipts.map(({ metric, scope }) => [metric, scope]))).toEqual(expected);
  trace.push({ queue: expected });
}

async function reply({ page, trace }, index, response) {
  const result = await page.evaluate(({ index, response, time }) => {
    const [request] = window.__rankingInputReceipts.splice(index, 1);
    request.ack({ scope: request.scope, metric: request.metric, generatedAt: time, ...response });
    return [request.metric, request.scope];
  }, { index, response, time });
  trace.push({ reply: result, ok: response.success });
}

async function shot({ page, viewport, renderer, build }, key, fixtureOnly = false) {
  const file = `${viewport.width}x${viewport.height}-${renderer}-${build}-${key}.png`;
  await page.mouse.move(1, viewport.height - 1);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.screenshot({ path: join(out, file), animations: 'disabled', caret: 'hide' });
  captures.push({ ...viewport, renderer, build, key, file, fixtureOnly });
}

async function verifyLatestReceipt(scenario) {
  const { page, verified } = scenario;
  const { root, picker, rows, heading } = scenario.controls;
  await page.locator('#home-rankings-tab').click();
  await expect(root).toBeVisible();
  await waitForWire(scenario, [['wins', 'all']]);
  await picker.selectOption('games');
  await waitForWire(scenario, [['wins', 'all'], ['games', 'all']]);
  await expect(picker).toBeFocused();
  await reply(scenario, 0, { success: false, error: 'Superseded wins failure.' });
  await expect(root).toContainText('LOADING VERIFIED RANKINGS');
  await expect(root).not.toContainText('Superseded wins failure.');
  await expect(picker).toBeFocused();
  await reply(scenario, 0, { success: true, metrics: { games: [verified] } });
  await expect(heading).toHaveText('GAMES standings');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(verified.displayName);
  await expect(picker).toBeFocused();
  await shot(scenario, 'latest-receipt-after-superseded-failure');
}

async function verifyDeadlineAndRetry(scenario) {
  const { page, verified, recovery, rejected } = scenario;
  const { root, picker, rows } = scenario.controls;
  await picker.selectOption('rent');
  await waitForWire(scenario, [['rent', 'all']]);
  await page.clock.fastForward(8_050);
  await expect(root.locator('.ranking-error')).toContainText('Rankings sync timed out. Try again. LAST VERIFIED SNAPSHOT SHOWN.');
  await expect(rows.first()).toContainText(verified.displayName);
  await expect(picker).toBeFocused();
  await shot(scenario, 'deadline-with-prior-verified-row');
  await root.locator('[data-ranking-retry]').click();
  await waitForWire(scenario, [['rent', 'all'], ['rent', 'all']]);
  await reply(scenario, 1, { success: true, metrics: { rent: [recovery] } });
  await expect(rows.first()).toContainText(recovery.displayName);
  await reply(scenario, 0, { success: true, metrics: { rent: [rejected] }, scope: 'friends' });
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(recovery.displayName);
  await expect(root).not.toContainText(rejected.displayName);
  await expect(root.locator('.ranking-scopes [data-ranking-scope="all"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(root.locator('.ranking-error')).toHaveCount(0);
}

async function verifyExactLookup(scenario) {
  const { username, viewerName, page } = scenario;
  const { root } = scenario.controls;
  const search = root.locator('[data-ranking-search-input]');
  const form = root.locator('[data-ranking-search-form]');
  await expect(search).toHaveAttribute('aria-describedby', 'rankings-page-search-help');
  await expect(search).toBeVisible();
  await expect(root.locator('[data-ranking-search-toggle]')).toBeHidden();
  await search.fill('qa_receipt');
  await search.press('Enter');
  await expect(form.locator('.rankings-search-results')).toContainText('NO EXACT USERNAME MATCH.');
  await search.fill(username);
  await form.getByRole('button', { name: 'FIND', exact: true }).click();
  const result = form.locator('.ranking-search-result');
  await expect(result).toHaveCount(1);
  await expect(result).toContainText(viewerName);
  await waitForWire(scenario, []);
}

async function mountOverflowFixture(page) {
  await page.evaluate(async () => {
    const { mountResponsiveRankingControls } = await import('/clientResponsiveSocialSurfaces.js');
    const host = document.querySelector('#rankings-page-content');
    const wrap = document.createElement('aside');
    wrap.className = 'rankings-context';
    wrap.style.cssText = 'max-width:640px;margin:12px auto;padding:10px;border:1px solid #57605c;background:#171c1a';
    const lines = Array.from({ length: 8 }, (_, i) => `<div style="line-height:24px">SYNTHETIC SCROLL ITEM ${i + 1}</div>`).join('');
    wrap.innerHTML = `<section class="season-panel"><h3 class="t-label g100">FIXTURE ONLY · RETIRED SEASON SCROLL CUE</h3><div class="season-panel-grid" style="height:56px;overflow:auto;overscroll-behavior:contain">${lines}</div></section>`;
    host.prepend(wrap);
    mountResponsiveRankingControls(host, { pageSurface: true });
  });
}

async function verifyOverflowCue(scenario) {
  const { page, trace } = scenario;
  const { root } = scenario.controls;
  // Seasons no longer render here. Prove the existing compatibility cue
  // with an explicitly labeled, isolated DOM fixture, not a new season UI.
  const panel = root.locator('.rankings-context .season-panel');
  await expect(panel).toHaveCount(0);
  await mountOverflowFixture(page);
  const grid = panel.locator('.season-panel-grid'), cue = panel.locator('[data-season-scroll-cue]');
  await expect(panel).toHaveClass(/is-scrollable/);
  await expect(cue).toBeVisible();
  await expect(cue).toHaveAttribute('aria-hidden', 'true');
  await expect(grid).toHaveAttribute('tabindex', '0');
  await expect(grid).toHaveAttribute('aria-label', 'Season placements and rewards. Scroll within this panel to see all entries.');
  await grid.focus();
  await grid.press('End');
  // Chromium decelerates after End even with reduced motion. Wait for the
  // real keyboard scroll to reach the final row before comparing frames.
  await expect.poll(() => grid.evaluate(node => node.scrollHeight - node.clientHeight - node.scrollTop)).toBe(0);
  trace.push({ seasonKeyboardScroll: await grid.evaluate(node => node.scrollTop) });
  await expect(grid).toBeFocused();
  await shot(scenario, 'fixture-only-overflow-keyboard-cue', true);
  await grid.evaluate(node => {
    node.style.height = 'auto';
    window.visualViewport?.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('resize'));
  });
  await expect(panel).not.toHaveClass(/is-scrollable/);
  await expect(cue).toHaveCount(1);
  await expect(cue).toBeHidden();
  await expect(grid).not.toHaveAttribute('tabindex', '0');
}

async function run(checkout, build, viewport, renderer) {
  const instance = await serverFixture({ checkout });
  const context = await browser.newContext({ viewport, locale: 'en-US', timezoneId: 'UTC', deviceScaleFactor: 1, reducedMotion: 'reduce' });
  try {
    await context.route('**/*', route => new URL(route.request().url()).origin === instance.url ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.clock.install({ time: new Date(time) });
    page.on('pageerror', error => errors.push({ build, viewport, renderer, message: error.message }));
    await page.goto(instance.url + '/?client=' + renderer, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
    await page.locator('#home-profile-tab').click();
    await page.locator('#profile-hero-account-btn').click();
    const account = page.locator('#account-username-input');
    await account.fill(username);
    await expect(page.locator('#account-username-status')).toContainText('Username is available');
    await expect(account).toHaveValue(username);
    await page.locator('#account-display-input').fill(viewerName);
    await page.locator('#account-password-input').fill('Poorup Local Receipts Fixture 21');
    await page.locator('#account-form button[type=submit]').click();
    await expect(page.locator('#account-modal')).toBeHidden();
    await page.locator('#toast-stack .parlor-toast', { hasText: 'Account created.' }).getByRole('button', { name: 'Dismiss notification' }).click();
    await expect.poll(() => page.evaluate(async () => (await (await fetch('/account/session')).json()).account?.username)).toBe(username);
    await page.locator('#profile-back-btn').click();

    // Keep the actual socket and player search implementation. Only queue the
    // existing leaderboard callback so these exact receipt orders can replay.
    await page.evaluate(async () => {
      const { configureSocialSurfaces } = await import('/clientSocialRuntime.js');
      const { emitServer } = await import('/clientSocketAdapter.js');
      window.__rankingInputReceipts = [];
      configureSocialSurfaces({ emitServer(event, payload, ack) {
        if (event === 'get-leaderboard-snapshot') window.__rankingInputReceipts.push({ ...payload, ack });
        else emitServer(event, payload, ack);
      } });
    });
    const trace = [];
    const scenario = { page, build, viewport, renderer, username, viewerName, verified, recovery, rejected, trace };
    scenario.controls = rankingControls(page);
    await verifyLatestReceipt(scenario);
    await verifyDeadlineAndRetry(scenario);
    await verifyExactLookup(scenario);
    await verifyOverflowCue(scenario);
    outcomes.push({ build, ...viewport, renderer, trace, seasonRenderedByProduct: false, exactLookup: true });
    console.log(`PASS ${build} ${renderer} ${viewport.width}x${viewport.height}: stale/current ordering, deadline/retry, exact lookup, picker focus and isolated scroll cue`);
  } finally {
    await context.close();
    await instance.close();
  }
}

try {
  for (const viewport of viewports) for (const renderer of renderers) {
    await run(before, 'before', viewport, renderer);
    await run(after, 'after', viewport, renderer);
    const [prior, next] = outcomes.slice(-2);
    assert.deepEqual(next.trace, prior.trace);
  }
  assert.deepEqual(errors, []);
  assert.equal(pinned.before, git(before, 'rev-parse', 'HEAD'));
  assert.equal(pinned.after, git(after, 'rev-parse', 'HEAD'));
  await writeFile(join(out, 'rankings-inputs.json'), JSON.stringify({ ...pinned, browser: browser.version(), captures, outcomes, errors }, null, 2) + '\n');
} finally {
  await browser.close();
}
