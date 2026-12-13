#!/usr/bin/env node
// Real table save, same-tab explicit resume and independent tab refusal.
// Only the optional UI bundle and first socket handshake are delayed in QA.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { expect as baseExpect } from '@playwright/test';
import { chromium } from 'playwright';
import { serverFixture } from './fixture.mjs';

const expect=baseExpect.configure({ timeout:12_000 });
const { values }=parseArgs({ options:{
  checkout:{ type:'string',default:'.' },output:{ type:'string' },width:{ type:'string' },height:{ type:'string' },
} });
assert(values.output);
const viewport={ width:Number(values.width),height:Number(values.height) };
assert([[1920,1080],[2560,1440]].some(([w,h])=>w===viewport.width && h===viewport.height));
const output=resolve(values.output);
await mkdir(output,{ recursive:true });
const server=await serverFixture({ checkout:resolve(values.checkout),dice:[2,3],neutralMarket:true });
const captures=[], errors=[], runtimeWarnings=[];
let browser, withheldBundle=0, handshakeHeld=0, blockBundle=false, waitHandshake=null, releaseHandshake;
const code='SAVE46';

try {
  browser=await chromium.launch({ executablePath:process.env.POORUP_QA_BROWSER || undefined });
  function isHandshake(url) {
    return url.pathname==='/socket.io/' && url.searchParams.has('EIO');
  }

  async function browserContext(host) {
    const context=await browser.newContext({ viewport,locale:'en-US',timezoneId:'UTC',deviceScaleFactor:1,reducedMotion:'reduce' });
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if (url.origin !== server.url) return url.protocol==='data:' || url.protocol==='blob:' ? route.continue() : route.abort();
      if (host && blockBundle && url.pathname==='/client-v2-dist/entry.js') {
        withheldBundle++;
        return route.abort();
      }
      const gate=waitHandshake;
      if (host && gate && isHandshake(url)) {
        handshakeHeld++;
        await gate;
      }
      return route.continue();
    });
    return context;
  }
  async function open(context,label,mode='react') {
    const page=await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on('pageerror',err=>errors.push([label,err.message]));
    page.on('console',message=>{
      if (message.type()==='warning' && message.text().includes('React client could not start')) runtimeWarnings.push(label);
    });
    await page.goto(`${server.url}/?client=${mode}`);
    await ready(page,mode,true);
    return page;
  }
  async function ready(page,mode,online) {
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect.poll(()=>page.evaluate(()=>document.body.inert)).toBe(false);
    if (online) await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.evaluate(async()=>document.fonts.ready);
  }
  async function appearance(page,index) {
    await page.locator(`#setup-grid [data-app="${index}"]`).click();
    await page.locator('#setup-start-btn').click();
    await expect(page.locator('#setup-wrap')).toHaveAttribute('aria-hidden','true');
  }
  async function shot(page,name,selector) {
    await page.mouse.move(8,8);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await page.locator(selector).screenshot({ path:resolve(output,name+'.png'),animations:'disabled',caret:'hide' });
    captures.push(name);
  }
  const route=page=>page.evaluate(async()=>{
    const { state }=await import('/clientState.js');
    const { socket }=await import('/clientSocketAdapter.js');
    const me=state.players.find(player=>player.clientId===state.clientId);
    return {
      room:state.roomCode, phase:state.phase, seat:me?.serverId, socket:socket.id || null, cash:me?.cash,
      position:me?.pos, owner:state.players.find(player=>player.id===state.owners[5])?.name, busy:state.presentationBusy,
      activity:state.economySnapshotStatus, tab:state.tab, playing:state.gameStarted,
      status:state.connectionStatus, muted:state.suppressRoomUpdates,
      bufferedRestores:socket.sendBuffer.filter(packet=>packet.data?.[0]==='restore-session').length,
    };
  });
  const snapshot=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('poorup.save.v1')));
  const stateIs=(page,model)=>expect.poll(()=>route(page)).toMatchObject(model);
  const primary=(page,name)=>page.getByRole('button',{name,exact:true}).and(page.locator('#roll-btn'));
  async function track(page) {
    await page.evaluate(async()=>{
      const { socket }=await import('/clientSocketAdapter.js');
      const packets=[];
      socket.onAnyOutgoing((event,packet)=>{
        if (['restore-session','get-economy-snapshot','start-game','roll-dice','purchase-property'].includes(event)) {
          packets.push({ event,tile:packet.tileIndex,hasClient:Boolean(packet.clientId) });
        }
      });
      window.__sessionTrace=packets;
    });
  }
  const trace=page=>page.evaluate(()=>window.__sessionTrace);
  const [soloContext,guestContext]=await Promise.all([browserContext(true),browserContext(false)]);
  const [host,peer]=await Promise.all([open(soloContext,'host'),open(guestContext,'peer','legacy')]);
  await host.locator('#home-alias').fill('MARIS');
  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('After Hours Harbor');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(code);
  await host.locator('#room-create-btn').click();
  await appearance(host,0);
  const market=host.locator('[data-setting="market"]');
  if (await market.getAttribute('aria-pressed') !== 'true') await market.click();
  await expect(market).toHaveAttribute('aria-pressed','true');

  await peer.locator('#home-alias').fill('TAL');
  await peer.locator('#open-join-btn').click();
  await peer.locator('#room-join').fill(code);
  await peer.locator('#join-nickname').fill('TAL');
  await peer.locator('#join-room-submit').click();
  await appearance(peer,1);
  await expect(host.locator('#player-list').getByText('TAL',{ exact:true })).toBeVisible();
  await track(host);
  await host.locator('#lobby-start-btn').click();
  await primary(host,'Roll Dice').click();
  await stateIs(host,{ position:5,busy:false });
  await host.locator('#hud-choice-buy:visible,#choice-buy:visible').first().click();
  await stateIs(host,{ room:code,phase:'playing',owner:'MARIS',cash:1300 });
  await expect(primary(host,'End Turn')).toBeEnabled();
  const played=await route(host);
  assert(played.seat && played.socket);
  await expect.poll(()=>snapshot(host)).toMatchObject({
    v:2,roomCode:code,owners:{ 5:'p1' },players:[{ name:'MARIS',cash:1300,pos:5 },{ name:'TAL',cash:1500 }],
  });
  const roundWire=await trace(host);
  assert.deepEqual(roundWire.map(({event})=>event),['start-game','roll-dice','purchase-property']);

  // Leave the actual network request pending through first paint, like a slow
  // reconnect. No response is fabricated; the visible Resume control queues
  // one real reconnect before the unchanged automatic connect handler runs.
  blockBundle=true;
  waitHandshake=new Promise(resolveGate=>{releaseHandshake=resolveGate;});
  await host.reload({ waitUntil:'domcontentloaded' });
  await ready(host,'legacy',false);
  assert.equal(withheldBundle,1);
  assert.deepEqual(runtimeWarnings,['host']);
  assert(handshakeHeld>=1);
  await expect(host.locator('#view-home')).toBeVisible();
  await expect(host.locator('#resume-btn')).toContainText('SAVE FOUND');
  await expect(host.locator('#resume-btn')).toBeVisible();
  await stateIs(host,{ phase:'home',socket:null,bufferedRestores:0 });
  await shot(host,'01-resume-marker-from-real-purchase','#resume-btn');
  await track(host);
  await host.locator('#resume-btn').click();
  await stateIs(host,{ phase:'home',socket:null,bufferedRestores:1,muted:false });
  waitHandshake=null;
  releaseHandshake();
  await expect(host.locator('#view-game')).toBeVisible();
  await stateIs(host,{
    room:code,phase:'playing',seat:played.seat,cash:1300,owner:'MARIS',position:5,playing:true,status:'online',bufferedRestores:0,
  });
  assert.notEqual((await route(host)).socket,played.socket);
  await expect(primary(host,'End Turn')).toBeEnabled();
  await expect(host.locator('#right-rail-body')).toContainText('ACC AIRPORT');
  await shot(host,'02-original-manual-resume-reloads-holdings','#right-rail-body');
  await expect.poll(()=>trace(host)).toHaveLength(2);
  assert.deepEqual((await trace(host)).map(({event})=>event),['restore-session','restore-session']);

  await host.locator('#tab-activity').click();
  await stateIs(host,{ tab:'activity',activity:'fresh' });
  await expect(host.locator('#right-rail-body')).toContainText('ACTIVITY DATA VERIFIED');
  await expect.poll(()=>trace(host)).toHaveLength(3);
  assert.equal((await trace(host)).at(-1).event,'get-economy-snapshot');
  const recoveredWire=await trace(host);

  // The actual saved marker survives normal tab close. A new guest tab may
  // see it, but its distinct seat identity cannot restore the old session.
  await host.close();
  blockBundle=false;
  const stale=await open(soloContext,'new guest tab');
  await expect(stale.locator('#resume-btn')).toBeVisible();
  await stateIs(stale,{ phase:'home',room:'',status:'online' });
  assert.equal((await snapshot(stale)).v,2);
  await track(stale);
  await stale.locator('#resume-btn').click();
  await expect(stale.locator('.parlor-toast.is-error')).toContainText('No active session found.');
  await expect(stale.locator('#resume-btn')).toBeHidden();
  await stateIs(stale,{ phase:'home',room:'',status:'offline' });
  assert.equal(await snapshot(stale),null);
  assert.deepEqual((await trace(stale)).map(({event})=>event),['restore-session']);
  await shot(stale,'03-react-expired-save-feedback','.parlor-toast.is-error');
  await shot(stale,'04-react-home-resume-cleared','.home-entry-desk');
  assert.deepEqual(errors,[]);
  const summary={
    viewport,captures,errors,withheldBundle,
    sameSeatRecovered:true,markerVersion:2,singleExplicitQueued:true,distinctTabRefused:true,
    endTurnRestored:true,economyFresh:true,expiredMarkerCleared:true,
    wire:{ round:roundWire,recovered:recoveredWire,expired:await trace(stale) },
  };
  await writeFile(resolve(output,'trace.json'),JSON.stringify(summary,null,2)+'\n');
  console.log(`PASS ${viewport.width}x${viewport.height}: real v2 save; one held explicit resume, same seat via original fallback; fresh economy; a distinct guest tab is refused and its placeholder is cleared.`);
} finally {
  releaseHandshake?.();
  await browser?.close();
  await server.close();
}
