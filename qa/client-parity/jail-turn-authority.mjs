#!/usr/bin/env node
// Normal browser actions against the real loopback match. Only die faces
// are fixed: three doubles, a guest turn, a $50 fine, another roll and a clean rematch.
import assert from 'node:assert/strict';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const readers = page => page.evaluate(async () => {
  const { state } = await import('/clientState.js');
  const host = state.players.find(player => player.name === 'ALEX');
  const guest = state.players.find(player => player.name === 'MORGAN');
  return {
    phase: state.phase,
    active: state.players[state.turnIndex]?.name,
    busy: state.presentationBusy,
    tileCount: state.serverTiles.length,
    offer: state.pendingBuyTile,
    pos: host?.pos,
    jailed: Boolean(host && state.jail[host.id]),
    cash: host?.cash,
    retired: Boolean(host?.bankrupt),
    guestPos: guest?.pos,
    guestCash: guest?.cash,
  };
});

async function setupTable(seat, board) {
  const host = await seat('ALEX');
  await host.locator('#open-create-btn').click();
  await host.locator('[data-vis=private]').click();
  await host.locator('#room-create-code').fill('JAILQA');
  await expect(host.locator('#room-create-code-status')).toHaveText('READY');
  await host.locator('#room-create-btn').click();
  await host.locator('#setup-start-btn').click();
  await host.locator('[data-setting=boardVariant]').selectOption(board);
  const auction = host.locator('[data-setting=auction]');
  if (await auction.getAttribute('aria-pressed') === 'true') await auction.click();
  await expect(auction).toHaveAttribute('aria-pressed', 'false');
  const guest = await seat('MORGAN');
  await guest.locator('#open-join-btn').click();
  await guest.locator('#room-join').fill('JAILQA');
  await guest.locator('#join-nickname').fill('MORGAN');
  await guest.locator('#join-room-submit').click();
  await guest.locator('#setup-grid [data-app="1"]').click();
  await guest.locator('#setup-start-btn').click();
  await expect(host.locator('#player-list')).toContainText('MORGAN');
  await host.locator('#lobby-start-btn').click();
  return { host, guest };
}

async function play({ width, height, renderer }, { board, size, jail }) {
  const fixture = await serverFixture({ dice: [3, 3, 5, 5, 4, 4, 2, 3, 1, 2] });
  const errors = [], commands = [], pages = [];
  let phase = 'lobby';
  try {
    async function seat(alias) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'en-US' });
      pages.push(page);
      page.on('pageerror', error => errors.push(error.message));
      page.on('websocket', socket => socket.on('framesent', ({ payload }) => {
        if (typeof payload !== 'string' || !/^42\d*\["(?:start-game|roll-dice|end-turn|pay-jail-fine|declare-bankruptcy)"/.test(payload)) return;
        commands.push([alias, JSON.parse(payload.slice(payload.indexOf('[')))[0]]);
      }));
      await page.goto(fixture.url + '/?client=' + renderer);
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
      await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
      await page.locator('#home-alias').fill(alias);
      return page;
    }
    const { host, guest } = await setupTable(seat, board);

    const sync = (page, fields) => expect.poll(() => readers(page)).toMatchObject(fields);
    const both = fields => Promise.all(pages.map(page => sync(page, fields)));
    const roll = page => page.locator('#roll-btn').filter({ hasText: /roll dice/i });
    const end = page => page.locator('#roll-btn').filter({ hasText: /end turn/i });
    async function pass(page, tileIndex) {
      await sync(page, { offer: tileIndex, busy: false });
      await page.locator('#choice-pass:visible,#hud-choice-pass:visible').first().press('Enter');
    }

    phase = 'two doubles leave the roll with the host';
    await both({ tileCount: size, active: 'ALEX' });
    for (const tileIndex of [6, 16]) {
      await roll(host).click();
      await pass(host, tileIndex);
      await both({ active: 'ALEX', pos: tileIndex });
      await expect(roll(host)).toBeEnabled();
    }

    phase = 'third doubles hand off at the right prison';
    await roll(host).click();
    await both({ active: 'MORGAN', pos: jail, jailed: true, cash: 1500 });
    await expect(host.locator('#pay-jail-fine')).toBeHidden();
    await roll(guest).click();
    await pass(guest, 5);
    await end(guest).click();

    phase = 'normal fine and an ordinary subsequent movement';
    await both({ active: 'ALEX', pos: jail, jailed: true, cash: 1500 });
    const fine = host.locator('#pay-jail-fine');
    await expect(fine).toHaveText('PAY $50 TO LEAVE JAIL');
    await fine.press('Enter');
    await both({ active: 'ALEX', pos: jail, jailed: false, cash: 1450 });
    await expect(fine).toBeHidden();
    await roll(host).click();
    await pass(host, jail + 3);
    await end(host).click();
    await both({ active: 'MORGAN', pos: jail + 3, jailed: false, cash: 1450 });

    phase = 'surviving seat starts a clean rematch on the same board';
    await host.locator('#game-retire-btn').click();
    const confirm = host.locator('#bank-retire-confirm');
    await confirm.press('Enter');
    await expect(host.locator('#bank-retire-cancel')).toBeFocused();
    await confirm.press('Enter');
    await expect(guest.locator('#gameover-modal')).toBeVisible();
    await expect(guest.locator('#gameover-card-title')).toContainText('MORGAN');
    await expect(host.locator('#go-rematch')).toBeDisabled();
    await guest.locator('#go-rematch').click();
    await both({ phase: 'playing', tileCount: size, offer: null, pos: 0, cash: 1500,
      guestPos: 0, guestCash: 1500, jailed: false, retired: false });
    await expect(guest.locator('#gameover-modal')).toBeHidden();

    assert.deepEqual(errors, []);
    assert.deepEqual(commands, [
      ['ALEX', 'start-game'], ['ALEX', 'roll-dice'], ['ALEX', 'roll-dice'], ['ALEX', 'roll-dice'],
      ['MORGAN', 'roll-dice'], ['MORGAN', 'end-turn'], ['ALEX', 'pay-jail-fine'],
      ['ALEX', 'roll-dice'], ['ALEX', 'end-turn'], ['ALEX', 'declare-bankruptcy'], ['MORGAN', 'start-game'],
    ]);
    console.log(`PASS ${board} ${renderer} ${width}x${height}: retained doubles, jail at ${jail}, one $50 fine, next roll and clean rematch`);
  } catch (error) {
    console.error(board, width, renderer, phase, commands);
    throw error;
  } finally {
    await Promise.all(pages.map(page => page.close()));
    await fixture.close();
  }
}

try {
  for (const [width, height, renderer] of [[1920, 1080, 'react'], [2560, 1440, 'legacy']]) {
    await play({ width, height, renderer }, { board: 'standard-40', size: 40, jail: 10 });
    await play({ width, height, renderer }, { board: 'metro-52', size: 52, jail: 13 });
  }
} finally {
  await browser.close();
}
