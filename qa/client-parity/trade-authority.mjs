// Two normal desktop clients, real loopback server and no seeded game state.
import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const width = Number(process.env.POORUP_TRADE_WIDTH || 1920);
assert([1920, 2560].includes(width), 'Use a supported desktop width.');
const height = width === 1920 ? 1080 : 1440;
const server = await serverFixture({ dice: [2, 3] });
let browser;
const errors = [], actions = [];

const projection = page => page.evaluate(async () => {
  const { state } = await import('/clientState.js');
  const ownerId = state.owners[5];
  return {
    cash: Object.fromEntries(state.players.map(player => [player.name, player.cash])),
    airportOwner: state.players.find(player => player.id === ownerId)?.name
  };
});

async function seat(mode) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('websocket', socket => socket.on('framesent', ({ payload }) => {
    if (typeof payload !== 'string') return;
    if (/^42\d*\["(?:propose|counter|respond)-trade"/.test(payload)) {
      actions.push(JSON.parse(payload.slice(payload.indexOf('['))));
    }
  }));
  await page.goto(server.url + '/?client=' + mode);
  await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
  await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
  return page;
}

try {
  browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
  const host = await seat(width === 1920 ? 'react' : 'legacy');
  const guest = await seat(width === 1920 ? 'legacy' : 'react');
  await host.locator('#home-alias').fill('ALEX');
  await host.locator('#open-create-btn').click();
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill('TRADE5');
  await expect(host.locator('#room-create-code-status')).toHaveText('READY');
  await host.locator('#room-create-btn').click();
  await host.locator('#setup-start-btn').click();

  await guest.locator('#home-alias').fill('MORGAN');
  await guest.locator('#open-join-btn').click();
  await guest.locator('#room-join').fill('TRADE5');
  await guest.locator('#join-nickname').fill('MORGAN');
  await guest.locator('#join-room-submit').click();
  await guest.locator('#setup-grid [data-app="1"]').click();
  await guest.locator('#setup-start-btn').click();
  await host.locator('#player-list').getByRole('button', { name: /MORGAN/i }).waitFor();
  await host.locator('#lobby-start-btn').click();

  await host.locator('#roll-btn').filter({ hasText: /roll dice/i }).click();
  const buy = host.locator('#choice-buy:visible,#hud-choice-buy:visible').first();
  await expect(buy).toBeVisible();
  await expect.poll(() => host.evaluate(async () => (await import('/clientState.js')).state.presentationBusy)).toBe(false);
  await buy.click();
  const before = { cash: { ALEX: 1300, MORGAN: 1500 }, airportOwner: 'ALEX' };
  await expect.poll(() => projection(host)).toEqual(before);
  await host.locator('#roll-btn').filter({ hasText: /end turn/i }).click();
  await guest.locator('#roll-btn').filter({ hasText: /roll dice/i }).waitFor();

  await host.locator('#tab-holdings').click();
  await host.getByRole('button', { name: 'Trade with MORGAN' }).click();
  await host.locator('#trade-card [data-side="me"][data-deed="5"]').click();
  await host.locator('#trade-their-cash').fill('250');
  await host.locator('#trade-send').click();
  await expect(guest.locator('#offer-modal')).toBeVisible();
  await expect(guest.locator('#offer-card')).toContainText('$250');
  await guest.locator('#offer-counter').click();
  await expect(guest.locator('#trade-card [data-side="them"][data-deed="5"]')).toHaveClass(/is-selected/);
  await guest.locator('#trade-my-cash').fill('220');
  await guest.locator('#trade-send').click();

  await expect(host.locator('#offer-modal')).toBeVisible();
  await expect(host.locator('#offer-card')).toContainText('$220');
  await expect.poll(() => projection(host)).toEqual(before);
  await expect.poll(() => projection(guest)).toEqual(before);
  await host.locator('#offer-accept').click();
  const after = { cash: { ALEX: 1520, MORGAN: 1280 }, airportOwner: 'MORGAN' };
  await expect.poll(() => projection(host)).toEqual(after);
  await expect.poll(() => projection(guest)).toEqual(after);
  assert.deepEqual(actions.map(action => action[0]), ['propose-trade', 'counter-trade', 'respond-trade']);
  assert.deepEqual(errors, []);
  console.log(`Trade at ${width}×${height}: bought deed, proposed $250, countered $220, accepted once; both clients matched cash and ownership.`);
} finally {
  await browser?.close();
  await server.close();
}
