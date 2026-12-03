#!/usr/bin/env node
// Native desktop media on the actual loopback app. No mocked play(), fake
// audio, test-only controls, storage injection, or production endpoints.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 20_000 });
const baseline = process.env.POORUP_SOUNDTRACK_BASELINE;
const output = process.env.POORUP_SOUNDTRACK_EVIDENCE;
const widths = process.env.POORUP_SOUNDTRACK_WIDTH ? [Number(process.env.POORUP_SOUNDTRACK_WIDTH)] : [1920, 2560];
const modes = (process.env.POORUP_SOUNDTRACK_MODES || 'react,legacy').split(',');
assert(widths.every(width => width === 1920 || width === 2560));
assert(modes.every(mode => ['react', 'legacy'].includes(mode)));

const paths = {
  original: '/assets/audio/pondering-the-cosmos.mp3',
  spring: '/assets/audio/themes/spring/hot-springs-town.mp3',
  cider: '/assets/audio/themes/spring/apple-cider.ogg',
};

const mediaSnapshot = page => page.evaluate(() => {
  const snapshot = window.__poorupThemeMusicController.snapshot();
  return {
    track: snapshot.currentTrackId, selected: snapshot.selectedTrackId, theme: snapshot.theme,
    mode: snapshot.mode, status: snapshot.status, loop: snapshot.loop, playing: snapshot.playing, volume: snapshot.volume,
    audios: [...document.querySelectorAll('audio[data-music-audio]')].map(audio => ({
      src: audio.currentSrc ? new URL(audio.currentSrc).pathname : '',
      paused: audio.paused, ready: audio.readyState, progressed: audio.currentTime > 0.1,
      playableDuration: Number.isFinite(audio.duration) && audio.duration > 0,
      volume: audio.volume, preload: audio.preload, error: audio.error?.code ?? null, loop: audio.loop,
    })),
  };
});

async function playing(page, { track, src, mode }) {
  await expect.poll(async () => {
    const s = await mediaSnapshot(page);
    const active = s.audios.filter(audio => !audio.paused);
    return {
      track: s.track, status: s.status, mode: s.mode, playing: s.playing, active: active.length,
      progressed: active[0]?.progressed, duration: active[0]?.playableDuration, src: active[0]?.src,
      mediaVolume: active[0]?.volume, loop: active[0]?.loop, error: active[0]?.error,
      silentOutgoing: s.audios.filter(audio => audio.paused).every(audio => audio.volume === 0),
    };
  }).toEqual({ track, status: 'playing', mode, playing: true, active: 1, progressed: true, duration: true,
    src, mediaVolume: 0.16, loop: true, error: null, silentOutgoing: true });
}

async function paused(page) {
  await expect.poll(async () => {
    const s = await mediaSnapshot(page);
    return { status: s.status, playing: s.playing, paused: s.audios.filter(audio => audio.paused).length };
  }).toEqual({ status: 'paused', playing: false, paused: 2 });
}

