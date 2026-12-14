#!/usr/bin/env node
// Use the ordinary local Social/Player entry points with two disposable
// identities. Direct notice fixtures only cover visual severity/timing edges.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect=baseExpect.configure({timeout:15_000});
const baseline=process.env.POORUP_SOCIAL_TOAST_BASELINE;
const output=process.env.POORUP_SOCIAL_TOAST_EVIDENCE;
const widths=process.env.POORUP_SOCIAL_TOAST_WIDTH ? [Number(process.env.POORUP_SOCIAL_TOAST_WIDTH)] : [1920,2560];
const modes=(process.env.POORUP_SOCIAL_TOAST_MODES || 'react,legacy').split(',');
const stamp=new Date('2026-12-03T02:25:00Z');
const actors=[{username:'qa_ember_toast',displayName:'EMBER REED'},{username:'qa_lichen_toast',displayName:'LICHEN HARBOR'}];
const events=new Set(['get-public-player-card','send-friend-request','respond-friend-request','mark-notification-read',
  'get-leaderboard-snapshot','send-room-invite','respond-room-invite','block-player','report-player','leave-room','roll-dice']);
assert(widths.every(width=>width===1920 || width===2560));
assert(modes.every(mode=>['react','legacy'].includes(mode)));

const root=page=>page.locator('#social-page-content');
const feed=page=>root(page).locator('.social-feed');
const tab=(page,key)=>root(page).locator(`[data-social-tab="${key}"]`);
const stack=page=>page.locator('#toast-stack');
const toast=(page,text)=>stack(page).locator('.parlor-toast',{hasText:text});
const dismiss=locator=>locator.getByRole('button',{name:'Dismiss notification'});
const polite=page=>page.locator('#system-announcer');
const assertive=page=>page.locator('#error-announcer');
const playerModal=page=>page.locator('#player-modal');
const friendButton=page=>playerModal(page).locator('[data-player-action="friend"]');
const inbox=(page,body)=>feed(page).locator('.social-notification-row',{hasText:body});

