#!/usr/bin/env node
// Synthetic browser storage only. The real page migrates the old keys and
// the actual loopback server owns the game; no fake account or socket reply.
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
const captures=[], errors=[], warnings=[];
let browser, disableHostReact=false, missingBundle=0;
const alias='ROWAN QUAY', peerName='DOVE BANK', code='SILT36';
const legacyProfile={ id:'v0_design',name:'silt rook',color:'#3e7d7b',avatarGrid:[['#DDBB66','invalid ink'],['#4d8560','#3e7d7b']] };
const localStorageFixture=[
  ['poorup.profile.v1',JSON.stringify(legacyProfile)],['poorup.profiles.v1','{'],
  ['poorup.active-design.v1','99'],['poorup.guest.alias.v1',' rowan quay '],
  ['poorup.sound.enabled.v1','1'],['poorup.music.enabled.v1','invalid'],
].map(([name,value])=>({ name,value }));

try {
  browser=await chromium.launch({ executablePath:process.env.POORUP_QA_BROWSER || undefined });
  async function seat(isHost) {
    const context=await browser.newContext({
      viewport,locale:'en-US',timezoneId:'UTC',deviceScaleFactor:1,reducedMotion:'reduce',
      ...(isHost?{ storageState:{ cookies:[],origins:[{ origin:server.url,localStorage:localStorageFixture }] } }:{}),
    });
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
  const check=page=>page.evaluate(async()=>{
    const { state }=await import('/clientState.js');
    const active=state.profiles.find(look=>look.id===state.appearance);
    return {
      alias:state.alias,profile:active, ids:state.profiles.map(look=>look.id), phase:state.phase,
      saved:localStorage.getItem('poorup.active-design.v1'), sound:state.sound,music:state.music,
      rawSound:localStorage.getItem('poorup.sound.enabled.v1'),rawOld:localStorage.getItem('poorup.profile.v1'),
      rawProfiles:JSON.parse(localStorage.getItem('poorup.profiles.v1') || '[]'), clientId:state.clientId,
      players:state.players.map(({ name,color,cash })=>({ name,color,cash })),busy:state.presentationBusy,
      owner:state.players.find(seat=>seat.id===state.owners[5])?.name, roomCode:state.roomCode,
    };
  });
  const primary=(page,name)=>page.getByRole('button',{name,exact:true}).and(page.locator('#roll-btn'));
  const [host,peer]=await Promise.all([seat(true),seat(false)]);
  const first=await check(host), id=first.profile.id;
  assert.match(id,/^pf_[a-z0-9]{1,24}$/);
  assert.equal(first.alias,alias);
  assert.equal(first.profile.designName,'SILT ROOK');
  assert.equal(first.profile.color,legacyProfile.color);
  assert.equal(first.profile.avatarGrid.length,8);
  assert(first.profile.avatarGrid.every(row=>row.length===8));
  assert.deepEqual(first.profile.avatarGrid[0].slice(0,3),['#DDBB66',null,null]);
  assert.deepEqual(first.rawProfiles,[first.profile]);
  assert.equal(first.rawOld,null);
  assert.equal(first.saved,'99','configured active choice remains unchanged until confirmation');
  assert.equal(first.sound,true);
  assert.equal(first.music,false);
  await expect(host.locator('#home-alias')).toHaveValue(alias);
  await expect(host.locator('#sound-toggle-btn')).toHaveAttribute('aria-pressed','true');

  await host.locator('#home-profile-tab').click();
  await expect(host.locator('#profile-name')).toHaveValue('SILT ROOK');
  await expect(host.locator('#face-canvas [data-x="0"][data-y="0"]')).toHaveCSS('background-color','rgb(221, 187, 102)');
  await expect(host.locator('#profile-library-list .profile-library-tile')).toHaveCount(1);
  await shot(host,'01-react-migrated-legacy-face-library','#profile-library-list');
  await host.locator('#profile-back-btn').click();
  await host.locator('#sound-toggle-btn').click();
  await expect(host.locator('#sound-toggle-btn')).toHaveAttribute('aria-pressed','false');
  assert.equal((await check(host)).rawSound,'0');

  disableHostReact=true;
  await host.reload({ waitUntil:'domcontentloaded' });
  await ready(host,'legacy');
  assert.equal(missingBundle,1);
  assert.deepEqual(warnings,['host']);
  const loaded=await check(host);
  assert.deepEqual([loaded.clientId,loaded.ids,loaded.profile,loaded.sound,loaded.rawOld],
    [first.clientId,[id],first.profile,false,null]);
  await expect(host.locator('#home-alias')).toHaveValue(alias);
  await expect(host.locator('#sound-toggle-btn')).toHaveAttribute('aria-pressed','false');
  await shot(host,'02-original-fallback-preserved-guest-alias-and-preferences','.home-entry-desk');

  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('Silt Rook’s Quay');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(code);
  await host.locator('#room-create-btn').click();
  await expect(host.locator('#setup-active-card')).toContainText('SILT ROOK');
  await expect(host.locator('#setup-start-btn')).toBeEnabled();
  await shot(host,'03-legacy-face-reused-in-real-room-setup','#setup-active-card');
  await host.locator('#setup-start-btn').click();
  await expect.poll(()=>check(host)).toMatchObject({ phase:'lobby',roomCode:code,saved:id });

  await peer.locator('#home-alias').fill(peerName);
  await peer.locator('#open-join-btn').click();
  await peer.locator('#room-join').fill(code);
  await peer.locator('#join-nickname').fill(peerName);
  await peer.locator('#join-room-submit').click();
  await peer.locator('#setup-grid [data-app="1"]').click();
  await peer.locator('#setup-start-btn').click();
  await expect(host.locator('#player-list').getByText(peerName,{ exact:true })).toBeVisible();
  await expect.poll(()=>check(peer)).toMatchObject({ roomCode:code,players:[{ name:peerName },{ name:alias,color:legacyProfile.color }] });
  await host.locator('#lobby-start-btn').click();
  await primary(host,'Roll Dice').click();
  await expect.poll(()=>check(host)).toMatchObject({ phase:'playing',busy:false });
  await host.locator('#hud-choice-buy:visible,#choice-buy:visible').first().click();
  await expect.poll(()=>check(peer)).toMatchObject({ owner:alias,players:[{ cash:1500 },{ cash:1300,color:legacyProfile.color }] });
  await expect(primary(host,'End Turn')).toBeEnabled();
  assert.deepEqual(errors,[]);
  await writeFile(resolve(output,'trace.json'),JSON.stringify({
    viewport,captures,errors,missingBundle,migratedOnce:true,faceValidCells:3,faceDimension:8,
    preservedAlias:alias,soundOffAfterReload:true,confirmedOldLook:true,cash:[1300,1500],airportOwner:alias,
  },null,2)+'\n');
  console.log(`PASS ${viewport.width}x${viewport.height}: browser migrates synthetic legacy profile once, renders the safe face and preferences, preserves its tab ID on fallback, and seats the same look in a real match.`);
} finally {
  await browser?.close();
  await server.close();
}
