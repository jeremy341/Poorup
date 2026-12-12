#!/usr/bin/env node
// Run the same local game at each revision. Test inputs fix dice and random
// samples; no browser test sets room state or commands the server to start an event.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { expect } from '@playwright/test';
import { chromium } from 'playwright';
import { serverFixture } from './fixture.mjs';

const { values } = parseArgs({options:{
  checkout:{type:'string',default:'.'}, output:{type:'string'},
  width:{type:'string',default:'1920'},height:{type:'string',default:'1080'},
  split:{type:'boolean',default:false},board:{type:'string',default:'standard-40'},
  'public-works-proof':{type:'boolean',default:false},
}});
assert(values.output);
const publicWorks=values['public-works-proof'];
assert(!(publicWorks && values.split));
const selected=publicWorks?'public-works':'low-tax';
assert(['standard-40','metro-52'].includes(values.board));
const viewport = {width:Number(values.width),height:Number(values.height)};
assert([[1920,1080],[2560,1440]].some(([w,h]) => w===viewport.width && h===viewport.height));
const output = resolve(values.output);
await mkdir(output,{recursive:true});
const server = await serverFixture({checkout:resolve(values.checkout),dice:[2,3],electionSample:true});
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
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(`${server.url}/?client=${mode}`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.evaluate(async()=>document.fonts.ready);
    return page;
  }
  async function shot(page,selector,name) {
    if (values.split && !name.startsWith('06-')) return;
    if (publicWorks && !name.includes('public-works')) return;
    await page.mouse.move(8,8);
    await page.locator(selector).screenshot({path:resolve(output,name+'.png'),animations:'disabled'});
    captures.push(name);
  }
  const host = await seat('react');
  const guest = await seat('legacy');
  const code = publicWorks?'BUILD5':'CITYQA';
  await host.locator('#home-alias').fill('ALBA');
  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill(publicWorks?'Public Works Table':'Election fixture');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(code);
  await host.locator('#room-create-btn').click();
  await host.locator('#setup-start-btn').click();
  await host.locator('select[data-setting=boardVariant]').selectOption(values.board);
  const toggle = host.locator('[data-setting="globalEvents"]').first();
  if (publicWorks) await expect(toggle).toHaveAttribute('aria-pressed','false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed','true');
  await guest.locator('#home-alias').fill('MICA');
  await guest.locator('#open-join-btn').click();
  await guest.locator('#room-join').fill(code);
  await guest.locator('#join-nickname').fill('MICA');
  await guest.locator('#join-room-submit').click();
  await guest.locator('#setup-grid [data-app="1"]').click();
  await guest.locator('#setup-start-btn').click();
  await host.locator('#player-list').getByText('MICA',{exact:true}).waitFor();
  await host.locator('#lobby-start-btn').click();

  const read = page => page.evaluate(async()=>{
    const { state } = await import('/clientState.js');
    const me=state.players[0];
    return { position:me.pos, cash:me.cash, busy:state.presentationBusy, round:state.roundNumber,
      board:state.boardVariant, election:state.globalEvent?.id, phase:state.globalEvent?.phase,
      ballot:state.globalEvent?.votes?.[me.serverId || me.id], resolution:state.globalEvent?.resolvedChoice,
    };
  });
  const primary=(page,name)=>page.getByRole('button',{name}).and(page.locator('#roll-btn'));
  async function turn(page,destination,purchase) {
    await expect(primary(page,/^Roll Dice$/i)).toBeEnabled();
    await primary(page,/^Roll Dice$/i).click();
    await expect.poll(async()=>(await read(page)).position,{timeout:12_000}).toBe(destination);
    await expect.poll(async()=>(await read(page)).busy,{timeout:12_000}).toBe(false);
    if (purchase) {
      const buy=page.locator('#hud-choice-buy:visible,#choice-buy:visible').first();
      await expect(buy).toBeEnabled();
      await buy.click();
    }
    await expect(primary(page,/^End Turn$/i)).toBeEnabled();
    await expect(host.locator('.cash-chip:visible, .dice-roll-total.is-visible')).toHaveCount(0);
    await expect(guest.locator('.cash-chip:visible, .dice-roll-total.is-visible')).toHaveCount(0);
    await primary(page,/^End Turn$/i).click();
  }

  for (const tile of [5,10,15]) {
    // Standard index 10 is Jail; Metro index 10 is a purchasable deed.
    await turn(host,tile,tile!==10 || values.board==='metro-52');
    await turn(guest,tile,false);
  }

  await expect.poll(()=>read(host)).toMatchObject({round:4,board:values.board});
  await expect.poll(()=>read(guest)).toMatchObject({round:4,board:values.board});
  const ribbon = host.locator('#global-event-ribbon');
  const banner = page => page.locator('#global-event-banner');
  await expect(ribbon).toHaveClass(/is-visible/);
  await expect(ribbon).toContainText('CITY ELECTION');
  await expect(host.locator('#global-event-announcer')).toHaveText('Global event: CITY ELECTION. A vote is open.');
  await shot(host,'#global-event-ribbon','01-react-election-ribbon');

  for (const [page,mode] of [[host,'react'],[guest,'legacy']]) {
    await expect(banner(page)).toBeVisible();
    await expect(banner(page)).toHaveAttribute('data-phase','voting');
    await expect(page.locator('[data-global-choice]')).toHaveCount(3);
    for (const [id,label,description] of [
      ['low-tax','LOW TAX PLATFORM','Taxes fall, but card rewards are reduced.'],
      ['public-works','PUBLIC WORKS PLATFORM','Construction costs fall, but property rent is capped.'],
      ['bank-first','BANK-FIRST PLATFORM','Loans are easier, but default penalties increase.']
    ]) {
      const choice = page.locator(`[data-global-choice="${id}"]`);
      await expect(choice).toHaveText(label);
      await expect(choice).toHaveAttribute('title',description);
    }
    await shot(page,'#global-event-banner',`02-${mode}-election-open`);
  }
  await host.locator('#global-event-toggle').focus();
  await host.keyboard.press('h');
  await expect(host.locator('#global-event-toggle')).toHaveAttribute('aria-expanded','false');
  await shot(host,'#global-event-banner','03-react-election-compact');
  await host.locator('#global-event-compact-vote').click();
  await expect(host.locator('#global-event-toggle')).toBeFocused();
  if (publicWorks) for (const page of [host,guest]) await page.evaluate(async () => {
    const { socket } = await import('/clientSocketAdapter.js');
    window.__publicWorksBallots = [];
    socket.onAnyOutgoing((event, payload) => {
      if (event === 'vote-global-event') window.__publicWorksBallots.push({
        event, choice: payload.choiceId, actionId: typeof payload.actionId === 'string', room: payload.actionRoomCode,
      });
    });
  });
  const vote = (page,choice=selected)=>page.locator(`[data-global-choice="${choice}"]`);
  await vote(host).click();
  await expect.poll(async()=>(await read(host)).ballot).toBe(selected);
  await expect(vote(host)).toBeDisabled();
  await expect(vote(guest)).toBeEnabled();
  await shot(host,'#global-event-banner','04-react-election-voted');
  await vote(guest,values.split ? 'bank-first' : selected).click();

  const policy = values.split ? null : selected;
  for (const [page,mode] of [[host,'react'],[guest,'legacy']]) {
    await expect(banner(page)).toHaveAttribute('data-phase','active');
    await expect.poll(async()=>(await read(page)).resolution).toBe(policy);
    await expect(page.locator('[data-global-choice]')).toHaveCount(0);
    await expect(page.locator('#global-event-rounds')).toHaveText('6 ROUNDS LEFT');
    await shot(page,'#global-event-banner',`05-${mode}-policy-active`);
    if (values.split) {
      await page.locator('#log-toggle-btn').click();
      await expect(page.locator('#log-drawer')).toHaveClass(/is-open/);
      const outcome = page.locator('#drawer-body').getByText('CITY ELECTION resolved: NO MAJORITY, NO CHANGE.');
      await outcome.scrollIntoViewIfNeeded();
      await expect(outcome).toBeInViewport({ratio:1});
      await shot(page,'#log-drawer',`06-${mode}-election-no-majority`);
    }
  }
  let publicWorksWire=null;
  if (publicWorks) {
    await host.locator('#global-event-toggle').focus();
    await host.keyboard.press('h');
    await expect(host.locator('#global-event-toggle')).toHaveAttribute('aria-expanded','false');
    await expect(host.locator('#global-event-compact-rounds')).toHaveText('6 ROUNDS LEFT');
    await shot(host,'#global-event-banner','07-react-public-works-compact-active');
    await guest.locator('#log-toggle-btn').click();
    await expect(guest.locator('#log-drawer')).toHaveClass(/is-open/);
    const outcome=guest.locator('#drawer-body').getByText('CITY ELECTION resolved: PUBLIC WORKS.');
    await outcome.scrollIntoViewIfNeeded();
    await expect(outcome).toBeInViewport({ratio:1});
    await shot(guest,'#log-drawer','08-original-public-works-result');
    publicWorksWire=await Promise.all([host,guest].map(page=>page.evaluate(()=>window.__publicWorksBallots)));
    assert.deepEqual(publicWorksWire,[[{event:'vote-global-event',choice:'public-works',actionId:true,room:code}],
      [{event:'vote-global-event',choice:'public-works',actionId:true,room:code}]]);
  }
  assert.deepEqual(errors,[]);
  const report={viewport,board:values.board,captures,openingRound:4,election:'city-election',policy,...(publicWorks ? {publicWorksWire} : {}),windowErrors:errors};
  await writeFile(resolve(output,'coverage.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
} finally {
  await browser?.close();
  await server.close();
}
