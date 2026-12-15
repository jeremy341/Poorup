#!/usr/bin/env node
// Real two-seat turn, chat and transport recovery through the desktop page.
// No mocked room state or chat delivery. The local fixture samples two dice.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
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
assert([[1920,1080],[2560,1440]].some(([w,h]) => w === viewport.width && h === viewport.height));
const output = resolve(values.output);
await mkdir(output, { recursive: true });
const server = await serverFixture({ checkout: resolve(values.checkout), dice: [2,3], neutralMarket: true });
const captures = [], errors = [], warnings = [];
let missingBundle = 0, browser;
const roomCode = 'CHT605';
const tracked = ['send-chat','restore-session','roll-dice','decline-property','auction-bid','start-game'];

try {
  browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
  async function configureRoutes(context, fallback) {
    await context.route('**/*', route => {
      const target = new URL(route.request().url());
      if (target.origin === server.url) {
        if (fallback && target.pathname === '/client-v2-dist/entry.js') {
          missingBundle++;
          return route.abort();
        }
        return route.continue();
      }
      return target.protocol === 'data:' || target.protocol === 'blob:' ? route.continue() : route.abort();
    });
  }

  async function seat(alias, fallback) {
    const context = await browser.newContext({ viewport, locale: 'en-US', timezoneId:'UTC', deviceScaleFactor:1, reducedMotion:'reduce' });
    await configureRoutes(context, fallback);
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on('pageerror', error => errors.push([alias,error.message]));
    page.on('console', message => {
      if (message.type() === 'warning' && message.text().includes('React client could not start')) warnings.push(alias);
    });
    await page.goto(`${server.url}/?client=react`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', fallback ? 'legacy' : 'react');
    await expect.poll(() => page.evaluate(() => document.body.inert)).toBe(false);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.evaluate(async () => document.fonts.ready);
    await page.locator('#home-alias').fill(alias);
    await page.evaluate(tracked => import('/clientSocketAdapter.js').then(({ socket }) => {
      const packets = [];
      socket.onAnyOutgoing((event, packet) => {
        if (tracked.includes(event)) packets.push({ event, text: packet?.text, tileIndex: packet?.tileIndex, amount: packet?.amount });
      });
      window.__communicationTrace = packets;
    }), tracked);
    return page;
  }
  async function setup(page,index) {
    await page.locator(`#setup-grid [data-app="${index}"]`).click();
    await page.locator('#setup-start-btn').click();
    await expect(page.locator('#setup-wrap')).toHaveAttribute('aria-hidden','true');
  }
  async function shot(page,name) {
    await page.mouse.move(8,8);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.locator('.chat-panel').screenshot({ path:resolve(output,name+'.png'), animations:'disabled', caret:'hide' });
    captures.push(name);
  }
  const model = page => page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const { socket } = await import('/clientSocketAdapter.js');
    return {
      phase:state.phase, roomCode:state.roomCode, status:state.connectionStatus, announcement:state.lastConnectionAnnouncement,
      socket:socket.id || null, player:state.players[0]?.serverId, ownName:state.players[0]?.name,
      messages:state.messages.map(row=>({ text:row.text, who:row.who })), log:state.log,
      seatCounts:state.players.length, position:state.players[0]?.pos, busy:state.presentationBusy,
      owner:state.players.find(seat=>seat.id === state.owners[5])?.name, inAuction:Boolean(state.auction),
    };
  });
  const trace = page => page.evaluate(()=>window.__communicationTrace);
  const eventCount = async (page, name) => (await trace(page)).filter(packet=>packet.event===name).length;
  const [host,peer] = await Promise.all([seat('IVY',false),seat('REMY',true)]);
  assert.equal(missingBundle,1);
  assert.deepEqual(warnings,['REMY']);
  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('Harbor Notes');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(roomCode);
  await host.locator('#room-create-btn').click();
  await setup(host,0);
  const allowAuctions = host.locator('[data-setting="auction"]');
  if (await allowAuctions.getAttribute('aria-pressed') !== 'true') await allowAuctions.click();
  await expect(allowAuctions).toHaveAttribute('aria-pressed','true');

  await peer.locator('#open-join-btn').click();
  await peer.locator('#room-join').fill(roomCode);
  await peer.locator('#join-nickname').fill('REMY');
  await peer.locator('#join-room-submit').click();
  await setup(peer,1);
  await expect(host.locator('#player-list').getByText('REMY',{exact:true})).toBeVisible();
  await host.locator('#lobby-start-btn').click();
  for (const page of [host,peer]) {
    await expect.poll(()=>model(page)).toMatchObject({ phase:'playing', roomCode, seatCounts:2 });
    await page.locator('#chat-toggle').click();
    await expect(page.locator('#chat-input')).toBeEnabled();
  }

  const body = page => page.locator('#chat-body');
  const metrics = page => body(page).evaluate(node=>({
    top:node.scrollTop, max:node.scrollHeight-node.clientHeight,
    count:node.childElementCount, first:node.firstElementChild?.textContent,
  }));
  function chatInput(page) { return page.locator('#chat-input'); }
  async function send(page,text) {
    await chatInput(page).fill(text);
    await chatInput(page).press('Enter');
    await expect(chatInput(page)).toHaveValue('');
  }
  const notes = [];
  for (let i=1;i<=32;i++) {
    // Stay on the normal rate limit, using every real acknowledgement.
    if (i>1 && i%2===1) await delay(550);
    const text = `Note ${String(i).padStart(2,'0')}: after this circuit, meet by the harbor to review the open deeds and count the cash we have left.`;
    notes.push(text);
    await send(i%2===1 ? host : peer,text);
  }
  for (const page of [host,peer]) {
    await expect.poll(()=>metrics(page)).toMatchObject({ count:32 });
    assert((await metrics(page)).max>60,'the transcript overflows on the supported desktop viewport');
  }

  const arrivals = [];
  for (const [reader,writer,mode,text] of [
    [host,peer,'react','I can still see the first message. This arrived while I was reading upthread.'],
    [peer,host,'fallback','Latest harbor note: next round we should look at the airport after the auction.'],
  ]) {
    await body(reader).focus();
    await body(reader).press('Home');
    await expect.poll(async ()=>(await metrics(reader)).top).toBe(0);
    const before = await metrics(reader);
    await body(reader).evaluate(node=>{window.__oldChatRow = node.firstElementChild;});
    await delay(550);
    await send(writer,text);
    const affordance = reader.locator('#chat-new-message');
    await expect(affordance).toBeVisible();
    await expect(body(reader)).toBeFocused();
    assert.equal((await metrics(reader)).top,before.top);
    assert.deepEqual((await metrics(reader)).first,before.first);
    assert.equal((await metrics(reader)).count,before.count);
    await expect(body(reader).getByText(text,{exact:true})).toHaveCount(0);
    assert.equal((await model(reader)).messages.at(-1).text,text);
    await shot(reader,mode+'-paused-chat-new-message');
    await affordance.click();
    await expect(affordance).toBeHidden();
    await expect(body(reader).getByText(text,{exact:true})).toHaveCount(1);
    await expect.poll(async ()=>{ const m=await metrics(reader); return m.max-m.top; }).toBeLessThanOrEqual(32);
    assert.equal(await body(reader).evaluate(node=>window.__oldChatRow===node.firstElementChild),true,'React and original log keep old DOM rows');
    assert.equal((await metrics(reader)).count,before.count+1);
    await shot(reader,mode+'-chat-jump-to-latest');
    arrivals.push({ mode, ariaRole:await body(reader).getAttribute('role'),
      ariaRelevant:await body(reader).getAttribute('aria-relevant'), before:before.count, after:before.count+1 });
  }
  const chat = [...notes,...arrivals.map((_,i)=>i===0
    ? 'I can still see the first message. This arrived while I was reading upthread.'
    : 'Latest harbor note: next round we should look at the airport after the auction.')];
  for (const page of [host,peer]) assert.deepEqual((await model(page)).messages.map(row=>row.text),chat);

  // Drop only the guest's real transport while its browser is offline;
  // Socket.IO's normal reconnection and watched room restore run unchanged.
  const beforeReconnect = await model(peer);
  const restoresBefore = await eventCount(peer,'restore-session');
  await peer.context().setOffline(true);
  await peer.evaluate(async () => {
    const { socket } = await import('/clientSocketAdapter.js');
    socket.io.engine.close();
  });
  await expect.poll(()=>model(peer)).toMatchObject({ status:'reconnecting', announcement:'Table connection reconnecting….' });
  await peer.context().setOffline(false);
  await expect.poll(()=>model(peer)).toMatchObject({
    status:'online', announcement:'Live table connection restored.', roomCode,
    player:beforeReconnect.player, phase:'playing', messages:beforeReconnect.messages,
  });
  assert.notEqual((await model(peer)).socket,beforeReconnect.socket);
  await expect.poll(()=>eventCount(peer,'restore-session')).toBe(restoresBefore+1);
  await expect.poll(async()=>(await model(peer)).log.filter(line=>/reconnected to your room/i.test(line)).length).toBe(1);

  // Drive the rewritten snapshot host through ordinary auction open/close
  // callbacks. Prior auction screenshots are deliberately not repeated.
  await host.locator('#roll-btn').filter({ hasText:/roll dice/i }).click();
  await expect.poll(()=>model(host)).toMatchObject({ position:5, busy:false });
  await host.locator('#choice-auction:visible,#hud-choice-auction:visible').first().click();
  for (const page of [host,peer]) {
    await expect(page.locator('#auction-modal')).toBeVisible();
    await expect(page.locator('#auction-card-title')).toHaveText('ACC AIRPORT');
  }
  await expect(peer.locator('#auction-close')).toBeFocused();
  await peer.locator('#auction-card [data-bid="20"]').press('Enter');
  await expect(host.locator('#auction-leader')).toHaveText('REMY');
  for (const page of [host,peer]) {
    await expect.poll(()=>model(page)).toMatchObject({ owner:'REMY', inAuction:false });
    await expect(page.locator('#auction-modal')).toBeHidden();
    assert.deepEqual((await model(page)).messages.map(row=>row.text),chat);
  }
  assert.equal(await eventCount(host,'decline-property'),1);
  assert.equal(await eventCount(peer,'auction-bid'),1);
  assert.equal(await eventCount(host,'send-chat'),17);
  assert.equal(await eventCount(peer,'send-chat'),17);
  assert.deepEqual(errors,[]);
  await writeFile(resolve(output,'trace.json'),JSON.stringify({
    viewport,captures,errors,arrivals,missingBundle,warnings, chatRows:chat.length,
    reconnect:{ sameSeat:true, announcement:'Live table connection restored.', separateActivityEntries:1 },
    auction:{ title:'ACC AIRPORT', owner:'REMY', closedForBoth:true },
    wire:{ host:await trace(host), peer:await trace(peer) },
  },null,2)+'\n');
  console.log(`PASS ${viewport.width}x${viewport.height}: ${chat.length} acknowledged messages, retained DOM and reading position, same-seat reconnect with one activity notice, and real auction settlement.`);
} finally {
  await browser?.close();
  await server.close();
}
