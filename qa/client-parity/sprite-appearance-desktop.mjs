#!/usr/bin/env node
// Draw two different guest faces through the actual editor, then carry them
// through the live table and both avatar renderers without sending a trade.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { expect as baseExpect } from '@playwright/test';
import { chromium } from 'playwright';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 14_000 });
const { values } = parseArgs({ options: {
  checkout: { type: 'string', default: '.' }, output: { type: 'string' },
  width: { type: 'string' }, height: { type: 'string' },
} });
assert(values.output);
const viewport = { width: Number(values.width), height: Number(values.height) };
assert([[1920, 1080], [2560, 1440]].some(([w, h]) => w === viewport.width && h === viewport.height));
const output = resolve(values.output);
await mkdir(output, { recursive: true });
const server = await serverFixture({ checkout: resolve(values.checkout), dice: [2, 3], neutralMarket: true });
const captures = [], errors = [], warnings = [];
const room = 'INK247';
const lantern = { alias: 'BIRCH LUME', name: 'LANTERN INK', token: '#525ddb', ink: [
  ['#58b1aa', [[3, 1], [4, 1], [2, 2], [5, 2], [2, 3], [5, 3], [2, 4], [5, 4], [2, 5], [5, 5], [3, 6], [4, 6]]],
  ['#ffb35a', [[3, 3], [4, 3], [3, 4], [4, 4], [3, 5], [4, 5]]],
] };
const comet = { alias: 'COBALT TERN', name: 'COMET TAIL', token: '#9267cd', ink: [
  ['#e56e67', [[5, 1], [6, 1], [4, 2], [5, 2], [6, 2], [5, 3], [6, 3]]],
  ['#9ddef5', [[3, 3], [2, 4], [3, 4], [4, 4], [2, 5], [3, 5], [1, 6], [2, 6]]],
] };
const expectedGrid = design => {
  const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (const [color, cells] of design.ink) for (const [x, y] of cells) grid[y][x] = color;
  return grid;
};
const expectedPixels = design => expectedGrid(design).flatMap((row, y) => row.flatMap((fill, x) => fill ? [{ x, y, fill }] : []));
let browser, missingBundle = 0;

