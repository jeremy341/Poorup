#!/usr/bin/env node
// Compare actual matched desktop rooms and one disposable account. All chat
// text is synthetic and crosses only that loopback match's existing socket.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect=baseExpect.configure({timeout:15_000});
const baseline=process.env.POORUP_CHAT_DOCK_BASELINE;
const output=process.env.POORUP_CHAT_DOCK_EVIDENCE;
const widths=process.env.POORUP_CHAT_DOCK_WIDTH ? [Number(process.env.POORUP_CHAT_DOCK_WIDTH)] : [1920,2560];
const modes=(process.env.POORUP_CHAT_DOCK_MODES || 'react,legacy').split(',');
const readerName='MINT REED', writerName='QUILL';
const firstRoom='DOCK01', secondRoom='DOCK02';
const tracked=new Set(['start-game','send-chat','leave-room','roll-dice','send-friend-request','send-room-invite']);
assert(widths.every(width=>width===1920 || width===2560));
assert(modes.every(mode=>['react','legacy'].includes(mode)));

const panel=page=>page.locator('.chat-panel');
const toggle=page=>page.locator('#chat-toggle');
const badge=page=>page.locator('#chat-unread');
const input=page=>page.locator('#chat-input');
const body=page=>page.locator('#chat-body');
const roll=page=>page.locator('#roll-btn');
const messages=page=>body(page).locator('.chat-line .ink-2');
const stored=page=>page.evaluate(()=>sessionStorage.getItem('poorup.chatOpen'));
const room=page=>page.evaluate(async()=>{
  const {state}=await import('/clientState.js');
  return {code:state.roomCode,phase:state.phase,seat:state.players[0]?.serverId || state.roomPlayerId,turn:state.players[state.turnIndex]?.name,
    seats:state.players.map(player=>({name:player.name,cash:player.cash,pos:player.pos})),
    messages:state.messages.map(row=>({text:row.text,who:row.who}))};
});

