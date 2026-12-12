#!/usr/bin/env node
// Real guest editor storage and two private seats, starting through /main.js.
// No seeded room/account state. The existing loopback fixture samples the dice.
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
const server=await serverFixture({ checkout:resolve(values.checkout),dice:[1,2],neutralMarket:true });
const captures=[], errors=[], warnings=[];
let browser, disableHostReact=false, missingBundle=0;
const code='INK204', alias='WOODROW', visitor='BRIAR';
const fallbackDesign={ name:'STEEL PINE', token:'#375a48', ink:'#ccb548', x:5,y:2 };
const disposable={ name:'CLAY COMET', token:'#693b6f', ink:'#d74438', x:2,y:4 };

try {
  browser=await chromium.launch({ executablePath:process.env.POORUP_QA_BROWSER || undefined });
  async function seat(isHost) {
    const context=await browser.newContext({ viewport,locale:'en-US',timezoneId:'UTC',deviceScaleFactor:1,reducedMotion:'reduce' });
    await context.route('**/*',route=>{
      const target=new URL(route.request().url());
      if (target.origin===server.url) {
        if (isHost && disableHostReact && target.pathname==='/client-v2-dist/entry.js') {
          missingBundle++;
          return route.abort();
        }
        return route.continue();
      }
      return target.protocol==='data:' || target.protocol==='blob:' ? route.continue() : route.abort();
    });
    const page=await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on('pageerror',err=>errors.push(err.message));
    page.on('console',message=>{
      if (message.type()==='warning' && message.text().includes('React client could not start')) warnings.push(isHost?'host':'guest');
    });
    await page.goto(`${server.url}/?client=react`);
    await ready(page,'react');
    return page;
  }
  async function ready(page,mode) {
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.evaluate(async()=>document.fonts.ready);
  }
  async function shot(page,name,selector) {
    await page.mouse.move(8,8);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await page.locator(selector).screenshot({ path:resolve(output,name+'.png'),animations:'disabled',caret:'hide' });
    captures.push(name);
  }
  const stateOf=page=>page.evaluate(async()=>{
    const store=await import('/clientState.js');
    const { state }=store;
    const local=state.players.find(seat=>seat.clientId===state.clientId) || state.players[0];
    const meta=store.getAppearanceMeta(store.activeAppearance());
    return {
      clientId:state.clientId, appearance:state.appearance, active:store.activeAppearance(), override:state.tableAppearanceOverride,
      alias:state.alias, phase:state.phase, roomCode:state.roomCode, sound:state.sound,
      selectedMeta:{ color:meta.color, grid:meta.avatarGrid }, inTabId:sessionStorage.getItem('poorup-client-id'),
      profiles:state.profiles.map(profile=>({ id:profile.id,name:profile.designName })),
      players:state.players.map(({ name, cash, color, avatarGrid })=>({ name,cash,color,avatarGrid })),
      local:{ serverId:local?.serverId,cash:local?.cash,color:local?.color }, busy:state.presentationBusy,
      owner:state.players.find(seat=>seat.id===state.owners[3])?.name, saved:localStorage.getItem('poorup.active-design.v1'),
      sameModule:state===(await import('/clientState.js')).state,
      originalAddress:!window.__fixtureOriginalStore || state===window.__fixtureOriginalStore,
    };
  });
  const primary=(page,name)=>page.getByRole('button',{name,exact:true}).and(page.locator('#roll-btn'));
  async function connectToRoom(page) {
    await page.locator('#open-join-btn').click();
    await page.locator('#room-join').fill(code);
    await page.locator('#join-nickname').fill(visitor);
    await page.locator('#join-room-submit').click();
    await page.locator('#setup-grid [data-app="1"]').click();
    await page.locator('#setup-start-btn').click();
    await expect(page.locator('#setup-wrap')).toHaveAttribute('aria-hidden','true');
  }
  const [host,peer]=await Promise.all([seat(true),seat(false)]);
  const fresh=await stateOf(host);
  assert.deepEqual(fresh.players.map(row=>[row.name,row.cash]),[['MARLOWE',1500],['VESPER',1420],['SOLOMON',1680],['JUNIPER',980]]);
  assert.equal(fresh.clientId,fresh.inTabId);
  assert(fresh.sameModule);
  assert.notEqual(fresh.clientId,(await stateOf(peer)).clientId);

  await host.locator('#home-alias').fill(alias);
  await host.locator('#home-profile-tab').click();
  const tile=name=>host.locator('.profile-library-tile').filter({ has:host.getByText(name,{ exact:true }) });
  async function draft(design,reset) {
    if (reset) await host.locator('#profile-library-new-btn').click();
    await host.locator('#profile-name').fill(design.name);
    await host.locator('#profile-color-picker').fill(design.token);
    await host.locator('#face-clear-btn').click();
    await host.locator('#face-color-picker').fill(design.ink);
    await host.locator(`#face-canvas [data-x="${design.x}"][data-y="${design.y}"]`).click();
    await host.locator('#profile-library-save-btn').click();
    await expect(host.locator('#profile-save-status')).toContainText(`Saved "${design.name}" as a new design.`);
    const created=(await stateOf(host)).profiles.find(profile=>profile.name===design.name);
    assert(created && created.id=== (await stateOf(host)).saved);
    return created.id;
  }
  const first=await draft(disposable,false);
  const kept=await draft(fallbackDesign,true);
  assert.notEqual(first,kept);
  await tile(disposable.name).locator('[data-profile-select]').click();
  assert.equal((await stateOf(host)).saved,first);
  await tile(disposable.name).locator('[data-profile-delete]').click();
  await expect(host.locator('#confirm-title')).toContainText('Delete saved design?');
  await expect(host.locator('#confirm-cancel')).toBeFocused();
  await host.locator('#confirm-accept').click();
  await expect(tile(disposable.name)).toHaveCount(0);
  await expect(tile(fallbackDesign.name).locator('[data-profile-select]')).toHaveAttribute('aria-pressed','true');
  assert.equal((await stateOf(host)).saved,kept);
  await shot(host,'01-react-library-active-fallback-is-steel-pine','#profile-library-list');

  disableHostReact=true;
  await host.reload({ waitUntil:'domcontentloaded' });
  await ready(host,'legacy');
  assert.equal(missingBundle,1);
  assert.deepEqual(warnings,['host']);
  const reloaded=await stateOf(host);
  assert.deepEqual([reloaded.clientId,reloaded.alias,reloaded.appearance,reloaded.saved],[fresh.clientId,alias,kept,kept]);
  assert.equal(reloaded.selectedMeta.color,fallbackDesign.token);
  assert.equal(reloaded.selectedMeta.grid[fallbackDesign.y][fallbackDesign.x],fallbackDesign.ink);
  for (const page of [host,peer]) await page.evaluate(async()=>{window.__fixtureOriginalStore=(await import('/clientState.js')).state;});
  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('Pine and Briar');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(code);
  await host.locator('#room-create-btn').click();
  await expect.poll(()=>stateOf(host)).toMatchObject({ phase:'lobby',roomCode:code,appearance:kept,saved:kept,originalAddress:true });
  await expect(host.locator('#setup-wrap')).toHaveAttribute('aria-hidden','true');
  await expect(host.locator('#player-list').getByText(alias,{ exact:true })).toBeVisible();
  assert.equal((await stateOf(host)).players.length,1,'home preview bots never leak into a real lobby');
  await peer.locator('#home-alias').fill(visitor);
  await connectToRoom(peer);
  await expect(host.locator('#player-list').getByText(visitor,{ exact:true })).toBeVisible();
  await expect.poll(()=>stateOf(peer)).toMatchObject({ phase:'lobby',appearance:0,override:1,active:1,saved:'0',originalAddress:true });
  await expect.poll(()=>stateOf(host)).toMatchObject({
    players:[{ name:alias,color:fallbackDesign.token },{ name:visitor,color:'#286ea1' }],
  });
  await shot(host,'02-original-fallback-lobby-saved-ink-and-table-only-preset','#player-list');
  await host.locator('#lobby-start-btn').click();
  await primary(host,'Roll Dice').click();
  await expect.poll(()=>stateOf(host)).toMatchObject({ phase:'playing',busy:false });
  await host.locator('#hud-choice-buy:visible,#choice-buy:visible').first().click();
  await expect.poll(()=>stateOf(host)).toMatchObject({ owner:alias,local:{ cash:1440,color:fallbackDesign.token },originalAddress:true });
  await expect.poll(()=>stateOf(peer)).toMatchObject({ owner:alias,local:{ cash:1500,color:'#286ea1' },originalAddress:true });
  await expect(primary(host,'End Turn')).toBeEnabled();
  await shot(peer,'03-react-live-peer-keeps-profile-colors-and-authoritative-cash','#player-list');
  assert.deepEqual(errors,[]);
  await writeFile(resolve(output,'trace.json'),JSON.stringify({
    viewport,captures,errors,sameTabClientId:true,stableObjectAcrossRoom:true,ownedDeedAndBalances:{ owner:alias,cash:[1440,1500] },
    savedDesign:fallbackDesign,discardedDesign:disposable.name,guestPresetOverride:1,missingBundle,
  },null,2)+'\n');
  console.log(`PASS ${viewport.width}x${viewport.height}: real design fallback persists across same-tab original fallback; no preview bots leak; both seat appearances and purchase restore through the same shared object.`);
} finally {
  await browser?.close();
  await server.close();
}
