#!/usr/bin/env node
// Separate real local sockets on the user-facing home/table entry point. The
// rooms and seats are created and released through the visible UI only.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { expect } from '@playwright/test';
import { chromium } from 'playwright';
import { serverFixture } from './fixture.mjs';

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
const captures = [], errors = [], fallbackWarnings = [];
let browser, missingBundle = 0;
const roomCode = 'DOCK64';
const refusedCode = 'MSSNG6';
const wireEvents = ['list-rooms','create-room','join-room','set-player-appearance','leave-room','set-setting','start-game','roll-dice','purchase-property'];

try {
  browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
  async function seat(alias, requestMode) {
    const context = await browser.newContext({ viewport, locale: 'en-US', timezoneId: 'UTC', deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await context.route('**/*', route => {
      const target = new URL(route.request().url());
      if (target.origin === server.url) {
        if (requestMode === 'fallback' && target.pathname === '/client-v2-dist/entry.js') {
          missingBundle++;
          return route.abort();
        }
        return route.continue();
      }
      return target.protocol === 'data:' || target.protocol === 'blob:' ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on('pageerror', error => errors.push([alias, error.message]));
    page.on('console', message => {
      if (message.type() === 'warning' && message.text().includes('React client could not start')) fallbackWarnings.push(alias);
    });
    await page.goto(`${server.url}/?client=${requestMode === 'fallback' ? 'react' : requestMode}`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', requestMode === 'fallback' ? 'legacy' : requestMode);
    await expect.poll(() => page.evaluate(() => document.body.inert)).toBe(false);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.evaluate(async () => document.fonts.ready);
    await page.locator('#home-alias').fill(alias);
    await page.evaluate(async events => {
      const { socket } = await import('/clientSocketAdapter.js');
      const packets = [];
      socket.onAnyOutgoing((event, packet) => {
        if (!events.includes(event)) return;
        const { roomName, visibility, roomId, roomCode, boardVariant, requestId, key, value, nickname } = packet;
        packets.push({ event, roomName, visibility, roomId, roomCode, boardVariant, requestId, key, value, nickname });
      });
      window.__lobbyTrace = packets;
    }, wireEvents);
    return page;
  }
  async function shot(page, name, selector) {
    await page.mouse.move(8, 8);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.locator(selector).screenshot({ path: resolve(output, name + '.png'), animations: 'disabled', caret: 'hide' });
    captures.push(name);
  }
  const project = page => page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const self = state.players.find(player => player.clientId === state.clientId);
    return {
      phase: state.phase, visibility: state.roomVisibility, roomCode: state.roomCode || '', pending: state.roomEntryPending,
      variant: state.boardVariant, alias: state.alias, seated: Boolean(self), position: self?.pos, cash: self?.cash,
      owner: state.players.find(player => player.id === state.owners[5])?.name, messages: state.messages.length, log: state.log.length,
      busy: state.presentationBusy, bots: state.settings.bots, botCount: state.players.filter(player => player.bot).length,
      roster: state.players.filter(player => !player.bot).map(player => player.name).sort(),
    };
  });
  const trace = (page, event = null) => page.evaluate(event => window.__lobbyTrace.filter(row => !event || row.event === event), event);
  const eventCount = async (page, event, count) => expect.poll(async () => (await trace(page, event)).length).toBe(count);
  const status = (page, model) => expect.poll(() => project(page)).toMatchObject(model);
  const primary = (page, name) => page.getByRole('button', { name, exact: true }).and(page.locator('#roll-btn'));
  async function confirmAppearance(page, index) {
    await expect(page.locator('#setup-wrap')).toHaveAttribute('aria-hidden', 'false');
    await page.locator(`#setup-grid [data-app="${index}"]`).click();
    await page.locator('#setup-start-btn').click();
    await expect(page.locator('#setup-wrap')).toHaveAttribute('aria-hidden', 'true');
  }
  async function leave(page, title, action = 'confirm') {
    await page.locator('#brand-home').click();
    await expect(page.locator('#confirm-title')).toHaveText(title);
    await expect(page.locator('#confirm-cancel')).toBeFocused();
    if (action === 'cancel') await page.locator('#confirm-cancel').click();
    if (action === 'confirm') await page.locator('#confirm-accept').click();
    if (action !== 'hold') await expect(page.locator('#confirm-modal')).toBeHidden();
  }
  const [host, peer, solo] = await Promise.all([seat('NOVA', 'react'), seat('JUNO', 'legacy'), seat('ELLIS', 'fallback')]);
  assert.equal(missingBundle, 1);
  assert.deepEqual(fallbackWarnings, ['ELLIS']);

  await host.locator('#quick-table-btn').click();
  const hosting = host.locator('.parlor-toast').filter({ hasText: 'NO OPEN TABLES. HOSTING A NEW PUBLIC TABLE WITH CLASSIC RULES.' });
  await expect(hosting).toBeVisible();
  await status(host, { phase: 'setup', roomCode: '', visibility: 'public', pending: false, seated: true, variant: 'standard-40', roster: ['NOVA'] });
  await shot(host, '01-react-quick-table-creates-standard', '.parlor-toast:has-text("NO OPEN TABLES. HOSTING A NEW PUBLIC TABLE WITH CLASSIC RULES.")');
  await confirmAppearance(host, 0);
  await status(host, { phase: 'lobby', bots: 0 });
  assert.equal((await trace(host, 'list-rooms')).length, 1);
  const [quickCreate] = await trace(host, 'create-room');
  assert.match(quickCreate.requestId, /\S/);
  assert.deepEqual([quickCreate.roomName, quickCreate.visibility, quickCreate.boardVariant], ['QUICK TABLE', 'public', 'standard-40']);
  assert.deepEqual((await trace(host, 'set-setting')).map(row => [row.key, row.value]), [
    ['vacationCash', false], ['trading', true], ['auction', true],
  ]);

  await peer.locator('#quick-table-btn').click();
  await expect(peer.locator('.parlor-toast').filter({ hasText: 'OPEN TABLE FOUND. JOINING NOW.' })).toBeVisible();
  await status(peer, { phase: 'setup', roomCode: '', visibility: 'public', pending: false, seated: true, roster: ['JUNO', 'NOVA'] });
  await shot(peer, '02-original-quick-table-fills-open-seat', '.parlor-toast:has-text("OPEN TABLE FOUND. JOINING NOW.")');
  await confirmAppearance(peer, 1);
  await status(peer, { phase: 'lobby' });
  await status(host, { roster: ['JUNO', 'NOVA'] });
  const [quickJoin] = await trace(peer, 'join-room');
  assert(quickJoin.roomId && !quickJoin.roomCode && !quickJoin.requestId);
  assert.equal((await trace(peer, 'create-room')).length, 0);
  assert.equal((await trace(peer, 'list-rooms')).length, 1);
  await leave(peer, 'Leave this room?', 'hold');
  await shot(peer, '03-original-public-lobby-leave-guard', '#confirm-card');
  await peer.locator('#confirm-cancel').click();
  await expect(peer.locator('#confirm-modal')).toBeHidden();
  await status(peer, { phase: 'lobby', seated: true });
  assert.equal((await trace(peer, 'leave-room')).length, 0);
  await leave(peer, 'Leave this room?');
  await eventCount(peer, 'leave-room', 1);
  await status(peer, { phase: 'home', log: 0, messages: 0 });
  await status(host, { phase: 'lobby', roster: ['NOVA'] });
  await leave(host, 'Leave this room?');
  await eventCount(host, 'leave-room', 1);
  await status(host, { phase: 'home', log: 0, messages: 0 });

  async function refusePrivateCode(page, alias, screenshot) {
    await page.locator('#open-join-btn').click();
    await page.locator('#room-join').fill(refusedCode);
    await page.locator('#join-nickname').fill(alias);
    await page.locator('#join-room-submit').click();
    await expect(page.locator('#rooms-panel-join')).toBeVisible();
    await expect(page.locator('#join-form-error')).toHaveText('Room not found.');
    await expect(page.locator('#room-join')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#room-join')).toHaveValue(refusedCode);
    await expect(page.locator('#join-nickname')).toHaveValue(alias);
    await expect(page.locator('#join-room-submit')).toBeEnabled();
    await status(page, { phase: 'home', alias, pending: false });
    await shot(page, screenshot, '#rooms-panel-join');
  }

  await refusePrivateCode(host, 'NOVA', '04-react-private-refusal-retains-draft');
  await host.locator('#rooms-close').click();
  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('NORTH DOCK');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(roomCode);
  await host.locator('#room-create-btn').click();
  // Saved look skips setup on the second table.
  await status(host, { phase: 'lobby', visibility: 'private', roomCode, pending: false, seated: true, roster: ['NOVA'] });
  await refusePrivateCode(peer, 'JUNO', '05-original-private-refusal-retains-draft');
  await peer.locator('#room-join').fill(roomCode);
  await peer.locator('#join-room-submit').click();
  await status(peer, { phase: 'lobby', visibility: 'private', roomCode, pending: false, seated: true, roster: ['JUNO', 'NOVA'] });
  await expect(peer.locator('#lobby-start-btn')).toHaveText('Host Starts Round');
  await expect(peer.locator('#lobby-start-btn')).toBeDisabled();
  await shot(peer, '06-original-private-join-recovered-host-control', '#lobby-start-btn');
  assert.deepEqual((await trace(peer, 'join-room')).map(row => row.roomCode), [undefined, refusedCode, roomCode]);

  await solo.locator('#play-vs-computer-btn').click();
  await status(solo, { phase: 'setup', visibility: 'private', bots: 1, pending: false, seated: true, roster: ['ELLIS'] });
  const [soloCreate] = await trace(solo, 'create-room');
  assert.match(soloCreate.requestId, /\S/);
  assert.match(soloCreate.roomCode, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.deepEqual([soloCreate.roomName, soloCreate.visibility, soloCreate.boardVariant], ['COMPUTER TABLE', 'private', 'standard-40']);
  assert.equal((await trace(solo, 'start-game')).length, 0);
  await shot(solo, '07-bundle-fallback-solo-appearance-before-start', '#setup-wrap .setup-card');
  await confirmAppearance(solo, 2);
  await status(solo, { phase: 'playing', visibility: 'private', roomCode: soloCreate.roomCode, bots: 1,
    botCount: 1, roster: ['ELLIS'], seated: true, cash: 1500 });
  await eventCount(solo, 'start-game', 1);
  assert.deepEqual((await trace(solo, 'set-setting')).map(row => [row.key, row.value]), [
    ['vacationCash', false], ['trading', true], ['auction', true], ['bots', 1],
  ]);
  await expect(primary(solo, 'Roll Dice')).toBeEnabled();
  await shot(solo, '08-bundle-fallback-solo-round-ready', '#player-list');
  await primary(solo, 'Roll Dice').click();
  await status(solo, { position: 5, busy: false });
  const buy = solo.locator('#hud-choice-buy:visible,#choice-buy:visible').first();
  await expect(buy).toBeEnabled();
  await buy.click();
  await status(solo, { owner: 'ELLIS', cash: 1300 });
  await expect(primary(solo, 'End Turn')).toBeEnabled();
  await leave(solo, 'Leave active round?', 'hold');
  await shot(solo, '09-bundle-fallback-active-round-leave-guard', '#confirm-card');
  await solo.locator('#confirm-accept').click();
  await status(solo, { phase: 'home', log: 0, messages: 0 });
  for (const event of ['start-game', 'roll-dice', 'purchase-property', 'leave-room']) await eventCount(solo, event, 1);

  assert.deepEqual(errors, []);
  const outputTrace = async page => (await trace(page)).map(row => ({
    ...row, ...(row.requestId ? { requestId: 'present' } : {}),
    ...(row.roomId ? { roomId: '(public ID)' } : {}),
    ...(row.roomName === 'COMPUTER TABLE' ? { roomCode: '(generated private code)' } : {}),
  }));
  await writeFile(resolve(output, 'trace.json'), JSON.stringify({
    viewport, captures, renderer: { host: 'react', peer: 'legacy', solo: 'react request → original renderer' },
    missingBundle, fallbackWarnings, errors, traces: {
      host: await outputTrace(host), peer: await outputTrace(peer), solo: await outputTrace(solo),
    },
  }, null, 2) + '\n');
  console.log(`PASS ${viewport.width}x${viewport.height}: ${captures.length} captures; real quick create/join/leave, refused/recovered private join, staged one-bot start after normal fallback, roll, purchase and leave.`);
} finally {
  await browser?.close();
  await server.close();
}
