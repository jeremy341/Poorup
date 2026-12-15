#!/usr/bin/env node
// Real two-seat round and same-tab explicit restore. Only the peer's optional
// React bundle and the host's reload handshake are withheld in this fixture.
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
const server = await serverFixture({ checkout: resolve(values.checkout), dice: [1, 2, 2, 4], neutralMarket: true });
const room = 'HUD726', alias = 'IVY COVE', peerAlias = 'OAK LINT';
const errors = [], warnings = [], captures = [];
let browser, handshake = null, releaseHandshake, held = 0, missingBundle = 0;
const commands = ['restore-session', 'start-game', 'roll-dice', 'purchase-property', 'end-turn'];

try {
  browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
  function handleExternalRequest(route, url) {
    return url.protocol === 'data:' || url.protocol === 'blob:' ? route.continue() : route.abort();
  }

  function isHandshake(url) {
    return url.pathname === '/socket.io/' && url.searchParams.has('EIO');
  }

  async function seat(label, fallback = false) {
    const context = await browser.newContext({ viewport, locale: 'en-US', timezoneId: 'UTC', deviceScaleFactor: 1, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== server.url) return handleExternalRequest(route, url);
      if (fallback && url.pathname === '/client-v2-dist/entry.js') {
        missingBundle++;
        return route.abort();
      }
      const gate = handshake;
      if (!fallback && gate && isHandshake(url)) {
        held++;
        await gate;
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(14_000);
    page.on('pageerror', error => errors.push([label, error.message]));
    page.on('console', message => {
      if (message.type() === 'warning' && message.text().includes('React client could not start')) warnings.push(label);
    });
    await page.goto(`${server.url}/?client=react`);
    await ready(page, fallback ? 'legacy' : 'react');
    return page;
  }
  async function ready(page, mode, online = true) {
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect.poll(() => page.evaluate(() => document.body.inert)).toBe(false);
    if (online) await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.evaluate(async () => document.fonts.ready);
  }
  const route = page => page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const { socket } = await import('/clientSocketAdapter.js');
    const me = state.players.find(player => player.clientId === state.clientId);
    return {
      room: state.roomCode, phase: state.phase, cash: me?.cash, position: me?.pos, seat: me?.serverId,
      socket: socket.id ?? null, dice: state.dice, match: state.serverGameStartedAt, busy: state.presentationBusy,
      current: state.players[state.turnIndex]?.name, connected: socket.connected, muted: state.suppressRoomUpdates,
      queuedRestores: socket.sendBuffer.filter(packet => packet.data?.[0] === 'restore-session').length,
    };
  });
  const stateIs = (page, fields) => expect.poll(() => route(page)).toMatchObject(fields);
  async function track(page) {
    await page.evaluate(async commands => {
      const { socket } = await import('/clientSocketAdapter.js');
      const packets = [];
      socket.onAnyOutgoing((event, packet) => {
        if (commands.includes(event)) packets.push({ event, tile: packet.tileIndex, realClient: Boolean(packet.clientId) });
      });
      window.__saveHudPackets = packets;
    }, commands);
  }
  const trace = page => page.evaluate(() => window.__saveHudPackets);
  const marker = page => page.evaluate(() => JSON.parse(localStorage.getItem('poorup.save.v1')));
  const primary = (page, name) => page.getByRole('button', { name, exact: true }).and(page.locator('#roll-btn'));
  async function appearance(page, index) {
    await page.locator(`#setup-grid [data-app="${index}"]`).click();
    await page.locator('#setup-start-btn').click();
    await expect(page.locator('#setup-wrap')).toHaveAttribute('aria-hidden', 'true');
  }
  async function verifyHud(page, { current, me, cash, dice, action, enabled, mode }) {
    const hud = page.locator('#hud');
    await expect(hud.locator('#hud-turn-label')).toHaveAttribute('aria-label', 'Current turn: ' + current);
    await expect(hud.locator('#hud-cash')).toHaveText('$' + cash.toLocaleString('en-US'));
    await expect(hud.locator('#hud-cash-action')).toHaveAttribute('aria-label', `Open ${me}'s wallet and items`);
    const faces = hud.locator('#hud-dice [role="img"]');
    await expect(faces).toHaveCount(2);
    for (const [index, pip] of dice.entries()) {
      await expect(faces.nth(index)).toHaveAttribute('aria-label', 'Die: ' + pip);
      await expect(faces.nth(index).locator('.on')).toHaveCount(pip);
    }
    await expect(hud.locator('#roll-label')).toHaveText(action);
    if (enabled) await expect(primary(page, action)).toBeEnabled();
    else await expect(primary(page, action)).toBeDisabled();
    if (mode === 'react') {
      await expect(hud.locator('#hud-dice')).toHaveAttribute('data-client-renderer', 'react');
      await expect(hud.locator('#react-hud-actions')).toHaveAttribute('data-client-renderer', 'react');
    } else {
      await expect(hud.locator('#hud-dice')).not.toHaveAttribute('data-client-renderer', 'react');
      await expect(hud.locator('#react-hud-actions')).toHaveCount(0);
    }
  }
  async function shot(page, name) {
    await page.bringToFront();
    await page.mouse.move(8, 8);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.locator('#hud').screenshot({ path: resolve(output, name + '.png'), animations: 'disabled', caret: 'hide' });
    captures.push(name);
  }

  const [host, peer] = await Promise.all([seat('restore'), seat('stock peer', true)]);
  await host.locator('#home-alias').fill(alias);
  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('Ivy and Oak Table');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(room);
  await host.locator('#room-create-btn').click();
  await appearance(host, 0);
  await peer.locator('#home-alias').fill(peerAlias);
  await peer.locator('#open-join-btn').click();
  await peer.locator('#room-join').fill(room);
  await peer.locator('#join-nickname').fill(peerAlias);
  await peer.locator('#join-room-submit').click();
  await appearance(peer, 1);
  await expect(host.locator('#player-list').getByText(peerAlias, { exact: true })).toBeVisible();

  await track(host);
  await host.locator('#lobby-start-btn').click();
  await primary(host, 'Roll Dice').click();
  await stateIs(host, { position: 3, busy: false, dice: [1, 2] });
  await host.locator('#hud-choice-buy:visible,#choice-buy:visible').first().click();
  await stateIs(host, { room, cash: 1440, phase: 'playing', current: alias });
  await expect(primary(host, 'End Turn')).toBeEnabled();
  const original = await route(host);
  assert(original.seat && original.socket && original.match);
  await expect.poll(() => marker(host)).toMatchObject({
    v: 2, roomCode: room, owners: { 3: 'p1' }, dice: [1, 2],
    players: [{ name: alias, cash: 1440, pos: 3 }, { name: peerAlias, cash: 1500, pos: 0 }],
  });
  const first = await trace(host);
  assert.deepEqual(first.map(p => p.event), ['start-game', 'roll-dice', 'purchase-property']);
  assert(first.every(p => p.realClient));

  // The actual marker is read before the slow handshake is unblocked. One
  // explicit click queues one real restore; normal reconnect also reconciles.
  handshake = new Promise(release => { releaseHandshake = release; });
  await host.reload({ waitUntil: 'domcontentloaded' });
  await ready(host, 'react', false);
  assert(held > 0);
  await expect(host.locator('#resume-btn')).toBeVisible();
  await expect(host.locator('#resume-btn')).toContainText('SAVE FOUND');
  await stateIs(host, { phase: 'home', connected: false, socket: null, queuedRestores: 0 });
  await track(host);
  await host.locator('#resume-btn').click();
  await stateIs(host, { phase: 'home', connected: false, socket: null, queuedRestores: 1, muted: false });
  handshake = null;
  releaseHandshake();
  await stateIs(host, { room, phase: 'playing', connected: true, queuedRestores: 0, muted: false,
    seat: original.seat, match: original.match, cash: 1440, position: 3, dice: [1, 2], current: alias });
  assert.notEqual((await route(host)).socket, original.socket);
  await expect.poll(() => trace(host)).toHaveLength(2);
  assert.deepEqual((await trace(host)).map(p => p.event), ['restore-session', 'restore-session']);
  await verifyHud(host, { current: alias, me: alias, cash: 1440, dice: [1, 2], action: 'End Turn', enabled: true, mode: 'react' });
  await shot(host, '01-react-restore-dice-cash-and-end-turn');

  await track(peer);
  await primary(host, 'End Turn').click();
  await stateIs(host, { current: peerAlias, cash: 1440 });
  await verifyHud(peer, { current: peerAlias, me: peerAlias, cash: 1500, dice: [1, 2], action: 'Roll Dice', enabled: true, mode: 'legacy' });
  await shot(peer, '02-original-peer-can-roll-after-restore');

  await primary(peer, 'Roll Dice').click();
  await stateIs(peer, { position: 6, busy: false, dice: [2, 4] });
  await peer.locator('#hud-choice-buy:visible,#choice-buy:visible').first().click();
  await stateIs(peer, { cash: 1400, current: peerAlias });
  await verifyHud(peer, { current: peerAlias, me: peerAlias, cash: 1400, dice: [2, 4], action: 'End Turn', enabled: true, mode: 'legacy' });
  await verifyHud(host, { current: peerAlias, me: alias, cash: 1440, dice: [2, 4], action: 'Waiting…', enabled: false, mode: 'react' });
  await shot(host, '03-react-observer-new-pips-and-disabled-turn');
  const wire = { first, restore: await trace(host), peer: await trace(peer) };
  assert.deepEqual(wire.restore.map(p => p.event), ['restore-session', 'restore-session', 'end-turn']);
  assert.deepEqual(wire.peer.map(p => p.event), ['roll-dice', 'purchase-property']);
  assert.deepEqual(warnings, ['stock peer']);
  assert.equal(missingBundle, 1);
  assert.deepEqual(errors, []);
  await writeFile(resolve(output, 'trace.json'), JSON.stringify({
    viewport, captures, room, wire, missingBundle, sameSeatAndMatch: true, markerVersion: 2, singleExplicitQueued: true,
    restoredHost: { cash: 1440, tile: 3, dice: [1, 2], nextAction: 'End Turn', mode: 'react' },
    subsequentPeer: { cash: 1400, tile: 6, dice: [2, 4], nextAction: 'End Turn', mode: 'legacy' },
    observerAfterPeer: { cash: 1440, dice: [2, 4], actionDisabled: true }, errors,
  }, null, 2) + '\n');
  console.log(`PASS ${viewport.width}x${viewport.height}: real same-seat restore, retained HUD, original peer and next normal turn.`);
} finally {
  releaseHandshake?.();
  await browser?.close();
  await server.close();
}