try {
  browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
  async function seat(label, fallback) {
    const context = await browser.newContext({ viewport, locale: 'en-US', timezoneId: 'UTC', deviceScaleFactor: 1, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await context.route('**/*', route => {
      const target = new URL(route.request().url());
      if (target.origin !== server.url) return target.protocol === 'data:' || target.protocol === 'blob:' ? route.continue() : route.abort();
      if (fallback && target.pathname === '/client-v2-dist/entry.js') {
        missingBundle++;
        return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(14_000);
    page.on('pageerror', err => errors.push([label, err.message]));
    page.on('console', message => {
      if (message.type() === 'warning' && message.text().includes('React client could not start')) warnings.push(label);
    });
    const modules = [];
    page.on('response', response => {
      const path = new URL(response.url()).pathname;
      if (['/main.js', '/clientSprites.js'].includes(path)) modules.push([path, response.status()]);
    });
    await page.goto(`${server.url}/?client=react`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', fallback ? 'legacy' : 'react');
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.evaluate(async () => document.fonts.ready);
    assert.deepEqual(modules.sort(), [['/clientSprites.js', 200], ['/main.js', 200]]);
    await page.evaluate(async () => {
      const { socket } = await import('/clientSocketAdapter.js');
      window.__spriteTradeWrites = [];
      socket.onAnyOutgoing(event => {
        if (['propose-trade', 'counter-trade', 'adjust-trade'].includes(event)) window.__spriteTradeWrites.push(event);
      });
    });
    return page;
  }
  async function shot(page, name, selector) {
    await page.bringToFront();
    await page.mouse.move(8, 8);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.locator(selector).screenshot({ path: resolve(output, `${name}.png`), animations: 'disabled', caret: 'hide' });
    captures.push(name);
  }
  const svg = target => target.evaluate(node => ({
    width: Number(node.getAttribute('width')), height: Number(node.getAttribute('height')),
    viewBox: node.getAttribute('viewBox'), aria: node.getAttribute('aria-hidden'),
    rects: [...node.querySelectorAll('rect')].map(rect => ({ x: Number(rect.getAttribute('x')), y: Number(rect.getAttribute('y')), fill: rect.getAttribute('fill') })),
  }));
  async function faceIs(target, design, cellPx) {
    await expect(target).toBeVisible();
    await expect.poll(() => svg(target)).toEqual({ width: 8 * cellPx, height: 8 * cellPx, viewBox: '0 0 8 8', aria: 'true', rects: expectedPixels(design) });
    return await target.evaluate(node => node.outerHTML);
  }
  const model = page => page.evaluate(async () => {
    const api = await import('/clientState.js');
    const { state } = api;
    const picked = api.getAppearanceMeta(api.activeAppearance());
    return {
      alias: state.alias, phase: state.phase, room: state.roomCode, guest: !state.account,
      profiles: state.profiles.map(({ designName, color, avatarGrid }) => ({ designName, color, avatarGrid })),
      selected: { token: picked.color, grid: picked.avatarGrid },
      position: state.players[0]?.pos, busy: state.presentationBusy,
      owner: state.players.find(player => player.id === state.owners[5])?.name,
      players: Object.fromEntries(state.players.map(player => [player.name, { cash: player.cash, token: player.color, grid: player.avatarGrid }])),
    };
  });
  const stateIs = (page, fields) => expect.poll(() => model(page)).toMatchObject(fields);
  const primary = (page, name) => page.getByRole('button', { name, exact: true }).and(page.locator('#roll-btn'));
  async function draw(page, design) {
    await page.locator('#home-alias').fill(design.alias);
    await page.locator('#home-profile-tab').click();
    await page.locator('#profile-name').fill(design.name);
    await page.locator('#profile-color-picker').fill(design.token);
    await page.locator('#face-clear-btn').click();
    for (const [color, cells] of design.ink) {
      await page.locator('#face-color-picker').fill(color);
      for (const [x, y] of cells) await page.locator(`#face-canvas [data-x="${x}"][data-y="${y}"]`).click();
    }
    const preview = await faceIs(page.locator('#profile-preview-av svg'), design, 6);
    await page.locator('#profile-library-save-btn').click();
    await expect(page.locator('#profile-save-status')).toContainText(`Saved "${design.name}" as a new design.`);
    await stateIs(page, {
      alias: design.alias, guest: true, selected: { token: design.token, grid: expectedGrid(design) },
      profiles: [{ designName: design.name, color: design.token, avatarGrid: expectedGrid(design) }],
    });
    return preview;
  }
  const [host, guest] = await Promise.all([seat('react owner', false), seat('stock peer', true)]);
  const reactPreview = await draw(host, lantern);
  await shot(host, '01-react-drawn-lantern-preview', '.profile-preview-row');
  await host.locator('#profile-back-btn').click();
  const stockPreview = await draw(guest, comet);
  await guest.locator('#profile-back-btn').click();
  assert.notEqual(reactPreview, stockPreview);

  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('Ink Workshop');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(room);
  await host.locator('#room-create-btn').click();
  await stateIs(host, { room, phase: 'lobby' });
  await expect(host.locator('#setup-wrap')).toHaveAttribute('aria-hidden', 'true');
  await guest.locator('#open-join-btn').click();
  await guest.locator('#room-join').fill(room);
  await guest.locator('#join-nickname').fill(comet.alias);
  await guest.locator('#join-room-submit').click();
  await stateIs(guest, { room, phase: 'lobby' });
  await expect(guest.locator('#setup-wrap')).toHaveAttribute('aria-hidden', 'true');
  await expect(host.locator('#player-list').getByText(comet.alias, { exact: true })).toBeVisible();
  await host.locator('#lobby-start-btn').click();
  await primary(host, 'Roll Dice').click();
  await stateIs(host, { room, position: 5, busy: false });
  await host.locator('#hud-choice-buy:visible,#choice-buy:visible').first().click();
  const expectedPlayers = {
    [lantern.alias]: { cash: 1300, token: lantern.token, grid: expectedGrid(lantern) },
    [comet.alias]: { cash: 1500, token: comet.token, grid: expectedGrid(comet) },
  };
  for (const page of [host, guest]) await stateIs(page, { phase: 'playing', room, guest: true, owner: lantern.alias, players: expectedPlayers });

  await guest.locator('#player-list [data-player-id]').filter({ has: guest.getByText(lantern.alias, { exact: true }) }).click();
  await expect(guest.locator('#player-modal-title')).toHaveText(lantern.alias);
  const remoteProfile = await faceIs(guest.locator('#player-card .player-profile-avatar svg'), lantern, 6);
  await shot(guest, '02-original-player-card-retains-peer-drawn-ink', '#player-card .player-profile-head');
  await guest.locator('#player-modal-close').click();
  await primary(host, 'End Turn').click();
  await expect(primary(guest, 'Roll Dice')).toBeEnabled();

  async function trade(page, mine, other, label) {
    await page.locator('#tab-holdings').click();
    await page.getByRole('button', { name: `Trade with ${other.alias}` }).click();
    await expect(page.locator('#trade-card-title')).toHaveText('Propose Trade');
    const sides = page.locator('#trade-card .trade-side-head');
    await expect(sides).toHaveCount(2);
    await expect(sides.nth(0)).toContainText(mine.alias);
    await expect(sides.nth(1)).toContainText(other.alias);
    const markup = [await faceIs(sides.nth(0).locator('svg'), mine, 4), await faceIs(sides.nth(1).locator('svg'), other, 4)];
    const glyphsKept = await page.locator('#trade-card .trade-head .section-title > svg').evaluate(async node => {
      const { spriteHTML } = await import('/clientSprites.js');
      const expected = document.createElement('span');
      expected.innerHTML = spriteHTML('diamond', 3);
      return node.outerHTML === expected.firstElementChild?.outerHTML;
    });
    assert.equal(glyphsKept, true);
    await shot(page, label, '#trade-card .trade-cols');
    await page.locator('#trade-cancel').click();
    await expect(page.locator('#trade-modal')).toBeHidden();
    assert.deepEqual(await page.evaluate(() => window.__spriteTradeWrites), []);
    return markup;
  }
  const reactTrade = await trade(host, lantern, comet, '03-react-trade-draft-shares-both-custom-faces');
  const stockTrade = await trade(guest, comet, lantern, '04-original-stock-trade-draft-shares-both-custom-faces');
  assert.deepEqual(reactTrade, stockTrade.toReversed(), 'both renderers deliver the same SVG markup for each real seat');
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, ['stock peer']);
  assert.equal(missingBundle, 1);
  const summary = {
    viewport, captures, errors, servedSameEntry: true, missingBundle, sameSvgAcrossRenderers: true,
    usedDrawnFaceWithoutExtraSetup: true, faceInkOnPeerCard: true, tradeGlyphPreserved: true, noTradeSent: true,
    settledPurchaseAndNames: expectedPlayers, markup: { reactPreview, stockPreview, remoteProfile, reactTrade, stockTrade },
  };
  await writeFile(resolve(output, 'trace.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(`PASS ${viewport.width}x${viewport.height}: actual hand-drawn face colors and tokens persisted in a real table, its peer card, and both trade draft renderers.`);
} finally {
  await browser?.close();
  await server.close();
}
