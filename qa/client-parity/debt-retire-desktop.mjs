#!/usr/bin/env node
// Real table with fixed honest dice. No state injection: the debtor buys two
// deeds, incurs a tax shortfall, uses Holdings to raise cash, then explicitly
// retires. The server owns every amount and the resulting standings.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 20_000 });
const baseline = process.env.POORUP_DEBT_MODAL_BASELINE;
const output = process.env.POORUP_DEBT_MODAL_EVIDENCE;
const widths = process.env.POORUP_DEBT_MODAL_WIDTH ? [Number(process.env.POORUP_DEBT_MODAL_WIDTH)] : [1920,2560];
assert(widths.every(width => width === 1920 || width === 2560));
const dice = [2,3, 1,2, 5,6, 2,3, 4,6, 2,3, 6,6];

const read = page => page.evaluate(async () => {
  const { state } = await import('/clientState.js');
  const player = state.players.find(p => p.name === 'ALEX');
  return {
    cash: player?.cash, position: player?.pos, retired: !!player?.bankrupt,
    debt: player && state.pendingDebt?.playerId === player.serverId ? Number(state.pendingDebt.amountRemaining) : null,
    pendingBuy: state.pendingBuyTile,
    busy: state.presentationBusy,
  };
});

function observeDebtActions(page, alias, intents) {
  page.on('websocket', ws => ws.on('framesent', ({ payload }) => {
    if (typeof payload !== 'string' || !/^42\d*\["(?:purchase-property|decline-property|manage-property|declare-bankruptcy)"/.test(payload)) return;
    const [event, data] = JSON.parse(payload.slice(payload.indexOf('[')));
    intents.push({ alias, event, tileIndex: data?.tileIndex ?? null, action: data?.action ?? null });
  }));
}

async function setupRoom(seat, hostRenderer, guestRenderer) {
  const host = await seat('ALEX', hostRenderer);
  await host.locator('#open-create-btn').click();
  await host.locator('[data-vis=private]').click();
  await host.locator('#room-create-code').fill('DBTQA1');
  await expect(host.locator('#room-create-code-status')).toHaveText('READY');
  await host.locator('#room-create-btn').click();
  await host.locator('#setup-start-btn').click();
  await host.locator('select[data-setting="startingCash"]').selectOption('500');
  const auction = host.locator('[data-setting=auction]');
  if (await auction.getAttribute('aria-pressed') === 'true') await auction.click();
  await expect(auction).toHaveAttribute('aria-pressed','false');
  const guest = await seat('MORGAN', guestRenderer);
  await guest.locator('#open-join-btn').click();
  await guest.locator('#room-join').fill('DBTQA1');
  await guest.locator('#join-nickname').fill('MORGAN');
  await guest.locator('#join-room-submit').click();
  await guest.locator('#setup-grid [data-app="1"]').click();
  await guest.locator('#setup-start-btn').click();
  await expect(host.locator('#player-list')).toContainText('MORGAN');
  await host.locator('#lobby-start-btn').click();
  return { host, guest };
}

function createSeat({ browser, width, height, pages, errors, match, intents }) {
  return async (alias, mode) => {
    const page = await browser.newPage({ viewport: { width, height }, locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'UTC' });
    pages.push(page);
    page.on('pageerror', err => errors.push(err.message));
    observeDebtActions(page, alias, intents);
    await page.goto(match.url + '/?client=' + mode);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(alias);
    return page;
  };
}

async function live(checkout, width, hostRenderer) {
  const height = width === 1920 ? 1080 : 1440;
  const guestRenderer = hostRenderer === 'react' ? 'legacy' : 'react';
  const match = await serverFixture({ checkout, dice, neutralMarket: true });
  const errors = [];
  const intents = [];
  const pages = [];
  let phase = 'lobby';
  const seat = createSeat({ browser, width, height, pages, errors, match, intents });
  const roll = p => p.locator('#roll-btn').filter({ hasText: /roll dice/i });
  const end = p => p.locator('#roll-btn').filter({ hasText: /end turn/i });
  const waitOn = (p, value) => expect.poll(() => read(p)).toMatchObject(value);
  async function purchase(p, tileIndex, buy) {
    await roll(p).click();
    const choice = p.locator(buy ? '#choice-buy:visible,#hud-choice-buy:visible' : '#choice-pass:visible,#hud-choice-pass:visible').first();
    await expect(choice).toBeVisible();
    await waitOn(p, { pendingBuy: tileIndex, busy: false });
    await choice.press('Enter');
    await expect(choice).toBeHidden();
    await end(p).click();
  }
  try {
    const { host, guest } = await setupRoom(seat, hostRenderer, guestRenderer);
    await waitOn(host, { cash: 500 });

    phase = 'normal buy and pass';
    await purchase(host, 5, true);
    await purchase(guest, 3, false);
    await purchase(host, 16, false);
    await purchase(guest, 8, false);
    await purchase(host, 26, true);
    await purchase(guest, 13, false);
    await waitOn(host, { cash: 40, position: 26 });

    phase = 'tax shortfall and safe confirmation';
    await roll(host).click();
    const modal = host.locator('#bankruptcy-modal');
    await waitOn(host, { cash: 0, position: 38, debt: 35, busy: false });
    await expect(modal).toBeVisible();
    await expect(host.locator('#bankruptcy-card-title')).toContainText('$35 due');
    await expect(host.locator('#bank-liquidate')).toBeFocused();
    if (hostRenderer === 'react') await expect(host.locator('#bankruptcy-card')).toHaveAttribute('data-client-renderer','react');
    await host.locator('#bank-declare').press('Enter');
    await expect(host.locator('#bank-declare-cancel')).toBeFocused();
    assert.equal(intents.filter(intent => intent.event === 'declare-bankruptcy').length, 0);
    await host.locator('#bank-declare-cancel').press('Enter');
    await expect(modal).toBeHidden();
    await waitOn(host, { debt: 35, cash: 0 });
    await host.locator('#game-retire-btn').click();
    await host.locator('#bank-liquidate').click();
    await expect(modal).toBeHidden();
    await waitOn(host, { debt: 35 });

    phase = 'mortgage resolves the debt once';
    await host.getByRole('button', { name: 'Manage ACC AIRPORT' }).click();
    await expect(host.locator('#deed-detail-mortgage')).toContainText('MORTGAGE +$100');
    await host.locator('#deed-detail-mortgage').press('Enter');
    await Promise.all([waitOn(host, { debt: null, cash: 65 }), waitOn(guest, { debt: null, cash: 65 })]);
    await host.locator('#deed-detail-close').click();

    phase = 'debt card reuses the mount for voluntary retirement';
    await host.locator('#game-retire-btn').click();
    await expect(modal).toBeVisible();
    await expect(host.locator('#bankruptcy-card-title')).toHaveText('Leave the table?');
    await expect(host.locator('#bank-retire-cancel')).toBeFocused();
    await host.locator('#bank-retire-confirm').press('Enter');
    await expect(host.locator('#bank-retire-cancel')).toBeFocused();
    assert.equal(intents.filter(intent => intent.event === 'declare-bankruptcy').length, 0);
    await host.locator('#bank-retire-confirm').press('Enter');
    await Promise.all([waitOn(host, { retired: true }), waitOn(guest, { retired: true })]);
    await expect(host.locator('#gameover-modal')).toBeVisible();
    await expect(guest.locator('#gameover-modal')).toBeVisible();
    await expect(guest.locator('#gameover-card-title')).toContainText('MORGAN');
    // When the host retires, room authority passes to the remaining seat.
    await expect(guest.locator('#go-rematch')).toBeEnabled();
    await expect(host.locator('#go-rematch')).toBeDisabled();

    assert.deepEqual(errors, [], 'no desktop page errors');
    assert.deepEqual(intents, [
      { alias: 'ALEX', event: 'purchase-property', tileIndex: 5, action: null },
      { alias: 'MORGAN', event: 'decline-property', tileIndex: 3, action: null },
      { alias: 'ALEX', event: 'decline-property', tileIndex: 16, action: null },
      { alias: 'MORGAN', event: 'decline-property', tileIndex: 8, action: null },
      { alias: 'ALEX', event: 'purchase-property', tileIndex: 26, action: null },
      { alias: 'MORGAN', event: 'decline-property', tileIndex: 13, action: null },
      { alias: 'ALEX', event: 'manage-property', tileIndex: 5, action: 'mortgage' },
      { alias: 'ALEX', event: 'declare-bankruptcy', tileIndex: null, action: null },
    ]);
    return { intents, shortfall: 35, afterMortgage: 65, winner: 'MORGAN', rematchHost: 'MORGAN' };
  } catch (error) {
    console.error(width, hostRenderer, 'failed at', phase, 'after commands', intents);
    throw error;
  } finally { await Promise.all(pages.map(page => page.close())); await match.close(); }
}

const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
try {
  const runs = [];
  for (const width of widths) {
    const hostRenderer = width === 1920 ? 'react' : 'legacy';
    const after = await live(undefined, width, hostRenderer);
    const before = baseline ? await live(resolve(baseline), width, hostRenderer) : null;
    if (before) assert.deepEqual(after, before, 'identical authority, commands and cash on both revisions');
    const run = { width, hostRenderer, before, after };
    runs.push(run);
    if (output) {
      await mkdir(output, { recursive: true });
      await writeFile(resolve(output, 'live-debt-' + width + '.json'), JSON.stringify(run, null, 2) + '\n');
    }
    console.log(width, hostRenderer, 'real debt and retirement workflow passed');
  }
  if (output) await writeFile(resolve(output,'live-debt.json'), JSON.stringify(runs, null, 2) + '\n');
} finally { await browser.close(); }
