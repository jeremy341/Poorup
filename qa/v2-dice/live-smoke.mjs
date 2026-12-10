// Isolated real game smoke, not an injected state. Starts a fresh test server, uses the
// normal Poorup URL and its actual socket, and drives the same guest UI a player uses.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';
import { expect } from '@playwright/test';
import { serverFixture } from '../client-parity/fixture.mjs';
import { beginScreencast } from './screencast.mjs';

const screenshots = path.resolve(process.env.POORUP_DICE_ARTIFACTS || 'qa-artifacts/v2-dice');
const records = [];
const casts = [];
const captureVideo = process.env.POORUP_DICE_VIDEO === '1';
const parlor = process.env.POORUP_DICE_PARLOR === '1';
const useBuiltPreview = process.env.POORUP_DICE_MANUAL_LEGACY !== '1';
const twoSeats = process.env.POORUP_DICE_TWO_SEATS === '1';
const width = Number(process.env.POORUP_DICE_DESKTOP_WIDTH || 1920);
assert.ok([1920,2560].includes(width), 'Use a supported desktop width.');
const viewport = { width, height: width === 1920 ? 1080 : 1440 };
const fixture = await serverFixture({ dice: [5, 3, 4, 2, 1, 5, 2, 4] });
const origin = fixture.url;
const previewURL = origin + '/' + (parlor ? '?design=parlor' : '');
const checkpoint = text => console.log(`Dice smoke · ${text}`);
let browser;
async function openSeat(label, { reduce = false, noWebGL = false } = {}) {
  const context = await browser.newContext({
    viewport, deviceScaleFactor: 1, colorScheme: 'dark',
    reducedMotion: reduce ? 'reduce' : 'no-preference',
  });
  if (label === 'Alex' || noWebGL) await context.addInitScript(() => {
    const audio = window.AudioContext || window.webkitAudioContext;
    const createOscillator = audio.prototype.createOscillator;
    window.__diceTones = [];
    audio.prototype.createOscillator = function(...args) {
      const oscillator = createOscillator.apply(this, args);
      const start = oscillator.start.bind(oscillator);
      oscillator.start = (...timing) => { window.__diceTones.push(oscillator.frequency.value); return start(...timing); };
      return oscillator;
    };
  });
  if (noWebGL) await context.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(name, ...options) {
      return name === 'webgl2' ? null : original.call(this, name, ...options);
    };
  });
  const probe = await context.newPage();
  const defaultRequests = [];
  probe.on('request', request => defaultRequests.push(new URL(request.url()).pathname));
  await probe.goto(`${origin}/?client=legacy`, { waitUntil: 'commit', timeout: 60000 });
  await expect(probe.locator('html')).toHaveAttribute('data-poorup-client', 'legacy', { timeout: 25000 });
  await expect(probe.locator('#home-alias')).toBeVisible();
  assert.ok(!defaultRequests.some(url => url.startsWith('/dice/') || url.includes('three-dice')), 'The legacy override downloads no dice overlay or Three.js.');
  // Use a fresh page after the plain-parity asset/request check.
  if (useBuiltPreview) {
    await probe.evaluate(() => sessionStorage.removeItem('poorup.client.preview'));
    await probe.close();
  }
  const page = useBuiltPreview ? await context.newPage() : probe;
  const errors = [], warnings = [], requests = [], failed = [];
  page.on('pageerror', error => errors.push({ url: page.url(), message: error.message, stack: error.stack }));
  page.on('console', message => { if (message.type() === 'error') warnings.push(message.text()); });
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  page.on('requestfailed', request => failed.push([request.url(), request.failure()?.errorText]));
  page.setDefaultTimeout(25000);
  if (useBuiltPreview) {
    await page.goto(previewURL, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', 'react');
    if (parlor) await expect(page.locator('html')).toHaveAttribute('data-poorup-preview', 'parlor');
    await expect(page.locator('.poorup-dice-stage')).toHaveCount(1);
    await page.waitForFunction(() => !document.body.inert, null, { polling: 45 });
    assert.ok(!requests.some(url => url.includes('three-dice') || url.endsWith('/renderer.js')), 'The home screen still does not load Three.js.');
  }
  await page.evaluate(async (react) => {
    const [{ mountLocalDicePreview }, { socket }, { state }, { roomIngress }] = await Promise.all([
      import('/dice/legacy-preview.js'), import('/clientSocketAdapter.js'), import('/clientState.js'),
      import('/clientRoomProjection.js'),
    ]);
    const preview = mountLocalDicePreview();
    if (react && socket.listeners('update-state').length !== 1) {
      throw new Error('Dice preview must share the single React room receiver');
    }
    const overlay = document.querySelector('.poorup-dice-stage');
    let snapshot = null, emissions = 0;
    const events = [];
    const elapsed = () => Date.now() + (state.serverTimeOffset || 0) - (snapshot?.game?.presentation?.startedAt || 0);
    const flags = new Set();
    const sample = (name, value) => {
      const id = snapshot?.game?.presentation?.id;
      if (!id) return;
      const key = `${id}:${name}:${value ?? ''}`;
      if (flags.has(key)) return;
      flags.add(key);
      events.push({ id, name, value, elapsed: elapsed(), locked: state.presentationBusy });
    };
    roomIngress.observeApplied(next => {
      if (next.room.roomCode !== state.roomCode || state.suppressRoomUpdates) return;
      snapshot = next;
      emissions++;
    });
    new MutationObserver(() => {
      const phase = overlay.getAttribute('data-phase') || 'hidden';
      sample('overlay', phase);
    }).observe(overlay, { attributes: true, attributeFilter: ['data-phase', 'hidden'] });
    new MutationObserver(mutations => {
      if (mutations.some(({ target }) => target.classList?.contains('piece') && target.classList.contains('is-moving')))
        sample('walk', 'start');
      const total = document.querySelector('.dice-roll-total.is-visible');
      if (total) sample('existing-total', total.textContent);
    }).observe(document.querySelector('.board-area'), { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
    window.__diceQA = {
      preview, events, socket, state,
      snapshot: () => snapshot,
      emissions: () => emissions,
      summary: () => ({ roomCode: snapshot?.room?.roomCode, started: snapshot?.game?.started,
        pair: snapshot?.game?.presentation?.dice, id: snapshot?.game?.presentation?.id,
        lead: snapshot?.game?.presentation?.segments?.[0]?.offsetMs, turn: snapshot?.game?.currentPlayerId,
        groups: snapshot?.game?.players?.map(p => [p.id, p.nickname, p.position]), locked: state.presentationBusy }),
    };
  }, useBuiltPreview);
  await page.locator('#home-alias').fill(label);
  checkpoint(`${label} ready (${requests.length} requests)`);
  return { page, context, requests, errors, warnings, failed, label };
}
async function join(seat, room, appearance) {
  await seat.page.locator('#play-now-btn').click();
  await seat.page.locator('#room-join').fill(room);
  await seat.page.locator('#join-nickname').fill(seat.label);
  await seat.page.locator('#join-room-submit').click();
  await seat.page.waitForFunction(() => [...document.querySelectorAll('#setup-wrap, #lobby-start-btn')].some(element => element.getClientRects().length > 0));
  if (await seat.page.locator('#setup-start-btn').isVisible()) {
    await seat.page.locator(`#setup-grid [data-app="${appearance}"]`).click();
    await seat.page.locator('#setup-start-btn').click();
  }
  await seat.page.locator('#lobby-ready-btn').click();
  await expect(seat.page.locator('#lobby-ready-btn')).toHaveAttribute('aria-pressed', 'true');
  checkpoint(`${seat.label} joined the private table`);
}
async function inspect(seat) { return seat.page.evaluate(() => window.__diceQA.preview.inspect()); }
async function waitForRoll(seat, id, type, faces) {
  await seat.page.waitForFunction(({ id, type }) => {
    const status = window.__diceQA.preview.inspect();
    return status.last?.id === id && status.last?.phase === type;
  }, { id, type }, { polling: 30 });
  const result = await inspect(seat);
  const snapshot = await seat.page.evaluate(() => window.__diceQA.summary());
  assert.deepEqual(snapshot.pair, faces);
  assert.deepEqual(result.last.faces, faces);
  assert.deepEqual(result.last.top, faces);
  assert.equal(result.last.total, faces[0] + faces[1]);
  assert.equal(result.presentations, id);
  assert.equal(snapshot.lead, 1240);
  if (type === 'settled') assert.ok(result.last.frames > 3, `${seat.label}: there must be actual moving WebGL frames`);
  else assert.equal(result.last.frames, 0);
  records.push([seat.label, id, type, result.last.frames, result.last.edge, result.canvas]);
  return result;
}
async function screenshot(seat, label) {
  // Chromium cannot reliably service Page.captureScreenshot on the same doc while
  // the CDP screencast demands compositor frames; extract optional stills from the MP4.
  if (captureVideo || process.env.POORUP_DICE_SCREENSHOTS === '0') return;
  await seat.page.screenshot({ path: path.join(screenshots, `${label}.png`) });
}
async function waitForUnlock(seat) {
  await seat.page.waitForFunction(() => !window.__diceQA.state.presentationBusy);
  const total = seat.page.locator('.dice-roll-total[role=status][aria-live=polite]');
  await expect(total).toHaveAttribute('aria-label', /Dice total: \d/);
}

try {
  checkpoint('isolated loopback server online');
  await mkdir(screenshots, { recursive: true });
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined,
    args: ['--no-proxy-server', '--renderer-process-limit=4', '--num-raster-threads=2', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
  const host = await openSeat('Alex');
  const guest = await openSeat('Morgan');
  const reduced = twoSeats ? null : await openSeat('Jo Reduced', { reduce: true });
  const noGPU = twoSeats ? null : await openSeat('Sam Static', { noWebGL: true });
  const observers = [reduced, noGPU].filter(Boolean);
  const seats = [host, guest, ...observers];
  checkpoint(`${seats.length} real client shells open; home loaded without Three.js`);
  const room = 'DICE82';
  await host.page.locator('#open-create-btn').click();
  await host.page.locator('#room-create-visibility-selector [data-vis="private"]').click();
  await host.page.locator('#room-create-code').fill(room);
  await host.page.locator('#room-create-btn').click();
  await host.page.locator('#setup-start-btn').click();
  for (const [index, seat] of seats.slice(1).entries()) await join(seat, room, index + 1);
  await expect(host.page.locator('#player-list')).toContainText(seats.at(-1).label, { ignoreCase: true });
  await host.page.locator('#lobby-start-btn').click();
  await Promise.all(seats.map(async seat => {
    await seat.page.waitForFunction(() => window.__diceQA.summary().started);
    await seat.page.evaluate(() => window.__diceQA.preview.prepare());
  }));
  checkpoint(`${seats.length} guest seats joined and Start Round accepted`);
  for (const seat of [host, guest]) assert.equal((await inspect(seat)).renderer, 'ready');
  for (const seat of observers) assert.ok(!seat.requests.some(url => url.includes('three-dice') || url.endsWith('/renderer.js')), `${seat.label} downloaded a skipped renderer`);
  if (noGPU) assert.equal((await inspect(noGPU)).renderer, 'unavailable');
  if (useBuiltPreview) for (const seat of seats) {
    await expect(seat.page.locator('#view-game')).toHaveAttribute('data-poorup-dice-hud', 'board');
    await expect(seat.page.locator('#hud-dice')).toBeHidden();
  }
  await expect(host.page.locator('#roll-btn')).toBeEnabled();
  await expect(host.page.locator('#roll-label')).toHaveText('Roll Dice');
  await screenshot(host, 'parlor-ready');
  for (const seat of [host, noGPU].filter(Boolean)) {
    const sound = seat.page.locator('#game-sound-toggle-btn');
    await sound.click();
    await expect(sound).toHaveAttribute('aria-pressed', 'true');
    await seat.page.evaluate(() => { window.__diceTones.length = 0; });
  }
  const alexCast = captureVideo ? await beginScreencast(host.page, screenshots, 'poorup-alex-real-roll') : null;
  await host.page.locator('#roll-btn').click();
  try { await host.page.waitForFunction(() => window.__diceQA.preview.inspect().last?.id === 1, null, { polling: 30 }); }
  catch (error) { console.error('First roll had no overlay result:', await inspect(host), await host.page.evaluate(() => window.__diceQA.summary())); throw error; }
  checkpoint('Alex rolled through the real board UI');
  if (useBuiltPreview) await expect(host.page.locator('#hud-dice')).toBeHidden();
  await screenshot(host, 'alex-air');
  const [a, b] = await Promise.all([
    waitForRoll(host, 1, 'settled', [5, 3]), waitForRoll(guest, 1, 'settled', [5, 3]),
    ...observers.map(seat => waitForRoll(seat, 1, 'instant', [5, 3])),
  ]);
  assert.equal(a.last.key, b.last.key);
  assert.equal(a.last.edge, 'south');
  assert.deepEqual(a.last.top, b.last.top);
  assert.ok(b.canvas[0] * b.canvas[1] <= 940000);
  await screenshot(host, 'alex-settled');
  if (alexCast) { await sleep(620); casts.push(await alexCast()); }
  await Promise.all([host, guest].map(seat => waitForUnlock(seat)));
  if (useBuiltPreview) await expect(host.page.locator('#hud-dice')).toBeHidden();
  const hostTones = await host.page.evaluate(() => [...window.__diceTones]);
  const staticTones = noGPU ? await noGPU.page.evaluate(() => [...window.__diceTones]) : null;
  // Software rendering can miss a contact deadline. Keep one legacy cue
  // in that case, never both the contact audio and the legacy thud.
  const contacts = hostTones.filter(hz => [108, 121, 157, 170, 188, 201].includes(hz));
  assert.equal(contacts.length, a.last.contactSounds, 'Only scheduled physical contacts are reported');
  assert.equal(hostTones.filter(hz => hz === 110).length, contacts.length ? 0 : 1,
    'There must be either timely contacts or one legacy landing thud, never both.');
  if (staticTones) assert.deepEqual(staticTones.filter(hz => hz === 110), [110], 'Unsupported renderer retains one legacy landing thud.');
  assert.equal(b.last.contactSounds, 0, 'Muted 3D observer runs no contact audio.');
  const hostTiming = await host.page.evaluate(() => window.__diceQA.events.filter(event => event.id === 1));
  const findEvent = (name, value) => hostTiming.find(event => event.name === name && event.value === value);
  const impact = findEvent('overlay', 'settled');
  assert.ok(impact && impact.elapsed >= 740 && impact.elapsed < 1030 && impact.locked, JSON.stringify(hostTiming));
  const startWalk = findEvent('walk', 'start');
  assert.ok(startWalk && startWalk.elapsed >= 1190 && startWalk.elapsed < 1500 && startWalk.locked, JSON.stringify(hostTiming));

  // Re-enter the actual socket transport. The server resends state while the stable seat stays owned.
  const emissions = await guest.page.evaluate(() => window.__diceQA.emissions());
  await guest.page.evaluate(async () => {
    const { socket } = window.__diceQA;
    socket.disconnect();
    await new Promise(resolve => setTimeout(resolve, 120));
    socket.connect();
  });
  await guest.page.waitForFunction(previous => window.__diceQA.socket.connected && window.__diceQA.emissions() > previous, emissions);
  assert.equal((await inspect(guest)).presentations, 1, 'Restoring the same live match did not animate the last result');
  await guest.page.evaluate(() => window.__diceQA.preview.receive(window.__diceQA.snapshot()));
  assert.equal((await inspect(guest)).presentations, 1, 'Repeated snapshot did not animate');

  // The actual legal purchase and End Turn transitions remain available.
  const affordable = host.page.locator('#choice-buy:visible, #hud-choice-buy:visible').first();
  await expect(affordable).toBeEnabled();
  await affordable.click();
  await expect(host.page.locator('#roll-label')).toHaveText('End Turn');
  await host.page.locator('#roll-btn').click();
  await expect(guest.page.locator('#roll-label')).toHaveText('Roll Dice');
  await expect(guest.page.locator('#roll-btn')).toBeEnabled();
  const morganCast = captureVideo ? await beginScreencast(host.page, screenshots, 'poorup-morgan-real-roll') : null;
  await guest.page.locator('#roll-btn').click();
  await guest.page.waitForFunction(() => window.__diceQA.preview.inspect().last?.id === 2, null, { polling: 30 });
  checkpoint('Morgan restored the seat, then rolled via the normal UI');
  const [c, d] = await Promise.all([
    waitForRoll(host, 2, 'settled', [4, 2]), waitForRoll(guest, 2, 'settled', [4, 2]),
    ...observers.map(seat => waitForRoll(seat, 2, 'instant', [4, 2])),
  ]);
  assert.equal(c.last.key, d.last.key);
  assert.equal(d.last.edge, 'north');
  await screenshot(guest, 'morgan-settled');
  if (morganCast) { await sleep(620); casts.push(await morganCast()); }
  const guestGeometry = await guest.page.evaluate(() => ({
    horizontal: document.documentElement.scrollWidth > innerWidth,
    dock: Boolean(document.querySelector('#view-game[data-pr-dock] .pr-mobile-dock #hud')),
    placement: document.querySelector('.poorup-dice-stage').dataset.placement,
    nonInteractive: getComputedStyle(document.querySelector('.poorup-dice-stage')).pointerEvents === 'none',
    canvas: document.querySelector('.poorup-dice-canvas').getBoundingClientRect().toJSON(),
    board: document.querySelector('#board-frame').getBoundingClientRect().toJSON(),
  }));
  assert.ok(guestGeometry.nonInteractive);
  assert.equal(guestGeometry.horizontal, false);
  if (guestGeometry.canvas.width > 0) assert.ok(Math.abs(guestGeometry.canvas.width - guestGeometry.board.width) <= 4);
  await Promise.all([host, guest].map(seat => waitForUnlock(seat)));

  // A real WebGL context loss is permanent for the optional mount, not for the game.
  await host.page.evaluate(() => {
    const gl = document.querySelector('.poorup-dice-canvas').getContext('webgl2');
    gl.getExtension('WEBGL_lose_context').loseContext();
  });
  await host.page.waitForFunction(() => window.__diceQA.preview.inspect().renderer === 'unavailable');
  const guestChoice = guest.page.locator('#choice-buy:visible, #hud-choice-buy:visible').first();
  await expect(guestChoice).toBeEnabled();
  await guestChoice.click();
  await expect(guest.page.locator('#roll-label')).toHaveText('End Turn');
  await guest.page.locator('#roll-btn').click();
  const next = reduced || host;
  await expect(next.page.locator('#roll-label')).toHaveText('Roll Dice');
  await next.page.locator('#roll-btn').click();
  await waitForRoll(host, 3, 'instant', [1, 5]);
  await expect(host.page.locator('.poorup-dice-pair .poorup-dice-face')).toHaveCount(2);
  await host.page.evaluate(() => window.__diceQA.preview.dispose());
  await expect(host.page.locator('.poorup-dice-stage')).toHaveCount(0);
  assert.equal(await host.page.locator('#view-game').getAttribute('data-poorup-dice-decorated'), null);
  if (useBuiltPreview) {
    assert.equal(await host.page.locator('#view-game').getAttribute('data-poorup-dice-hud'), null);
    await expect(host.page.locator('#hud-dice')).toBeVisible();
  }
  const video = [];
  for (const cast of casts) video.push(await cast.encode());
  const summary = { browser: 'Chromium', viewport, entry: useBuiltPreview ? previewURL : 'manual legacy opt-in',
    hostTiming, results: records, guestGeometry, audio: { hostTones, staticTones }, video };
  await writeFile(path.join(screenshots, 'live-smoke.json'), `${JSON.stringify(summary, null, 2)}\n`);
  for (const seat of seats) {
    assert.deepEqual(seat.errors, [], `${seat.label}: unexpected page errors (failed requests: ${JSON.stringify(seat.failed)}).`);
    assert.ok(!seat.warnings.some(value => value.includes('Content Security Policy') && value.includes('/dice')), seat.warnings.join('\n'));
  }
  console.log('Real client dice smoke PASS\n' + JSON.stringify(summary, null, 2));
} finally {
  await browser?.close();
  await fixture.close();
}