async function run(browser,{checkout,revision,width,mode}) {
  const height=width===1920 ? 1080 : 1440;
  const server=await serverFixture({checkout,dice:[2,3],neutralMarket:true});
  const contexts=[], captures=[], errors=[], wire=[];
  const directory=`${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output,directory),{recursive:true});
  let phase='open the ordinary public frontend';

  async function seat(alias) {
    const ctx=await browser.newContext({viewport:{width,height},locale:'en-US',timezoneId:'UTC',reducedMotion:'reduce',serviceWorkers:'block'});
    contexts.push(ctx);
    await ctx.route('**/*',route=>new URL(route.request().url()).origin===server.url ? route.continue() : route.abort());
    const page=await ctx.newPage();
    page.setDefaultTimeout(15_000);
    await page.clock.setFixedTime(new Date('2026-12-03T02:25:00Z'));
    page.on('pageerror',err=>errors.push({alias,message:err.message}));
    page.on('websocket',socket=>socket.on('framesent',({payload})=>{
      if (typeof payload!=='string' || !/^42\d*\[/.test(payload)) return;
      const [event,data]=JSON.parse(payload.slice(payload.indexOf('[')));
      if (tracked.has(event)) wire.push({alias,event,text:event==='send-chat'?data?.text:null});
    }));
    await page.goto(`${server.url}/?client=${mode}`,{waitUntil:'domcontentloaded'});
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    return page;
  }
  async function capture(page,label,selector='.chat-panel') {
    if (!output) return;
    const target=page.locator(selector);
    await page.bringToFront();
    await page.mouse.move(0,0);
    await expect(target).toBeVisible();
    const semantic=await target.evaluate(async el=>{
      await document.fonts.ready;
      await Promise.all([...el.querySelectorAll('img')].map(img=>img.decode().catch(()=>undefined)));
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const r=el.getBoundingClientRect();
      const chat=document.querySelector('#chat-toggle');
      const badge=document.querySelector('#chat-unread');
      return {bounds:[r.x,r.y,r.width,r.height],text:el.innerText,focus:document.activeElement?.id,
        chat:{expanded:chat.getAttribute('aria-expanded'),name:chat.getAttribute('aria-label'),badge:badge.hidden?null:badge.textContent}};
    });
    const bytes=await page.screenshot({animations:'disabled',caret:'hide'});
    const file=`${directory}/${label}.png`;
    await writeFile(resolve(output,file),bytes);
    captures.push({label,viewport:`${width}x${height}`,width,height,file,semantic,sha256:createHash('sha256').update(bytes).digest('hex')});
  }
  async function createLocalIdentity(page) {
    await page.locator('#home-rankings-tab').press('Enter');
    await expect(page.locator('#rankings-page-content [data-ranking-stage]')).toBeFocused();
    await page.locator('#view-rankings [data-top-surface="social"]').press('Enter');
    const gate=page.locator('#social-page-content [data-social-guest-gate]');
    await expect(gate).toBeFocused();
    await gate.locator('[data-social-action=account]').click();
    const username=page.locator('#account-username-input');
    await username.fill('qa_mint_dock');
    await expect(page.locator('#account-username-status')).toContainText('Username is available');
    await expect(username).toHaveValue('qa_mint_dock');
    const display=page.locator('#account-display-input');
    await display.fill(readerName);
    await expect(display).toHaveValue(readerName);
    const password=page.locator('#account-password-input');
    const secret='local-only-'+randomBytes(15).toString('hex');
    await password.fill(secret);
    await expect(password).toHaveValue(secret);
    await page.locator('#account-form button[type=submit]').click();
    await expect(page.locator('#account-modal')).toBeHidden();
    const notice=page.locator('.parlor-toast',{hasText:'Account created.'});
    await expect(notice).toBeVisible();
    await notice.getByRole('button',{name:'Dismiss notification'}).click();
    await expect(notice).toHaveCount(0);
    await page.locator('#view-social [data-top-back="home"]').click();
    await expect(page.locator('#view-home')).toBeVisible();
    await page.locator('#home-social-tab').click();
    await expect(page.locator('#social-page-content')).toContainText('ACCOUNT SYNC');
    await expect.poll(()=>page.evaluate(async()=> (await import('/clientAccountIdentity.js')).canApplyAccountSocialUpdate())).toBe(true);
    await page.locator('#view-social [data-top-back="home"]').click();
    await expect(page.locator('#view-home')).toBeVisible();
  }
  async function createRoom(page,code) {
    await page.locator('#open-create-btn').click();
    await page.locator('[data-vis=private]').click();
    await page.locator('#room-create-code').fill(code);
    await expect(page.locator('#room-create-code-status')).toHaveText('READY');
    await page.locator('#room-create-btn').click();
    await expect.poll(async()=>{const current=await room(page); return current.code===code && ['setup','lobby'].includes(current.phase);}).toBe(true);
    if ((await room(page)).phase==='setup') await page.locator('#setup-start-btn').click();
    await expect.poll(()=>room(page)).toMatchObject({code,phase:'lobby'});
  }
  async function collapsed(page,unread) {
    await expect(panel(page)).toHaveClass(/is-collapsed/);
    await expect(toggle(page)).toHaveAttribute('aria-expanded','false');
    await expect(toggle(page)).toHaveAttribute('aria-controls','chat-dock');
    await expect(toggle(page)).toHaveAccessibleName(unread ? `Parlor chat, ${unread} unread` : 'Parlor chat');
    if (unread) {
      await expect(badge(page)).toBeVisible();
      await expect(badge(page)).toHaveText(unread>9?'9+':String(unread));
    } else await expect(badge(page)).toBeHidden();
    await expect(input(page)).toBeHidden();
  }
  async function opened(page,{focus=true}={}) {
    await expect(panel(page)).not.toHaveClass(/is-collapsed/);
    await expect(toggle(page)).toHaveAttribute('aria-expanded','true');
    await expect(toggle(page)).toHaveAccessibleName('Parlor chat');
    await expect(badge(page)).toBeHidden();
    await expect(input(page)).toBeEnabled();
    if (focus) await expect(input(page)).toBeFocused();
    await expect(page.getByRole('log',{name:'Parlor chat messages'})).toHaveAttribute('aria-relevant','additions');
  }
  let lastSent=0;
  async function send(page,text) {
    const wait=Math.max(0,lastSent+550-Date.now());
    if (wait) await delay(wait);
    await input(page).fill(text);
    await input(page).press('Enter');
    await expect(input(page)).toHaveValue('');
    lastSent=Date.now();
  }

  try {
    const reader=await seat(readerName);
    const writer=await seat(writerName);
    await createLocalIdentity(reader);
    await writer.locator('#home-alias').fill(writerName);
    await createRoom(reader,firstRoom);
    await writer.locator('#open-join-btn').click();
    await writer.locator('#room-join').fill(firstRoom);
    await writer.locator('#join-nickname').fill(writerName);
    await writer.locator('#join-room-submit').click();
    await writer.locator('#setup-grid [data-app="1"]').click();
    await writer.locator('#setup-start-btn').click();
    await expect(reader.locator('#player-list')).toContainText(writerName);
    await reader.locator('#lobby-start-btn').click();
    await expect(roll(reader)).toBeEnabled();
    await expect(roll(writer)).toBeDisabled();
    const round=await room(reader);
    assert.ok(round.seat);
    await Promise.all([reader,writer].map(page=>collapsed(page,0)));
    await toggle(writer).press('Enter');
    await opened(writer);
    assert.equal(await stored(reader),null);
    assert.equal(await stored(writer),'1');

    phase='closed reader receives real chat and caps only the visual unread count';
    const notes=Array.from({length:20},(_,i)=>`Harbor note ${String(i+1).padStart(2,'0')}: The railway, airport departures, and two open deeds are still on the table. Read after your turn.`);
    for (const [i,text] of notes.entries()) {
      await send(writer,text);
      if (i===1) {
        await collapsed(reader,2);
        await toggle(reader).focus();
        await capture(reader,'01-live-closed-dock-two-unread');
      } else if (i===10) {
        await collapsed(reader,11);
        await toggle(reader).focus();
        await capture(reader,'02-live-readable-unread-name-and-visual-nine-plus');
      }
    }
    await collapsed(reader,notes.length);
    await expect(messages(reader)).toHaveText(notes);
    await expect(messages(writer)).toHaveText(notes);
    await expect(badge(writer)).toBeHidden();

    phase='in-table Social keeps a public nearby row and an ordinary keyboard return, with the unread state intact';
    await reader.locator('#panels-btn').click();
    await reader.locator('#game-social-btn').press('Enter');
    const social=reader.getByRole('dialog',{name:'Social'});
    await expect(social).toBeVisible();
    const back=social.getByRole('button',{name:'Back to table. Closes Social; your seat and the game keep running.'});
    const nearby=social.locator('.social-context-roster .social-player-row',{hasText:writerName});
    await expect(nearby).toHaveCount(1);
    await expect(nearby.locator('.social-player-avatar svg')).toHaveAttribute('aria-hidden','true');
    await expect(nearby.getByRole('button',{name:'VIEW'})).toBeEnabled();
    await expect(social).toContainText(`TABLE STAYS LIVE · ROOM ${firstRoom}`);
    await expect.poll(()=>reader.evaluate(async()=>Boolean((await import('/clientState.js')).state.socialLoading))).toBe(false);
    await back.focus();
    await expect(back).toBeFocused();
    await capture(reader,'03-in-table-social-public-row-and-active-unread','#social-card');
    await back.press('Enter');
    await expect(social).toBeHidden();
    if (await reader.locator('#panel-menu').isVisible()) await reader.keyboard.press('Escape');
    await collapsed(reader,notes.length);
    await expect(roll(reader)).toBeEnabled();
    const afterReturn=await room(reader);
    assert.deepEqual({ ...afterReturn,messages:[] },round);

    phase='keyboard opens exactly once, clears unread, and keeps the existing transcript batching';
    await toggle(reader).press('Space');
    await opened(reader);
    assert.equal(await stored(reader),'1');
    await expect(messages(reader)).toHaveText(notes);
    await capture(reader,'04-live-reopened-chat-marks-read-and-focuses-input');
    const canDefer=await body(reader).evaluate(el=>el.scrollHeight-el.clientHeight>32);
    await body(reader).press('Home');
    await expect.poll(()=>body(reader).evaluate(el=>el.scrollTop)).toBe(0);
    const original=await body(reader).locator('.chat-line').first().elementHandle();
    const follow='Another harbor note arrived while the other seat was reading earlier replies.';
    await send(writer,follow);
    const jump=reader.locator('#chat-new-message');
    await expect(badge(reader)).toBeHidden();
    // The full conversation fits at 2560, so that desk preserves direct
    // appending. The overflowing desk continues to defer while reading upthread.
    if (canDefer) {
      await expect(jump).toBeVisible();
      await expect(messages(reader)).toHaveCount(notes.length);
      await jump.press('Enter');
    }
    await expect(jump).toBeHidden();
    await expect(messages(reader)).toHaveText([...notes,follow]);
    assert.equal(await original.evaluate(el=>el===document.querySelector('#chat-body .chat-line')),true);

    phase='reload the same seat restores only its tab’s open preference without stealing focus';
    await reader.reload({waitUntil:'domcontentloaded'});
    await expect(reader.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(reader.locator('#view-game')).toBeVisible();
    await expect.poll(()=>room(reader)).toMatchObject({code:firstRoom,phase:'playing',seat:round.seat,turn:round.turn});
    await expect(roll(reader)).toBeEnabled();
    await opened(reader,{focus:false});
    await expect(input(reader)).not.toBeFocused();
    assert.equal(await stored(reader),'1');
    await toggle(reader).click();
    await collapsed(reader,0);
    assert.equal(await stored(reader),'0');
    const finalNote='One last note for the first table only.';
    await send(writer,finalNote);
    await collapsed(reader,1);
    assert.equal(await stored(writer),'1');

    phase='a new local room resets its unread baseline, keeping the closed preference';
    await reader.locator('#brand-home').click();
    const confirm=reader.locator('#confirm-modal');
    await expect(confirm).toContainText('Leave active round?');
    await confirm.getByRole('button',{name:'LEAVE ROUND'}).click();
    await expect(reader.locator('#view-home')).toBeVisible();
    await createRoom(reader,secondRoom);
    await collapsed(reader,0);
    await expect(messages(reader)).toHaveCount(0);
    assert.deepEqual((await room(reader)).messages,[]);
    assert.equal(await stored(reader),'0');
    await toggle(reader).focus();
    await capture(reader,'05-new-room-empty-closed-dock-without-old-unread');
    assert.deepEqual(errors,[]);
    assert.deepEqual(wire,[{alias:readerName,event:'start-game',text:null},
      ...[...notes,follow,finalNote].map(text=>({alias:writerName,event:'send-chat',text})),
      {alias:readerName,event:'leave-room',text:null}]);
    return {captures,proof:{wire,fullUnread:11,visualUnread:'9+',sameSeatReload:true,noAutoFocusOnReload:true,
      transcriptAppendedToSameNode:true,deferredWhileReading:canDefer,publicNearbyRow:true,backPreservesTurn:true,newRoomClearedUnread:true}};
  } catch (error) {
    console.error(width,mode,revision,phase,'outgoing:',wire,'page errors:',errors);
    throw error;
  } finally {
    await Promise.all(contexts.map(ctx=>ctx.close()));
    await server.close();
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
      console.log(width,mode,'live unread, accessible dock, public nearby row, same-tab storage, and room reset passed;',
        after.captures.length,'pairs; PNG differences:',variants.join(',') || 'none');
    }
    if (output) await writeFile(resolve(output,`chat-dock-${width}.json`),JSON.stringify(runs,null,2)+'\n');
  }
} finally { await browser.close(); }
