#!/usr/bin/env node
// Real room, normal entry and wire traffic. The browser clocks advance the
// idle input and select a visible countdown sample; they never set room state.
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
const server = await serverFixture({checkout:resolve(values.checkout),dice:[2,3]});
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
    await page.clock.install();
    await page.goto(`${server.url}/?client=${mode}`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.evaluate(async()=>document.fonts.ready);
    return page;
  }
  async function shot(page,name) {
    await page.mouse.move(8,8);
    await page.locator('#player-list').screenshot({path:resolve(output,name+'.png'),animations:'disabled'});
    captures.push(name);
  }
  async function wholeTable(page,name) {
    await page.screenshot({path:resolve(output,name+'.png'),animations:'disabled'});
    captures.push(name);
  }
  const [host,peer,target] = await Promise.all([seat('react'),seat('legacy'),seat('react')]);
  const code = 'AFKQA6';
  await host.locator('#home-alias').fill('MARLOW');
  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('Presence fixture');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(code);
  await expect(host.locator('#room-create-btn')).toBeEnabled();
  await host.locator('#room-create-btn').click();
  await host.locator('#setup-grid [data-app="0"]').click();
  await host.locator('#setup-start-btn').click();
  await expect(host.locator('#player-list')).toContainText('MARLOW');

  async function join(page,alias,appearance) {
    await page.locator('#home-alias').fill(alias);
    await page.locator('#open-join-btn').click();
    await page.locator('#room-join').fill(code);
    await page.locator('#join-nickname').fill(alias);
    await page.locator('#join-room-submit').click();
    await page.locator(`#setup-grid [data-app="${appearance}"]`).click();
    await page.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list').getByText(alias,{exact:true})).toBeVisible();
  }
  await join(peer,'PIP',1);
  await join(target,'JUNO',2);
  await expect(host.locator('#player-list .player-row')).toHaveCount(3);
  await host.locator('#lobby-start-btn').click();
  const roll = host.getByRole('button',{name:'Roll Dice',exact:true}).and(host.locator('#roll-btn'));
  await expect(roll).toBeEnabled();

  const member = (page,alias) => page.evaluate(async name=>{
    const { state } = await import('/clientState.js');
    const player = state.players.find(person=>person.name===name);
    return { position:player?.pos, cash:player?.cash, online:player?.online,
      presence:player?.presence, offset:Number(state.serverTimeOffset)||0, phase:state.phase, busy:state.presentationBusy,
    };
  },alias);
  await expect.poll(async ()=>(await member(target,'JUNO')).phase).toBe('playing');
  const playerRow = page => page.locator('#player-list').getByRole('button',{name:'Open player card for JUNO',exact:true});
  const badge = page => playerRow(page).getByRole('timer');
  const announcement = page => page.locator('#inactivity-announcements');
  const socketId = page => page.evaluate(async()=> (await import('/clientSocketAdapter.js')).socket?.id);
  const before = await socketId(target);
  assert(before);

  // This is the ordinary frontend idle timer. The server sees a live seat and
  // creates its real three-minute removal deadline, not a fixture snapshot.
  await target.keyboard.press('Shift');
  await target.clock.fastForward(30_001);
  assert.equal(await socketId(target),before,'the idle input did not reconnect the seat');
  for (const page of [host,peer]) {
    await expect(badge(page)).toBeVisible();
    await expect(announcement(page)).toHaveText('JUNO is inactive');
    const projected = await member(page,'JUNO');
    assert.equal(projected.presence.state,'inactive');
    assert.equal(projected.presence.inactiveUntil - projected.presence.inactiveSince,180_000);
  }

  // Sample the same real deadline in each renderer and each run. Changing
  // browser wall time does not fast-forward or alter the server's timer.
  const observers = [[host,'react'],[peer,'legacy']];
  await Promise.all(observers.map(async ([page])=>{
    const next = await page.evaluate(()=> Date.now()+1000);
    await page.clock.pauseAt(next);
  }));
  async function sample(page, seconds, expected, urgent) {
    const {presence,offset} = await member(page,'JUNO');
    for (const adjustment of [0,350,-350,700,-700]) {
      await page.clock.setSystemTime(presence.inactiveUntil - offset - seconds * 1000 - 750 + adjustment);
      await page.clock.runFor(1000);
      if (await badge(page).textContent() === expected) break;
    }
    await expect(badge(page)).toHaveText(expected);
    await expect(badge(page)).toHaveAttribute('data-urgent',String(urgent));
    await expect(announcement(page)).toHaveText('JUNO is inactive');
  }
  await Promise.all(observers.map(async ([page,mode])=>{
    await sample(page,180,'3:00',false);
    await shot(page,`01-${mode}-inactive`);
    if (mode === 'react') await wholeTable(page,'01-react-inactive-table');
    await sample(page,29,'0:29',true);
    await shot(page,`02-${mode}-urgent`);
    await page.clock.setSystemTime(Date.now());
    await page.clock.resume();
  }));

  // Normal key input (not a synthetic packet) brings the very same seat back.
  await target.keyboard.press('Shift');
  for (const [page,mode] of observers) {
    await expect(badge(page)).toHaveCount(0);
    await expect(announcement(page)).toHaveText('JUNO is active again');
    assert.equal((await member(page,'JUNO')).presence.state,'active');
    await shot(page,`03-${mode}-active-again`);
  }
  assert.equal(await socketId(target),before);

  await roll.click();
  await expect.poll(async ()=>(await member(host,'MARLOW')).position,{timeout:12_000}).toBe(5);
  await expect.poll(async ()=>(await member(host,'MARLOW')).busy,{timeout:12_000}).toBe(false);
  const buy = host.locator('#hud-choice-buy:visible,#choice-buy:visible').first();
  await expect(buy).toBeEnabled({timeout:12_000});
  await buy.click();
  await expect.poll(async ()=>(await member(host,'MARLOW')).cash).toBe(1300);
  await expect(host.getByRole('button',{name:'End Turn',exact:true}).and(host.locator('#roll-btn'))).toBeEnabled();
  assert.deepEqual(errors,[]);
  const report={viewport,captures:captures.sort(),deadlineMs:180_000,restoredSameSeat:true,roundContinued:true,windowErrors:errors};
  await writeFile(resolve(output,'coverage.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
} finally {
  await browser?.close();
  await server.close();
}
