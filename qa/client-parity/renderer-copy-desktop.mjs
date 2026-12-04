#!/usr/bin/env node
// Enter the real loopback rooms with and without React registered. The two
// labeled refusal examples replace only their draft acknowledgements locally;
// neither draft is sent, and normal chat still uses the real server.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect=baseExpect.configure({timeout:15_000});
const baseline=process.env.POORUP_RENDERER_COPY_BASELINE;
const output=process.env.POORUP_RENDERER_COPY_EVIDENCE;
const widths=process.env.POORUP_RENDERER_COPY_WIDTH ? [Number(process.env.POORUP_RENDERER_COPY_WIDTH)] : [1920,2560];
const modes=(process.env.POORUP_RENDERER_COPY_MODES || 'react,legacy').split(',');
const accepted='Table label <em>Harbor Ledger</em> & "notes" is just text.';
const secondAccepted='One ordinary loopback follow-up, after both fixture refusals.';
const blockedDraft='The first disposable draft is kept beside the mapped response.';
const unmappedDraft='The second disposable draft is kept beside a plain response.';
const blockedRaw='You cannot message a blocked player in this room.';
const blockedCopy='Room chat is paused for you while a blocked player is seated here.';
const unmappedRaw='  The local desk wrote <em>try later</em> & did not act.  ';
const tracked=new Set(['start-game','send-chat','leave-room','roll-dice','end-turn','block-player']);
assert(widths.every(width=>width===1920 || width===2560));
assert(modes.every(mode=>['react','legacy'].includes(mode)));

const form=page=>page.locator('#chat-form');
const panel=page=>page.locator('.chat-panel');
const input=page=>page.locator('#chat-input');
const body=page=>page.locator('#chat-body');
const note=page=>panel(page).locator('.action-status:visible');
const alert=page=>page.locator('#error-announcer');
const slots=['pageHeader','gameRoomHeader','desktopView','boardTiles','chatFeed','hudActions'];

