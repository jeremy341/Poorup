#!/usr/bin/env node
// The real homepage and private table, with a missing client script and a
// transient transport loss. No fabricated ACK, gameplay state or identity.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { expect as baseExpect } from '@playwright/test';
import { chromium } from 'playwright';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 12_000 });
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
let browser, missingClient = 0, missingBundle = 0, handshakeHeld = 0, waitHandshake, releaseHandshake;
const room = 'BUOY27', hostName = 'WREN DOCK', guestName = 'LARCH COVE';
const note = 'The harbor lights are back.';

try {
  browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
  function isHandshake(target) {
    return target.pathname === '/socket.io/' && target.searchParams.has('EIO') && !target.searchParams.has('sid');
  }

  async function seat(label, { react = false, fallback = false, omitClient = false, host = false } = {}) {
    const context = await browser.newContext({ viewport, locale: 'en-US', timezoneId: 'UTC', deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await context.route('**/*', async route => {
      const target = new URL(route.request().url());
      if (target.origin !== server.url) return target.protocol === 'data:' || target.protocol === 'blob:' ? route.continue() : route.abort();
      if (fallback && target.pathname === '/client-v2-dist/entry.js') {
        missingBundle++;
        return route.abort();
      }
      if (omitClient && target.pathname === '/socket.io/socket.io.min.js') {
        missingClient++;
        return route.abort();
      }
      const gate = waitHandshake;
      if (host && gate && isHandshake(target)) {
        handshakeHeld++;
        await gate;
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on('pageerror', error => errors.push([label, error.message]));
    page.on('console', message => {
      if (message.type() === 'warning' && message.text().includes('React client could not start')) warnings.push(label);
    });
    const built = [];
    page.on('response', response => {
      const path = new URL(response.url()).pathname;
      if (['/main.js', '/clientSocketAdapter.js'].includes(path)) built.push([path, response.status()]);
    });
    await page.goto(`${server.url}/${react ? '?client=react' : ''}`);
    const mode = react && !fallback ? 'react' : 'legacy';
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText(omitClient ? 'OFFLINE' : 'ONLINE');
    await page.evaluate(async () => document.fonts.ready);
    assert.deepEqual(built.sort(), [['/clientSocketAdapter.js', 200], ['/main.js', 200]]);
    return { page, context };
  }
  async function shot(page, name, selector) {
    await page.mouse.move(8, 8);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.locator(selector).screenshot({ path: resolve(output, `${name}.png`), animations: 'disabled', caret: 'hide' });
    captures.push(name);
  }
  async function setup(page, index) {
    await page.locator(`#setup-grid [data-app="${index}"]`).click();
    await page.locator('#setup-start-btn').click();
    await expect(page.locator('#setup-wrap')).toHaveAttribute('aria-hidden', 'true');
  }
  const model = page => page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const { socket } = await import('/clientSocketAdapter.js');
    const who = state.players.find(player => player.clientId === state.clientId);
    return {
      room: state.roomCode, status: state.connectionStatus, phase: state.phase,
      seat: who?.serverId, ownName: who?.name, online: who?.online, position: who?.pos, busy: state.presentationBusy,
      owner: state.players.find(player => player.id === state.owners[5])?.name, started: state.serverGameStartedAt,
      cash: Object.fromEntries(state.players.map(player => [player.name, player.cash])),
      socketId: socket?.id || null, connected: Boolean(socket?.connected), account: Boolean(state.account),
      queuedChat: socket?.sendBuffer.filter(packet => packet.data?.[0] === 'send-chat').length || 0,
    };
  });
  const stateIs = (page, fields) => expect.poll(() => model(page)).toMatchObject(fields);
  const primary = (page, name) => page.getByRole('button', { name, exact: true }).and(page.locator('#roll-btn'));
  async function attachTrace(page) {
    await page.evaluate(async () => {
      const { socket } = await import('/clientSocketAdapter.js');
      const { state } = await import('/clientState.js');
      const outgoing = [];
      window.__adapterProof = { socket, outgoing };
      socket.onAnyOutgoing((event, packet) => {
        if (!['start-game', 'roll-dice', 'purchase-property', 'end-turn', 'send-chat', 'restore-session'].includes(event)) return;
        outgoing.push({
          event, sameClient: packet.clientId === state.clientId, text: packet.text, tile: packet.tileIndex,
          durable: Boolean(packet.actionId), priorRequest: packet.requestId ? packet.actionId === packet.requestId : null,
          room: packet.actionRoomCode, hasMatchTime: Boolean(packet.actionStartedAt),
          hasAccountToken: Object.hasOwn(packet, 'sessionToken'),
        });
      });
    });
  }
  const trace = page => page.evaluate(() => window.__adapterProof.outgoing);
  const sequence = async page => (await trace(page)).map(({ event }) => event);

  // A normal root load when the one Socket.IO script could not be fetched.
  const cold = await seat('offline page', { omitClient: true });
  await cold.page.locator('#home-alias').fill('COAL FINCH');
  await cold.page.locator('#open-join-btn').click();
  await cold.page.locator('#room-join').fill(room);
  await cold.page.locator('#join-nickname').fill('COAL FINCH');
  await cold.page.locator('#join-room-submit').click();
  await expect(cold.page.locator('#join-form-error')).toHaveText('Live connection unavailable.');
  await stateIs(cold.page, { phase: 'home', seat: undefined, connected: false, account: false, status: 'offline' });
  assert.equal(await cold.page.evaluate(async () => (await import('/clientSocketAdapter.js')).socket), null);
  assert.equal(missingClient, 1);
  await shot(cold.page, '01-home-missing-transport-join-feedback', '#rooms-panel-join');
  await cold.context.close();

  const [{ page: host }, { page: guest }] = await Promise.all([
    seat('host', { react: true, host: true }), seat('guest', { react: true, fallback: true }),
  ]);
  await host.locator('#home-alias').fill(hostName);
  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('Shore Beacon');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(room);
  await host.locator('#room-create-btn').click();
  await setup(host, 0);
  await guest.locator('#home-alias').fill(guestName);
  await guest.locator('#open-join-btn').click();
  await guest.locator('#room-join').fill(room);
  await guest.locator('#join-nickname').fill(guestName);
  await guest.locator('#join-room-submit').click();
  await setup(guest, 1);
  await expect(host.locator('#player-list').getByText(guestName, { exact: true })).toBeVisible();
  await attachTrace(host);
  await host.locator('#lobby-start-btn').click();
  await primary(host, 'Roll Dice').click();
  await stateIs(host, { room, position: 5, busy: false });
  await host.locator('#hud-choice-buy:visible,#choice-buy:visible').first().click();
  const cash = { [hostName]: 1300, [guestName]: 1500 };
  for (const page of [host, guest]) {
    await stateIs(page, { phase: 'playing', room, owner: hostName, cash, account: false });
    await page.locator('#chat-toggle').click();
    await expect(page.locator('#chat-input')).toBeEnabled();
  }
  assert.deepEqual(await sequence(host), ['start-game', 'roll-dice', 'purchase-property']);
  await expect(primary(host, 'End Turn')).toBeEnabled();
  const before = await model(host);
  const peerBefore = await model(guest);
  assert(before.seat && before.socketId && before.started && peerBefore.socketId && before.seat !== peerBefore.seat);

  // Close the live Engine.IO transport, and hold only the next handshake.
  // Socket.IO, not the test, buffers, reconnects and sends the real packet.
  waitHandshake = new Promise(allow => { releaseHandshake = allow; });
  await host.evaluate(() => window.__adapterProof.socket.io.engine.close());
  await stateIs(host, { connected: false, status: 'reconnecting', seat: before.seat });
  await expect.poll(() => handshakeHeld).toBeGreaterThan(0);
  await host.locator('#chat-input').fill(note);
  await host.locator('#chat-input').press('Enter');
  await stateIs(host, { queuedChat: 1 });
  await expect(guest.locator('#chat-body').getByText(note, { exact: true })).toHaveCount(0);
  assert.deepEqual(await sequence(host), ['start-game', 'roll-dice', 'purchase-property']);
  waitHandshake = undefined;
  releaseHandshake();
  await stateIs(host, {
    connected: true, status: 'online', online: true, queuedChat: 0, room,
    seat: before.seat, started: before.started, cash, owner: hostName,
  });
  assert.notEqual((await model(host)).socketId, before.socketId);
  assert.equal((await model(guest)).socketId, peerBefore.socketId);
  assert.equal(await host.evaluate(async () => (await import('/clientSocketAdapter.js')).socket === window.__adapterProof.socket), true);

  // That queued message reaches the server before the seat restore. Its normal
  // refusal preserves the draft instead of falsely showing an accepted post.
  await expect(host.locator('.chat-panel .action-status')).toHaveText('Room not found.');
  await expect(host.locator('#chat-input')).toHaveValue(note);
  await expect(guest.locator('#chat-body').getByText(note, { exact: true })).toHaveCount(0);
  await shot(host, '02-react-queued-chat-rejected-draft-retained', '.chat-panel');

  await host.locator('#chat-input').press('Enter');
  await expect(host.locator('#chat-input')).toHaveValue('');
  for (const page of [host, guest]) {
    const row = page.locator('#chat-body .chat-line').filter({ hasText: note });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(hostName);
  }
  await shot(guest, '03-original-peer-receives-one-retried-message', '.chat-panel');
  await primary(host, 'End Turn').click();
  await expect(primary(guest, 'Roll Dice')).toBeEnabled();
  const wire = await trace(host);
  assert.deepEqual(wire.map(({ event }) => event), [
    'start-game', 'roll-dice', 'purchase-property', 'send-chat', 'restore-session', 'send-chat', 'end-turn',
  ]);
  assert(wire.every(packet => packet.sameClient && !packet.hasAccountToken));
  const [start, roll, purchase, unsentChat, restore, retryChat, end] = wire;
  assert(start.durable && start.room === room && !start.hasMatchTime);
  assert([roll, purchase, end].every(packet => packet.durable && packet.room === room && packet.hasMatchTime));
  assert(roll.priorRequest && end.priorRequest && purchase.tile === 5);
  assert([unsentChat, restore, retryChat].every(packet => !packet.durable && !packet.hasMatchTime));
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, ['guest']);
  assert.equal(missingBundle, 1);
  const summary = {
    viewport, captures, errors, servedSameEntry: true, missingClient, missingBundle,
    mode: ['legacy default', 'react', 'legacy automatic fallback'],
    singleBufferedChat: true, sameSocketObjectNewTransportId: true, sameSeatAndMatchRestored: true,
    unchangedPeerTransport: true, draftRetainedAfterRealRefusal: true, acceptedRetryExactlyOnce: true,
    noAccountToken: true, nextTurnReached: true, balanceBeforeTurn: cash, wire,
  };
  await writeFile(resolve(output, 'trace.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(`PASS ${viewport.width}x${viewport.height}: actual root absent-script refusal; real private guest game, one buffered chat refusal; same seat reconnect and one accepted retry across both renderers.`);
} finally {
  releaseHandshake?.();
  await browser?.close();
  await server.close();
}
