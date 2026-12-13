#!/usr/bin/env node
// Open the ordinary Admin site on localhost. A real anonymous denial and
// synthetic GET responses only; every non-GET and external request is blocked.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect=baseExpect.configure({timeout:14_000});
const baseline=process.env.POORUP_ADMIN_OPS_BASELINE;
const output=process.env.POORUP_ADMIN_OPS_EVIDENCE;
const widths=process.env.POORUP_ADMIN_OPS_WIDTH ? [Number(process.env.POORUP_ADMIN_OPS_WIDTH)] : [1920,2560];
const modes=(process.env.POORUP_ADMIN_OPS_MODES || 'react,legacy').split(',');
const stamp='2026-12-03T11:00:00Z';
const auditEntry=(target,area='provider')=>({at:stamp,area,action:'update',target,actor:'admin-19ab0101',outcome:'ok'});
assert(widths.every(width=>width===1920 || width===2560));
assert(modes.every(mode=>['react','legacy'].includes(mode)));

const tab=(page,key)=>page.locator(`[data-admin-section="${key}"]`);
const section=(page,key)=>page.locator(`[data-section="${key}"]`);
const dialog=page=>page.locator('#confirm-modal');
const cancel=page=>page.locator('#confirm-cancel');

async function run(browser,{checkout,revision,width,mode}) {
  const height=width===1920 ? 1080 : 1440;
  const local=await serverFixture({checkout});
  const contexts=[];
  const errors=[];
  const writes=[];
  const captures=[];
  const authResponses=[];
  const reads={rooms:0,status:0,bots:[],audit:0};
  const directory=`${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output,directory),{recursive:true});
  let phase='actual anonymous browser refusal';
  let roomMode='ready';
  let audit=[auditEntry('Synthetic prior setting'),auditEntry('RELEASE_ONLY_FIXTURE','release')];
  let maintenance={mode:'draining',activeRounds:2,lockout:false,operatorPassword:false,releaseId:'fixture-readback',drainDeadline:'2026-12-03T11:12:34Z'};

  function respondToOpsRead(route, url, json) {
    if (url.pathname==='/admin/ops/status') {
      reads.status++;
      return json({success:true,generatedAt:stamp,health:{state:'healthy',checks:[]},maintenance});
    }
    if (url.pathname==='/admin/ops/audit') {
      reads.audit++;
      return json({success:true,entries:audit});
    }
    if (url.pathname==='/admin/ops/bots') {
      const range=url.searchParams.get('range');
      reads.bots.push(range);
      return json({success:true,range,generatedAt:stamp,totals:{botMatches:range==='month'?7:2,decisions:null},
        sinceStart:{fallbacks:0},providers:[],provider:{state:'unconfigured',capPerBot:null,activeLabel:null}});
    }
    if (url.pathname==='/admin/ops/rooms') {
      reads.rooms++;
      if (roomMode==='limited') return json({success:false,error:'Synthetic rate limit'},429);
      if (roomMode==='denied') return json({success:false},403);
      return json({success:true,generatedAt:stamp,totals:{rooms:2,lobby:1,playing:1,humans:3,bots:0},
        rooms:[{id:'r-0ea82a',phase:'lobby',visibility:'private',humans:1,bots:0,ageSeconds:88,roomCode:'DONT-SHOW-FIXTURE-CODE'},
          {id:'r-3e6ba3',phase:'playing',visibility:'public',humans:2,bots:0,round:6,ageSeconds:42,stalled:false}],sinceStart:{reconnects:1}});
    }
    if (url.pathname.startsWith('/admin/ops/')) return json({success:false},400);
    return route.continue();
  }

  async function entry(panel,synthetic) {
    const ctx=await browser.newContext({viewport:{width,height},locale:'en-US',timezoneId:'UTC',reducedMotion:'reduce',serviceWorkers:'block'});
    contexts.push(ctx);
    await ctx.routeWebSocket('**/*',socket=>socket.close());
    await ctx.route('**/*',route=>{
      const request=route.request(), url=new URL(request.url());
      if (url.origin!==local.url) return route.abort();
      if (request.method()!=='GET') {
        writes.push([request.method(),url.pathname]);
        return route.abort();
      }
      if (url.pathname==='/socket.io/') return route.abort();
      const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
      // Do not call even a local provider endpoint. Its unrelated panel is inert.
      if (url.pathname.startsWith('/admin/ai/')) return json({success:true,active:null,providers:[]});
      if (!synthetic) return route.continue();
      return respondToOpsRead(route, url, json);
    });
    const page=await ctx.newPage();
    if (synthetic) await page.clock.install({time:new Date(stamp)});
    else await page.clock.setFixedTime(new Date(stamp));
    page.on('pageerror',err=>errors.push(err.message));
    if (!synthetic) page.on('response',response=>{
      const path=new URL(response.url()).pathname;
      if (path.startsWith('/admin/ops/')) authResponses.push({path,status:response.status()});
    });
    await page.goto(`${local.url}/admin/analytics?tab=${panel}&range=day&client=${mode}`,{waitUntil:'domcontentloaded'});
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(page.locator('#admin-analytics-main')).toBeVisible();
    await expect(tab(page,panel)).toHaveAttribute('aria-selected','true');
    return {ctx,page};
  }
  async function capture(page,label,selector,fixtureOnly=true) {
    if (!output) return;
    const target=page.locator(selector);
    await page.bringToFront();
    await page.mouse.move(0,0);
    await expect(target).toBeVisible();
    const semantic=await target.evaluate(async el=>{
      await document.fonts.ready;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const r=el.getBoundingClientRect();
      return {bounds:[r.x,r.y,r.width,r.height],text:el.innerText,focus:document.activeElement?.id,
        describedBy:el.getAttribute('aria-describedby'),kind:el.getAttribute('data-section-kind')};
    });
    const bytes=await page.screenshot({animations:'disabled',caret:'hide'});
    const file=`${directory}/${label}.png`;
    await writeFile(resolve(output,file),bytes);
    captures.push({label,viewport:`${width}x${height}`,width,height,file,semantic,fixtureOnly,sha256:createHash('sha256').update(bytes).digest('hex')});
  }
  const releaseControl='[data-section="control"]';
  try {
    const guest=await entry('release',false);
    const refused=section(guest.page,'control');
    await expect(refused).toHaveAttribute('data-section-kind','unauthorized');
    await expect(refused.getByRole('alert')).toContainText('ADMIN ACCOUNT REQUIRED');
    await expect(refused.locator('[data-section-body]')).toBeHidden();
    await expect(refused.locator('[data-release-summary]')).toBeEmpty();
    await expect.poll(()=>authResponses.find(r=>r.path==='/admin/ops/status')?.status).toBe(401);
    await expect.poll(()=>authResponses.find(r=>r.path==='/admin/ops/audit')?.status).toBe(401);
    await capture(guest.page,'01-anonymous-release-reads-refused',releaseControl,false);
    await guest.ctx.close();

    phase='mocked Rooms reads poll only while visible, and do not clear a retained sample after a 429';
    const {page}=await entry('rooms',true);
    const rooms=section(page,'rooms');
    const refresh=page.locator('[data-analytics-refresh]');
    const rows=rooms.locator('tbody tr');
    await expect(rooms).toHaveAttribute('data-section-kind','ready');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toHaveAttribute('data-room-id','r-0ea82a');
    await expect(rooms).not.toContainText('DONT-SHOW-FIXTURE-CODE');
    const firstPoll=reads.rooms;
    await page.clock.fastForward(15_100);
    await expect.poll(()=>reads.rooms).toBeGreaterThan(firstPoll);
    await page.evaluate(()=>{
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const hiddenPoll=reads.rooms;
    await page.clock.fastForward(31_000);
    assert.equal(reads.rooms,hiddenPoll);
    await page.evaluate(()=>{
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(()=>reads.rooms).toBeGreaterThan(hiddenPoll);
    roomMode='limited';
    await refresh.click();
    await expect(rooms.getByRole('alert')).toContainText('RATE LIMITED · RETRY');
    await expect(rows).toHaveCount(2);
    await capture(page,'02-fixture-rooms-rate-limit-retains-last-read','[data-section="rooms"]');
    roomMode='ready';
    await rooms.locator('[data-section-retry]').press('Enter');
    await expect(rooms).toHaveAttribute('data-section-kind','ready');

    phase='switch to Bots, change read range, then refresh visible audit on the local event';
    const afterRooms=reads.rooms;
    await tab(page,'bots').press('Enter');
    const usage=section(page,'usage'), log=section(page,'log-bots');
    await expect(usage).toHaveAttribute('data-section-kind','ready');
    await expect(log).toContainText('Synthetic prior setting');
    await expect(log).not.toContainText('RELEASE_ONLY_FIXTURE');
    await page.clock.fastForward(15_100);
    assert.equal(reads.rooms,afterRooms);
    await page.locator('[data-analytics-range="month"]').press('Enter');
    await expect(page.locator('[data-analytics-range="month"]')).toHaveAttribute('aria-pressed','true');
    await expect.poll(()=>reads.bots.at(-1)).toBe('month');
    await expect(usage).toContainText('BOT MATCHES7');
    const auditRead=reads.audit;
    audit=[auditEntry('Fixture readback after audit nudge'),auditEntry('RELEASE_ONLY_FIXTURE','release')];
    await page.evaluate(()=>document.dispatchEvent(new Event('poorup-admin-audit-stale')));
    await expect(log).toContainText('Fixture readback after audit nudge');
    await expect(log).not.toContainText('Synthetic prior setting');
    assert.equal(reads.audit,auditRead+1);
    await capture(page,'03-fixture-active-bot-audit-reloads','[data-section="log-bots"]');

    phase='valid maintenance preview turns reactive with new fields, Escape sends no request';
    await page.clock.setFixedTime(new Date(stamp));
    await tab(page,'release').press('Enter');
    const control=section(page,'control');
    const badge=control.locator('[data-release-badge]');
    const releaseId=control.locator('[data-release-id]');
    const modeAction=control.locator('[data-release-action="maintenance"]');
    await expect(badge).toHaveText('DRAINING');
    await expect(control.locator('[data-release-countdown]')).toHaveText('12m 34s');
    await expect(control.locator('[data-release-action="draining"]')).toBeDisabled();
    await expect(section(page,'log-release')).toContainText('RELEASE_ONLY_FIXTURE');
    await expect(section(page,'log-release')).not.toContainText('Fixture readback after audit nudge');
    await releaseId.fill('fixture-first-preview');
    await modeAction.press('Enter');
    await expect(dialog(page)).toHaveAccessibleName('Enter maintenance?');
    await expect(dialog(page)).toHaveAccessibleDescription(/Release fixture-first-preview\./);
    await expect(cancel(page)).toBeFocused();
    await expect.poll(()=>page.locator('#admin-analytics-main').evaluate(el=>Boolean(el.closest('[inert]')))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(modeAction).toBeFocused();
    await expect(badge).toHaveText('DRAINING');
    assert.deepEqual(writes,[]);
    await releaseId.fill('fixture-revised-preview');
    await modeAction.click();
    await expect(dialog(page)).toHaveAccessibleDescription(/Release fixture-revised-preview\./);
    await expect(dialog(page)).not.toContainText('fixture-first-preview');
    await expect(cancel(page)).toBeFocused();
    await capture(page,'04-fixture-revised-maintenance-confirmation','#confirm-card');
    await cancel(page).press('Enter');
    await expect(dialog(page)).toBeHidden();
    await expect(modeAction).toBeFocused();
    await expect(badge).toHaveText('DRAINING');
    assert.deepEqual(writes,[]);

    phase='mock GET only changes the received mode; cancel the visible site-reopen confirmation';
    const releaseReads=reads.status;
    maintenance={mode:'maintenance',activeRounds:0,lockout:true,operatorPassword:false,releaseId:'fixture-locked-readback'};
    await refresh.click();
    await expect(badge).toHaveText('MAINTENANCE');
    assert.equal(reads.status,releaseReads+1);
    const lockout=control.locator('[data-lockout-action]');
    await expect(lockout).toHaveAttribute('aria-pressed','true');
    await expect(control.locator('[data-release-countdown]')).toHaveCount(0);
    await lockout.press('Enter');
    await expect(dialog(page)).toHaveAccessibleName('Turn the maintenance panel off?');
    await expect(dialog(page)).toHaveAccessibleDescription(/site reopens to everyone/);
    await expect(cancel(page)).toBeFocused();
    await capture(page,'05-fixture-reopen-confirmation-cancel-only','#confirm-card');
    await cancel(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect(lockout).toBeFocused();
    await expect(lockout).toHaveAttribute('aria-pressed','true');
    await expect(badge).toHaveText('MAINTENANCE');

    phase='a future read refusal still clears the synthetic Rooms sample';
    roomMode='denied';
    await tab(page,'rooms').click();
    await expect(rooms.getByRole('alert')).toContainText('ADMIN ACCESS REQUIRED');
    await expect(rows).toHaveCount(0);
    await expect(rooms.locator('[data-rooms-totals]')).toBeEmpty();
    assert.deepEqual(errors,[]);
    assert.deepEqual(writes,[],'no command was executed, emitted, or even attempted');
    return {captures,proof:{anonymous:authResponses.sort((a,b)=>a.path.localeCompare(b.path)),writes,
      pausedPoll:true,polledOnReveal:true,rangeRead:reads.bots.at(-1),auditEventRefresh:true,keptOn429:true,clearedOn403:true,
      releaseCommands:['preview only','Escape','cancel button','cancel reopen'],retainedModeAfterCancel:true}};
  } catch (error) {
    console.error(width,mode,revision,phase,'reads:',reads,'writes:',writes,'page errors:',errors,'actual anonymous:',authResponses);
    throw error;
  } finally {
    await Promise.all(contexts.map(ctx=>ctx.close()));
    await local.close();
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
      console.log(width,mode,'anonymous refusal, read-only ops and cancel-only release confirmations passed;',
        after.captures.length,'pairs; PNG differences:',variants.join(',') || 'none');
    }
    if (output) await writeFile(resolve(output,`admin-ops-entry-${width}.json`),JSON.stringify(runs,null,2)+'\n');
  }
} finally { await browser.close(); }
