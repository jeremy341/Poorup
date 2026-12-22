#!/usr/bin/env node
// Reach the desk as two normal local guests. Only dice and market drift are
// fixed; orders, balances, reconnects and refusals use the real authority.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const width = Number(process.env.POORUP_ECONOMY_WIDTH || 1920);
const height = Number(process.env.POORUP_ECONOMY_HEIGHT || (width === 2560 ? 1440 : 1080));
assert([[1920,1080],[2560,1440]].some(([w,h]) => w === width && h === height), 'use a supported desktop size');
const fixture = await serverFixture({ neutralMarket: true });
const errors = [];
let browser;

async function visit(alias) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  const commands = [];
  page.on('pageerror', err => errors.push(err.message));
  // Observe the existing packets, not a mock API; preserve socket identity when
  // a reconnect restarts the numeric ACK sequence.
  page.on('websocket', socket => {
    const waiting = new Map();
    socket.on('framesent', ({ payload }) => {
      const match = typeof payload === 'string' && /^42(\d+)(\[.*\])$/.exec(payload);
      if (!match) return;
      const [event, data] = JSON.parse(match[2]);
      if (!['open-margin', 'reduce-margin', 'open-short', 'cover-short'].includes(event)) return;
      const command = { event, data, ack: null };
      commands.push(command); waiting.set(match[1], command);
    });
    socket.on('framereceived', ({ payload }) => {
      const match = typeof payload === 'string' && /^43(\d+)(\[.*\])$/.exec(payload);
      if (match && waiting.has(match[1])) waiting.get(match[1]).ack = JSON.parse(match[2])[0];
    });
  });
  await page.goto(fixture.url + '/?client=react');
  await expect(page.locator('html')).toHaveAttribute('data-poorup-client', 'react');
  await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
  await page.locator('#home-alias').fill(alias);
  return { page, commands };
}

async function book(page) {
  return page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const market = state.economy.market;
    const read = (first, ...rest) => rest.reduce((value, key) => value?.[key], market[first]);
    const orZero = (first, ...rest) => read(first, ...rest) || 0;
    return {
      quote: read('quotes', 'brazil'),
      balance: orZero('margin', 'balance'),
      margin: orZero('margin', 'positions', 'brazil', 'quantity'),
      short: orZero('shorts', 'positions', 'brazil', 'quantity'),
      spot: orZero('positions', 'brazil', 'quantity'),
    };
  });
}

async function open(page) {
  await page.locator('#tab-activity').click();
  await page.locator('[data-market-desk]').click();
  await expect(page.locator('#market-card')).toHaveAttribute('data-market-renderer', 'react');
}
async function expand(page) {
  const panel = page.locator('#market-card .market-advanced-settings');
  if (await panel.getAttribute('open') === null) await panel.locator('summary').click();
  await expect(panel).toHaveAttribute('open', '');
}
async function order(seat, action, positive, twice = false) {
  const { page, commands } = seat, before = commands.length;
  await expand(page);
  const control = page.locator(`[data-market-advanced="${action}"]`);
  if (twice) {
    // Capture the synchronous UI state before Chromium delivers the server ACK.
    const pending = await control.evaluate(button => {
      button.click();
      const state = [button.disabled, button.getAttribute('aria-busy'), button.textContent];
      button.click();
      return state;
    });
    assert.deepEqual(pending, [true, 'true', 'PROCESSING…']);
  } else await control.click();
  await expect.poll(() => commands[before]?.ack?.success).toBe(positive);
  assert.equal(commands.length, before + 1, 'one action produces one request');
  assert.equal(commands[before].event, action);
  assert.equal(typeof commands[before].data.requestId, 'string');
  if (!positive) {
    assert.match(commands[before].ack.error, /already placed a market order/i);
    await expect(page.locator('#error-announcer')).toContainText(/already placed a market order/i);
  }
  return commands[before];
}

async function advanceTurn(page) {
  await page.keyboard.press('Escape');
  await expect(page.locator('#market-modal')).not.toBeVisible();
  await page.locator('#roll-btn').filter({ hasText: /roll dice/i }).click();
  await expect.poll(() => page.evaluate(async () => {
    const { state } = await import('/clientState.js'); return [state.presentationBusy, state.pendingBuyTile];
  })).toEqual([false, 5]);
  const choice = page.locator('#hud-choice-pass');
  if (await choice.evaluate(button => {
    const r = button.getBoundingClientRect();
    return Boolean(document.elementFromPoint(r.left+r.width/2, r.top+r.height/2)?.closest('#turn-coach'));
  })) await page.locator('#turn-coach-close').click();
  await choice.click();
  await page.locator('#roll-btn').filter({ hasText: /end turn/i }).click();
}

