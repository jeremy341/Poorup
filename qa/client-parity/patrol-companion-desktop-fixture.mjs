#!/usr/bin/env node
// Ship-disabled Patrol, with a loopback-only browser override for the existing
// UI. The signed-in identity, packets, and pending score are synthetic; none
// is authenticated, sent to the server, or stored in an actual account.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout:15_000 });
const baseline = process.env.POORUP_PATROL_COMPANION_BASELINE;
const output = process.env.POORUP_PATROL_COMPANION_EVIDENCE;
const widths = process.env.POORUP_PATROL_COMPANION_WIDTH ? [Number(process.env.POORUP_PATROL_COMPANION_WIDTH)] : [1920,2560];
const modes = (process.env.POORUP_PATROL_COMPANION_MODES || 'react,legacy').split(',');
const fixtureTime = new Date('2026-12-03T02:25:00Z');
const flagPattern = /\bPARLOR_PATROL_ENABLED\s*=\s*false\b/;
const accountId = 'fixture.patrol.reader';
const otherAccountId = 'fixture.patrol.reader.neighbor';
const token = 'fixture-patrol-run';
const expiredToken = 'fixture-expired-run';
const otherToken = 'fixture-neighbor-run';
const targetId = 'fixture-server-drone';
const storageKey = (id,runToken) => `poorup.night-shift.pending.v1.${encodeURIComponent(id).replace(/\./g,'%2E')}.${encodeURIComponent(runToken)}`;
assert(widths.every(width => width === 1920 || width === 2560));
assert(modes.every(mode => ['react','legacy'].includes(mode)));

