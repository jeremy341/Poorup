#!/usr/bin/env node
// Exercise the exact served entry: initial preview, theme/media, both renderers,
// ongoing two-player trade and authoritative settlement. Only dice are sampled.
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
const errors=[], warnings=[], captures=[];
let browser;

try {
  browser=await chromium.launch({ executablePath:process.env.POORUP_QA_BROWSER || undefined });
  async function seat(label,fallback) {
    const context=await browser.newContext({ viewport,locale:'en-US',timezoneId:'UTC',deviceScaleFactor:1,reducedMotion:'reduce' });
    await context.route('**/*',route=>{
      const target=new URL(route.request().url());
      if (target.origin === server.url) {
        if (fallback && target.pathname==='/client-v2-dist/entry.js') return route.abort();
        return route.continue();
      }
      return target.protocol==='data:' || target.protocol==='blob:' ? route.continue() : route.abort();
    });
    const page=await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on('pageerror',err=>errors.push([label,err.message]));
    page.on('console',message=>{
      if (message.type()==='warning' && message.text().includes('React client could not start')) warnings.push(label);
    });
    const mainResponses=[];
    page.on('response',response=>{
      if (new URL(response.url()).pathname==='/main.js') mainResponses.push(response.status());
    });
    await page.goto(`${server.url}/?client=react&preview=treasure`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',fallback?'legacy':'react');
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await expect(page.locator('#card-modal')).toBeVisible();
    await expect(page.locator('#card-reveal-ok')).toBeEnabled();
    await page.evaluate(async()=>document.fonts.ready);
    assert.deepEqual(mainResponses,[200]);
    return page;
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
  const state=page=>page.evaluate(async()=>{
    const { state }=await import('/clientState.js');
    return {
      phase:state.phase, roomCode:state.roomCode, busy:state.presentationBusy,
      cash:Object.fromEntries(state.players.map(p=>[p.name,p.cash])),
      owner:state.players.find(p=>p.id===state.owners[3])?.name, draft:state.tradeCounterId!==null,
      theme:state.themeId, music:state.music,
      nodeCount:document.querySelectorAll('[data-music-audio]').length,
    };
  });
  const primary=(page,name)=>page.getByRole('button',{name,exact:true}).and(page.locator('#roll-btn'));
  async function track(page) {
    await page.evaluate(async()=>{
      const { socket }=await import('/clientSocketAdapter.js');
      const packets=[];
      socket.onAnyOutgoing((event,wire)=>{
        if (!['start-game','roll-dice','purchase-property','end-turn','propose-trade','counter-trade','respond-trade'].includes(event)) return;
        const { tileIndex, givePropertyIndexes, requestPropertyIndexes, giveCash, requestCash, accept }=wire;
        packets.push({ event,tileIndex,givePropertyIndexes,requestPropertyIndexes,giveCash,requestCash,accept });
      });
      window.__mainEntryWire=packets;
    });
  }
  const trace=page=>page.evaluate(()=>window.__mainEntryWire);
  const [host,peer]=await Promise.all([seat('LINA',false),seat('ELLIOT',true)]);
  assert.deepEqual(warnings,['ELLIOT']);
  // This is the real initial-route hook, before either guest joined a table.
  await shot(host,'01-react-cold-treasure-preview','#card-modal .popup-card');
  for (const page of [host,peer]) {
    await page.locator('#card-reveal-ok').click();
    await expect(page.locator('#card-modal')).toBeHidden();
    await expect(page.locator('#open-create-btn')).toBeVisible();
    assert.equal((await state(page)).nodeCount,2,'the shared theme runtime owns exactly two audio nodes');
  }

  await host.locator('#home-profile-tab').click();
  await host.locator('#profile-tab-account').click();
  await host.locator('[data-theme-choice="winter"]').click();
  await expect(host.locator('body')).toHaveAttribute('data-theme-id','winter');
  const music=host.locator('#profile-music-toggle-btn');
  await music.click();
  await expect(music).toHaveAttribute('aria-pressed','true');
  await expect.poll(()=>host.locator('[data-music-audio]').evaluateAll(nodes=>nodes.some(node=>node.src.endsWith('snowy-village.ogg')))).toBe(true);
  await music.click();
  await expect(music).toHaveAttribute('aria-pressed','false');
  await expect.poll(()=>host.locator('[data-music-audio]').evaluateAll(nodes=>nodes.every(node=>node.paused))).toBe(true);
  await host.locator('#profile-back-btn').click();
  await expect(host.locator('#view-home')).toBeVisible();

  const code='ENTRY9';
  await host.locator('#home-alias').fill('LINA');
  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('Snowbound Trade');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(code);
  await host.locator('#room-create-btn').click();
  await appearance(host,0);
  await peer.locator('#home-alias').fill('ELLIOT');
  await peer.locator('#open-join-btn').click();
  await peer.locator('#room-join').fill(code);
  await peer.locator('#join-nickname').fill('ELLIOT');
  await peer.locator('#join-room-submit').click();
  await appearance(peer,1);
  await expect(host.locator('#player-list').getByText('ELLIOT',{exact:true})).toBeVisible();
  for (const page of [host,peer]) await track(page);
  await host.locator('#lobby-start-btn').click();
  await primary(host,'Roll Dice').click();
  await expect.poll(()=>state(host)).toMatchObject({ busy:false,phase:'playing',roomCode:code });
  const buy=host.locator('#hud-choice-buy:visible,#choice-buy:visible').first();
  await expect(buy).toBeEnabled();
  await buy.click();
  const before={ cash:{ LINA:1440,ELLIOT:1500 },owner:'LINA' };
  await expect.poll(()=>state(host)).toMatchObject(before);
  await primary(host,'End Turn').click();
  await expect(primary(peer,'Roll Dice')).toBeEnabled();

  await host.locator('#tab-holdings').click();
  await host.getByRole('button',{name:'Trade with ELLIOT'}).click();
  await host.locator('#trade-card [data-side="me"][data-deed="3"]').click();
  await host.locator('#trade-their-cash').fill('88');
  await host.locator('#trade-send').click();
  await expect(peer.locator('#offer-modal')).toBeVisible();
  await peer.locator('#offer-close').click();
  await peer.locator('#tab-deals').click();
  await peer.locator('#right-rail-body [data-deal-view^="trade:"]').click();
  await expect(peer.locator('#deal-detail-card')).toContainText('$88');
  await peer.locator('#deal-detail-card [data-deal-action="negotiate"]').click();
  await expect(peer.locator('#trade-card [data-side="them"][data-deed="3"]')).toHaveClass(/is-selected/);
  await expect(peer.locator('#trade-my-cash')).toHaveValue('88');
  await expect.poll(()=>state(peer)).toMatchObject({ draft:true,...before });
  await peer.locator('#trade-my-cash').fill('74');
  await shot(peer,'02-original-fallback-counter-from-live-deal','#trade-card');
  await peer.locator('#trade-send').click();
  await expect(host.locator('#offer-card')).toContainText('$74');
  await expect.poll(()=>state(host)).toMatchObject(before);
  await shot(host,'03-winter-react-peer-counteroffer','#offer-card');
  await host.locator('#offer-accept').click();
  const after={ cash:{ LINA:1514,ELLIOT:1426 },owner:'ELLIOT' };
  for (const page of [host,peer]) await expect.poll(()=>state(page)).toMatchObject(after);
  await expect(peer.locator('#offer-modal')).toBeHidden();
  await expect(host.locator('body')).toHaveAttribute('data-theme-id','winter');
  await expect(host.locator('#game-music-toggle-btn')).toHaveAttribute('aria-pressed','false');
  assert.deepEqual((await trace(host)).map(row=>row.event),
    ['start-game','roll-dice','purchase-property','end-turn','propose-trade','respond-trade']);
  assert.deepEqual((await trace(peer)).map(row=>row.event),['counter-trade']);
  assert.deepEqual(errors,[]);
  await writeFile(resolve(output,'trace.json'),JSON.stringify({
    viewport,captures,errors,warnings,servedMainPerPage:1,normalPreview:true,winterThemeStayedOn:true,musicGestureAndStop:true,
    settlement:after,wire:{ host:await trace(host),peer:await trace(peer) },
  },null,2)+'\n');
  console.log(`PASS ${viewport.width}x${viewport.height}: real /main.js once per renderer, cold preview, winter audio, original fallback negotiate, same authoritative one-trade settlement.`);
} finally {
  await browser?.close();
  await server.close();
}
