#!/usr/bin/env node
// A real game creates both synthetic users' records. The only server fixture
// is honest deterministic dice; registration, privacy, settlement and reads
// use the deployed browser entry and existing isolated loopback server.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 16_000 });
const baseline = process.env.POORUP_PLAYER_STATS_BASELINE;
const output = process.env.POORUP_PLAYER_STATS_EVIDENCE;
const widths = process.env.POORUP_PLAYER_STATS_WIDTH ? [Number(process.env.POORUP_PLAYER_STATS_WIDTH)] : [1920, 2560];
assert(widths.every(width => width === 1920 || width === 2560));
const stamp = new Date('2026-12-03T08:30:00Z');
const actors = {
  owner: { username: 'qa_fallow_quay', name: 'FALLOW QUAY' },
  viewer: { username: 'qa_cinder_ferry', name: 'CINDER FERRY' },
};
const tracked = new Set([
  'account-update', 'get-public-player-card', 'get-match-history', 'purchase-property', 'declare-bankruptcy',
  'send-friend-request', 'send-room-invite', 'block-player', 'report-player',
]);
const modules = ['/clientPlayerView.js', '/clientProfileStatistics.js'];
const modal = page => page.locator('#player-modal');
const card = page => page.locator('#player-card');
const historyButton = page => card(page).locator('[data-player-action="history"]');
const statsRoot = page => page.locator('#profile-statistics-content');
const subTab = (page, id) => statsRoot(page).locator(`[data-profile-stat-tab="${id}"]`);
const subPanel = (page, id) => statsRoot(page).locator(`#profile-stat-panel-${id}`);
const ownAccount = page => page.evaluate(async () => {
  const { state } = await import('/clientState.js');
  const account = state.account?.account;
  return account ? { username: account.username, privacy: account.privacy?.history, rounds: account.stats?.gamesPlayed, wins: account.stats?.wins } : null;
});
const accountCache = page => page.evaluate(() => localStorage.getItem('poorup.account.session.v1'));
const game = page => page.evaluate(async () => {
  const { state } = await import('/clientState.js');
  return {
    phase: state.phase, intentBusy: state.presentationBusy, buyer: state.players.find(seat => seat.id === state.owners[5])?.name,
    seats: Object.fromEntries(state.players.map(seat => [seat.name, seat.cash])), turn: state.players[state.turnIndex]?.name,
  };
});

