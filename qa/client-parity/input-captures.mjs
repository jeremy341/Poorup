#!/usr/bin/env node
// Real local desktop matches. Only the dice and initial Treasure draw are
// sampled deliberately; jail, chat cooldown, payments and cards use actual ACKs.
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
const server = await serverFixture({checkout:resolve(values.checkout),cardIndex:4,
  dice:[1,1,2,2,3,3,2,2,3,3,1,1,2,3,2,3]});
const errors = [], captures = [];
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.POORUP_QA_BROWSER || undefined});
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
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.evaluate(async()=>document.fonts.ready);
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
  const code = 'CELLQA';
  await host.locator('#home-alias').fill('NOVA');
  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('Table inputs fixture');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(code);
  await host.locator('#room-create-btn').click();
  await host.locator('#setup-grid [data-app="0"]').click();
  await host.locator('#setup-start-btn').click();
  await expect(host.locator('#player-list').getByText('NOVA',{exact:true})).toBeVisible();
  await peer.locator('#home-alias').fill('SKYE');
  await peer.locator('#open-join-btn').click();
  await peer.locator('#room-join').fill(code);
  await peer.locator('#join-nickname').fill('SKYE');
  await peer.locator('#join-room-submit').click();
  await peer.locator('#setup-grid [data-app="1"]').click();
  await peer.locator('#setup-start-btn').click();
  await expect(host.locator('#player-list').getByText('SKYE',{exact:true})).toBeVisible();
  await host.locator('#lobby-start-btn').click();

  const read = page => page.evaluate(async()=>{
    const { state } = await import('/clientState.js');
    const player = state.players[0];
    return { position:player.pos, cash:player.cash, card:player.jailFree,
      jailed:(state.jail[player.id] || 0)>0, turn:state.turnIndex, busy:state.presentationBusy,
    };
  });
  const primary = (page,name) => page.getByRole('button',{name,exact:true}).and(page.locator('#roll-btn'));
  const fine = page => page.locator('#pay-jail-fine');
  const useCard = page => page.locator('#use-jail-free');
  async function roll(page,position) {
    const rollButton = primary(page,'Roll Dice');
    await expect(rollButton).toBeEnabled({timeout:15_000});
    await rollButton.click();
    await expect.poll(async ()=>(await read(page)).position,{timeout:12_000}).toBe(position);
    await expect.poll(async ()=>(await read(page)).busy,{timeout:12_000}).toBe(false);
  }
  async function buy(page,cash) {
    const button = page.locator('#hud-choice-buy:visible,#choice-buy:visible').first();
    await expect(button).toBeEnabled();
    await button.click();
    await expect.poll(async ()=>(await read(page)).cash).toBe(cash);
  }
  for (const page of [host,peer]) {
    await expect(page.locator('#view-game')).toBeVisible();
    await page.evaluate(async()=>{
      const { socket } = await import('/clientSocketAdapter.js');
      const count = {fines:0,cards:0};
      socket.onAnyOutgoing(event=>{
        if (event === 'pay-jail-fine') count.fines++;
        if (event === 'use-jail-free') count.cards++;
      });
      window.__inputFixtureJailCommands = count;
    });
  }

  // Submit a second ordinary chat draft immediately after the first real ACK.
  // The actual server's cooldown rejects it. The DOM form is used for both sends.
  const chat = page => page.locator('.chat-panel');
  for (const [page,other,mode,first,retry] of [
    [host,peer,'react','Good evening.','See you at Start.'],
    [peer,host,'legacy','Welcome to the table.','Saving this draft.'],
  ]) {
    await page.locator('#chat-toggle').click();
    await expect(page.locator('#chat-input')).toBeEnabled();
    await page.evaluate(async ([initial,next])=>{
      const input = document.querySelector('#chat-input');
      const form = document.querySelector('#chat-form');
      input.focus();
      input.value = initial;
      form.requestSubmit();
      const begun = performance.now();
      await new Promise((resolve,reject)=>{
        const tick = setInterval(()=>{
          if (!input.value) {clearInterval(tick);resolve();}
          else if (performance.now()-begun > 2500) {clearInterval(tick);reject(new Error('First chat ACK did not clear the draft'));}
        },8);
      });
      input.value = next;
      form.requestSubmit();
    },[first,retry]);
    const error = 'Please wait before sending another message.';
    await expect(chat(page).locator('.action-status:visible')).toHaveText(error);
    await expect(page.locator('#error-announcer')).toHaveText(error);
    await expect(page.locator('#chat-input')).toHaveValue(retry);
    await expect(page.locator('#chat-body').getByText(error,{exact:true})).toHaveCount(0);
    await expect(other.locator('#chat-body').getByText(first,{exact:true})).toHaveCount(1);
    await shot(page,`01-${mode}-chat-rejection`,'.chat-panel');
    // Let the real cooldown expire, then retry with normal keyboard input.
    await page.waitForTimeout(550);
    await page.locator('#chat-input').press('Enter');
    await expect(page.locator('#chat-input')).toHaveValue('');
    await expect(chat(page).locator('.action-status:visible')).toHaveCount(0);
    await expect(other.locator('#chat-body').getByText(retry,{exact:true})).toHaveCount(1);
    await page.locator('#chat-toggle').click();
  }

  // The first double lands on Treasure and the second on Accra. The third
  // double sends Nova to prison; Skye then rolls three doubles as well.
  await roll(host,2);
  await expect(host.locator('#card-modal')).toContainText(/Get Out of Prison/i);
  await host.locator('#card-reveal-ok').click();
  await expect(host.locator('#card-modal')).toBeHidden();
  await expect.poll(async ()=>(await read(host)).card).toBe(1);
  await roll(host,6);
  await buy(host,1400);
  await roll(host,10);
  await expect.poll(async ()=>(await read(host)).jailed).toBe(true);
  await roll(peer,4);
  await expect.poll(async ()=>(await read(peer)).cash).toBe(1300);
  await roll(peer,10);
  await roll(peer,10);
  await expect.poll(async ()=>(await read(peer)).jailed).toBe(true);
  await expect(useCard(host)).toBeEnabled({timeout:15_000});
  await expect(fine(host)).toBeEnabled();
  await expect(fine(peer)).toBeHidden();

  const resized = viewport.width===1920 ? {width:2560,height:1440} : {width:1920,height:1080};
  const token = page => page.locator('#token-layer .piece[data-player="p1"]').evaluate(node=>
    [node.style.getPropertyValue('--piece-x'),node.style.getPropertyValue('--piece-y')]);
  for (const page of [host,peer]) {
    const initial = await token(page);
    await page.setViewportSize(resized);
    await expect.poll(()=>token(page)).not.toEqual(initial);
    await page.setViewportSize(viewport);
    await expect.poll(()=>token(page)).toEqual(initial);
  }
  for (const page of [host,peer]) {
    await expect(page.locator('.cash-chip:visible, .dice-roll-total.is-visible')).toHaveCount(0);
  }
  await shot(host,'02-react-prison-with-voucher','#hud');
  await shot(host,'02-react-resized-table');
  await useCard(host).click();
  await expect.poll(async ()=>(await read(host)).jailed).toBe(false);
  await expect.poll(async ()=>(await read(host)).card).toBe(0);
  assert.equal((await read(host)).cash,1400,'the voucher did not charge a fine');
  await expect(useCard(host)).toBeHidden();
  await expect(fine(host)).toBeHidden();
  await expect(primary(host,'Roll Dice')).toBeEnabled();
  await shot(host,'03-react-voucher-used','#hud');
  await roll(host,15);
  await buy(host,1200);
  await primary(host,'End Turn').click();

  await expect(fine(peer)).toBeEnabled({timeout:15_000});
  await expect(useCard(peer)).toBeHidden();
  await expect(peer.locator('.cash-chip:visible, .dice-roll-total.is-visible')).toHaveCount(0);
  await shot(peer,'04-legacy-prison-fine','#hud');
  await fine(peer).click();
  await expect.poll(async ()=>(await read(peer)).jailed).toBe(false);
  await expect.poll(async ()=>(await read(peer)).cash).toBe(1250);
  await expect(primary(peer,'Roll Dice')).toBeEnabled();
  await expect(peer.locator('#hud-cash')).toHaveText('$1,250');
  await expect(peer.locator('.cash-chip:visible')).toHaveCount(0);
  await shot(peer,'05-legacy-prison-fine-paid','#hud');

  await roll(peer,15);
  await expect(primary(peer,'End Turn')).toBeEnabled();
  await primary(peer,'End Turn').click();
  await expect(primary(host,'Roll Dice')).toBeEnabled({timeout:15_000});
  assert.deepEqual(await host.evaluate(()=>window.__inputFixtureJailCommands),{fines:0,cards:1});
  assert.deepEqual(await peer.evaluate(()=>window.__inputFixtureJailCommands),{fines:1,cards:0});
  assert.deepEqual(errors,[]);
  const report={viewport,captures,prisonVoucher:true,prisonFine:50,relayout:true,chatRetry:true,windowErrors:errors};
  await writeFile(resolve(output,'coverage.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
} finally {
  await browser?.close();
  await server.close();
}