async function run(browser,{checkout,revision,width,mode}) {
  const height=width===1920 ? 1080 : 1440;
  const match=await serverFixture({checkout,dice:[2,3],neutralMarket:true});
  const contexts=[], captures=[], errors=[], wire=[], bundleRequests=[];
  const directory=`${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output,directory),{recursive:true});
  let phase='open the ordinary desktop frontend';

  async function seat(alias) {
    const ctx=await browser.newContext({viewport:{width,height},locale:'en-US',timezoneId:'UTC',reducedMotion:'reduce',serviceWorkers:'block'});
    contexts.push(ctx);
    await ctx.route('**/*',route=>new URL(route.request().url()).origin===match.url ? route.continue() : route.abort());
    const page=await ctx.newPage();
    page.setDefaultTimeout(15_000);
    await page.clock.setFixedTime(new Date('2026-12-03T02:25:00Z'));
    page.on('pageerror',err=>errors.push({alias,message:err.message}));
    page.on('request',request=>{
      if (new URL(request.url()).pathname==='/client-v2-dist/entry.js') bundleRequests.push(alias);
    });
    page.on('websocket',socket=>socket.on('framesent',({payload})=>{
      if (typeof payload!=='string' || !/^42\d*\[/.test(payload)) return;
      const [event,data]=JSON.parse(payload.slice(payload.indexOf('[')));
      if (tracked.has(event)) wire.push({alias,event,text:event==='send-chat'?data?.text:null});
    }));
    await page.goto(`${match.url}/?client=${mode}`,{waitUntil:'domcontentloaded'});
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(alias);
    return page;
  }
  async function registryProof(page) {
    return page.evaluate(async list=>{
      const registry=await import('/clientRenderer.js');
      const sameRegistry=registry===await import(new URL('/clientRenderer.js',location.origin).href);
      const target=document.createElement('div');
      target.textContent='local fallback';
      const missing=registry.renderClientSlot('not-installed-fixture-slot',target,{other:'never rendered'});
      return {registered:list.map(slot=>registry.hasClientRenderer(slot)),sameRegistry,missing,
        noPrototype:!registry.hasClientRenderer('constructor'),fallback:target.textContent};
    },slots);
  }
  async function capture(page,label,fixtureOnly=false) {
    if (!output) return;
    await page.bringToFront();
    await page.mouse.move(0,0);
    await expect(panel(page)).toBeVisible();
    const semantic=await panel(page).evaluate(async el=>{
      await document.fonts.ready;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const r=el.getBoundingClientRect();
      return {bounds:[r.x,r.y,r.width,r.height],text:el.innerText,focus:document.activeElement?.id,
        draft:el.querySelector('input').value,feedback:el.querySelector('.action-status:not([hidden])')?.textContent ?? null,
        logMarkup:el.querySelector('#chat-body').innerHTML};
    });
    const bytes=await page.screenshot({animations:'disabled',caret:'hide'});
    const file=`${directory}/${label}.png`;
    await writeFile(resolve(output,file),bytes);
    captures.push({label,viewport:`${width}x${height}`,width,height,file,semantic,fixtureOnly,
      sha256:createHash('sha256').update(bytes).digest('hex')});
  }
  async function submit(page,text) {
    await input(page).fill(text);
    await input(page).press('Enter');
  }
  async function seen(page,contents) {
    const row=body(page).locator('.chat-line .ink-2').filter({hasText:contents});
    await expect(row).toHaveText(contents);
    await expect(row).toHaveCount(1);
    assert.equal(await row.evaluate(el=>el.childElementCount),0);
  }

  try {
    const host=await seat('EMBER');
    const peer=await seat('QUILL');
    const view=await registryProof(host);
    assert.deepEqual(view,{registered:slots.map(()=>mode==='react'),sameRegistry:true,missing:false,noPrototype:true,fallback:'local fallback'});
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis=private]').click();
    await host.locator('#room-create-code').fill('REND21');
    await expect(host.locator('#room-create-code-status')).toHaveText('READY');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-grid [data-app="0"]').click();
    await host.locator('#setup-start-btn').click();
    await peer.locator('#open-join-btn').click();
    await peer.locator('#room-join').fill('REND21');
    await peer.locator('#join-nickname').fill('QUILL');
    await peer.locator('#join-room-submit').click();
    await peer.locator('#setup-grid [data-app="1"]').click();
    await peer.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('QUILL');
    await host.locator('#lobby-start-btn').click();
    await expect(host.locator('#roll-btn')).toBeEnabled();
    await expect(peer.locator('#roll-btn')).toBeDisabled();
    const entered=await Promise.all([host,peer].map(async page=>{
      await expect(page.locator('#board-grid [data-tile]')).toHaveCount(40);
      await expect(page.locator('#roll-btn')).toHaveCount(1);
      if (mode==='react') {
        await expect(page.locator('#react-board-tiles')).toHaveAttribute('data-client-renderer','react');
        await expect(body(page)).toHaveAttribute('data-client-renderer','react');
      } else {
        await expect(page.locator('#react-board-tiles[data-client-renderer="react"]')).toHaveCount(0);
        await expect(body(page)).not.toHaveAttribute('data-client-renderer',/.+/);
      }
      await page.locator('#chat-toggle').press('Enter');
      await expect(input(page)).toBeFocused();
      const seatState=await page.evaluate(async()=>{
        const {state}=await import('/clientState.js');
        return {room:state.roomCode,stage:state.turnStage,me:state.players[0]?.name};
      });
      return seatState;
    }));
    assert.deepEqual(entered,[{room:'REND21',stage:'roll',me:'EMBER'},{room:'REND21',stage:'roll',me:'QUILL'}]);
    assert.deepEqual(bundleRequests.sort(),mode==='react'?['EMBER','QUILL']:[]);

    phase='ordinary server delivery paints safe literal text with the registered renderer or original fallthrough';
    await submit(host,accepted);
    await expect(input(host)).toHaveValue('');
    await seen(host,accepted);
    await seen(peer,accepted);
    await input(peer).focus();
    await capture(peer,'01-local-literal-chat-on-registered-or-original-feed');

    phase='a disposable reply maps the existing blocked wording without forwarding the draft';
    await host.evaluate(async({raw,draft,otherRaw,otherDraft})=>{
      const {socket}=await import('/clientSocketAdapter.js');
      const original=socket.emit;
      const fixtures=new Map([[draft,raw],[otherDraft,otherRaw]]);
      window.__poorupCopyReplyProof=[];
      socket.emit=function(event,...args) {
        const key=args[0]?.text;
        if (event!=='send-chat' || !fixtures.has(key)) return original.apply(this,[event,...args]);
        const callback=args.at(-1);
        if (typeof callback!=='function') throw Error('Expected the ordinary chat acknowledgement');
        window.__poorupCopyReplyProof.push(key);
        queueMicrotask(()=>callback({success:false,error:fixtures.get(key)}));
        return this;
      };
    },{raw:blockedRaw,draft:blockedDraft,otherRaw:unmappedRaw,otherDraft:unmappedDraft});
    await submit(host,blockedDraft);
    await expect(input(host)).toHaveValue(blockedDraft);
    await expect(note(host)).toHaveText(blockedCopy);
    await expect(note(host)).toHaveAttribute('aria-live','off');
    await expect(alert(host)).toHaveText(blockedCopy);
    await expect(alert(host)).toHaveAttribute('aria-live','assertive');
    await expect(body(host).getByText(blockedCopy)).toHaveCount(0);
    await expect(body(peer).getByText(blockedDraft)).toHaveCount(0);
    await expect(form(host)).toBeVisible();
    await capture(host,'02-fixture-friendly-room-chat-refusal-keeps-draft',true);

    phase='an unmapped reply stays literal text while the original status owner handles its next event';
    await submit(host,unmappedDraft);
    await expect(input(host)).toHaveValue(unmappedDraft);
    await expect(note(host)).toHaveText(unmappedRaw.trim());
    await expect(alert(host)).toHaveText(unmappedRaw.trim());
    await expect(note(host).locator('em')).toHaveCount(0);
    await expect(alert(host).locator('em')).toHaveCount(0);
    await expect(body(peer).getByText(unmappedDraft)).toHaveCount(0);
    await capture(host,'03-fixture-unknown-reply-literal-in-inline-status',true);

    phase='a subsequent regular send clears only the local draft/status and still reaches the peer';
    await submit(host,secondAccepted);
    await expect(input(host)).toHaveValue('');
    await expect(note(host)).toHaveCount(0);
    await seen(peer,secondAccepted);
    await seen(host,secondAccepted);
    const synthetic=await host.evaluate(()=>window.__poorupCopyReplyProof);
    assert.deepEqual(synthetic,[blockedDraft,unmappedDraft]);
    assert.deepEqual(wire,[{alias:'EMBER',event:'start-game',text:null},
      {alias:'EMBER',event:'send-chat',text:accepted},{alias:'EMBER',event:'send-chat',text:secondAccepted}]);
    assert.deepEqual(errors,[]);
    return {captures,proof:{view,entered,wire,synthetic,unchangedSlots:true,literalChat:true,literalError:true,oneAssertiveLiveRegion:true,
      successfulSendAfterBothRefusals:true}};
  } catch (error) {
    console.error(width,mode,revision,phase,'wire:',wire,'page errors:',errors);
    throw error;
  } finally {
    await Promise.all(contexts.map(ctx=>ctx.close()));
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
      console.log(width,mode,'renderer registration, native fallback, literal markup and mapped/unknown copy passed;',
        after.captures.length,'pairs; PNG differences:',variants.join(',') || 'none');
    }
    if (output) await writeFile(resolve(output,`renderer-copy-${width}.json`),JSON.stringify(runs,null,2)+'\n');
  }
} finally { await browser.close(); }
