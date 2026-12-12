#!/usr/bin/env node
// Real two-seat flight journey. The only fixture is the repeatable 2+3 roll;
// lobby settings, property acquisition, fees, turns and flight settlement go
// through the same browser controls and server as a normal match.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const baseline = process.env.POORUP_FLIGHT_BASELINE;
const output = process.env.POORUP_FLIGHT_EVIDENCE;
const modes = (process.env.POORUP_FLIGHT_MODES || 'react,legacy').split(',');
const widths = process.env.POORUP_FLIGHT_WIDTH ? [Number(process.env.POORUP_FLIGHT_WIDTH)] : [1920, 2560];
assert(modes.every(mode => ['react','legacy'].includes(mode)));
assert(widths.every(width => width === 1920 || width === 2560));

const quotes = page => page.evaluate(async () => (await import('/clientState.js')).state.flights.options
  .map(({ tileIndex, fare, basis, affordable }) => ({ tileIndex, fare, basis, affordable })));

const board = page => page.evaluate(async () => {
  const { state } = await import('/clientState.js');
  const airport = state.serverTiles.find(t => Number(t.index) === 5);
  return {
    airports: { dep: airport?.departureFee, arr: airport?.arrivalFee },
    seats: Object.fromEntries(state.players.map(p => [p.name, { cash: p.cash, pos: p.pos }])),
    offer: state.pendingBuyTile,
  };
});

