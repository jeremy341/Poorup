#!/usr/bin/env node
// Ordinary desktop turns on both boards. Only die faces are fixed; the real
// server resolves ownership and dice-scaled rent from the players' actions.
import assert from 'node:assert/strict';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const view = (page, index) => page.evaluate(async index => {
  const { state } = await import('/clientState.js');
  const ownerId = state.owners[index];
  return {
    active: state.players[state.turnIndex]?.name,
    owner: state.players.find(player => player.id === ownerId)?.name,
    cash: Object.fromEntries(state.players.map(player => [player.name, player.cash])),
    position: state.players[0]?.pos,
    offer: state.pendingBuyTile,
    busy: state.presentationBusy,
    board: state.boardVariant
  };
}, index);

async function play({ board, width, height, index, pair, expectedRent }) {
  const fixture = await serverFixture({ dice: [2, 3, 2, 3, ...pair, ...pair] });
  const errors = [], contexts = [];
  let phase = 'lobby';
  try {
    async function seat(renderer, name) {
      const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      contexts.push(context);
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        return url.origin === fixture.url || url.protocol === 'data:' || url.protocol === 'blob:'
          ? route.continue() : route.abort();
      });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(fixture.url + '/?client=' + renderer);
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
      await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
      await page.locator('#home-alias').fill(name);
      return page;
    }
    const host = await seat('react', 'ALEX');
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis="private"]').click();
    await host.locator('#room-create-code').fill('RENTQA');
    await expect(host.locator('#room-create-code-status')).toHaveText('READY');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();
    await host.locator('select[data-setting=boardVariant]').selectOption(board);
    const auction = host.locator('[data-setting=auction]');
    if (await auction.getAttribute('aria-pressed') === 'true') await auction.click();
    await expect(auction).toHaveAttribute('aria-pressed', 'false');

    const guest = await seat('legacy', 'MORGAN');
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill('RENTQA');
    await guest.locator('#join-nickname').fill('MORGAN');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('MORGAN');
    await host.locator('#lobby-start-btn').click();

    const sync = (page, fields) => expect.poll(() => view(page, index)).toMatchObject(fields);
    const both = fields => Promise.all([host, guest].map(page => sync(page, fields)));
    const roll = page => page.locator('#roll-btn').filter({ hasText: /roll dice/i }).click();
    const end = page => page.locator('#roll-btn').filter({ hasText: /end turn/i }).click();
    await both({ board, active: 'ALEX', cash: { ALEX: 1500, MORGAN: 1500 } });
    phase = 'decline airport';
    for (const page of [host, guest]) {
      await roll(page);
      await sync(page, { offer: 5, busy: false });
      await page.locator('#choice-pass:visible,#hud-choice-pass:visible').first().click();
      await end(page);
    }
    await both({ active: 'ALEX', cash: { ALEX: 1500, MORGAN: 1500 } });

    phase = 'buy the utility';
    await roll(host);
    await sync(host, { offer: index, position: index, busy: false });
    await host.locator('#choice-buy:visible,#hud-choice-buy:visible').first().click();
    await both({ owner: 'ALEX', cash: { ALEX: 1350, MORGAN: 1500 } });
    await end(host);

    phase = 'reconnect and pay rent';
    await sync(guest, { owner: 'ALEX', active: 'MORGAN' });
    await guest.reload({ waitUntil: 'domcontentloaded' });
    await sync(guest, { owner: 'ALEX', active: 'MORGAN', cash: { ALEX: 1350, MORGAN: 1500 } });
    await roll(guest);
    await sync(guest, { position: index, offer: null, busy: false });
    await both({ owner: 'ALEX', cash: { ALEX: 1350 + expectedRent, MORGAN: 1500 - expectedRent } });
    await end(guest);
    await both({ active: 'ALEX' });
    assert.deepEqual(errors, []);
    console.log(`PASS ${board} ${width}×${height}: reconnected guest rolled ${pair.join('+')} and paid exactly $${expectedRent} to the utility owner`);
  } catch (error) {
    console.error(board, phase, errors);
    throw error;
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await fixture.close();
  }
}

try {
  await play({ board: 'standard-40', width: 1920, height: 1080, index: 12, pair: [3, 4], expectedRent: 28 });
  await play({ board: 'metro-52', width: 2560, height: 1440, index: 15, pair: [4, 6], expectedRent: 40 });
} finally {
  await browser.close();
}
