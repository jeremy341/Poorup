#!/usr/bin/env node
// Real two-seat browser game. Only the two die rolls and the first slot of
// each fresh deck are fixed; card moves, rewards and purchase go through the server.
import assert from 'node:assert/strict';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 20_000 });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const read = (page, destination) => page.evaluate(async index => {
  const { state } = await import('/clientState.js');
  const owner = state.owners[index];
  return {
    active: state.players[state.turnIndex]?.name,
    busy: state.presentationBusy,
    tileCount: state.serverTiles.length,
    offer: state.pendingBuyTile,
    owner: state.players.find(player => player.id === owner)?.name ?? null,
    seats: Object.fromEntries(state.players.map(player => [player.name, { pos: player.pos, cash: player.cash }])),
  };
}, destination);

async function play({ width, height, renderer }, { board, size, destination }) {
  const fixture = await serverFixture({ dice: [3, 4, 1, 1], cardIndex: 0 });
  const errors = [], pages = [], reveals = { ALEX: [], MORGAN: [] };
  let phase = 'lobby';
  try {
    async function seat(alias) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'en-US' });
      pages.push(page);
      page.on('pageerror', error => errors.push(error.message));
      page.on('websocket', socket => socket.on('framereceived', ({ payload }) => {
        if (typeof payload === 'string' && payload.startsWith('42["card-reveal",')) reveals[alias].push(JSON.parse(payload.slice(2))[1]);
      }));
      await page.goto(fixture.url + '/?client=' + renderer);
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
      await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
      await page.locator('#home-alias').fill(alias);
      return page;
    }
    const host = await seat('ALEX');
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis=private]').click();
    await host.locator('#room-create-code').fill('CARDQA');
    await expect(host.locator('#room-create-code-status')).toHaveText('READY');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();
    await host.locator('[data-setting=boardVariant]').selectOption(board);
    const auction = host.locator('[data-setting=auction]');
    if (await auction.getAttribute('aria-pressed') === 'true') await auction.click();
    await expect(auction).toHaveAttribute('aria-pressed', 'false');
    const guest = await seat('MORGAN');
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill('CARDQA');
    await guest.locator('#join-nickname').fill('MORGAN');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('MORGAN');
    await host.locator('#lobby-start-btn').click();

    const sync = (page, fields) => expect.poll(() => read(page, destination)).toMatchObject(fields);
    const both = fields => Promise.all(pages.map(page => sync(page, fields)));
    const roll = page => page.locator('#roll-btn').filter({ hasText: /roll dice/i });
    const end = page => page.locator('#roll-btn').filter({ hasText: /end turn/i });
    async function dismissReveal(page, deck, card) {
      await expect(page.locator('#card-reveal article')).toHaveAttribute('data-deck', deck);
      await expect(page.locator('#card-reveal-title')).toHaveText(card);
      await expect(page.locator('#card-reveal-ok')).toBeFocused();
      await page.locator('#card-reveal-ok').press('Enter');
      await expect(page.locator('#card-modal')).toBeHidden();
    }

    phase = 'Surprise advances the host to the correct board tile';
    await both({ tileCount: size, active: 'ALEX' });
    await roll(host).click();
    await dismissReveal(host, 'chance', 'Advance to Marina Bay');
    await sync(host, { offer: destination, busy: false });
    await both({ seats: { ALEX: { pos: destination, cash: 1500 } } });
    await host.locator('#choice-buy:visible,#hud-choice-buy:visible').first().press('Enter');
    await both({ owner: 'ALEX', seats: { ALEX: { pos: destination, cash: 1100 } } });
    await end(host).click();

    phase = 'Treasure pays the guest once and preserves the doubles roll';
    await roll(guest).click();
    await dismissReveal(guest, 'chest', 'Advance to Start and collect $200');
    await both({ active: 'MORGAN', owner: 'ALEX', seats: { ALEX: { cash: 1100 }, MORGAN: { pos: 0, cash: 1700 } } });
    await expect(roll(guest)).toBeEnabled();

    assert.deepEqual(errors, []);
    assert.deepEqual(reveals.ALEX, [{ tileIndex: 7, text: 'Advance to Marina Bay', action: 'moveTo', cash: 0 }]);
    assert.deepEqual(reveals.MORGAN, [{ tileIndex: 2, text: 'Advance to Start and collect $200', action: 'collectStart', cash: 200 }]);
    console.log(`PASS ${board} ${renderer} ${width}x${height}: private Surprise to tile ${destination}, ordinary deed purchase, and private $200 Treasure`);
  } catch (error) {
    console.error(board, width, renderer, phase, reveals);
    throw error;
  } finally {
    await Promise.all(pages.map(page => page.close()));
    await fixture.close();
  }
}

try {
  for (const [width, height, renderer] of [[1920, 1080, 'react'], [2560, 1440, 'legacy']]) {
    await play({ width, height, renderer }, { board: 'standard-40', size: 40, destination: 39 });
    await play({ width, height, renderer }, { board: 'metro-52', size: 52, destination: 48 });
  }
} finally {
  await browser.close();
}