async function run(browser, checkout, revision, width) {
  const height = width === 1920 ? 1080 : 1440;
  const ownerMode = width === 1920 ? 'react' : 'legacy';
  const viewerMode = ownerMode === 'react' ? 'legacy' : 'react';
  const server = await serverFixture({ checkout, dice: [2, 3], neutralMarket: true });
  const contexts = [], errors = [], wire = [], observations = [], captures = [];
  const directory = output && resolve(output, revision, `${width}x${height}`);
  if (directory) await mkdir(directory, { recursive: true });
  let phase = 'registration';

  function observeProfileMessages(page, role) {
    page.on('websocket', ws => ws.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string' || !/^42\d*\[/.test(payload)) return;
      const [event, data] = JSON.parse(payload.slice(payload.indexOf('[')));
      if (!tracked.has(event)) return;
      wire.push({ role, event, ...(event === 'purchase-property' ? { tile: data?.tileIndex } : {}),
        ...(event === 'get-public-player-card' || event === 'get-match-history' ? { target: data?.accountId } : {}) });
    }));
  }

  async function seat(role, mode) {
    const actor = actors[role];
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce', serviceWorkers: 'block' });
    contexts.push(ctx);
    await ctx.route('**/*', route => {
      const target = new URL(route.request().url());
      return target.origin === server.url || target.protocol === 'data:' || target.protocol === 'blob:' ? route.continue() : route.abort();
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(16_000);
    await page.clock.setFixedTime(stamp);
    const responses = [];
    page.on('response', response => {
      const path = new URL(response.url()).pathname;
      if (modules.includes(path)) responses.push([path, response.status()]);
    });
    page.on('pageerror', err => errors.push([role, err.message]));
    observeProfileMessages(page, role);
    await page.goto(`${server.url}/?client=${mode}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    assert.deepEqual(responses.sort(), modules.map(path => [path, 200]).sort());

    await page.locator('#home-social-tab').click();
    await page.locator('#social-page-content [data-social-action="account"]').click();
    await page.locator('#account-username-input').fill(actor.username);
    await expect(page.locator('#account-username-status')).toContainText('Username is available');
    await page.locator('#account-display-input').fill(actor.name);
    await page.locator('#account-password-input').fill('local-only-' + randomBytes(15).toString('hex'));
    await page.locator('#account-form button[type="submit"]').click();
    await expect(page.locator('#account-modal')).toBeHidden();
    await expect.poll(() => ownAccount(page)).toMatchObject({ username: actor.username, rounds: 0 });
    await page.locator('#view-social [data-top-back="home"]').click();
    await expect(page.locator('#view-home')).toBeVisible();
    return page;
  }

  async function setHistory(page, visibility) {
    await page.locator('#home-profile-tab').click();
    await page.locator('#profile-tab-account').click();
    await page.locator('#account-edit-btn').click();
    await page.locator('select[name="historyVisibility"]').selectOption(visibility);
    if (visibility === 'private') await page.locator('select[name="achievementsVisibility"]').selectOption('private');
    await page.locator('#account-form button[type="submit"]').click();
    await expect(page.locator('#account-modal')).toBeHidden();
    await expect.poll(() => ownAccount(page)).toMatchObject({ privacy: visibility });
    await page.locator('#profile-back-btn').click();
    await expect(page.locator('#view-home')).toBeVisible();
  }

  async function appearance(page, index) {
    await expect(page.locator('#setup-wrap')).toHaveAttribute('aria-hidden', 'false');
    await page.locator(`#setup-grid [data-app="${index}"]`).click();
    await page.locator('#setup-start-btn').click();
    await expect(page.locator('#setup-wrap')).toHaveAttribute('aria-hidden', 'true');
  }

  async function capture(page, label, selector) {
    if (!directory) return;
    await page.bringToFront();
    await page.mouse.move(8, 8);
    await page.evaluate(async () => { await document.fonts.ready; await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
    const bytes = await page.locator(selector).screenshot({ animations: 'disabled', caret: 'hide' });
    const file = `${label}.png`;
    await writeFile(resolve(directory, file), bytes);
    captures.push({ file, sha256: createHash('sha256').update(bytes).digest('hex') });
  }

  async function openOwnerCard(viewer) {
    const social = viewer.locator('#social-page-content');
    // Search sends only this fictitious, locally registered username.
    await social.locator('[data-social-search-input]').fill(actors.owner.username);
    await social.locator('[data-social-search-form] button[type="submit"]').click();
    const target = social.locator('[data-social-search-results] .social-player-row', { hasText: actors.owner.name });
    await expect(target).toHaveCount(1);
    const trigger = target.getByRole('button', { name: 'VIEW' });
    await trigger.press('Enter');
    await expect(modal(viewer)).toBeVisible();
    await expect(viewer.locator('#player-modal-title')).toHaveText(actors.owner.name);
    return trigger;
  }

  try {
    const owner = await seat('owner', ownerMode);
    const viewer = await seat('viewer', viewerMode);
    await setHistory(owner, 'public');
    phase = 'real two-seat Standard round';
    // The local room must be public in application data for shared match
    // projection, but the fixture listens only on disposable loopback.
    await owner.locator('#quick-table-btn').click();
    await appearance(owner, 0);
    await viewer.locator('#quick-table-btn').click();
    await appearance(viewer, 1);
    await expect(owner.locator('#player-list')).toContainText(actors.viewer.name);
    await owner.locator('#lobby-start-btn').click();
    await owner.locator('#roll-btn').filter({ hasText: /roll dice/i }).click();
    await expect.poll(() => game(owner)).toMatchObject({ phase: 'playing', intentBusy: false });
    await owner.locator('#choice-buy:visible,#hud-choice-buy:visible').first().press('Enter');
    await expect.poll(() => game(owner)).toMatchObject({ buyer: actors.owner.name, seats: { [actors.owner.name]: 1300, [actors.viewer.name]: 1500 } });
    await owner.locator('#roll-btn').filter({ hasText: /end turn/i }).click();
    await expect.poll(() => game(viewer)).toMatchObject({ turn: actors.viewer.name });

    phase = 'actual retirement settles two owner-scoped records';
    await viewer.locator('#game-retire-btn').click();
    await expect(viewer.locator('#bank-retire-cancel')).toBeFocused();
    await viewer.locator('#bank-retire-confirm').press('Enter');
    assert.equal(wire.filter(row => row.event === 'declare-bankruptcy').length, 0);
    await viewer.locator('#bank-retire-confirm').press('Enter');
    for (const page of [owner, viewer]) {
      await expect(page.locator('#gameover-modal')).toBeVisible();
      await expect(page.locator('#gameover-card-title')).toContainText(actors.owner.name);
    }
    await expect.poll(() => ownAccount(owner)).toMatchObject({ rounds: 1, wins: 1 });
    await expect.poll(() => ownAccount(viewer)).toMatchObject({ rounds: 1, wins: 0 });
    for (const page of [owner, viewer]) {
      await page.locator('#go-home').click();
      await expect(page.locator('#view-home')).toBeVisible();
    }

    phase = 'projected shared player card and actual match history';
    await viewer.locator('#home-social-tab').click();
    const viewed = await openOwnerCard(viewer);
    await expect(card(viewer).locator('.player-profile-match')).toHaveCount(1);
    await expect(card(viewer)).toContainText('FRIENDS ONLY');
    await expect(card(viewer)).not.toContainText('$1,300');
    await expect(historyButton(viewer)).toBeEnabled();
    await historyButton(viewer).press('Enter');
    await expect(card(viewer)).toContainText('PLAYER RECORD · SHARED VIEW');
    const scope = key => card(viewer).locator(`[data-player-history-scope="${key}"]`);
    const match = card(viewer).locator('.player-history-row');
    await expect(match).toHaveCount(1);
    await expect(match).toContainText('MATCH 01');
    await expect(match).toContainText('WIN');
    await expect(match).toContainText('1 DEEDS');
    const projected = await viewer.evaluate(async () => {
      const { state } = await import('/clientState.js');
      const last = state.selectedPlayerHistory[0];
      return { participantCount: last.participants.length,
        viewersMarked: last.participants.every(row => row.sharedWithViewer === true),
        privateFields: /"(?:accountId|endingCash|bankLoanStatus|bankLoanAmount|loans|contracts|market|casino)"/.test(JSON.stringify(state.selectedPlayerHistory)) };
    });
    assert.deepEqual(projected, { participantCount: 2, viewersMarked: true, privateFields: false });
    await scope('with-me').click();
    await expect(scope('with-me')).toHaveAttribute('aria-selected', 'true');
    await expect(match).toContainText('MATCH 01');
    observations.push({ shared: await match.innerText(), ...projected });
    await capture(viewer, '01-viewer-shared-history-with-me', '#player-card');
    await scope('global').click();
    await expect(card(viewer)).toContainText('NO MATCHES IN THIS HISTORY VIEW.');
    await card(viewer).locator('#player-modal-back').click();
    await expect(historyButton(viewer)).toBeEnabled();
    await viewer.keyboard.press('Escape');
    await expect(modal(viewer)).toBeHidden();
    await expect(viewed).toBeFocused();

    phase = 'private card disables history while preserving regular controls';
    await setHistory(owner, 'private');
    await openOwnerCard(viewer);
    await expect(historyButton(viewer)).toBeDisabled();
    await expect(card(viewer)).toContainText('NO PUBLIC MATCHES YET.');
    await expect(card(viewer)).toContainText('PRIVATE');
    await expect(card(viewer).locator('[data-player-action="friend"]')).toBeEnabled();
    await expect(card(viewer).locator('.player-history-row')).toHaveCount(0);
    observations.push({ privacyCard: await card(viewer).innerText() });
    await capture(viewer, '02-viewer-private-history-disabled', '#player-card');
    await viewer.locator('#player-modal-close').click();
    await expect(modal(viewer)).toBeHidden();

    phase = 'private owner Statistics retains recorded values and keyboard state';
    await owner.locator('#home-profile-tab').click();
    await owner.locator('#profile-tab-stats').click();
    await expect(statsRoot(owner)).toBeVisible();
    if (ownerMode === 'react') await expect(statsRoot(owner)).toHaveAttribute('data-client-renderer', 'react');
    else await expect(statsRoot(owner)).not.toHaveAttribute('data-client-renderer', 'react');
    // These four figures sit on the Overview card only; Statistics does not repeat them.
    await expect(owner.locator('#profile-stat-games, #profile-stat-wins, #profile-stat-rate, #profile-stat-bankruptcies')).toHaveText(['1', '1', '100%', '0']);
    await expect(statsRoot(owner).locator('.profile-personal-record strong')).toHaveText(['$1,300', '$1,300', '1', '1 ROUNDS']);
    await expect(statsRoot(owner).locator('.profile-result-row strong')).toHaveText('WIN');
    assert.doesNotMatch(await statsRoot(owner).innerHTML(), /qa_fallow_quay|qa_cinder_ferry|CINDER FERRY|\$1,500|sessionToken/);
    const cache = await accountCache(owner);
    assert(cache && !/sessionToken|logoutToken|local-only-/.test(cache));
    await subTab(owner, 'results').focus();
    for (const [from, key, to] of [
      ['results', 'ArrowRight', 'economy'], ['economy', 'End', 'deals-events'],
      ['deals-events', 'ArrowLeft', 'economy'], ['economy', 'Home', 'results'],
    ]) {
      await subTab(owner, from).press(key);
      await expect(subTab(owner, to)).toBeFocused();
      await expect(subTab(owner, to)).toHaveAttribute('aria-selected', 'true');
      await expect(subTab(owner, to)).toHaveAttribute('tabindex', '0');
      await expect(subTab(owner, from)).toHaveAttribute('tabindex', '-1');
      await expect(subPanel(owner, to)).toBeVisible();
      await expect(subPanel(owner, from)).toBeHidden();
      if (to === 'economy') await expect(subPanel(owner, to).locator('dd')).toHaveText(['$0', '$0', '0']);
      if (to === 'deals-events') await expect(subPanel(owner, to).locator('dd')).toHaveText(['0', '0', '0', '0']);
    }
    assert.equal(await accountCache(owner), cache);
    observations.push({ privateOwner: await statsRoot(owner).innerText(), cacheUnchanged: true });
    await capture(owner, '03-private-owner-statistics-keyboard-results', '#profile-statistics-content');

    assert.deepEqual(errors, []);
    assert.deepEqual(wire, [
      { role: 'owner', event: 'account-update' }, { role: 'owner', event: 'purchase-property', tile: 5 },
      { role: 'viewer', event: 'declare-bankruptcy' },
      { role: 'viewer', event: 'get-public-player-card', target: actors.owner.username },
      { role: 'viewer', event: 'get-match-history', target: actors.owner.username },
      { role: 'owner', event: 'account-update' },
      { role: 'viewer', event: 'get-public-player-card', target: actors.owner.username },
    ]);
    const semantic = { viewport: { width, height }, ownerMode, viewerMode, wire, observations, errors };
    if (directory) await writeFile(resolve(directory, 'trace.json'), JSON.stringify({ ...semantic, captures }, null, 2) + '\n');
    console.log(`PASS ${revision} ${width}x${height}: live completed match, shared-to-private Player Card, unchanged private owner Statistics via ${ownerMode}.`);
    return semantic;
  } catch (error) {
    console.error(revision, width, phase, { wire, errors });
    throw error;
  } finally {
    await Promise.all(contexts.map(ctx => ctx.close()));
    await server.close();
  }
}

const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
try {
  for (const width of widths) {
    const before = baseline && await run(browser, resolve(baseline), 'before', width);
    const after = await run(browser, process.cwd(), 'after', width);
    if (before) assert.deepEqual(after, before);
  }
} finally { await browser.close(); }