async function run(browser,{ checkout,revision,width,mode }) {
  const height = width === 1920 ? 1080 : 1440;
  const fixture = await serverFixture({ checkout });
  const contexts = [];
  const errors = [];
  const actualPatrolCommands = [];
  const captures = [];
  const directory = `${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output,directory),{ recursive:true });
  let phase = 'entry';

  async function open(enabled) {
    const ctx = await browser.newContext({ viewport:{ width,height }, locale:'en-US', reducedMotion:'reduce', timezoneId:'UTC', serviceWorkers:'block' });
    contexts.push(ctx);
    await ctx.route('**/*',route => new URL(route.request().url()).origin === fixture.url ? route.continue() : route.abort());
    if (enabled) {
      await ctx.addInitScript(() => { Math.random = () => 0.51; });
      await ctx.route('**/clientParlorPatrolFlag.js',async route => {
        assert.equal(new URL(route.request().url()).origin,fixture.url);
        const response = await route.fetch();
        const body = await response.text();
        assert.ok(response.ok() && flagPattern.test(body));
        await route.fulfill({ response,body:body.replace(flagPattern,'PARLOR_PATROL_ENABLED = true') });
      });
    }
    const page = await ctx.newPage();
    if (enabled) {
      await page.clock.install({ time:fixtureTime });
      await page.clock.pauseAt(new Date(+fixtureTime + 1_000));
    } else await page.clock.setFixedTime(fixtureTime);
    page.on('pageerror',err => errors.push({ enabled,message:err.message }));
    page.on('websocket',ws => ws.on('framesent',({ payload }) => {
      if (typeof payload !== 'string' || !/^42\d*\["[a-z-]+-patrol-(?:run|target)"/.test(payload)) return;
      actualPatrolCommands.push(JSON.parse(payload.slice(payload.indexOf('[')))[0]);
    }));
    const loadedCompanion = page.waitForResponse(response => new URL(response.url()).pathname === '/clientNightShiftServer.js' && response.ok());
    await page.goto(`${fixture.url}/?client=${mode}`);
    await loadedCompanion;
    if (enabled) await page.clock.runFor(100);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    assert.equal(await page.evaluate(async () => (await import('/clientParlorPatrolFlag.js')).PARLOR_PATROL_ENABLED),enabled);
    return { ctx,page };
  }

  async function capture(page,label,selector) {
    if (!output) return;
    await page.bringToFront();
    await page.mouse.move(0,0);
    const target = page.locator(selector);
    await expect(target).toBeVisible();
    const semantic = await target.evaluate(async el => {
      await document.fonts.ready;
      await Promise.all([...el.querySelectorAll('img')].map(img => img.decode()));
      const r=el.getBoundingClientRect();
      const sprite=document.querySelector('#night-targets .night-target');
      return { bounds:[r.x,r.y,r.width,r.height],content:el.innerText,focus:document.activeElement?.id,
        score:document.querySelector('#home-patrol-score').textContent,wave:document.querySelector('#night-wave').textContent,
        status:document.querySelector('#night-status').textContent,hearts:document.querySelector('#night-hearts').getAttribute('aria-label'),
        target:sprite ? { id:sprite.dataset.targetId,actionable:sprite.dataset.actionable,pointer:getComputedStyle(sprite).pointerEvents } : null };
    });
    const bytes=await page.screenshot({ animations:'disabled',caret:'hide' });
    const file=`${directory}/${label}.png`;
    await writeFile(resolve(output,file),bytes);
    captures.push({ label, fixtureOnly:true, viewport:`${width}x${height}`,width,height,file,semantic,sha256:createHash('sha256').update(bytes).digest('hex') });
  }

  async function installSyntheticAccount(page) {
    await expect(page.locator('#home-signal-lobbies-value')).toHaveText('0 LOBBIES');
    await page.evaluate(async id => {
      const [{state}, patrol, {nightRun}, {renderHomeSignals}] = await Promise.all([
        import('/clientState.js'), import('/clientNightShift.js'), import('/clientNightShiftState.js'), import('/clientRoomsUi.js'),
      ]);
      if (typeof nightRun.host.emitServer !== 'function') throw new Error('Normal application entry did not configure Patrol');
      // A label and prior best for presentation, not an auth session.
      state.account={ account:{ id,stats:{ patrolVerifiedBest:44 } } };
      // Paint the ordinary footer after changing fixture state; otherwise it
      // depends on whether an unrelated directory response painted last.
      renderHomeSignals();
      const calls=[];
      globalThis.qaPatrolCompanion = {
        calls,
        ack(event,packet) {
          const slot=calls.find(item=>item.event===event && !item.done);
          if (!slot) throw new Error(`Missing synthetic ${event}`);
          slot.done=true;
          slot.reply(packet);
        },
      };
      patrol.configureNightShift({
        ...nightRun.host,
        emitServer(event,payload,reply) { calls.push({ event,payload,reply,done:false }); },
        retryPendingSettlement() { patrol.handlePatrolReconnect(); },
      });
    },accountId);
  }
  const calls = page => page.evaluate(() => globalThis.qaPatrolCompanion.calls.map(({event,payload}) => [event,payload]));
  const ack = (page,event,packet) => page.evaluate(({event,packet}) => globalThis.qaPatrolCompanion.ack(event,packet),{event,packet});
  const count = async (page,event) => (await calls(page)).filter(([name])=>name===event).length;
  const now = page => page.evaluate(() => Date.now());
  const saved = (page,id,runToken) => page.evaluate(key=>JSON.parse(localStorage.getItem(key) || 'null'),storageKey(id,runToken));
  const readState = page => page.evaluate(async () => {
    const { nightShiftState,nightRun } = await import('/clientNightShiftState.js');
    return { active:nightShiftState.active,score:nightShiftState.score,best:nightShiftState.best,revision:nightRun.nightShiftServerRevision,
      awaitingReconnect:Boolean(nightRun.nightShiftSettlement?.awaitingReconnect) };
  });
  const visibility = (page,value) => page.evaluate(value => {
    Object.defineProperty(document,'hidden',{ configurable:true,value });
    document.dispatchEvent(new Event('visibilitychange'));
  },value);
  async function clickAtCenter(page,locator) {
    await expect(locator).toBeVisible();
    const b=await locator.boundingBox();
    assert.ok(b && b.x>=0 && b.y>=0 && b.x+b.width<=width && b.y+b.height<=height);
    await page.mouse.click(b.x+b.width/2,b.y+b.height/2);
  }

  try {
    phase = 'real shipped desktop route loads the companions and still has no Patrol entry';
    const off=await open(false);
    await expect(off.page.locator('#home-night-shift-start')).toBeHidden();
    await off.page.locator('#home-main').focus();
    await off.page.keyboard.press('Shift+p');
    await expect(off.page.locator('#night-shift')).toBeHidden();
    await off.ctx.close();

    phase = 'normal Home button opens an inert synthetic server target';
    const {page}=await open(true);
    await installSyntheticAccount(page);
    const stage=page.locator('#night-shift');
    const hint=page.locator('#home-night-shift-start');
    const exit=page.locator('#night-exit');
    const sprite=stage.locator(`[data-target-id="${targetId}"]`);
    const score=page.locator('#home-patrol-score');
    const baseTime=await now(page);
    const offered={ id:targetId,kind:'drone',direction:'left',lane:28,wave:3,duration:6_000,
      deliveryPending:true,spawnedAt:null,actionableAt:null,expiresAt:null };
    const timed=t=>({...offered,deliveryPending:false,spawnedAt:t-960,actionableAt:t,expiresAt:t+4_500});
    const statePacket=(revision,t,patch={})=>({ success:true,runToken:token,revision,serverTime:t,wave:3,
      score:275,hearts:2,misses:1,endsAt:baseTime+45_000,targets:[offered],paused:false,ended:false,...patch });
    await clickAtCenter(page,hint);
    await expect(stage).toBeVisible();
    await expect(exit).toBeFocused();
    assert.deepEqual(await calls(page),[['start-patrol-run',{}]]);
    await ack(page,'start-patrol-run',statePacket(1,await now(page)));
    await page.clock.runFor(40);
    await expect(score).toHaveText('275');
    await expect(page.locator('#night-wave')).toHaveText('03');
    await expect(sprite).toHaveCSS('pointer-events','none');
    await clickAtCenter(page,sprite);
    assert.equal(await count(page,'ready-patrol-target'),0);
    assert.equal(await count(page,'hit-patrol-target'),0);
    await capture(page,'fixture-inert-server-offer','#night-shift');

    phase = 'ready handoff, paused and resumed windows, deduplicated pointer hit, authoritative score';
    await page.clock.runFor(960);
    assert.equal(await count(page,'ready-patrol-target'),1);
    let t=await now(page);
    await ack(page,'ready-patrol-target',statePacket(2,t,{targets:[timed(t)]}));
    await expect(sprite).toHaveCSS('pointer-events','auto');
    await visibility(page,true);
    await expect(sprite).toHaveCSS('pointer-events','none');
    t=await now(page);
    await ack(page,'pause-patrol-run',statePacket(3,t,{ targets:[timed(t)],paused:true }));
    await expect(page.locator('body')).toHaveClass(/night-shift-paused/);
    await page.clock.runFor(500);
    await visibility(page,false);
    t=await now(page);
    await ack(page,'resume-patrol-run',statePacket(4,t,{targets:[timed(t)]}));
    await expect(page.locator('body')).not.toHaveClass(/night-shift-paused/);
    await expect(sprite).toHaveCSS('pointer-events','auto');
    await clickAtCenter(page,sprite);
    await clickAtCenter(page,sprite);
    assert.equal(await count(page,'hit-patrol-target'),1);
    await expect(score).toHaveText('275');
    const push=statePacket(3,await now(page),{score:999,targets:[]});
    await page.evaluate(async packet=>(await import('/clientNightShift.js')).applyPatrolState(packet),push);
    assert.equal((await readState(page)).revision,4);
    await expect(score).toHaveText('275');
    await ack(page,'hit-patrol-target',statePacket(5,await now(page),{score:465,targets:[]}));
    await page.clock.runFor(200);
    await expect(score).toHaveText('465');
    await expect(sprite).toHaveCount(0);
    assert.equal((await readState(page)).best,44);
    await capture(page,'fixture-authoritative-score-after-hit','#night-shift');

    phase = 'real Exit uses fallback storage, two retry attempts, and a visible retry notice';
    await page.evaluate(args=>{
      Object.defineProperty(globalThis,'sessionStorage',{ configurable:true,get(){ throw new DOMException('Fixture unavailable', 'SecurityError'); } });
      localStorage.setItem(args.otherKey,JSON.stringify({ accountId:args.otherId,runToken:args.otherToken,createdAt:Date.now(),expiresAt:Date.now()+360_000 }));
      localStorage.setItem(args.expiredKey,JSON.stringify({ accountId:args.id,runToken:args.expiredToken,createdAt:Date.now()-400_000,expiresAt:Date.now()-1_000 }));
    },{ id:accountId,otherId:otherAccountId,otherToken,expiredToken,otherKey:storageKey(otherAccountId,otherToken),expiredKey:storageKey(accountId,expiredToken) });
    await clickAtCenter(page,exit);
    await expect(stage).toBeHidden();
    assert.equal(await count(page,'finish-patrol-run'),1);
    const fallback=await saved(page,accountId,token);
    assert.equal(fallback.accountId,accountId);
    assert.equal(fallback.runToken,token);
    assert.equal(fallback.expiresAt-fallback.createdAt,360_000);
    const retryError={ success:false,retryable:true,error:'Temporary fixture score sync problem.' };
    await ack(page,'finish-patrol-run',retryError);
    assert.equal(await count(page,'finish-patrol-run'),2);
    await ack(page,'finish-patrol-run',retryError);
    assert.equal((await readState(page)).awaitingReconnect,true);
    const failedCalls=await calls(page);
    const warning=page.locator('.parlor-toast').filter({ hasText:'Temporary fixture score sync problem. Press Shift+P or reconnect to retry.' });
    await expect(warning).toBeVisible();
    await capture(page,'fixture-retry-notice-after-settlement','.parlor-toast:has-text("Temporary fixture score sync problem.")');

    phase = 'reload restores only this account’s unexpired score before starting anything new';
    await page.reload();
    await page.clock.runFor(100);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    // Let the real anonymous handshake finish before injecting the synthetic
    // account. Otherwise the connection listener can try to validate it.
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await expect.poll(() => page.evaluate(async () => (await import('/clientSocketAdapter.js')).socket?.connected === true)).toBe(true);
    await installSyntheticAccount(page);
    assert.equal((await saved(page,accountId,token)).runToken,token);
    assert.equal((await saved(page,otherAccountId,otherToken)).runToken,otherToken);
    await clickAtCenter(page,hint);
    await expect(stage).toBeHidden();
    assert.deepEqual(await calls(page),[['finish-patrol-run',{runToken:token}]]);
    assert.equal(await saved(page,accountId,expiredToken),null);
    await ack(page,'finish-patrol-run',{success:true,best:465,score:465});
    await expect(page.locator('.parlor-toast').filter({ hasText:'Your patrol score was saved.' })).toBeVisible();
    assert.equal((await readState(page)).best,465);
    assert.equal(await saved(page,accountId,token),null);
    assert.equal((await saved(page,otherAccountId,otherToken)).runToken,otherToken);
    assert.deepEqual(errors,[]);
    assert.deepEqual(actualPatrolCommands,[]);
    assert.deepEqual(failedCalls,[
      ['start-patrol-run',{}], ['ready-patrol-target',{runToken:token,targetId}], ['pause-patrol-run',{runToken:token}],
      ['resume-patrol-run',{runToken:token}], ['hit-patrol-target',{runToken:token,targetId}],
      ['finish-patrol-run',{runToken:token}], ['finish-patrol-run',{runToken:token}],
    ]);
    return { captures, proof:{ defaultOff:true, fixtureOnly:true, fakeIdentity:true, noRealPatrolCommands:true, capturedRequests:failedCalls,
      onePointerHit:true, staleIgnored:true, pausedInert:true, scores:[275,465], acknowledgedBest:465,
      storageFallback:true, expiredRecordRemoved:true, otherAccountUntouched:true, retryAfterReload:await calls(page) } };
  } catch (error) {
    console.error(width,mode,revision,phase,'actual Patrol commands:',actualPatrolCommands,'page errors:',errors);
    throw error;
  } finally {
    await Promise.all(contexts.map(ctx=>ctx.close()));
    await fixture.close();
  }
}

const browser=await chromium.launch({ executablePath:process.env.POORUP_QA_BROWSER || undefined, headless:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--force-prefers-reduced-motion'] });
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
      console.log(width,mode,'default off; synthetic authority, readiness and settlement passed;',after.captures.length,'pairs; PNG differences:',variants.join(',') || 'none');
    }
    if (output) await writeFile(resolve(output,`patrol-companion-fixture-${width}.json`),JSON.stringify(runs,null,2)+'\n');
  }
} finally { await browser.close(); }
