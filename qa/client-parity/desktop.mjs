#!/usr/bin/env node
// Real two-browser guest journey. Drive inputs/buttons, not app fixture
// setters or test sockets. A projection read checks seat/money after reload.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import {expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {serverFixture} from './fixture.mjs';
import {decodeRoomProjection} from '../../client-v2/wire/roomProjection.ts';

const options=parseArgs({options:{
  host:{type:'string',default:'react'},guest:{type:'string',default:'legacy'},
  width:{type:'string',default:'1920'},height:{type:'string',default:'1080'},
  rollback:{type:'boolean',default:false},
}}).values;
for(const choice of [options.host,options.guest])assert(['react','legacy'].includes(choice));
assert.notEqual(options.host,options.guest,'use one original client and one React client');
const width=Number(options.width),height=Number(options.height);
assert([[1920,1080],[2560,1440]].some(([w,h])=>width===w && height===h),'use a supported desktop resolution');
const server=await serverFixture();
const marker='data-poorup-client';
let browser;
const errors=[];
try {
  browser=await chromium.launch({executablePath:process.env.POORUP_QA_BROWSER || undefined});
  const contextOptions={viewport:{width,height},deviceScaleFactor:1};
  const setup=async mode=>{
    const ctx=await browser.newContext({...contextOptions, reducedMotion:'reduce'}),page=await ctx.newPage();
    page.setDefaultTimeout(30_000);
    page.on('pageerror',e=>{errors.push(String(e.message));console.error('Page error:',e.message);});
    const transports=[], connected=new Set(), wire={received:0,purchaseIntents:0,rejected:[]};
    page.on('websocket',s=>{
      if(new URL(s.url()).pathname!=='/socket.io/')return;transports.push(s.url());
      s.on('framesent',({payload})=>{
        if(typeof payload!=='string')return;
        if(/^42\d*\["purchase-property"/.test(payload))wire.purchaseIntents++;
      });
      s.on('framereceived',({payload})=>{
        if(typeof payload==='string' && payload.startsWith('40{')){
          const {sid}=JSON.parse(payload.slice(2)); if(sid)connected.add(sid);
        }
        if(typeof payload!=='string' || !payload.startsWith('42["update-state",'))return;
        const [,snapshot]=JSON.parse(payload.slice(2)),result=decodeRoomProjection(snapshot);
        wire.received++;if(!result.ok)wire.rejected.push(result.reason);
      });
    });
    await page.goto(`${server.url}/?client=${mode}`);
    await expect(page.locator('html')).toHaveAttribute(marker,mode,{timeout:30_000});
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE',{timeout:15000});
    await page.locator('#home-alias').waitFor();
    connected.add(await page.evaluate(async()=>(await import('/clientSocketAdapter.js')).socket.id));
    return {page,mode,transports,connected,wire};
  };
  const host=await setup(options.host),guest=await setup(options.guest);
  const a=host.page,b=guest.page;
  await a.locator('#home-alias').fill('ALEX');await a.locator('#open-create-btn').click();
  if(host.mode==='react')await expect(a.locator('#rooms-panel-create')).toHaveAttribute('data-client-renderer','react');
  await a.locator('#room-create-name').fill('QA contract');
  await a.locator('[data-vis="private"]').click();await a.locator('#room-create-code').fill('QA2WEB');
  await a.locator('#room-create-btn').click();await a.locator('#setup-start-btn').click();
  await b.locator('#home-alias').fill('MORGAN');await b.locator('#join-code-btn').click();
  if(guest.mode==='react')await expect(b.locator('#rooms-panel-join')).toHaveAttribute('data-client-renderer','react');
  await b.locator('#room-join').fill('QA2WEB');await b.locator('#join-nickname').fill('MORGAN');
  await b.locator('#join-room-submit').click();await b.locator('#setup-grid [data-app="1"]').click();await b.locator('#setup-start-btn').click();
  await a.getByText('MORGAN',{exact:true}).first().waitFor();
  await b.locator('#lobby-ready-btn').click();
  await expect(b.locator('#lobby-ready-btn')).toHaveAttribute('aria-pressed','true');
  await a.locator('#lobby-start-btn').click();
  const reactViews=[host,guest].filter(x=>x.mode==='react');
  for(const view of reactViews){
    await expect(view.page.locator('#react-board-tiles')).toHaveAttribute('data-client-renderer','react');
    await expect(view.page.locator('#react-board-tiles [data-tile]')).toHaveCount(40);
    await expect(view.page.locator('#react-hud-actions')).toHaveAttribute('data-client-renderer','react');
    await expect(view.page.locator('#react-hud-actions #roll-btn')).toHaveCount(1);
  }
  const ingressListeners=p=>p.evaluate(async()=>(await import('/clientSocketAdapter.js')).socket.listeners('update-state').length);
  for(const seat of reactViews)assert.equal(await ingressListeners(seat.page),1,
    'React shares one validated listener for both hydration consumers');
  const roll=(p,name)=>p.locator('#roll-btn').filter({hasText:name});
  await roll(a,/roll dice/i).click();
  const buy=a.locator('#choice-buy:visible,#hud-choice-buy:visible').first();
  await expect(buy).toBeVisible();
  await expect.poll(async()=>await a.evaluate(async()=>(await import('/clientState.js')).state.presentationBusy),{timeout:30_000}).toBe(false);
  if(host.mode==='react')await expect(a.locator('#hud-choice-row')).toHaveAttribute('data-client-renderer','react');
  await buy.click();
  const snap=page=>page.evaluate(async()=>{
    const {state}=await import('/clientState.js');
    const me=state.players[0];
    return {mySeat:me?.serverId,cash:me?.cash,match:state.serverGameStartedAt,room:state.roomCode,owner:state.owners?.[5]??null,
      alias:me?.name,players:state.players.map(p=>({id:p.serverId,name:p.name,cash:p.cash}))};
  });
  await expect.poll(async()=>(await snap(a)).cash,{timeout:30_000}).toBe(1300);
  for(const view of reactViews){
    const tile=view.page.locator('#react-board-tiles [data-tile="5"]');
    await expect(tile).toHaveClass(/(?:^|\s)is-owned(?:$|\s)/);
    await expect(tile).toHaveAccessibleName(/alex/i);
  }
  const aAfter=await snap(a);
  assert.equal(aAfter.cash,1300,'host sees purchase price charged once');
  assert.equal(host.wire.purchaseIntents,1,'ready purchase caused exactly one outgoing game intent');
  await roll(a,/end turn/i).click();
  await roll(b,/roll dice/i).waitFor();
  const before=await snap(b);
  assert.ok(before.mySeat);assert.ok(before.match);assert.equal(before.players.length,2);
  assert.equal(before.room,'QA2WEB');assert.equal(before.players.find(p=>p.name.toUpperCase()==='ALEX')?.cash,1300);
  await b.reload();
  await expect.poll(()=>b.locator('html').getAttribute(marker),{timeout:30_000}).toBe(guest.mode);
  await roll(b,/roll dice/i).waitFor();
  await expect.poll(async()=>await snap(b),{timeout:30_000}).toEqual(before);
  guest.connected.add(await b.evaluate(async()=>(await import('/clientSocketAdapter.js')).socket.id));
  const after=await snap(b);assert.deepEqual(after,before,'reloaded guest reclaimed the same exact seat/snapshot');
  await roll(b,/roll dice/i).click();await roll(b,/end turn/i).click();
  await roll(a,/roll dice/i).waitFor();
  const settled=await snap(a),guestCash=settled.players.find(p=>p.name.toUpperCase()==='MORGAN')?.cash;
  assert.ok(guestCash<1500);assert.equal(settled.cash-1300,1500-guestCash);
  assert.equal(host.connected.size,1,'only one accepted host socket');
  assert.equal(guest.connected.size,2,'guest connects once and reconnects once after reload');
  let rollback=null;
  if(options.rollback){
    const view=reactViews[0];assert.ok(view,'--rollback needs a React seat');
    const page=view.page;const beforeSwitch=await snap(page),connections=view.connected.size;
    await page.goto(`${server.url}/?client=legacy`);
    await expect.poll(()=>page.locator('html').getAttribute(marker),{timeout:30_000}).toBe('legacy');
    await expect.poll(()=>snap(page),{timeout:30_000}).toEqual(beforeSwitch);
    view.connected.add(await page.evaluate(async()=>(await import('/clientSocketAdapter.js')).socket.id));
    assert.equal(view.connected.size,connections+1,'rollback opens exactly one replacement socket on full navigation');
    assert.equal(await ingressListeners(page),2,'legacy loaded both original wire handlers');
    await expect(page.locator('#react-board-tiles')).toHaveCount(0);
    await expect(page.locator('#board-grid [data-tile="5"].is-owned')).toHaveAccessibleName(/alex/i);
    rollback={seat:view===host?'host':'guest',sameSeat:true,sameBalances:true,legacyListeners:2};
  }
  assert.deepEqual(errors,[]);
  for(const {wire} of [host,guest]){assert.ok(wire.received>=5,'must inspect real browser update-state packets');assert.deepEqual(wire.rejected,[]);}
  console.log(JSON.stringify({script:fileURLToPath(import.meta.url).split('/').pop(),
    options,actions:['host','join','start','roll','buy','end','guest reload and reclaim','guest roll','rent','end'],
    acceptedSockets:{host:host.connected.size,guestIncludingReload:guest.connected.size},websocketAttempts:{host:host.transports.length,guest:guest.transports.length},players:2,
    wire:{host:host.wire,guest:guest.wire},rollback,reactSeatChecks:reactViews.map(v=>({role:v===host?'host':'guest',board:40,hud:true,airportOwner:'ALEX'})),
    balancesAfterRent:{host:settled.cash,guest:guestCash},pageErrors:errors,passed:true},null,2));
}finally{await browser?.close();await server.close();}
