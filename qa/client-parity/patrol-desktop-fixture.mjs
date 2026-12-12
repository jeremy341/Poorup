#!/usr/bin/env node
// The shipped app stays disabled. After checking that gate through the real
// desktop entry, enable only the one JS response in a disposable browser
// context. The backend remains off and no signed-in score is written.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout:15_000 });
const baseline = process.env.POORUP_PATROL_BASELINE;
const output = process.env.POORUP_PATROL_EVIDENCE;
const widths = process.env.POORUP_PATROL_WIDTH ? [Number(process.env.POORUP_PATROL_WIDTH)] : [1920,2560];
const modes = (process.env.POORUP_PATROL_MODES || 'react,legacy').split(',');
const fixtureTime = new Date('2026-12-03T02:25:00Z');
const flagPattern = /\bPARLOR_PATROL_ENABLED\s*=\s*false\b/;
assert(widths.every(width => width === 1920 || width === 2560));
assert(modes.every(mode => ['react','legacy'].includes(mode)));

async function run(browser,{ checkout, revision, width, mode }) {
  const height = width === 1920 ? 1080 : 1440;
  const fixture = await serverFixture({ checkout });
  const contexts = [];
  const captures = [];
  const errors = [];
  const attemptedPatrolCommands = [];
  const directory = `${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output,directory),{ recursive:true });
  let phase = 'entry';

  async function open(enabled) {
    const ctx = await browser.newContext({ viewport:{ width,height }, locale:'en-US', reducedMotion:'reduce', timezoneId:'UTC', serviceWorkers:'block' });
    contexts.push(ctx);
    await ctx.route('**/*',route => new URL(route.request().url()).origin === fixture.url ? route.continue() : route.abort());
    let overrides = 0;
    if (enabled) {
      await ctx.addInitScript(() => { Math.random = () => 0.51; });
      await ctx.route('**/clientParlorPatrolFlag.js',async route => {
        assert.equal(new URL(route.request().url()).origin,fixture.url);
        const response = await route.fetch();
        const body = await response.text();
        assert.ok(response.ok() && flagPattern.test(body),'only a real disabled loopback response may be overridden');
        overrides += 1;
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
      attemptedPatrolCommands.push(JSON.parse(payload.slice(payload.indexOf('[')))[0]);
    }));
    const loadedController = page.waitForResponse(response => new URL(response.url()).pathname === '/clientNightShift.js' && response.ok());
    await page.goto(`${fixture.url}/?client=${mode}`);
    await loadedController;
    if (enabled) await page.clock.runFor(100);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    const flag = await page.evaluate(async () => (await import('/clientParlorPatrolFlag.js')).PARLOR_PATROL_ENABLED);
    assert.equal(flag,enabled);
    assert.equal(overrides, enabled ? 1 : 0);
    return { ctx,page };
  }

  async function clickAtCenter(page,locator) {
    await expect(locator).toBeVisible();
    const bounds = await locator.boundingBox();
    assert.ok(bounds && bounds.x>=0 && bounds.y>=0 && bounds.x+bounds.width<=width && bounds.y+bounds.height<=height);
    await page.mouse.click(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
  }

  async function snapshot(page) {
    return page.evaluate(async () => {
      const { nightShiftState } = await import('/clientNightShift.js');
      const { nightRun, nightShiftTargetTimers } = await import('/clientNightShiftState.js');
      const el = document.querySelector('#night-shift');
      const r = el.getBoundingClientRect();
      const text = sel => document.querySelector(sel)?.textContent;
      return { bounds:[r.x,r.y,r.width,r.height], active:nightShiftState.active,
        wave:nightShiftState.wave,hearts:nightShiftState.hearts,score:nightShiftState.score,misses:nightShiftState.misses,
        countdown:text('#home-local-time'),status:text('#night-status'),banner:text('#night-wave-banner'),focus:document.activeElement?.id,
        paused:document.body.classList.contains('night-shift-paused'),seq:nightShiftState.targetSeq,
        pendingTargets:nightShiftTargetTimers.size, pendingSpawns:nightRun.nightShiftSpawnTimers.length,
        targets:[...el.querySelectorAll('.night-target')].map(node => {
          const box=node.getBoundingClientRect();
          return { id:node.dataset.targetId,kind:node.dataset.kind,direction:node.dataset.direction,label:node.getAttribute('aria-label'),
            width:box.width,height:box.height,x:box.x,y:box.y };
        }),
      };
    });
  }

  async function capture(page,label) {
    if (!output) return;
    await page.bringToFront();
    await page.mouse.move(0,0);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('#night-shift img')].map(img => img.decode()));
    });
    const semantic = await snapshot(page);
    const bytes = await page.screenshot({ animations:'disabled',caret:'hide' });
    const file = `${directory}/${label}.png`;
    await writeFile(resolve(output,file),bytes);
    captures.push({ label, fixtureOnly:true, viewport:`${width}x${height}`,width,height,file,semantic,sha256:createHash('sha256').update(bytes).digest('hex') });
  }

  const hidden = (page,value) => page.evaluate(value => {
    Object.defineProperty(document,'hidden',{ configurable:true,value });
    document.dispatchEvent(new Event('visibilitychange'));
  },value);

  try {
    const shipped = await open(false);
    phase = 'shipped desktop loads the implementation but hides the unbound feature';
    await expect(shipped.page.locator('#home-night-shift-start')).toBeHidden();
    await expect(shipped.page.locator('#home-patrol-score')).toBeHidden();
    await expect(shipped.page.locator('#night-shift')).toBeHidden();
    await shipped.page.locator('#home-main').focus();
    await shipped.page.keyboard.press('Shift+p');
    await expect(shipped.page.locator('#night-shift')).toBeHidden();
    await expect(shipped.page.locator('body')).not.toHaveClass(/night-shift-open/);
    assert.equal((await snapshot(shipped.page)).active,false);
    await shipped.ctx.close();

    phase = 'disposable visual override opens the actual guest button and first sprite';
    const { page } = await open(true);
    const hint = page.locator('#home-night-shift-start');
    const stage = page.locator('#night-shift');
    const exit = page.locator('#night-exit');
    const hearts = page.locator('#night-hearts');
    const score = page.locator('#home-patrol-score');
    const status = page.locator('#night-status');
    const targets = stage.locator('.night-target');
    await expect(hint).toBeVisible();
    await clickAtCenter(page,hint);
    await page.clock.runFor(10);
    await expect(stage).toBeVisible();
    await expect(stage).toHaveAttribute('aria-hidden','false');
    await expect(exit).toBeFocused();
    await expect(page.locator('#night-wave')).toHaveText('01');
    await expect(hearts).toHaveAttribute('aria-label','3 hearts remaining');
    await expect(score).toHaveText('000');
    const first = stage.locator('[data-target-id="1"]');
    await expect(first).toHaveAttribute('aria-label','Tag Night Shift helicopter, wave 1');
    await expect(first).toHaveCSS('pointer-events','auto');
    await expect(first).toHaveCSS('animation-name','none');
    await expect(first.locator('img')).toHaveAttribute('src','/assets/parlor-patrol/helicopter-left-16-frames.svg');
    await capture(page,'fixture-wave-one-target');

    phase = 'actual pointer action scores once and updates the guest best';
    await clickAtCenter(page,first);
    await expect(score).toHaveText('125');
    await expect(hearts).toHaveAttribute('aria-label','3 hearts remaining');
    await expect(targets).toHaveCount(0);
    await expect(status).toContainText('TAGGED +125');
    assert.equal(await page.evaluate(() => localStorage.getItem('poorup.night-shift.best.v1')),'125');
    await capture(page,'fixture-score-after-pointer-tag');

    phase = 'simulated background visibility freezes the real in-flight target and spawn queue';
    await page.clock.runFor(3_000);
    const second = stage.locator('[data-target-id="2"]');
    await expect(second).toBeVisible();
    const running = await snapshot(page);
    assert.equal(running.pendingTargets,1);
    assert.equal(running.seq,2);
    await hidden(page,true);
    await expect(page.locator('body')).toHaveClass(/night-shift-paused/);
    await page.clock.runFor(8_000);
    const parked = await snapshot(page);
    assert.equal(parked.active,true);
    assert.equal(parked.hearts,3);
    assert.equal(parked.score,125);
    assert.equal(parked.seq,running.seq);
    assert.equal(parked.pendingSpawns,running.pendingSpawns);
    assert.deepEqual(parked.targets,running.targets);
    await hidden(page,false);
    await expect(page.locator('body')).not.toHaveClass(/night-shift-paused/);
    await expect(status).toContainText('NIGHT SHIFT RESUMED');
    assert.equal((await snapshot(page)).countdown,running.countdown);

    phase = 'active timer resolves a miss and expires the run normally';
    await page.clock.runFor(7_450);
    await expect(hearts).toHaveAttribute('aria-label','2 hearts remaining');
    await expect(hearts.locator('.is-empty')).toHaveCount(1);
    await expect(status).toContainText('HELICOPTER ESCAPED · 2 HEARTS LEFT');
    assert.equal((await snapshot(page)).misses,1);
    await capture(page,'fixture-first-heart-lost');
    await page.clock.runFor(6_000);
    await expect(stage).toBeVisible();
    await expect(hearts).toHaveAttribute('aria-label','0 hearts remaining');
    await expect(status).toContainText('SHIFT LOST · NO HEARTS LEFT · FINAL 0125');
    await expect(stage.locator('#night-wave-banner')).toHaveText('SHIFT LOST');
    const lost = await snapshot(page);
    assert.equal(lost.active,false);
    assert.equal(lost.misses,3);
    assert.equal(lost.pendingTargets,0);
    assert.equal(lost.pendingSpawns,0);
    assert.equal(lost.score,125);
    await capture(page,'fixture-end-of-shift-result');

    phase = 'return to Home after result and reopen/exit using real keyboard routes';
    await page.clock.runFor(2_700);
    await expect(stage).toBeHidden();
    await expect(hint).toBeVisible();
    await expect(page.locator('body')).not.toHaveClass(/night-shift-open|night-shift-paused/);
    await page.locator('#home-main').focus();
    await page.keyboard.press('Shift+p');
    await page.clock.runFor(10);
    await expect(stage).toBeVisible();
    await expect(exit).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(stage).toBeHidden();
    await expect(hint).toBeVisible();
    await clickAtCenter(page,hint);
    await page.clock.runFor(10);
    await clickAtCenter(page,exit);
    await expect(stage).toBeHidden();
    assert.equal(await page.evaluate(() => localStorage.getItem('poorup.night-shift.best.v1')),'125');
    assert.deepEqual(attemptedPatrolCommands,[]);
    assert.deepEqual(errors,[]);

    return { captures, proof:{ defaultOff:true, loopbackBrowserFlagOnly:true, guestScore:125, best:125, simulatedVisibilityFrozen:true,
      pausedForMs:8_000, hearts:[3,2,0], misses:3, automaticExit:true, keyboardExit:true, buttonExit:true, serverPatrolCommands:attemptedPatrolCommands } };
  } catch (error) {
    console.error(width,mode,revision,phase,'patrol commands:',attemptedPatrolCommands,'page errors:',errors);
    throw error;
  } finally {
    await Promise.all(contexts.map(ctx => ctx.close()));
    await fixture.close();
  }
}

// The native reduced-motion setting also reaches CSS inside external SVG
// images. The context-only setting doesn't reach their independent frames.
const browser = await chromium.launch({ executablePath:process.env.POORUP_QA_BROWSER || undefined, headless:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--force-prefers-reduced-motion'] });
try {
  for (const width of widths) {
    const runs = [];
    for (const mode of modes) {
      const after = await run(browser,{ revision:'after',width,mode });
      const before = baseline ? await run(browser,{ checkout:baseline,revision:'before',width,mode }) : null;
      const variants = [];
      if (before) {
        assert.deepEqual(after.proof,before.proof);
        assert.equal(after.captures.length,before.captures.length);
        for (const [i,a] of after.captures.entries()) {
          const b = before.captures[i];
          assert.equal(a.label,b.label);
          assert.deepEqual(a.semantic,b.semantic);
          if (a.sha256 !== b.sha256) variants.push(a.label);
        }
      }
      runs.push({ width,mode,before,after,variants });
      console.log(width,mode,'default off and enabled guest fixture passed;',after.captures.length,'pairs; PNG differences:',variants.join(',') || 'none');
    }
    if (output) await writeFile(resolve(output,`patrol-fixture-${width}.json`),JSON.stringify(runs,null,2)+'\n');
  }
} finally { await browser.close(); }