try {
  browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
  const host = await visit('RIVER'), guest = await visit('SAGE');
  const h = host.page, g = guest.page;
  await h.locator('#open-create-btn').click();
  await h.locator('[data-vis=private]').click();
  await h.locator('#room-create-code').fill('MARGIN');
  await h.locator('#room-create-btn').click();
  await h.locator('#setup-start-btn').click();
  await h.locator('[data-setting=market]').click();
  await expect(h.locator('[data-setting=market]')).toHaveAttribute('aria-pressed', 'true');
  await h.locator('[data-setting=marketComplexity]').selectOption('derivatives');
  await expect(h.locator('[data-setting=marketComplexity]')).toHaveValue('derivatives');
  const auction = h.locator('[data-setting=auction]');
  if (await auction.getAttribute('aria-pressed') === 'true') await auction.click();
  await expect(auction).toHaveAttribute('aria-pressed', 'false');
  await g.locator('#join-code-btn').click();
  await g.locator('#room-join').fill('MARGIN');
  await g.locator('#join-nickname').fill('SAGE');
  await g.locator('#join-room-submit').click();
  await g.locator('#setup-grid [data-app="1"]').click();
  await g.locator('#setup-start-btn').click();
  await h.locator('#player-list').getByRole('button', { name: /SAGE/i }).waitFor();
  await expect(g.locator('#lobby-ready-btn')).toBeVisible();
  await g.locator('#lobby-ready-btn').click();
  await expect(g.locator('#lobby-ready-btn')).toHaveAttribute('aria-pressed', 'true');
  await h.locator('#lobby-start-btn').click();
  await h.locator('#roll-btn').filter({ hasText: /roll dice/i }).waitFor();

  await open(h);
  await expand(h);
  await expect(h.locator('.market-derivatives-unavailable')).toBeVisible();
  await expect(h.locator('[data-market-advanced=open-option],#market-desk-strike')).toHaveCount(0);
  const start = await book(h);
  await h.locator('#market-desk-quantity').fill('2');
  const margin = await order(host, 'open-margin', true, true);
  assert.equal(margin.data.quantity, 2);
  assert.equal(margin.data.instrumentId, 'brazil');
  await expect.poll(() => book(h)).toMatchObject({ balance: start.quote * 2, margin: 2, short: 0 });
  await order(host, 'reduce-margin', false);
  await advanceTurn(h);

  await g.locator('#roll-btn').filter({ hasText: /roll dice/i }).waitFor();
  await open(g);
  await expect.poll(() => book(g)).toMatchObject({ balance: 0, margin: 0, short: 0 });
  const short = await order(guest, 'open-short', true);
  assert.equal(short.data.quantity, 1);
  assert.equal(short.data.instrumentId, 'brazil');
  await expect.poll(() => book(g)).toMatchObject({ balance: 0, margin: 0, short: 1 });
  await order(guest, 'cover-short', false);

  // The restored room broadcast is public. Re-entering Activity requests the
  // viewer's private positions and should restore this guest's cover action.
  await g.reload();
  await expect(g.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
  await open(g);
  await expect.poll(() => book(g)).toMatchObject({ balance: 0, margin: 0, short: 1 });
  await expand(g);
  await expect(g.locator('[data-market-advanced=cover-short]')).toBeVisible();
  await advanceTurn(g);

  await h.locator('#roll-btn').filter({ hasText: /roll dice/i }).waitFor();
  await open(h);
  await expect.poll(() => book(h)).toMatchObject({ margin: 2, short: 0 });
  const outstanding = (await book(h)).balance;
  await expand(h);
  await h.locator('#market-desk-margin').fill(String(outstanding));
  const repay = await order(host, 'reduce-margin', true);
  assert.equal(repay.data.amount, outstanding);
  await expect.poll(() => book(h)).toMatchObject({ balance: 0, margin: 0, spot: 2, short: 0 });
  // Next roll is 2+3 onto tile 10, not the opening tile-5 purchase decision.
  await h.keyboard.press('Escape');
  await h.locator('#roll-btn').filter({ hasText: /roll dice/i }).click();
  await h.locator('#roll-btn').filter({ hasText: /end turn/i }).click();

  await g.locator('#roll-btn').filter({ hasText: /roll dice/i }).waitFor();
  await open(g);
  const cover = await order(guest, 'cover-short', true);
  assert.equal(cover.data.instrumentId, 'brazil'); assert.equal(cover.data.quantity, 1);
  await expect.poll(() => book(g)).toMatchObject({ balance: 0, margin: 0, spot: 0, short: 0 });
  await expand(g);
  await expect(g.locator('[data-market-advanced=cover-short]')).toHaveCount(0);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ passed: true, width, height, scope: 'real two-seat market', marginOpenedAndRepaid: true,
    shortOpenedAndCovered: true, viewerPositionRecoveredAfterReload: true, refusedSecondOrders: 2, policyAbsent: true }));
} finally {
  await browser?.close();
  await fixture.close();
}
