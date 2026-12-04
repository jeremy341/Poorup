#!/usr/bin/env node
// Real room and ordinary table controls, including a reload with the optional
// React bundle unavailable. The table server and existing session are intact.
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
const server = await serverFixture({checkout:resolve(values.checkout),dice:[2,3,1,3,2,3],neutralMarket:true});
const errors = [], warnings = [], captures = [];
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.POORUP_QA_BROWSER || undefined});
  let disableReact = false, missingBundle = 0;
  async function ready(page,mode) {
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect.poll(()=>page.evaluate(()=>document.body.inert)).toBe(false);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.evaluate(async()=>document.fonts.ready);
  }
  async function seat(mode) {
    const context = await browser.newContext({viewport,locale:'en-US',timezoneId:'UTC',deviceScaleFactor:1,reducedMotion:'reduce'});
    await context.route('**/*',route=>{
      const target = new URL(route.request().url());
      if (target.origin===server.url) {
        if (mode==='react' && disableReact && target.pathname==='/client-v2-dist/entry.js') {
          missingBundle++;
          return route.abort();
        }
        return route.continue();
      }
      return target.protocol==='data:' || target.protocol==='blob:' ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{
      if (message.type()==='warning' && message.text().includes('React client could not start')) warnings.push(message.text());
    });
    await page.goto(`${server.url}/?client=${mode}`);
    await ready(page,mode);
    return page;
  }
  async function shot(page,name,selector) {
    await page.mouse.move(8,8);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const options = {path:resolve(output,name+'.png'),animations:'disabled',caret:'hide'};
    if (selector) await page.locator(selector).screenshot(options);
    else await page.screenshot(options);
    captures.push(name);
  }
  const [host,peer] = await Promise.all([seat('react'),seat('legacy')]);

  const project = page => page.evaluate(async()=>{
    const { state } = await import('/clientState.js');
    const { socket } = await import('/clientSocketAdapter.js');
    const self = state.players.find(player=>player.clientId===state.clientId);
    const ownerOf = index => state.players.find(player=>player.id===state.owners[index])?.name;
    return {
      room:state.roomCode, variant:state.boardVariant, self:self?.serverId, socketId:socket?.id,
      phase:state.phase, position:self?.pos, busy:state.presentationBusy, pool:state.pool,
      settings:{startingCash:state.settings.startingCash,maxPlayers:state.settings.maxPlayers,
        vacationPool:state.settings.vacationPool,noRentInJail:state.settings.noRentInJail,auction:state.settings.auction},
      cash:Object.fromEntries(state.players.map(player=>[player.name,player.cash])),
      airport:ownerOf(5), lagos:ownerOf(10),
    };
  });
  async function track(page) {
    await page.evaluate(async()=>{
      const { socket } = await import('/clientSocketAdapter.js');
      const wire = {settings:[],actions:[]};
      socket.onAnyOutgoing((event,packet)=>{
        if (event==='set-setting') wire.settings.push([packet.key,packet.value]);
        else if (['start-game','roll-dice','purchase-property','end-turn'].includes(event)) wire.actions.push(event);
      });
      window.__applicationEntryTrace = wire;
    });
  }
  const trace = page => page.evaluate(()=>window.__applicationEntryTrace);
  const primary = (page,name) => page.getByRole('button',{name,exact:true}).and(page.locator('#roll-btn'));
  const code = 'METRO8';
  await host.locator('#home-alias').fill('SAGE');
  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('Metro evening');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(code);
  await host.locator('#room-create-btn').click();
  await host.locator('#setup-grid [data-app="0"]').click();
  await host.locator('#setup-start-btn').click();
  await expect(host.locator('#player-list').getByText('SAGE',{exact:true})).toBeVisible();
  await track(host);
  await host.locator('[data-setting="boardVariant"]').selectOption('metro-52');
  await expect(host.locator('#board-grid')).toHaveAttribute('data-board-variant','metro-52');
  for (const maxPlayers of [5,6]) {
    await host.locator('[data-step="maxPlayers"][data-dir="1"]').click();
    await expect.poll(async()=>(await project(host)).settings.maxPlayers).toBe(maxPlayers);
  }
  await host.locator('[data-setting="startingCash"]').selectOption('2500');
  for (const [key,value] of [['vacationPool',true],['noRentInJail',true],['auction',false]]) {
    const control=host.locator(`[data-setting="${key}"]`);
    assert.notEqual(await control.getAttribute('aria-pressed'),String(value),'fixture requires a regular setting change');
    await control.click();
    await expect(control).toHaveAttribute('aria-pressed',String(value));
  }
  const settings = {startingCash:2500,maxPlayers:6,vacationPool:true,noRentInJail:true,auction:false};
  await expect.poll(()=>project(host)).toMatchObject({variant:'metro-52',settings});
  assert.deepEqual((await trace(host)).settings,[
    ['boardVariant','metro-52'],['maxPlayers',5],['maxPlayers',6],['startingCash',2500],
    ['vacationCash',true],['noRentWhileInPrison',true],['auction',false],
  ]);

  await peer.locator('#home-alias').fill('TESS');
  await peer.locator('#open-join-btn').click();
  await peer.locator('#room-join').fill(code);
  await peer.locator('#join-nickname').fill('TESS');
  await peer.locator('#join-room-submit').click();
  await peer.locator('#setup-grid [data-app="1"]').click();
  await peer.locator('#setup-start-btn').click();
  await expect(host.locator('#player-list').getByText('TESS',{exact:true})).toBeVisible();
  await expect.poll(()=>project(peer)).toMatchObject({variant:'metro-52',settings,phase:'lobby'});
  await expect(peer.locator('[data-setting="startingCash"]')).toBeDisabled();
  await shot(host,'01-react-custom-metro-lobby');
  await shot(peer,'02-original-guest-synced-settings','#lobby-settings-body');

  await host.locator('#lobby-start-btn').click();
  const initialCash = {SAGE:2500,TESS:2500};
  for (const page of [host,peer]) await expect.poll(()=>project(page)).toMatchObject({cash:initialCash,phase:'playing'});
  await expect(host.locator('#react-board-tiles [data-tile]')).toHaveCount(52);
  await expect(peer.locator('#board-grid [data-tile]')).toHaveCount(52);
  await expect(primary(host,'Roll Dice')).toBeEnabled();
  await shot(host,'03-react-custom-metro-started');

  async function roll(page,position) {
    await expect(primary(page,'Roll Dice')).toBeEnabled();
    await primary(page,'Roll Dice').click();
    await expect.poll(()=>project(page),{timeout:12_000}).toMatchObject({position,busy:false});
  }
  async function buy(page,expectedCash) {
    const button=page.locator('#hud-choice-buy:visible,#choice-buy:visible').first();
    await expect(button).toBeEnabled();
    await button.click();
    await expect.poll(()=>project(page)).toMatchObject({cash:expectedCash});
  }
  await roll(host,5);
  await buy(host,{SAGE:2300,TESS:2500});
  await expect(primary(host,'End Turn')).toBeEnabled();
  assert.deepEqual((await trace(host)).actions,['start-game','roll-dice','purchase-property']);
  const live = await project(host);
  assert(live.socketId && live.self);

  // The optional bundle is the only blocked request. The app reloads in the
  // original renderer on the same game and must not start a new round.
  disableReact=true;
  await host.reload();
  await ready(host,'legacy');
  assert.equal(missingBundle,1);
  assert.equal(warnings.length,1);
  await expect.poll(()=>project(host)).toMatchObject({room:code,self:live.self,variant:'metro-52',settings,
    phase:'playing',position:5,airport:'SAGE',cash:{SAGE:2300,TESS:2500}});
  assert.notEqual((await project(host)).socketId,live.socketId);
  await expect(host.locator('#react-board-tiles')).toHaveCount(0);
  await expect(host.locator('#board-grid [data-tile]')).toHaveCount(52);
  await track(host);
  await expect(primary(host,'End Turn')).toBeEnabled();
  await shot(host,'04-original-fallback-same-round');
  await primary(host,'End Turn').click();

  // The configured alias reaches real settlement: tax fills the enabled pool.
  await roll(peer,4);
  await expect.poll(()=>project(peer)).toMatchObject({pool:200,cash:{SAGE:2300,TESS:2300}});
  await expect(peer.locator('#hud-pool')).toHaveText('$200');
  await expect(peer.locator('.cash-chip:visible, .dice-roll-total.is-visible')).toHaveCount(0);
  await shot(peer,'05-original-tax-funds-vacation-pool','#hud');
  await primary(peer,'End Turn').click();

  // Metro index 10 is Lagos, not the Standard board's Passing By corner.
  await roll(host,10);
  await expect(host.locator('#board-grid [data-tile="10"]')).toHaveAccessibleName(/Lagos, price \$320/i);
  await buy(host,{SAGE:1980,TESS:2300});
  for (const page of [host,peer]) await expect.poll(()=>project(page)).toMatchObject({lagos:'SAGE',pool:200});
  await expect(host.locator('#board-grid [data-tile="10"]')).toHaveAccessibleName(/owned by SAGE/i);
  await expect(host.locator('.cash-chip:visible, .dice-roll-total.is-visible')).toHaveCount(0);
  await expect(primary(host,'End Turn')).toBeEnabled();
  await shot(host,'06-original-fallback-metro-only-deed');
  assert.deepEqual((await trace(host)).actions,['end-turn','roll-dice','purchase-property']);

  assert.deepEqual(errors,[]);
  const report={viewport,captures,exactSettingPackets:true,boardTiles:52,fellBackAndRestored:true,continuedInOriginal:true,
    realVacationPool:200,windowErrors:errors};
  await writeFile(resolve(output,'coverage.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
} finally {
  await browser?.close();
  await server.close();
}