async function run(browser, { checkout, revision, width, mode }) {
  const height = width === 1920 ? 1080 : 1440;
  const server = await serverFixture({ checkout });
  const errors = [];
  const requests = [];
  const decoded = new Set();
  const snapshots = [];
  let phase = 'entry';
  const contexts = [];
  const directory = `${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output, directory), { recursive: true });

  async function seat(renderer) {
    const context = await browser.newContext({
      viewport: { width, height }, locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'UTC', serviceWorkers: 'block',
    });
    contexts.push(context);
    await context.route('**/*', route => new URL(route.request().url()).origin === server.url ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on('pageerror', err => errors.push(err.message));
    if (contexts.length === 1) {
      page.on('request', request => {
        const path = new URL(request.url()).pathname;
        if (path.startsWith('/assets/audio/')) requests.push(path);
      });
      page.on('response', response => {
        const path = new URL(response.url()).pathname;
        if (path.startsWith('/assets/audio/') && [200, 206].includes(response.status()) &&
            response.headers()['content-type']?.startsWith('audio/')) decoded.add(path);
      });
    }
    await page.goto(server.url + '/?client=' + renderer);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await expect(page.locator('#music-toggle-btn')).toBeVisible();
    return page;
  }

  async function capture(page, label, selector) {
    if (!output) return;
    const target = page.locator(selector);
    await expect(target).toBeVisible();
    // Fresh Playwright scrolling gives both revisions the same appearance section.
    await target.scrollIntoViewIfNeeded();
    await page.mouse.move(0,0);
    const semantic = await target.evaluate(async el => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const r = el.getBoundingClientRect();
      return { bounds: [r.x, r.y, r.width, r.height], text: el.innerText, aria: el.getAttribute('aria-pressed'),
        bodyTheme: document.body.dataset.themeId };
    });
    const data = await page.screenshot({ animations: 'disabled', caret: 'hide' });
    const file = `${directory}/${label}.png`;
    await writeFile(resolve(output, file), data);
    snapshots.push({ width, height, mode, label, semantic, file, sha256: createHash('sha256').update(data).digest('hex') });
  }

  async function preferences(page) {
    await page.locator('#home-profile-tab').click();
    await page.locator('#profile-tab-account').click();
    await expect(page.locator('#theme-music-panel')).toBeVisible();
  }

  try {
    const host = await seat(mode);
    const themePanel = host.locator('#theme-music-panel');
    const toggle = host.locator('#music-toggle-btn');
    const tableToggle = host.locator('#game-music-toggle-btn');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(toggle.locator('img')).toHaveAttribute('src', '/assets/music-off.svg');
    await expect(host.locator('[data-music-runtime]')).toBeHidden();
    const idle = await mediaSnapshot(host);
    assert.equal(idle.playing, false);
    assert.equal(idle.audios.length, 2);
    assert.ok(idle.audios.every(audio => audio.paused && audio.preload === 'none'));
    assert.deepEqual(requests, [], 'music-off boot does not fetch soundtrack assets');

    phase = 'play the real local MP3, then keep playing across a world change';
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(toggle.locator('img')).toHaveAttribute('src', '/assets/music-on.svg');
    await playing(host, { track: 'pondering-the-cosmos', src: paths.original, mode: 'AUTO THEME' });
    await expect(host.locator('#music-status')).toHaveText('playing');

    await preferences(host);
    await host.locator('[data-theme-choice="original"]').press('ArrowRight');
    await expect(host.locator('[data-theme-choice="spring"]')).toBeFocused();
    await expect(host.locator('body')).toHaveAttribute('data-theme-id', 'spring');
    await expect(themePanel.locator('[data-music-mode]')).toHaveText('AUTO THEME');
    await expect(themePanel.locator('[data-theme-track-id="hot-springs-town"] input')).toBeChecked();
    await playing(host, { track: 'hot-springs-town', src: paths.spring, mode: 'AUTO THEME' });
    await capture(host, 'theme-default-soundtrack', '#theme-music-panel');

    phase = 'choose and play the real Ogg alternate';
    const cider = themePanel.locator('[data-theme-track-id="apple-cider"]');
    await cider.click();
    await expect(cider.locator('input')).toBeChecked();
    await expect(themePanel.locator('[data-music-mode]')).toHaveText('CUSTOM');
    await playing(host, { track: 'apple-cider', src: paths.cider, mode: 'CUSTOM' });
    await capture(host, 'theme-alternate-soundtrack', '#theme-music-panel');

    phase = 'start a real private board as host, with music independent across seats';
    await host.locator('#profile-back-btn').click();
    await host.locator('#home-alias').fill('ALEX');
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis=private]').click();
    await host.locator('#room-create-code').fill('MUS001');
    await expect(host.locator('#room-create-code-status')).toHaveText('READY');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();

    const guest = await seat(mode === 'react' ? 'legacy' : 'react');
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill('MUS001');
    await guest.locator('#join-nickname').fill('MORGAN');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('MORGAN');
    await host.locator('#lobby-start-btn').click();
    await expect(host.locator('#roll-btn')).toContainText(/roll dice/i);
    await expect(tableToggle).toHaveAttribute('aria-pressed', 'true');
    await expect(tableToggle.locator('img')).toHaveAttribute('src', '/assets/music-on.svg');
    await expect(guest.locator('#game-music-toggle-btn')).toHaveAttribute('aria-pressed', 'false');
    assert.ok((await mediaSnapshot(guest)).audios.every(audio => audio.paused));
    await playing(host, { track: 'apple-cider', src: paths.cider, mode: 'CUSTOM' });
    await capture(host, 'live-table-music-on', '#game-music-toggle-btn');

    phase = 'turn off the real media from the live table and reload the saved choice';
    await tableToggle.press('Enter');
    await expect(tableToggle).toHaveAttribute('aria-pressed', 'false');
    await expect(tableToggle.locator('img')).toHaveAttribute('src', '/assets/music-off.svg');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await paused(host);
    await expect(host.locator('#music-status')).toHaveText('paused');
    await capture(host, 'live-table-music-off', '#game-music-toggle-btn');
    const saved = await host.evaluate(() => ({
      on: localStorage.getItem('poorup.music.enabled.v1'),
      theme: localStorage.getItem('poorup.theme.id.v2'),
      selection: JSON.parse(localStorage.getItem('poorup.music.preferences')).selections.spring,
    }));
    assert.deepEqual(saved, { on: '0', theme: 'spring', selection: 'apple-cider' });
    // Fresh tab in the host context brings back saved local choices, not a
    // restored room seat or synthetic browser state.
    const reloaded = await contexts[0].newPage();
    reloaded.on('pageerror', err => errors.push(err.message));
    await reloaded.goto(server.url + '/?client=' + mode);
    await expect(reloaded.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect(reloaded.locator('#music-toggle-btn')).toHaveAttribute('aria-pressed', 'false');
    await expect(reloaded.locator('body')).toHaveAttribute('data-theme-id', 'spring');
    await preferences(reloaded);
    await expect(reloaded.locator('[data-theme-track-id="apple-cider"] input')).toBeChecked();
    const restored = await mediaSnapshot(reloaded);
    assert.equal(restored.track, 'apple-cider');
    assert.equal(restored.playing, false);
    assert.ok(restored.audios.every(audio => audio.paused));

    assert.deepEqual([...decoded].sort(), Object.values(paths).sort());
    assert.deepEqual(errors, [], 'no app errors during soundtrack interactions');
    return { behavior: { decoded: [...decoded].sort(), saved, currentAfterReload: restored.track, silentAfterReload: true }, snapshots };
  } catch (error) {
    console.error(width, mode, revision, phase, 'media responses', [...decoded], 'page errors', errors);
    throw error;
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await server.close();
  }
}

const browser = await chromium.launch({
  executablePath: process.env.POORUP_QA_BROWSER || undefined, headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'],
});
try {
  for (const width of widths) {
    const verification = [];
    for (const mode of modes) {
      const after = await run(browser, { revision: 'after', width, mode });
      const before = baseline ? await run(browser, { checkout: baseline, revision: 'before', width, mode }) : null;
      const variants = [];
      if (before) {
        assert.deepEqual(before.behavior, after.behavior);
        assert.equal(before.snapshots.length, after.snapshots.length);
        for (const [i, image] of after.snapshots.entries()) {
          const prior = before.snapshots[i];
          assert.equal(image.label, prior.label);
          assert.deepEqual(image.semantic, prior.semantic);
          if (image.sha256 !== prior.sha256) variants.push(image.label);
        }
      }
      verification.push({ width, mode, before, after, variants });
      console.log(width, mode, 'live soundtrack workflow passed;', after.snapshots.length, 'before/after states, PNG differences:', variants.join(',') || 'none');
    }
    if (output) await writeFile(resolve(output, 'soundtrack-' + width + '.json'), JSON.stringify(verification, null, 2) + '\n');
  }
} finally {
  await browser.close();
}
