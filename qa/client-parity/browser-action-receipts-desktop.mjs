#!/usr/bin/env node
// Normal browser controls against a disposable loopback match. The synthetic
// ACK/deadline cases live in browser-action-receipts.test.mjs, never on a socket.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const baseline = process.env.POORUP_ACTIONS_BASELINE;
const output = process.env.POORUP_ACTIONS_EVIDENCE;
const widths = process.env.POORUP_ACTIONS_WIDTH ? [Number(process.env.POORUP_ACTIONS_WIDTH)] : [1920, 2560];
const modes = (process.env.POORUP_ACTIONS_MODES || 'react,legacy').split(',');
assert(widths.every(width => width === 1920 || width === 2560));
assert(modes.every(mode => mode === 'react' || mode === 'legacy'));
const room = 'ACTN20';
const hostName = 'CEDAR POST', guestName = 'WILLOW BANK';
const gameEvents = new Set(['start-game', 'roll-dice', 'purchase-property', 'end-turn']);
const publicModules = ['/clientGameActions.js', '/clientRequestController.js'];

async function run(browser, { checkout, revision, width, mode }) {
  const height = width === 1920 ? 1080 : 1440;
  const server = await serverFixture({ checkout, dice: [2,3], neutralMarket: true });
  const errors = [], actions = [], contexts = [], captures = [];
  let phase = 'entry';
  const directory = `${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output, directory), { recursive: true });

  function recordReceipt(alias, event, packet) {
    actions.push({
      alias, event,
      durableId: typeof packet?.actionId === 'string' && packet.actionId.length > 0,
      matchingRequestId: packet?.requestId ? packet.requestId === packet.actionId : null,
      tile: packet?.tileIndex ?? null,
    });
  }

  function observeCommands(page, alias) {
    let restores = 0;
    function observePacket(payload) {
      if (typeof payload !== 'string' || !/^42\d*\[/.test(payload)) return;
      const [event, packet] = JSON.parse(payload.slice(payload.indexOf('[')));
      if (event === 'restore-session') restores++;
      if (!gameEvents.has(event)) return;
      recordReceipt(alias, event, packet);
    }
    page.on('websocket', ws => ws.on('framesent', ({ payload }) => observePacket(payload)));
    // A cold reconnect may send its first intent before the WebSocket upgrades.
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.pathname !== '/socket.io/' || url.searchParams.get('transport') !== 'polling' || request.method() !== 'POST') return;
      request.postData()?.split('\x1e').forEach(observePacket);
    });
    return () => restores;
  }

  async function seat(alias, renderer) {
    const context = await browser.newContext({
      viewport: { width, height }, deviceScaleFactor: 1, locale: 'en-US',
      timezoneId: 'UTC', reducedMotion: 'reduce', serviceWorkers: 'block',
    });
    contexts.push(context);
    await context.route('**/*', route =>
      new URL(route.request().url()).origin === server.url ? route.continue() : route.abort());
    const page = await context.newPage();
    const seen = new Set();
    page.on('pageerror', err => errors.push({ alias, message: err.message }));
    page.on('response', response => {
      const file = new URL(response.url()).pathname;
      if (publicModules.includes(file) && response.ok()) seen.add(file);
    });
    const restores = observeCommands(page, alias);
    await page.goto(server.url + '/?client=' + renderer);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(alias);
    assert.deepEqual([...seen].sort(), publicModules, 'both unchanged public module paths serve the real browser');
    return { page, restores, renderer };
  }

  const model = page => page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const me = state.players[0], owner = state.players.find(player => player.id === state.owners[5]);
    return {
      room: state.roomCode,
      seat: me?.name, turn: state.players[state.turnIndex]?.name, stage: state.turnStage,
      busy: state.busy, presentation: state.presentationBusy, pending: state.pendingBuyTile,
      owner: owner?.name ?? null,
      cash: Object.fromEntries(state.players.map(player => [player.name, player.cash])),
    };
  });

  async function primary(page, label) {
    const control = page.locator('#roll-btn');
    await expect(control).toHaveText(label);
    await expect(control).toBeEnabled();
    return control;
  }

  async function capture(page, label, selector) {
    const node = page.locator(selector);
    await page.bringToFront();
    await expect(node).toBeVisible();
    await page.mouse.move(0, 0);
    const semantic = await node.evaluate(async el => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const r = el.getBoundingClientRect();
      return { bounds: [r.x, r.y, r.width, r.height], markup: el.outerHTML, focus: document.activeElement?.id };
    });
    const file = output ? `${directory}/${label}.png` : null;
    const bytes = output ? await page.screenshot({ animations: 'disabled', caret: 'hide' }) : null;
    if (bytes) await writeFile(resolve(output, file), bytes);
    captures.push({ label, semantic, file, sha256: bytes ? createHash('sha256').update(bytes).digest('hex') : null });
  }

  try {
    phase = 'create and start a real private match';
    const host = (await seat(hostName, mode)).page;
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis=private]').click();
    await host.locator('#room-create-code').fill(room);
    await expect(host.locator('#room-create-code-status')).toHaveText('READY');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();

    const guestSeat = await seat(guestName, mode === 'react' ? 'legacy' : 'react');
    const guest = guestSeat.page;
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill(room);
    await guest.locator('#join-nickname').fill(guestName);
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText(guestName);
    await host.locator('#lobby-start-btn').click();

    phase = 'host rolls and buys with the original wire identities';
    await (await primary(host, 'Roll Dice')).click();
    const buy = host.locator('#choice-buy:visible,#hud-choice-buy:visible').first();
    await expect(buy).toBeEnabled();
    await expect.poll(() => model(host)).toMatchObject({ busy:false, presentation:false, pending:5 });
    await buy.click();
    const firstCash = { [hostName]:1300, [guestName]:1500 };
    for (const page of [host,guest]) {
      await expect.poll(() => model(page)).toMatchObject({ owner:hostName, cash:firstCash, pending:null });
    }
    const end = await primary(host, 'End Turn');
    await end.focus();
    await expect(end).toBeFocused();
    await capture(host, 'same-turn-end-action-after-paid-airport-purchase', '#roll-btn');
    await end.press('Enter');

    phase = 'guest reloads in the same seat and continues the existing turn';
    await primary(guest, 'Roll Dice');
    const prior = await model(guest), restoresBefore = guestSeat.restores();
    assert.deepEqual(prior, { room, seat:guestName, turn:guestName, stage:'roll', busy:false, presentation:false,
      pending:null, owner:hostName, cash:firstCash });
    await guest.reload();
    await expect(guest.locator('html')).toHaveAttribute('data-poorup-client', guestSeat.renderer);
    await primary(guest, 'Roll Dice');
    await expect.poll(() => model(guest)).toEqual(prior);
    assert.equal(guestSeat.restores(), restoresBefore + 1);

    phase = 'restored guest rolls, pays one rent and passes the turn';
    await (await primary(guest, 'Roll Dice')).press('Enter');
    const settledCash = { [hostName]:1325, [guestName]:1475 };
    for (const page of [host,guest]) {
      await expect.poll(() => model(page)).toMatchObject({ owner:hostName, cash:settledCash,
        turn:guestName, stage:'end', busy:false, presentation:false, pending:null });
    }
    const guestEnd = await primary(guest, 'End Turn');
    await guestEnd.focus();
    await expect(guestEnd).toBeFocused();
    await capture(guest, 'restored-seat-end-action-after-exact-rent', '#roll-btn');
    await guestEnd.click();
    await primary(host, 'Roll Dice');
    for (const page of [host,guest]) {
      await expect.poll(() => model(page)).toMatchObject({ owner:hostName, cash:settledCash, turn:hostName, stage:'roll' });
    }
    assert.deepEqual(actions, [
      [hostName, 'start-game', null, null],
      [hostName, 'roll-dice', true, null],
      [hostName, 'purchase-property', null, 5],
      [hostName, 'end-turn', true, null],
      [guestName, 'roll-dice', true, null],
      [guestName, 'end-turn', true, null],
    ].map(([alias, event, matchingRequestId, tile]) => ({ alias, event, durableId:true, matchingRequestId, tile })));
    assert.deepEqual(errors, []);
    return { width, height, mode, captures, actions, publicModules, restoredSeat:true, paidOnce:true, settledCash };
  } catch (error) {
    console.error(`${revision} ${mode} ${width} failed at: ${phase}`, { actions, errors });
    throw error;
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await server.close();
  }
}

const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const reports = [];
try {
  for (const width of widths) for (const mode of modes) {
    const after = await run(browser, { revision: 'after', width, mode });
    if (baseline) {
      const before = await run(browser, { checkout: resolve(baseline), revision: 'before', width, mode });
      assert.deepEqual(after.actions, before.actions);
      assert.deepEqual(after.captures.map(({ label, semantic }) => ({ label, semantic })),
        before.captures.map(({ label, semantic }) => ({ label, semantic })), `${width} ${mode} markup, focus and geometry`);
      reports.push({ before, after });
    } else reports.push({ after });
    console.log(`PASS ${width} ${mode}: ordinary guarded roll, purchase, end-turn, seat reload and exact rent`);
  }
  if (output) await writeFile(resolve(output,'actions-desktop.json'), JSON.stringify(reports,null,2) + '\n');
} finally { await browser.close(); }
