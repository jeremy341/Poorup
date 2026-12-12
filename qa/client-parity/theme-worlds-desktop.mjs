#!/usr/bin/env node
// Compare native desktop worlds through the same ordinary Profile controls,
// local preferences, and two-seat game entry used by players.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const baseline = process.env.POORUP_THEME_BASELINE;
const output = process.env.POORUP_THEME_EVIDENCE;
const widths = process.env.POORUP_THEME_WIDTH ? [Number(process.env.POORUP_THEME_WIDTH)] : [1920,2560];
const modes = (process.env.POORUP_THEME_MODES || 'react,legacy').split(',');
const themes = ['original','spring','summer','autumn','winter','light'];
const musicToken = ['#071314','#0b2a2d','#183333','#252f2d','#102936','#dcece8'];
const storageKey = 'poorup.theme.id.v2';
const frozenClock = new Date('2026-12-03T03:12:34Z');
assert(widths.every(width => width === 1920 || width === 2560));
assert(modes.every(mode => ['react','legacy'].includes(mode)));

async function run(browser, { checkout, revision, width, mode }) {
  const height = width === 1920 ? 1080 : 1440;
  const fixture = await serverFixture({ checkout, neutralMarket: true, dice: [2,3] });
  const contexts = [];
  const errors = [];
  const actions = [];
  const captures = [];
  const snapshots = {};
  const directory = `${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output, directory), { recursive: true });
  let phase = 'entry';

  async function context() {
    const ctx = await browser.newContext({ viewport: { width, height }, locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'UTC', serviceWorkers: 'block' });
    contexts.push(ctx);
    await ctx.route('**/*', route => new URL(route.request().url()).origin === fixture.url ? route.continue() : route.abort());
    return ctx;
  }

  async function openGuest(ctx, renderer, tag) {
    const page = await ctx.newPage();
    // Freeze the displayed clock only. The real app's requests, transitions and timers still run.
    await page.clock.setFixedTime(frozenClock);
    page.on('pageerror', err => errors.push({ tag, message: err.message }));
    page.on('websocket', ws => ws.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string' || !/^42\d*\["(?:roll-dice|start-game|update-theme|set-theme|theme-changed)"/.test(payload)) return;
      actions.push({ tag, event: JSON.parse(payload.slice(payload.indexOf('[')))[0] });
    }));
    await page.goto(`${fixture.url}/?client=${renderer}`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    return page;
  }

  const body = page => page.locator('body');
  const world = (page, surface) => page.locator(`#theme-${surface}-world`);
  const radio = (page, id) => page.locator(`[data-theme-choice="${id}"]`);
  async function preferences(page) {
    await page.locator('#home-profile-tab').click();
    await page.locator('#profile-tab-account').click();
    await expect(page.locator('#theme-choice-grid')).toBeVisible();
  }
  async function choose(page, id) {
    await page.locator(`[data-theme-choice-label="${id}"]`).click();
    await expect(radio(page,id)).toBeChecked();
    await expect(radio(page,id)).toHaveAttribute('tabindex','0');
    await expect(body(page)).toHaveAttribute('data-theme-id', id);
  }
  async function checkWorld(page, id, surface) {
    const container = world(page,surface);
    await expect(container).toHaveAttribute('data-theme-id',id);
    await expect(container.locator('.theme-scene')).toHaveAttribute('src',`/assets/themes/${id}/scene.svg`);
    assert.equal(await container.locator('.theme-scene').evaluate(async img => { await img.decode(); return img.naturalWidth > 0; }), true);
  }
  async function capture(page, label, selector) {
    if (!output) return;
    await page.bringToFront();
    await page.mouse.move(0,0);
    const target = page.locator(selector);
    await expect(target).toBeVisible();
    const semantic = await target.evaluate(async el => {
      await document.fonts.ready;
      const images = [...el.querySelectorAll('img.theme-scene, img.theme-prop, .theme-choice-art img')];
      // Do not decode hidden, lazy-loaded minigame controls unrelated to the theme.
      await Promise.race([Promise.all(images.map(img => img.decode())),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Theme art did not decode')),7000))]);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const r = el.getBoundingClientRect();
      return { bounds: [r.x, r.y, r.width, r.height], text: el.innerText, theme: document.body.dataset.themeId,
        focus: document.activeElement?.getAttribute('data-theme-choice') || null };
    });
    const bytes = await page.screenshot({ animations: 'disabled', caret: 'hide' });
    const file = `${directory}/${label}.png`;
    await writeFile(resolve(output,file),bytes);
    captures.push({ label, viewport: `${width}x${height}`, width, height, file, semantic, sha256: createHash('sha256').update(bytes).digest('hex') });
  }

  try {
    const first = await context();
    const host = await openGuest(first,mode,'host');
    const peer = await openGuest(first,mode,'same-browser-tab');
    const guest = await openGuest(await context(),mode,'guest');

    phase = 'invalid local preference restores original; every local palette is present';
    await host.evaluate(key => localStorage.setItem(key,'not-a-world'),storageKey);
    await host.reload();
    await expect(body(host)).toHaveAttribute('data-theme-id','original');
    await expect(body(peer)).toHaveAttribute('data-theme-id','original');
    await expect(body(guest)).toHaveAttribute('data-theme-id','original');
    await checkWorld(host,'original','home');
    await expect(world(host,'home').locator('.theme-prop-fog')).toHaveCount(2);
    await expect(world(host,'home').locator('.theme-fog-a')).toHaveCSS('animation-name','none');
    await preferences(host);
    const radios = host.locator('[data-theme-choice]');
    assert.deepEqual(await radios.evaluateAll(list => list.map(el => el.value)), themes);
    assert.deepEqual(await radios.evaluateAll(list => list.map(el => el.tabIndex)), [0,-1,-1,-1,-1,-1]);
    await expect(radio(host,'original')).toBeChecked();
    await radio(host,'original').focus();
    await host.keyboard.press('End');
    await expect(radio(host,'light')).toBeChecked();
    await expect(radio(host,'light')).toBeFocused();
    await expect(radio(host,'light')).toHaveAttribute('aria-checked','true');
    await expect(radio(host,'original')).toHaveAttribute('tabindex','-1');
    await expect(body(peer)).toHaveAttribute('data-theme-id','light');
    await expect(body(guest)).toHaveAttribute('data-theme-id','original');
    const chooser = host.locator('#theme-choice-grid');
    await chooser.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
    await expect.poll(async () => {
      const r = await chooser.boundingBox();
      return r && r.y >= 0 && r.y + r.height <= height;
    }, { message: 'all six options and the selected keyboard focus fit on screen' }).toBe(true);
    await expect(radio(host,'light')).toBeFocused();
    await capture(host,'parlor-world-keyboard-selection','#theme-choice-grid');
    await host.keyboard.press('Home');
    await expect(radio(host,'original')).toBeChecked();
    await expect(radio(host,'original')).toBeFocused();
    await host.keyboard.press('ArrowRight');
    await expect(radio(host,'spring')).toBeFocused();
    await expect(radio(host,'spring')).toBeChecked();
    await host.keyboard.press('ArrowLeft');
    await expect(radio(host,'original')).toBeFocused();
    await expect(radio(host,'original')).toBeChecked();

    phase = 'five existing themed worlds decode and apply the exact local palettes';
    for (const [i,id] of themes.entries()) {
      await choose(host,id);
      await expect(body(peer)).toHaveAttribute('data-theme-id',id);
      await expect(body(guest)).toHaveAttribute('data-theme-id','original');
      assert.equal(await host.evaluate(key => localStorage.getItem(key),storageKey),id);
      const inline = await body(host).evaluate(el => Object.fromEntries([...el.style].sort().map(key => [key,el.style.getPropertyValue(key)])));
      assert.equal(inline['--music-surface'],musicToken[i]);
      await expect(host.locator('#theme-music-title')).toHaveText(`${id.toUpperCase()} soundtrack`);
      for (const surface of ['home','board','page']) await checkWorld(host,id,surface);
      snapshots[id] = { inline, layers: await host.locator('[data-theme-layer]').evaluateAll(list => list.map(el => [el.id,el.innerHTML])) };
      await host.locator('#profile-back-btn').click();
      await expect(host.locator('#view-home')).toBeVisible();
      if (id !== 'original') await capture(host,`home-world-${id}`,'#view-home');
      await preferences(host);
    }

    phase = 'custom soundtrack choice survives reload, without enabling music';
    await host.locator('[data-theme-track-id="urban-theme"]').click();
    await expect(host.locator('[data-theme-track-id="urban-theme"] input')).toBeChecked();
    await expect(host.locator('[data-music-mode]')).toHaveText('CUSTOM');
    assert.equal(await host.evaluate(() => JSON.parse(localStorage.getItem('poorup.music.preferences')).selections.light),'urban-theme');
    await host.reload();
    await expect(body(host)).toHaveAttribute('data-theme-id','light');
    await preferences(host);
    await expect(host.locator('[data-theme-track-id="urban-theme"] input')).toBeChecked();
    await expect(host.locator('[data-music-mode]')).toHaveText('CUSTOM');
    assert.equal(await host.locator('[data-music-audio]').evaluateAll(list => list.every(el => el.paused)),true);

    phase = 'motion preference and stock transition timing';
    await host.emulateMedia({ reducedMotion: 'no-preference' });
    await host.evaluate(() => {
      const transitions = [];
      globalThis.qaThemeTransitions = transitions;
      new MutationObserver(list => {
        for (const entry of list) transitions.push({ old:entry.oldValue, current:document.body.dataset.themeTransition || null });
      }).observe(document.body,{ attributes:true, attributeOldValue:true, attributeFilter:['data-theme-transition'] });
    });
    await choose(host,'autumn');
    await expect(world(host,'home').locator('.theme-leaves-a')).toHaveCSS('animation-name','theme-leaves-a-fall');
    await expect.poll(() => host.evaluate(() => globalThis.qaThemeTransitions.some(entry => entry.current === 'in'))).toBe(true);
    await expect(body(host)).not.toHaveAttribute('data-theme-transition','in');
    await host.emulateMedia({ reducedMotion: 'reduce' });
    const transitionCount = await host.evaluate(() => globalThis.qaThemeTransitions.length);
    await choose(host,'original');
    await expect(world(host,'home').locator('.theme-fog-a')).toHaveCSS('animation-name','none');
    assert.equal(await host.evaluate(() => globalThis.qaThemeTransitions.length),transitionCount);
    // The old baseline clears the main palette and scenery, but retains some
    // inline CTA tokens from the chosen world. Record that existing behavior
    // for comparison rather than silently changing the visual contract.
    const restoredOriginal = await body(host).evaluate(el => ({ canvas: el.style.getPropertyValue('--bg-canvas'),
      music: el.style.getPropertyValue('--music-surface'), cta: el.style.getPropertyValue('--cta-label'),
      darkButton: el.style.getPropertyValue('--button-dark-label') }));
    assert.equal(restoredOriginal.canvas,'');
    assert.equal(restoredOriginal.music,musicToken[0]);
    await checkWorld(host,'original','home');
    await choose(host,'summer');
    await expect(body(peer)).toHaveAttribute('data-theme-id','summer');
    await peer.close();
    await host.locator('#profile-back-btn').click();
    await preferences(guest);
    await choose(guest,'light');
    await guest.locator('#profile-back-btn').click();
    await expect(body(host)).toHaveAttribute('data-theme-id','summer');

    phase = 'two real seats can use different themes in the same round';
    await host.locator('#home-alias').fill('ALEX');
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis=private]').click();
    await host.locator('#room-create-code').fill('WORLD1');
    await expect(host.locator('#room-create-code-status')).toHaveText('READY');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill('WORLD1');
    await guest.locator('#join-nickname').fill('MORGAN');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('MORGAN');
    await host.locator('#lobby-start-btn').click();
    await expect(host.locator('#roll-btn')).toBeEnabled();
    await expect(guest.locator('#roll-btn')).toBeDisabled();
    await checkWorld(host,'summer','board');
    await checkWorld(guest,'light','board');
    await expect(world(host,'board').locator('.theme-prop-weather-water')).toHaveCount(1);
    await expect(world(guest,'board').locator('.theme-pedestrian-band')).toHaveCount(0);
    await expect(world(guest,'home').locator('.theme-pedestrian-band')).toHaveCount(2);
    await capture(host,'live-table-world-summer','#center-field');
    await capture(guest,'live-table-world-light','#center-field');
    await host.locator('#roll-btn').click();
    await expect(host.locator('#choice-buy:visible,#hud-choice-buy:visible').first()).toBeVisible();
    assert.deepEqual(actions, [{ tag:'host', event:'start-game' }, { tag:'host', event:'roll-dice' }]);
    await expect(body(host)).toHaveAttribute('data-theme-id','summer');
    await expect(body(guest)).toHaveAttribute('data-theme-id','light');
    assert.deepEqual(errors,[]);

    return { captures, proof: { snapshots, storageEvent:true, keyboard:true, persistedTheme:true, customAudioRestored:true,
      motionAndReducedMotion:true, restoredOriginal, differentThemesSameRound:true, actions } };
  } catch (error) {
    console.error(width,mode,revision,phase,'actions:',actions,'page errors:',errors);
    throw error;
  } finally {
    await Promise.all(contexts.map(ctx => ctx.close()));
    await fixture.close();
  }
}

const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined, headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage'] });
try {
  for (const width of widths) {
    const rows = [];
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
      rows.push({ width,mode,before,after,variants });
      console.log(width,mode,'live themed round and preferences passed;',after.captures.length,'pairs; PNG differences:',variants.join(',') || 'none');
    }
    if (output) await writeFile(resolve(output,`themes-${width}.json`),JSON.stringify(rows,null,2)+'\n');
  }
} finally { await browser.close(); }