async function run(browser,{checkout,revision,width,mode}) {
  const height=width===1920 ? 1080 : 1440;
  const server=await serverFixture({checkout,dice:[2,3],neutralMarket:true});
  const contexts=[];
  const errors=[];
  const wire=[];
  const captures=[];
  const directory=`${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output,directory),{recursive:true});
  let phase='open the ordinary public Social entry';

  function observeSocialMessages(page, alias) {
    page.on('websocket',ws=>ws.on('framesent',({payload})=>{
      if (typeof payload!=='string' || !/^42\d*\[/.test(payload)) return;
      const [event,data]=JSON.parse(payload.slice(payload.indexOf('[')));
      if (!events.has(event)) return;
      const kind=event==='get-public-player-card' ? data?.roomPlayerId ? 'room seat' : 'account' : null;
      wire.push({alias,event,kind,accept:data?.accept ?? null,scope:event==='get-leaderboard-snapshot' ? data?.scope : null});
    }));
  }

  async function seat(alias,{clockFixture=false}={}) {
    const ctx=await browser.newContext({viewport:{width,height},locale:'en-US',timezoneId:'UTC',reducedMotion:'reduce',serviceWorkers:'block'});
    contexts.push(ctx);
    await ctx.route('**/*',route=>new URL(route.request().url()).origin===server.url ? route.continue() : route.abort());
    const page=await ctx.newPage();
    page.setDefaultTimeout(15_000);
    if (clockFixture) await page.clock.install({time:stamp});
    else await page.clock.setFixedTime(stamp);
    page.on('pageerror',err=>errors.push({alias,message:err.message}));
    observeSocialMessages(page, alias);
    await page.goto(`${server.url}/?client=${mode}`,{waitUntil:'domcontentloaded'});
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    return page;
  }
  async function settleToasts(page) {
    for (const close of await stack(page).locator('.parlor-toast:not(.is-leaving) .parlor-toast-close').all()) {
      await close.click();
    }
    await expect(stack(page).locator('.parlor-toast')).toHaveCount(0);
  }
  async function create(actor) {
    const page=await seat(actor.username);
    await page.locator('#home-social-tab').click();
    await expect(page.locator('#view-social')).toBeVisible();
    await root(page).locator('[data-social-action=account]').click();
    const username=page.locator('#account-username-input');
    const display=page.locator('#account-display-input');
    const password=page.locator('#account-password-input');
    await username.fill(actor.username);
    // Availability rerenders the form. Finish that normal check before
    // filling the other fields so no keystrokes land on a replaced input.
    await expect(page.locator('#account-username-status')).toContainText('Username is available');
    await expect(username).toHaveValue(actor.username);
    await display.fill(actor.displayName);
    await expect(display).toHaveValue(actor.displayName);
    const testPassword='local-only-'+randomBytes(15).toString('hex');
    await password.fill(testPassword);
    await expect(password).toHaveValue(testPassword);
    await expect(username).toHaveValue(actor.username);
    await page.locator('#account-form button[type=submit]').click();
    await expect(page.locator('#account-modal')).toBeHidden();
    await expect(toast(page,'Account created.')).toBeVisible();
    await settleToasts(page);
    await page.locator('#view-social [data-top-back="home"]').click();
    await expect(page.locator('#view-home')).toBeVisible();
    await page.locator('#home-social-tab').click();
    await expect(feed(page)).toContainText('NO FRIENDS YET');
    await expect.poll(()=>page.evaluate(async()=>{
      const {state}=await import('/clientState.js');
      const {canApplyAccountSocialUpdate}=await import('/clientAccountIdentity.js');
      return {id:state.account?.account?.username,ready:canApplyAccountSocialUpdate()};
    })).toEqual({id:actor.username,ready:true});
    return page;
  }
  async function openCard(page,actor) {
    await root(page).locator('[data-social-search-input]').fill(actor.username);
    await root(page).locator('[data-social-search-form] button[type=submit]').click();
    const match=root(page).locator('[data-social-search-results] .social-player-row',{hasText:actor.displayName});
    await expect(match).toHaveCount(1);
    await match.getByRole('button',{name:'VIEW'}).press('Enter');
    await expect(playerModal(page)).toBeVisible();
    await expect(playerModal(page)).toContainText(actor.displayName);
    await expect(page.locator('#player-modal-close')).toBeVisible();
  }
  async function capture(page,label,{clockFixture=false,holdPointer=false}={}) {
    if (!output) return;
    await page.bringToFront();
    if (!holdPointer) await page.mouse.move(0,0);
    await page.evaluate(()=>document.fonts.ready);
    if (clockFixture) await page.clock.runFor(34);
    else await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const semantic=await page.evaluate(()=>{
      const list=[...document.querySelectorAll('#toast-stack .parlor-toast:not(.is-leaving)')];
      const toasts=list.map(el=>{
        const box=el.getBoundingClientRect();
        return {className:el.className,text:el.innerText,stackPosition:el.style.getPropertyValue('--toasts-before'),
          close:el.querySelector('button').getAttribute('aria-label'),bounds:[box.x,box.y,box.width,box.height]};
      });
      const focused=document.activeElement;
      return {toasts,focus:focused?.id || focused?.getAttribute('aria-label') || focused?.tagName,
        dialog:document.querySelector('.popup:not(.is-hidden)')?.id ?? null,
        page:document.querySelector('.view:not(.is-hidden)')?.id ?? null};
    });
    const bytes=await page.screenshot({animations:'disabled',caret:'hide'});
    const file=`${directory}/${label}.png`;
    await writeFile(resolve(output,file),bytes);
    captures.push({label,viewport:`${width}x${height}`,width,height,file,semantic,fixtureOnly:clockFixture,
      sha256:createHash('sha256').update(bytes).digest('hex')});
  }

  try {
    const sender=await create(actors[0]);
    const receiver=await create(actors[1]);
    const firstBody=`${actors[0].displayName} sent you a friend request.`;
    const declinedBody=`${actors[1].displayName} declined your friend request.`;
    const cooldown='Please wait before sending that friend request again.';
    phase='open a real indexed public player card, then request through its existing control';
    await tab(receiver,'requests').click();
    const steadyFocus=receiver.locator('#view-social header [data-home-tab="profile"]');
    await steadyFocus.focus();
    await openCard(sender,actors[1]);
    await expect(friendButton(sender)).toHaveText('SEND FRIEND REQUEST');
    await expect(receiver.locator('#toast-stack')).toHaveAccessibleName('Notifications');
    await expect(stack(receiver)).not.toHaveAttribute('aria-live',/.+/);
    assert.equal(wire.filter(x=>x.event==='send-friend-request').length,0);
    await friendButton(sender).click();
    await expect(friendButton(sender)).toHaveText('REQUEST SENT');
    const incoming=toast(receiver,firstBody);
    await expect(incoming).toBeVisible();
    await expect(incoming.locator('.parlor-toast-title')).toHaveText('FRIEND REQUEST');
    await expect(incoming.locator('.parlor-toast-body')).toHaveText(firstBody);
    await expect(polite(receiver)).toHaveText(`FRIEND REQUEST. ${firstBody}`);
    await expect(assertive(receiver)).not.toContainText(firstBody);
    await expect(steadyFocus).toBeFocused();
    await expect(toast(sender,firstBody)).toHaveCount(0);
    await dismiss(incoming).focus();
    await expect(dismiss(incoming)).toBeFocused();
    await capture(receiver,'01-live-recipient-toast-keyboard-focus');

    phase='keyboard dismissal only closes the banner, unconsented request remains unread';
    await receiver.keyboard.press('Enter');
    await expect(incoming).toHaveCount(0);
    await tab(receiver,'notifications').click();
    await expect(inbox(receiver,firstBody)).toHaveClass(/is-unread/);
    assert.equal(wire.filter(x=>['respond-friend-request','mark-notification-read'].includes(x.event)).length,0);
    await sender.keyboard.press('Escape');
    await expect(playerModal(sender)).toBeHidden();
    await settleToasts(sender);
    await tab(receiver,'requests').click();
    await expect(feed(receiver).locator('[data-social-request="accept"]')).toBeEnabled();
    await expect(feed(receiver).locator('[data-social-request="decline"]')).toBeEnabled();
    await feed(receiver).locator('[data-social-request="decline"]').press('Enter');
    await expect(feed(receiver)).toContainText('NO PENDING REQUESTS.');
    const declined=toast(sender,declinedBody);
    await expect(declined).toBeVisible();
    await expect(declined.locator('.parlor-toast-title')).toHaveText('FRIEND REQUEST DECLINED');
    await expect(toast(receiver,declinedBody)).toHaveCount(0);
    await expect(polite(sender)).toHaveText(`FRIEND REQUEST DECLINED. ${declinedBody}`);
    await sender.locator('#view-social header [data-home-tab="profile"]').focus();
    await capture(sender,'02-live-declined-toast-sender-only');
    await dismiss(declined).press('Space');
    await expect(declined).toHaveCount(0);
    await settleToasts(receiver);
    await tab(receiver,'friends').click();
    await expect(feed(receiver)).toContainText('NO FRIENDS YET');
    await tab(sender,'friends').click();
    await expect(feed(sender)).toContainText('NO FRIENDS YET');
    await openCard(sender,actors[1]);
    await friendButton(sender).click();
    const refusal=toast(sender,cooldown);
    await expect(refusal).toBeVisible();
    await expect(refusal.locator('.parlor-toast-title')).toHaveText('PARLOR NOTICE');
    await expect(polite(sender)).toHaveText(`PARLOR NOTICE. ${cooldown}`);
    await expect(toast(receiver,firstBody)).toHaveCount(0);
    await expect(friendButton(sender)).toHaveText('SEND FRIEND REQUEST');
    await friendButton(sender).focus();
    await expect(friendButton(sender)).toBeFocused();
    await capture(sender,'03-live-retry-cooldown-toast');
    await sender.keyboard.press('Escape');
    await expect(playerModal(sender)).toBeHidden();
    await settleToasts(sender);

    phase='Rankings/Rules still take their own routes and focus; table Social is an overlay';
    await sender.locator('#view-social [data-top-surface="rankings"]').click();
    await expect(sender.locator('#view-rankings')).toBeVisible();
    await expect(sender.locator('#rankings-page-content [data-ranking-stage]')).toBeFocused();
    await sender.locator('#view-rankings [data-top-surface="rules"]').click();
    await expect(sender.locator('#view-rules')).toBeVisible();
    await expect(sender.locator('#rules-book-page-heading')).toBeFocused();
    await sender.locator('#view-rules [data-home-tab="play"]').click();
    await expect(sender.locator('#view-home')).toBeVisible();
    await receiver.locator('#view-social [data-top-back="home"]').click();
    await expect(receiver.locator('#view-home')).toBeVisible();
    await sender.locator('#open-create-btn').click();
    await sender.locator('[data-vis=private]').click();
    await sender.locator('#room-create-code').fill('TOAST1');
    await expect(sender.locator('#room-create-code-status')).toHaveText('READY');
    await sender.locator('#room-create-btn').click();
    await sender.locator('#setup-start-btn').click();
    await receiver.locator('#open-join-btn').click();
    await receiver.locator('#room-join').fill('TOAST1');
    await expect(receiver.locator('#join-nickname')).toHaveValue(actors[1].displayName);
    await receiver.locator('#join-room-submit').click();
    await receiver.locator('#setup-grid [data-app="1"]').click();
    await receiver.locator('#setup-start-btn').click();
    await expect(sender.locator('#player-list')).toContainText(actors[1].displayName);
    await sender.locator('#lobby-start-btn').click();
    const roll=sender.locator('#roll-btn');
    await expect(roll).toBeEnabled();
    await sender.locator('#panels-btn').click();
    await sender.locator('#game-social-btn').press('Enter');
    const socialModal=sender.getByRole('dialog',{name:'Social'});
    await expect(socialModal).toBeVisible();
    const back=socialModal.getByRole('button',{name:'Back to table. Closes Social; your seat and the game keep running.'});
    await expect(back).toBeVisible();
    await expect(socialModal).toContainText('TABLE STAYS LIVE · ROOM TOAST1');
    // The existing async snapshot may rewrite the card after its initial focus.
    // Use the exposed Back control once the visible view has settled.
    await back.press('Enter');
    await expect(socialModal).toBeHidden();
    if (await sender.locator('#panel-menu').isVisible()) {
      await sender.keyboard.press('Escape');
      await expect(sender.locator('#panel-menu')).toBeHidden();
    }
    await expect(roll).toBeEnabled();
    const playerRow=sender.locator('#player-list [data-player-id]',{hasText:actors[1].displayName});
    await playerRow.press('Enter');
    await expect(playerModal(sender)).toBeVisible();
    await expect(playerModal(sender)).toContainText(actors[1].displayName);
    await sender.locator('#player-modal-close').focus();
    await expect.poll(()=>wire.filter(x=>x.event==='get-public-player-card').map(x=>x.kind)).toEqual(['account','account','room seat']);
    await sender.keyboard.press('Escape');
    await expect(playerModal(sender)).toBeHidden();
    await expect(playerRow).toBeFocused();
    await expect(roll).toBeEnabled();
    assert.deepEqual(wire.filter(x=>x.event==='respond-friend-request').map(x=>[x.alias,x.accept]),[[actors[1].username,false]]);
    assert.equal(wire.filter(x=>x.event==='send-friend-request').length,2);
    assert.deepEqual(wire.filter(x=>['mark-notification-read','send-room-invite','respond-room-invite','block-player','report-player','leave-room','roll-dice'].includes(x.event)),[]);

    phase='fixture-only visual queue; ordinary app entry but synthetic notice payloads and clock';
    const fixture=await seat('visual fixture',{clockFixture:true});
    await fixture.clock.pauseAt(new Date((await fixture.evaluate(()=>Date.now()))+4000));
    const beginning=await fixture.evaluate(async()=>{
      const {announceSocialNotification,parlorNotice}=await import('/clientSocialToast.js');
      parlorNotice('Fixture oldest','The fifth toast trims this visual card only.');
      parlorNotice('Fixture warning','A short\n synthetic note.','warning');
      parlorNotice('Fixture error','This synthetic alert stays until dismissed.','error');
      announceSocialNotification({kind:'mythical-achievement',title:'Fixture reward',body:'A synthetic notice with a longer timer.'});
      announceSocialNotification({title:'Fixture reading',message:'Read <the local fixture> without losing it.',body:'Do not use this fallback.'});
      return Date.now();
    });
    const advance=async at=>{
      const elapsed=(await fixture.evaluate(()=>Date.now()))-beginning;
      assert.ok(at>=elapsed,`${phase}: cannot move from ${elapsed} to ${at}`);
      if (at>elapsed) await fixture.clock.runFor(at-elapsed);
    };
    const warning=toast(fixture,'FIXTURE WARNING'), sticky=toast(fixture,'FIXTURE ERROR');
    const reward=toast(fixture,'FIXTURE REWARD'), reading=toast(fixture,'FIXTURE READING');
    const oldest=toast(fixture,'FIXTURE OLDEST');
    await expect(oldest).toHaveCount(0);
    await expect(stack(fixture).locator('.parlor-toast')).toHaveCount(4);
    await expect(warning).toHaveClass(/is-warning/);
    await expect(sticky).toHaveClass(/is-error/);
    await expect(sticky.locator('.parlor-toast-glyph')).toHaveAttribute('aria-hidden','true');
    await expect(reward).toHaveClass(/is-mythical/);
    await expect(reading.locator('.parlor-toast-body')).toHaveText('Read <the local fixture> without losing it.');
    await expect(reading.locator('.parlor-toast-body > *')).toHaveCount(0);
    await expect(polite(fixture)).toHaveAttribute('aria-live','polite');
    await expect(assertive(fixture)).toHaveAttribute('aria-live','assertive');
    await expect(polite(fixture)).toHaveText('FIXTURE OLDEST. The fifth toast trims this visual card only.');
    await expect(assertive(fixture)).toHaveText('FIXTURE ERROR. This synthetic alert stays until dismissed.');
    await capture(fixture,'04-fixture-four-toast-severity-and-queue',{clockFixture:true});
    await advance(800);
    await expect(polite(fixture)).toHaveText('FIXTURE WARNING. A short synthetic note.');
    await advance(1600);
    await expect(polite(fixture)).toHaveText('FIXTURE REWARD. A synthetic notice with a longer timer.');
    await advance(2400);
    await expect(polite(fixture)).toHaveText('FIXTURE READING. Read <the local fixture> without losing it.');
    await advance(3999);
    await dismiss(reading).focus();
    await expect(dismiss(reading)).toBeFocused();
    const bounds=await reading.boundingBox();
    await fixture.mouse.move(bounds.x+12,bounds.y+12);
    await advance(4199);
    await expect(warning).not.toHaveClass(/is-leaving/);
    await advance(4200);
    await expect(warning).toHaveClass(/is-leaving/);
    await advance(4420);
    await expect(warning).toHaveCount(0);
    await advance(6499);
    await expect(reward).not.toHaveClass(/is-leaving/);
    await advance(6500);
    await expect(reward).toHaveClass(/is-leaving/);
    await advance(6720);
    await expect(reward).toHaveCount(0);
    await expect(sticky).toBeVisible();
    await expect(reading).toBeVisible();
    await capture(fixture,'05-fixture-focus-holds-a-timed-toast',{clockFixture:true,holdPointer:true});
    const heldBounds=await reading.boundingBox();
    await fixture.mouse.move(heldBounds.x+12,heldBounds.y+12);
    await fixture.locator('#home-alias').focus();
    await advance(8500);
    await expect(reading).toBeVisible();
    await fixture.mouse.move(0,0);
    await advance(9699);
    await expect(reading).not.toHaveClass(/is-leaving/);
    await advance(9700);
    await expect(reading).toHaveClass(/is-leaving/);
    await advance(9920);
    await expect(reading).toHaveCount(0);
    await expect(sticky).toBeVisible();
    await dismiss(sticky).focus();
    await fixture.keyboard.press('Escape');
    await expect(sticky).toBeVisible();
    await fixture.keyboard.press('Space');
    await expect(sticky).toHaveClass(/is-leaving/);
    await advance(10140);
    await expect(stack(fixture).locator('.parlor-toast')).toHaveCount(0);
    assert.deepEqual(errors,[]);
    return {captures,proof:{wire,liveAudience:['recipient','sender'],declineConsent:true,cooldown,
      inboxUnaffectedByDismissal:true,tableOverlayPreservedTurn:true,politeGap:800,normalLifetime:4200,mythicalLifetime:6500,
      resumeMinimum:1200,reducedMotionExitSafety:220,stickyError:true,dismissKeys:['Enter','Space']}};
  } catch (error) {
    console.error(width,mode,revision,phase,'wire:',wire,'page errors:',errors);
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
      console.log(width,mode,'local account recipients, consent/cooldown, dismissal and timed fixture passed;',
        after.captures.length,'pairs; PNG differences:',variants.join(',') || 'none');
    }
    if (output) await writeFile(resolve(output,`social-toasts-${width}.json`),JSON.stringify(runs,null,2)+'\n');
  }
} finally { await browser.close(); }
