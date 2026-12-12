#!/usr/bin/env node
// Actual table layout controls over the ordinary renderer/guest entry point.
// Real room and turn transport; browser contexts and all Game data are disposable.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect=baseExpect.configure({ timeout:15_000 });
const baseline=process.env.POORUP_PANEL_MENU_BASELINE;
const output=process.env.POORUP_PANEL_MENU_EVIDENCE;
const widths=process.env.POORUP_PANEL_MENU_WIDTH ? [Number(process.env.POORUP_PANEL_MENU_WIDTH)] : [1920,2560];
const modes=(process.env.POORUP_PANEL_MENU_MODES || 'react,legacy').split(',');
const pref='poorup-panel-visibility-v1';
const defaults={players:true,chat:true,rightRail:true,hud:'full'};
assert(widths.every(width=>width===1920 || width===2560));
assert(modes.every(mode=>['react','legacy'].includes(mode)));

async function run(browser,{checkout,revision,width,mode}) {
  const height=width===1920 ? 1080 : 1440;
  const match=await serverFixture({checkout,dice:[2,3],neutralMarket:true});
  const contexts=[];
  const actions=[];
  const errors=[];
  const captures=[];
  const directory=`${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output,directory),{recursive:true});
  let phase='open the ordinary public app';

  async function seat(alias) {
    const context=await browser.newContext({viewport:{width,height},locale:'en-US',timezoneId:'UTC',reducedMotion:'reduce',serviceWorkers:'block'});
    contexts.push(context);
    await context.route('**/*',route=>new URL(route.request().url()).origin===match.url ? route.continue() : route.abort());
    const page=await context.newPage();
    await page.clock.setFixedTime(new Date('2026-12-03T02:25:00Z'));
    page.on('pageerror',err=>errors.push({alias,message:err.message}));
    page.on('websocket',ws=>ws.on('framesent',({payload})=>{
      if (typeof payload!=='string' || !/^42\d*\["(?:start-game|roll-dice|purchase-property|decline-property|end-turn|leave-room|send-chat)"/.test(payload)) return;
      const [event,data]=JSON.parse(payload.slice(payload.indexOf('[')));
      actions.push({alias,event,tile:data?.tileIndex ?? null});
    }));
    await page.goto(`${match.url}/?client=${mode}`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(alias);
    return page;
  }
  const menu=page=>page.locator('#panel-menu');
  const trigger=page=>page.locator('#panels-btn');
  const toggle=(page,key)=>page.locator(`[data-panel-toggle=${key}]`);
  const density=page=>page.locator('#panel-hud-density');
  const layout=page=>({players:page.locator('#player-list'),chat:page.locator('.rail-left > .chat-panel'),rightRail:page.locator('#right-rail-game')});
  const saved=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),pref);
  const roll=page=>page.locator('#roll-btn');
  const snapshot=page=>page.evaluate(async()=>{
    const {state}=await import('/clientState.js');
    return {room:state.roomCode,phase:state.phase,turn:state.players[state.turnIndex]?.name,stage:state.turnStage,
      players:state.players.map(p=>({name:p.name,position:p.pos,cash:p.cash})).sort((a,b)=>a.name.localeCompare(b.name))};
  });

  async function open(page,key='click') {
    if (key==='click') await trigger(page).click();
    else await trigger(page).press(key);
    await expect(page.getByRole('dialog',{name:'Panel Layout'})).toBeVisible();
    await expect(menu(page)).toHaveAttribute('aria-modal','false');
    await expect(menu(page)).toHaveAttribute('aria-hidden','false');
    await expect(trigger(page)).toHaveAttribute('aria-expanded','true');
    await expect(toggle(page,'players')).toBeFocused();
    assert.equal(await page.locator('#game-main').evaluate(el=>Boolean(el.closest('[inert]'))),false);
  }
  async function closed(page,restore=true) {
    await expect(menu(page)).toBeHidden();
    await expect(menu(page)).toHaveAttribute('aria-hidden','true');
    await expect(trigger(page)).toHaveAttribute('aria-expanded','false');
    if (restore) await expect(trigger(page)).toBeFocused();
    else await expect(trigger(page)).not.toBeFocused();
  }
  async function verifyLayout(page,expected) {
    for (const [name,element] of Object.entries(layout(page))) {
      if (expected[name]) await expect(element).toBeVisible();
      else await expect(element).toBeHidden();
      if (expected[name]) await expect(toggle(page,name)).toBeChecked();
      else await expect(toggle(page,name)).not.toBeChecked();
    }
    await expect(density(page)).toHaveValue(expected.hud);
    if (expected.hud==='compact') await expect(page.locator('#hud')).toHaveClass(/is-compact/);
    else await expect(page.locator('#hud')).not.toHaveClass(/is-compact/);
    await expect(page.locator('.rail-left')).toBeVisible();
    await expect(page.locator('#view-game')).not.toHaveClass(/is-left-rail-hidden/);
    await expect.poll(()=>saved(page)).toEqual(expected);
  }
  async function capture(page,label) {
    if (!output) return;
    await page.bringToFront();
    await page.mouse.move(0,0);
    const semantic=await page.evaluate(async()=>{
      await document.fonts.ready;
      const visible=selector=>Boolean(document.querySelector(selector)?.getClientRects().length);
      await Promise.all([...document.querySelectorAll('#view-game img')].filter(el=>el.getClientRects().length)
        .map(img=>img.decode().catch(()=>undefined)));
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const bounds=selector=>{
        if (!visible(selector)) return null;
        const r=document.querySelector(selector).getBoundingClientRect();
        return [r.x,r.y,r.width,r.height];
      };
      return {
        dialog:bounds('#panel-menu'),players:bounds('#player-list'),chat:bounds('.rail-left > .chat-panel'),
        rightRail:bounds('#right-rail-game'),board:bounds('#board-grid'),hud:bounds('#hud'),roll:bounds('#roll-btn'),
        focus:document.activeElement?.id || document.activeElement?.getAttribute('data-panel-toggle') || document.activeElement?.tagName,
        density:document.querySelector('#panel-hud-density').value,rollCopy:document.querySelector('#roll-btn').innerText,
        menuVisible:document.querySelector('#panel-menu').getAttribute('aria-hidden')==='false',
      };
    });
    const bytes=await page.screenshot({animations:'disabled',caret:'hide'});
    const file=`${directory}/${label}.png`;
    await writeFile(resolve(output,file),bytes);
    captures.push({label,viewport:`${width}x${height}`,width,height,file,semantic,sha256:createHash('sha256').update(bytes).digest('hex')});
  }

  try {
    const host=await seat('ALEX');
    const guest=await seat('MORGAN');
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis=private]').click();
    await host.locator('#room-create-code').fill('PANEL1');
    await expect(host.locator('#room-create-code-status')).toHaveText('READY');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();
    const auction=host.locator('[data-setting=auction]');
    if ((await auction.getAttribute('aria-pressed'))!=='false') await auction.click();
    await expect(auction).toHaveAttribute('aria-pressed','false');
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill('PANEL1');
    await guest.locator('#join-nickname').fill('MORGAN');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('MORGAN');
    await host.locator('#lobby-start-btn').click();
    await expect(roll(host)).toHaveText(/roll dice/i);
    await expect(roll(host)).toBeEnabled();
    await expect(roll(guest)).toBeDisabled();
    await Promise.all([host,guest].map(page=>expect(page.locator('#board-grid [data-tile]')).toHaveCount(40)));
    const initial=await snapshot(host);
    await expect.poll(()=>snapshot(guest)).toEqual(initial);
    await Promise.all([host,guest].map(page=>verifyLayout(page,defaults)));

    phase='open nonmodal layout menu with native checkbox focus';
    await open(host);
    await expect(menu(host)).toContainText('roll action cannot be hidden');
    await capture(host,'01-panel-layout-keyboard-focus');
    await host.keyboard.press('Space');
    await expect(layout(host).players).toBeHidden();
    await expect(layout(host).chat).toBeVisible();
    await host.keyboard.press('Tab');
    await expect(toggle(host,'chat')).toBeFocused();
    await host.keyboard.press('Space');
    await expect(toggle(host,'chat')).toBeChecked();
    await expect(toggle(host,'chat')).toBeFocused();
    await toggle(host,'rightRail').uncheck();
    await density(host).selectOption('compact');
    const minimized={players:false,chat:true,rightRail:false,hud:'compact'};
    await verifyLayout(host,minimized);
    await verifyLayout(guest,defaults);
    await capture(host,'02-layout-guard-keeps-chat-with-compact-hud');

    phase='Escape restores trigger, required actions stay visible, and the log only temporarily reveals the rail';
    await host.keyboard.press('Escape');
    await closed(host);
    await expect(roll(host)).toBeVisible();
    await expect(roll(host)).toBeEnabled();
    await capture(host,'03-compact-hud-and-hidden-right-rail');
    await host.locator('#log-toggle-btn').click();
    await expect(host.locator('#log-drawer')).toHaveClass(/is-open/);
    await expect(layout(host).rightRail).toBeVisible();
    await expect(toggle(host,'rightRail')).not.toBeChecked();
    assert.deepEqual(await saved(host),minimized);
    await host.keyboard.press('Escape');
    await expect(host.locator('#log-drawer')).not.toHaveClass(/is-open/);
    await verifyLayout(host,minimized);

    phase='show players alone, restore the right rail, and test non-restoring click outside';
    await open(host,'Enter');
    await toggle(host,'players').check();
    await toggle(host,'chat').uncheck();
    await toggle(host,'rightRail').check();
    const chatHidden={players:true,chat:false,rightRail:true,hud:'compact'};
    await verifyLayout(host,chatHidden);
    await host.locator('#topnav-turn-label').click();
    await closed(host,false);
    await capture(host,'04-chat-hidden-players-and-holdings-visible');
    await open(host);
    await host.locator('#panel-menu-close').click();
    await closed(host);
    await open(host);
    await trigger(host).click();
    await closed(host);
    await open(host,'Space');
    await toggle(host,'rightRail').uncheck();
    await host.locator('#panel-menu-close').click();
    await closed(host);
    const durable={players:true,chat:false,rightRail:false,hud:'compact'};
    await verifyLayout(host,durable);
    assert.deepEqual(await snapshot(host),initial);
    assert.deepEqual(await snapshot(guest),initial);
    assert.deepEqual(actions,[{alias:'ALEX',event:'start-game',tile:null}]);

    phase='normal reload resumes the round and restores only this browser’s view choices';
    await host.reload({waitUntil:'domcontentloaded'});
    await expect(host.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(host.locator('#view-game')).toBeVisible();
    await expect.poll(()=>snapshot(host),{timeout:30_000}).toEqual(initial);
    await verifyLayout(host,durable);
    await verifyLayout(guest,defaults);
    await expect(menu(host)).toBeHidden();
    await expect(roll(host)).toBeVisible();
    await expect(roll(host)).toBeEnabled();
    await capture(host,'05-layout-and-same-turn-restored-after-reload');

    phase='normal play still rolls and permits the required purchase with both optional panels off';
    await roll(host).click();
    await expect(host.locator('#hud-choice-buy')).toBeVisible();
    await expect.poll(()=>host.evaluate(async()=>{
      const {state}=await import('/clientState.js');
      return {busy:state.busy,presentation:state.presentationBusy,pending:state.pendingBuyTile};
    })).toEqual({busy:false,presentation:false,pending:5});
    await host.locator('#hud-choice-buy').click();
    await expect.poll(()=>snapshot(guest)).toEqual({...initial,stage:'end',players:[
      {name:'ALEX',position:5,cash:1300},{name:'MORGAN',position:0,cash:1500},
    ]});
    await verifyLayout(host,durable);
    assert.deepEqual(errors,[]);
    assert.deepEqual(actions,[
      {alias:'ALEX',event:'start-game',tile:null},
      {alias:'ALEX',event:'roll-dice',tile:null},
      {alias:'ALEX',event:'purchase-property',tile:5},
    ]);
    return {captures,proof:{initial,afterPurchase:await snapshot(guest),actions,durable,leftGuard:minimized,
      secondSeatUnchanged:true,closedVia:['Escape','outside','close button','button toggle'],sameRoundAfterReload:true,logRevealIsTemporary:true}};
  } catch (error) {
    console.error(width,mode,revision,phase,'actions:',actions,'page errors:',errors);
    throw error;
  } finally {
    await Promise.all(contexts.map(context=>context.close()));
    await match.close();
  }
}

const browser=await chromium.launch({executablePath:process.env.POORUP_QA_BROWSER || undefined,headless:true,
  args:['--no-sandbox','--disable-dev-shm-usage']});
try {
  for (const width of widths) {
    const runs=[];
    for (const mode of modes) {
      const after=await run(browser,{revision:'after',width,mode});
      const before=baseline ? await run(browser,{checkout:baseline,revision:'before',width,mode}) : null;
      const variants=[];
      if (before) {
        assert.deepEqual(after.proof,before.proof);
        assert.equal(after.captures.length,before.captures.length);
        for (const [i,a] of after.captures.entries()) {
          const b=before.captures[i];
          assert.equal(a.label,b.label);
          assert.deepEqual(a.semantic,b.semantic);
          if (a.sha256!==b.sha256) variants.push(a.label);
        }
      }
      runs.push({width,mode,before,after,variants});
      console.log(width,mode,'real layout, focus, guest independence, resume and purchase passed;',after.captures.length,
        'pairs; PNG differences:',variants.join(',') || 'none');
    }
    if (output) await writeFile(resolve(output,`panel-menu-${width}.json`),JSON.stringify(runs,null,2)+'\n');
  }
} finally { await browser.close(); }
