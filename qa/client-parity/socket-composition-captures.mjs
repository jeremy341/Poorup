#!/usr/bin/env node
// Normal guest play and actual Socket.IO packets. No client state is seeded
// and no game command is emitted by the test outside the browser controls.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { expect } from '@playwright/test';
import { chromium } from 'playwright';
import { serverFixture } from './fixture.mjs';

const { values } = parseArgs({options:{
  checkout:{type:'string',default:'.'}, output:{type:'string'},
  width:{type:'string',default:'1920'}, height:{type:'string',default:'1080'},
}});
assert(values.output);
const viewport = {width:Number(values.width),height:Number(values.height)};
assert([[1920,1080],[2560,1440]].some(([w,h]) => w===viewport.width && h===viewport.height));
const output = resolve(values.output);
await mkdir(output,{recursive:true});
const server = await serverFixture({checkout:resolve(values.checkout),dice:[2,3],neutralMarket:true});
const errors = [], captures = [];
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.POORUP_QA_BROWSER || undefined});
  const ready = async (page,mode) => {
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.evaluate(async()=>document.fonts.ready);
  };
  async function seat(mode) {
    const context = await browser.newContext({viewport,locale:'en-US',timezoneId:'UTC',deviceScaleFactor:1,reducedMotion:'reduce'});
    await context.route('**/*',route=>{
      const target = new URL(route.request().url());
      return target.origin===server.url || target.protocol==='data:' || target.protocol==='blob:' ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(`${server.url}/?client=${mode}`);
    await ready(page,mode);
    return page;
  }
  async function shot(page,selector,name) {
    await page.mouse.move(8,8);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await page.locator(selector).screenshot({path:resolve(output,name+'.png'),animations:'disabled',caret:'hide'});
    captures.push(name);
  }
  const [host,peer] = await Promise.all([seat('react'),seat('legacy')]);
  const project = page => page.evaluate(async()=>{
    const { state } = await import('/clientState.js');
    const { socket } = await import('/clientSocketAdapter.js');
    const active = state.playerContracts?.active || [];
    const self = state.players.find(player=>player.clientId===state.clientId);
    return {
      room:state.roomCode, phase:state.phase, localSeat:self?.serverId, socketId:socket?.id,
      owner:state.players.find(player=>player.id===state.owners[5])?.name,
      cash:Object.fromEntries(state.players.map(player=>[player.name,player.cash])),
      pending:state.pendingTrade?.id || null, offers:state.offers.map(offer=>offer.id),
      contract:state.playerContractOffer?.id || state.playerContracts?.pending?.id || null,
      active:active.map(({amount,remaining})=>({amount,remaining})),
      provider:state.botProviderStatus?.state, busy:state.presentationBusy,
    };
  });
  async function recordWire(page) {
    await page.evaluate(async()=>{
      const { socket } = await import('/clientSocketAdapter.js');
      const trace = { incoming:[], outgoing:[] };
      socket.onAny(event=>trace.incoming.push(event));
      socket.onAnyOutgoing(event=>trace.outgoing.push(event));
      window.__socketCompositionTrace = trace;
    });
  }
  const wire = page => page.evaluate(()=>window.__socketCompositionTrace);
  const code = 'WIRE05';
  await host.locator('#home-alias').fill('LARK');
  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('Socket fixture');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(code);
  await host.locator('#room-create-btn').click();
  await host.locator('#setup-grid [data-app="0"]').click();
  await host.locator('#setup-start-btn').click();
  const financeSwitch = host.locator('[data-setting="playerFinance"]');
  if ((await financeSwitch.getAttribute('aria-pressed')) !== 'true') await financeSwitch.click();
  await expect(financeSwitch).toHaveAttribute('aria-pressed','true');
  await peer.locator('#home-alias').fill('RUE');
  await peer.locator('#open-join-btn').click();
  await peer.locator('#room-join').fill(code);
  await peer.locator('#join-nickname').fill('RUE');
  await peer.locator('#join-room-submit').click();
  await peer.locator('#setup-grid [data-app="1"]').click();
  await peer.locator('#setup-start-btn').click();
  await expect(host.locator('#player-list').getByText('RUE',{exact:true})).toBeVisible();
  await host.locator('#lobby-start-btn').click();
  for (const page of [host,peer]) {
    await expect.poll(async()=>(await project(page)).provider).toBe('unconfigured');
    await expect(page.locator('#bot-provider-banner')).toBeHidden();
    await recordWire(page);
  }

  const primary = (page,name) => page.getByRole('button',{name,exact:true}).and(page.locator('#roll-btn'));
  await primary(host,'Roll Dice').click();
  const buy = host.locator('#hud-choice-buy:visible,#choice-buy:visible').first();
  await expect(buy).toBeVisible();
  await expect.poll(async ()=>(await project(host)).busy,{timeout:12_000}).toBe(false);
  await buy.click();
  const initial = { cash:{LARK:1300,RUE:1500}, owner:'LARK' };
  await expect.poll(()=>project(host)).toMatchObject(initial);
  await primary(host,'End Turn').click();
  await expect(primary(peer,'Roll Dice')).toBeEnabled();

  await host.locator('#tab-holdings').click();
  await host.getByRole('button',{name:'Trade with RUE'}).click();
  await host.locator('#trade-card [data-side="me"][data-deed="5"]').click();
  await host.locator('#trade-their-cash').fill('185');
  await host.locator('#trade-send').click();
  await expect(peer.locator('#offer-modal')).toBeVisible();
  await expect(peer.locator('#offer-card')).toContainText('ACC AIRPORT');
  await expect(peer.locator('#offer-card')).toContainText('$185');
  await expect.poll(async()=>(await wire(peer)).incoming.filter(event=>event==='trade-offer')).toEqual(['trade-offer']);
  const before = await project(peer);
  assert(before.pending && before.localSeat && before.socketId);
  assert.deepEqual(before.offers,[before.pending]);
  await shot(peer,'#offer-card','01-legacy-received-deed-offer');

  await peer.locator('#offer-close').click();
  await expect(peer.locator('#offer-modal')).toBeHidden();
  await expect.poll(()=>project(peer)).toMatchObject({...initial,pending:before.pending});
  assert(!(await wire(peer)).outgoing.includes('respond-trade'));
  await peer.reload();
  await ready(peer,'legacy');
  await expect.poll(()=>project(peer)).toMatchObject({...initial,room:code,phase:'playing',localSeat:before.localSeat,pending:before.pending});
  assert.notEqual((await project(peer)).socketId,before.socketId);
  await expect(peer.locator('#offer-modal')).toBeHidden();
  await recordWire(peer);

  const tradeRow = page => page.locator('#right-rail-body [data-deal-view^="trade:"]');
  await peer.locator('#tab-deals').click();
  await expect(tradeRow(peer)).toContainText('NEEDS YOU');
  await expect(tradeRow(peer)).toContainText('$185');
  await shot(peer,'#right-rail-body [data-deal-view^="trade:"]','02-legacy-pending-trade-after-reload');
  await tradeRow(peer).click();
  await expect(peer.locator('#deal-detail-modal')).toBeVisible();
  await expect(peer.locator('#deal-detail-card')).toContainText('$185');
  await shot(peer,'#deal-detail-card','03-legacy-restored-deal-details');
  await peer.locator('#deal-detail-close').click();
  await expect(peer.locator('#deal-detail-modal')).toBeHidden();

  await host.locator('#tab-deals').click();
  await host.locator('#deals-filter-outgoing').click();
  await tradeRow(host).click();
  await host.locator('#deal-detail-card [data-deal-action="cancel"]').click();
  await expect(host.locator('#confirm-title')).toContainText('Cancel this deal?');
  await host.locator('#confirm-accept').click();
  for (const page of [host,peer]) await expect.poll(()=>project(page)).toMatchObject({...initial,pending:null});

  // The original inbox deliberately retains notifications for 15 seconds
  // so an older snapshot cannot erase a newly arrived trade. Once that
  // window is over, the next normal roll snapshot clears the withdrawn row.
  const grace = await peer.evaluate(async()=>{
    const { state } = await import('/clientState.js');
    const newest = Math.max(0,...state.offers.map(offer=>Number(offer.receivedAt)||0));
    return Math.max(0,newest+15_100-Date.now());
  });
  if (grace) await peer.waitForTimeout(grace);
  await primary(peer,'Roll Dice').click();
  await expect(primary(peer,'End Turn')).toBeEnabled({timeout:15_000});
  await expect(tradeRow(peer)).toHaveCount(0);
  await shot(peer,'#right-rail-body','04-legacy-deals-after-withdrawal');
  await primary(peer,'End Turn').click();
  const afterRent = { cash:{LARK:1325,RUE:1475}, owner:'LARK' };
  await expect.poll(()=>project(host)).toMatchObject(afterRent);

  // Reverse the receipt direction. The React seat receives a loan offer and
  // the original client gets the targeted activation broadcast after acceptance.
  await peer.locator('#tab-deals').click();
  await peer.locator('[data-finance-open="loan"]').click();
  const loan = peer.locator('#financing-card');
  await loan.locator('#finance-amount').fill('200');
  await loan.locator('#finance-loan-rate').fill('10');
  await loan.locator('#finance-loan-duration').fill('3');
  await expect(loan.locator('#financing-preview')).toContainText('$220');
  await loan.locator('#financing-send').click();
  await expect(host.locator('#deal-detail-modal')).toBeVisible();
  await expect(host.locator('#deal-detail-card')).toContainText('NEEDS YOU');
  await expect(host.locator('#deal-detail-card')).toContainText('$200');
  await expect.poll(async()=>(await wire(host)).incoming.filter(event=>event==='player-contract-offer')).toEqual(['player-contract-offer']);
  await shot(host,'#deal-detail-card','05-react-received-loan-offer');
  await host.locator('#deal-detail-card [data-deal-action="accept"]').click();
  const afterLoan = { cash:{LARK:1525,RUE:1275}, owner:'LARK', contract:null, active:[{amount:200,remaining:220}] };
  for (const page of [host,peer]) await expect.poll(()=>project(page)).toMatchObject(afterLoan);
  await expect.poll(async()=>(await wire(peer)).incoming.filter(event=>event==='player-contract-update')).toEqual(['player-contract-update']);
  await peer.locator('#deals-filter-active').click();
  const active = peer.locator('#right-rail-body .player-contract-row:has([data-finance-view])');
  await expect(active).toContainText('$220');
  await shot(peer,'#right-rail-body .player-contract-row:has([data-finance-view])','06-legacy-live-loan-update');
  await expect(primary(host,'Roll Dice')).toBeEnabled();

  const sent = async (page,event)=> (await wire(page)).outgoing.filter(name=>name===event).length;
  assert.equal(await sent(host,'propose-trade'),1);
  assert.equal(await sent(host,'cancel-trade'),1);
  assert.equal(await sent(peer,'respond-trade'),0);
  assert.equal(await sent(peer,'propose-player-contract'),1);
  assert.equal(await sent(host,'respond-player-contract'),1);
  assert.deepEqual(errors,[]);
  const report={viewport,captures,neutralDismissal:true,sameSeatAfterReload:true,confirmedWithdrawal:true,loanReceivedAndAccepted:true,windowErrors:errors};
  await writeFile(resolve(output,'coverage.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
} finally {
  await browser?.close();
  await server.close();
}
