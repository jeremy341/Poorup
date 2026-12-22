#!/usr/bin/env node
// Two ordinary desktop seats buy airports, mortgage one and pay rent.
// Only die faces are fixed; the server computes and charges rent.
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
    guestPosition: state.players[1]?.pos,
    offer: state.pendingBuyTile,
    busy: state.presentationBusy,
    board: state.boardVariant
  };
}, index);

async function enterRoom(seat, hostRenderer, board) {
  const host = await seat(hostRenderer, 'ALEX');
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

  const guest = await seat(hostRenderer === 'react' ? 'legacy' : 'react', 'MORGAN');
  await guest.locator('#join-code-btn').click();
  await guest.locator('#room-join').fill('RENTQA');
  await guest.locator('#join-nickname').fill('MORGAN');
  await guest.locator('#join-room-submit').click();
  await guest.locator('#setup-grid [data-app="1"]').click();
  await guest.locator('#setup-start-btn').click();
  await expect(host.locator('#player-list')).toContainText('MORGAN');
  const ready = guest.locator('#lobby-ready-btn');
  if (await ready.getAttribute('aria-pressed') === 'false') await ready.click();
  await host.locator('#lobby-start-btn').click();
  return { host, guest };
}

async function play({ width, height, hostRenderer }) {
  const board = 'standard-40', index = 15;
  const fixture = await serverFixture({ dice: [2, 3, 1, 2, 4, 6, 6, 6], neutralMarket: true });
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
    const { host, guest } = await enterRoom(seat, hostRenderer, board);
    const sync = (page, fields) => expect.poll(() => view(page, index)).toMatchObject(fields);
    const both = fields => Promise.all([host, guest].map(page => sync(page, fields)));
    const roll = page => page.locator('#roll-btn').filter({ hasText: /roll dice/i }).click();
    const end = page => page.locator('#roll-btn').filter({ hasText: /end turn/i }).click();
    await both({ board, active: 'ALEX', cash: { ALEX: 1500, MORGAN: 1500 } });
    const choose = (page, action) => page.locator(`#choice-${action}:visible,#hud-choice-${action}:visible`).first().click();
    const card = host.locator('#deed-modal');
    const current = card.locator('.deed-detail-row.is-current');
    const open = name => host.getByRole('button', {name: 'Manage ' + name}).click();
    const close = () => card.locator('#deed-detail-close').click();

    phase = 'buy ACC and BKK on consecutive host turns';
    await roll(host);
    await sync(host, { offer: 5, busy: false });
    await choose(host, 'buy');
    await both({ cash: { ALEX: 1300, MORGAN: 1500 } });
    await end(host);
    await roll(guest);
    await sync(guest, { offer: 3, busy: false });
    await choose(guest, 'pass');
    await end(guest);
    await roll(host);
    await sync(host, { offer: 15, position: 15, busy: false });
    await choose(host, 'buy');
    await both({ owner: 'ALEX', cash: { ALEX: 1100, MORGAN: 1500 } });
    await open('BKK AIRPORT');
    await expect(current).toContainText('2 AIRPORTS');
    await expect(current).toContainText('$50');
    await close();

    phase = 'mortgage ACC and compare paused and active deeds';
    await open('ACC AIRPORT');
    await card.locator('#deed-detail-mortgage').click();
    await both({ cash: { ALEX: 1200, MORGAN: 1500 } });
    await expect(card).toContainText('RENT PAUSED');
    await expect(current).toHaveCount(0);
    await close();
    await open('BKK AIRPORT');
    await expect(current).toContainText('1 AIRPORT');
    await expect(current).toContainText('$25');
    await expect(card.locator('.deed-detail-stats')).toContainText('$25');
    await close();

    phase = 'confirm ordinary landing charges $25';
    await end(host);
    await roll(guest);
    await sync(guest, { guestPosition: 15, offer: null, busy: false });
    await both({ cash: { ALEX: 1225, MORGAN: 1475 } });
    assert.deepEqual(errors, []);
    console.log(`PASS ${hostRenderer} ${width}×${height}: mortgage display matched the $25 charged by the server`);
  } catch (error) {
    console.error(board, phase, errors);
    throw error;
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await fixture.close();
  }
}

try {
  for (const [width, height] of [[1920, 1080], [2560, 1440]]) {
    for (const hostRenderer of ['react', 'legacy']) await play({ width, height, hostRenderer });
  }
} finally {
  await browser.close();
}