async function live(checkout, mode, width, height) {
  const match = await serverFixture({ checkout, dice: [2,3], neutralMarket: true });
  const errors = [];
  const commands = [];
  const pages = [];
  let phase = 'lobby';
  const pageFor = async alias => {
    const page = await browser.newPage({ viewport: { width, height }, locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'UTC' });
    pages.push(page);
    page.on('pageerror', err => errors.push(err.message));
    page.on('websocket', ws => ws.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string' || !/^42\d*\["(?:set-airport-fees|fly-to-airport)"/.test(payload)) return;
      const [event, data] = JSON.parse(payload.slice(payload.indexOf('[')));
      const { tileIndex, departure, arrival } = data;
      commands.push(departure === undefined && arrival === undefined
        ? { alias, event, tileIndex }
        : { alias, event, tileIndex, ...(departure !== undefined ? { departure } : { arrival }) });
    }));
    await page.goto(match.url + '/?client=' + mode);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(alias);
    return page;
  };
  const roll = page => page.locator('#roll-btn').filter({ hasText: /roll dice/i });
  const end = page => page.locator('#roll-btn').filter({ hasText: /end turn/i });
  const waitingReady = page => expect.poll(() => page.evaluate(async () => (await import('/clientState.js')).state.presentationBusy)).toBe(false);
  const checkSeats = (a,b, expected) => Promise.all([
    expect.poll(() => board(a)).toMatchObject({ seats: expected }),
    expect.poll(() => board(b)).toMatchObject({ seats: expected }),
  ]);

  async function fly(page, tileIndex, fare) {
    await expect(page.locator('#open-flight-desk')).toBeVisible();
    await expect.poll(() => quotes(page)).toContainEqual({ tileIndex, fare, basis: 'departure', affordable: true });
    await page.locator('#open-flight-desk').click();
    await expect(page.locator('#flight-card-title')).toContainText('ACC AIRPORT', { ignoreCase: true });
    if (mode === 'react') await expect(page.locator('#flight-card')).toHaveAttribute('data-client-renderer', 'react');
    const destination = page.locator(`[data-flight-tile="${tileIndex}"]`);
    await destination.press('Enter');
    await expect(destination).toHaveAttribute('aria-checked', 'true');
    await expect(destination).toBeFocused();
    const go = page.locator('#flight-go');
    await expect(go).toHaveText(fare ? 'FLY · $' + fare : 'FLY · FREE');
    await go.press('Enter');
    await expect(page.locator('#flight-modal')).toBeHidden();
  }
  try {
    const host = await pageFor('ALEX');
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis=private]').click();
    await host.locator('#room-create-code').fill('AIRQA1');
    await expect(host.locator('#room-create-code-status')).toHaveText('READY');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();
    const toggle = async (name, value) => {
      const field = host.locator(`[data-setting="${name}"]`);
      if (await field.getAttribute('aria-pressed') !== String(value)) await field.click();
      await expect(field).toHaveAttribute('aria-pressed', String(value));
    };
    await toggle('flights', true);
    await toggle('auction', false);
    const guest = await pageFor('MORGAN');
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill('AIRQA1');
    await guest.locator('#join-nickname').fill('MORGAN');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('MORGAN');
    await host.locator('#lobby-start-btn').click();

    phase = 'buy the origin airport';
    await roll(host).click();
    const buy = host.locator('#choice-buy:visible,#hud-choice-buy:visible').first();
    await expect(buy).toBeVisible();
    await waitingReady(host);
    await buy.click();
    await checkSeats(host, guest, { ALEX: { cash: 1300, pos: 5 }, MORGAN: { cash: 1500, pos: 0 } });

    phase = 'set a departure fee using the deed manager';
    await host.getByRole('button', { name: 'Manage ACC AIRPORT' }).click();
    await host.locator('.deed-detail-airport-details summary').click();
    const departure = host.getByRole('group', { name: 'DEPARTURE fee' });
    await expect(departure.locator('output')).toHaveText('$100');
    await departure.getByRole('button', { name: 'Raise departure fee' }).click();
    await Promise.all([expect.poll(() => board(host)).toMatchObject({ airports: { dep: 110 } }),
      expect.poll(() => board(guest)).toMatchObject({ airports: { dep: 110 } })]);
    await host.locator('#deed-detail-close').click();
    await end(host).click();

    phase = 'guest visits the same airport and pays ordinary rent';
    await roll(guest).click();
    await checkSeats(host, guest, { ALEX: { cash: 1325, pos: 5 }, MORGAN: { cash: 1475, pos: 5 } });
    await waitingReady(guest);
    await end(guest).click();

    phase = 'owner books a free flight';
    await fly(host, 25, 0);
    await checkSeats(host, guest, { ALEX: { cash: 1325, pos: 25 }, MORGAN: { cash: 1475, pos: 5 } });
    await expect.poll(() => board(host)).toMatchObject({ offer: 25 });
    await host.locator('#choice-pass:visible,#hud-choice-pass:visible').first().click();
    await end(host).click();

    phase = 'guest pays the published departure fee';
    await fly(guest, 15, 110);
    await checkSeats(host, guest, { ALEX: { cash: 1435, pos: 25 }, MORGAN: { cash: 1365, pos: 15 } });
    await expect.poll(() => board(guest)).toMatchObject({ offer: 15 });
    assert.deepEqual(errors, [], 'no desktop page errors');
    assert.deepEqual(commands, [
      { alias: 'ALEX', event: 'set-airport-fees', tileIndex: 5, departure: 110 },
      { alias: 'ALEX', event: 'fly-to-airport', tileIndex: 25 },
      { alias: 'MORGAN', event: 'fly-to-airport', tileIndex: 15 },
    ]);
    return { commands, board: await board(guest) };
  } catch (error) {
    console.error(mode, width, 'failed at', phase, 'after commands', commands);
    throw error;
  } finally {
    await Promise.all(pages.map(page => page.close()));
    await match.close();
  }
}

const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
try {
  const results = [];
  for (const width of widths) {
    const height = width === 1920 ? 1080 : 1440;
    for (const mode of modes) {
      const after = await live(undefined, mode, width, height);
      const before = baseline ? await live(resolve(baseline), mode, width, height) : null;
      if (before) assert.deepEqual(after, before, 'identical authority, commands and cash on both revisions');
      const result = { mode, width, height, before, after };
      results.push(result);
      if (output) {
        await mkdir(output, { recursive: true });
        await writeFile(resolve(output, 'live-' + mode + '-' + width + '.json'), JSON.stringify(result, null, 2) + '\n');
      }
      console.log(mode, width, 'real flight workflow passed', after.board);
    }
  }
  if (output) await writeFile(resolve(output, 'live.json'), JSON.stringify(results, null, 2) + '\n');
} finally { await browser.close(); }
