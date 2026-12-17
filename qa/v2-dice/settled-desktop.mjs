// One animated GPU seat in a real loopback round, with a second WebGL-unavailable seat.
// The fixture pins the match seed and dice values, not the clock or any browser snapshots.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { expect as baseExpect } from '@playwright/test';
import { chromium } from 'playwright';
import { serverFixture } from '../client-parity/fixture.mjs';

const expect = baseExpect.configure({ timeout: 14_000 });
const { values } = parseArgs({ options: {
  checkout: { type: 'string', default: '.' }, output: { type: 'string' },
  width: { type: 'string' }, height: { type: 'string' }, 'webgl-dpr': { type: 'string', default: '.5' },
  'parlor-preview': { type: 'boolean', default: false },
  'entry-proof': { type: 'boolean', default: false },
} });
assert(values.output);
const viewport = { width: Number(values.width), height: Number(values.height) };
assert([[1920, 1080], [2560, 1440]].some(([w, h]) => w === viewport.width && h === viewport.height));
const webglDpr = Number(values['webgl-dpr']);
assert(webglDpr > 0 && webglDpr <= 2);
const output = resolve(values.output);
await mkdir(output, { recursive: true });
const code = 'PIP822', match = 1760007440040;
const parlor = values['parlor-preview'], entryProof = values['entry-proof'];
assert(!(parlor && entryProof), 'Choose one optional dice fixture.');
const entryPath = parlor ? '/?client=react&design=parlor' : '/?client=react&dice=three';
const first = parlor ? { faces: [3, 5], tile: 8, cash: 1400, still: '01-parlor-native' }
  : entryProof ? { faces: [2, 3], tile: 5, cash: 1300, still: '01-entry-webgl-settled' }
    : { faces: [4, 1], tile: 5, cash: 1300, still: '01-ivory-webgl-settled' };
const second = parlor ? { faces: [4, 2], tile: 6, cash: 1400, still: '02-parlor-context-unavailable-static' }
  : entryProof ? { faces: [1, 5], tile: 6, cash: 1400, still: '02-entry-context-lost-in-flight' }
    : { faces: [6, 2], tile: 8, cash: 1400, still: '02-context-loss-static-pips' };
const total = record => record.faces.reduce((sum, pips) => sum + pips, 0);
const fixture = await serverFixture({ checkout: resolve(values.checkout), dice: [...first.faces, ...second.faces, 2, 1], neutralMarket: true, diceMatchEpoch: match });
const entry = new URL(entryPath, fixture.url).href;
const drawPaths = ['/dice/renderer.js', '/dice/die-geometry.js', '/dice/motion.js', '/vendor/three-dice-r180/three.module.min.js'];
const errors = [], captures = [];
let browser;

try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN ?? process.env.POORUP_QA_BROWSER, args: [
    '--no-proxy-server', '--renderer-process-limit=4', '--num-raster-threads=2',
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader-webgl',
  ] });
  async function seat(alias, noWebGL = false) {
    const context = await browser.newContext({ viewport, locale: 'en-US', timezoneId: 'UTC', deviceScaleFactor: 1, colorScheme: 'dark', serviceWorkers: 'block' });
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === fixture.url || url.protocol === 'data:' || url.protocol === 'blob:' ? route.continue() : route.abort();
    });
    if (noWebGL) await context.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return kind === 'webgl2' && this.classList.contains('poorup-dice-canvas') ? null : getContext.call(this, kind, ...args);
      };
    });
    else await context.addInitScript(webglDpr => {
      // Cap the software WebGL backing buffer, not the CSS viewport or PNG.
      // devicePixelRatio is consumed only by the optional dice renderer.
      Object.defineProperty(window, 'devicePixelRatio', { value: webglDpr, configurable: true });
      // Software compositing can take longer than the visible 440 ms settled
      // window. Hold only the decorative clear callback, and only if a real
      // draw has already settled. Flight and gameplay keep their own clocks.
      const nativeSetTimeout = window.setTimeout;
      let clearStill;
      window.setTimeout = function (callback, delay, ...args) {
        if (typeof callback !== 'function' || callback.name !== 'clearAtDeadline') return nativeSetTimeout.call(this, callback, delay, ...args);
        return nativeSetTimeout.call(this, (...params) => {
          const stage = document.querySelector('.poorup-dice-stage[data-phase="settled"]:not([hidden])');
          if (stage && window.setTimeout !== nativeSetTimeout) clearStill = () => callback(...params);
          else callback(...params);
        }, delay, ...args);
      };
      window.releaseSettledDiceStill = () => {
        window.setTimeout = nativeSetTimeout;
        clearStill?.();
      };
    }, webglDpr);
    const page = await context.newPage();
    page.setDefaultTimeout(14_000);
    page.on('pageerror', error => errors.push([alias, error.message]));
    const moduleResponses = new Map(), requestPaths = new Set();
    page.on('response', res => moduleResponses.set(new URL(res.url()).pathname, res.status()));
    page.on('request', req => requestPaths.add(new URL(req.url()).pathname));
    await page.goto(entry);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', 'react');
    await expect(page.locator('.poorup-dice-stage')).toHaveCount(1);
    if (parlor) await expect(page.locator('html')).toHaveAttribute('data-poorup-preview', 'parlor');
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.evaluate(async () => document.fonts.ready);
    assert.deepEqual(drawPaths.filter(path => requestPaths.has(path)), [], 'opted-in home has not loaded the 3D modules');
    await page.locator('#home-alias').fill(alias);
    await page.evaluate(async () => {
      const { mountLocalDicePreview } = await import('/dice/legacy-preview.js');
      const { roomIngress } = await import('/clientRoomProjection.js');
      const { state } = await import('/clientState.js');
      const { socket } = await import('/clientSocketAdapter.js');
      const preview = mountLocalDicePreview(); // the single overlay already started by the real loader
      if (mountLocalDicePreview({ replaceHud: false }) !== preview || !Object.isFrozen(preview)) {
        throw Error('Repeated opt-in unexpectedly replaced an existing presentation');
      }
      if (socket.listeners('update-state').length !== 1) throw Error('Expected one room receiver');
      const stage = document.querySelector('.poorup-dice-stage');
      const trace = [], outgoing = [];
      let snapshot;
      roomIngress.observeApplied(next => { if (next.room.roomCode === state.roomCode) snapshot = next; });
      socket.onAnyOutgoing(event => { if (event === 'roll-dice') outgoing.push(event); });
      const rollTiming = roll => ({
        lead: roll?.segments?.[0]?.offsetMs,
        elapsed: Date.now() + (state.serverTimeOffset || 0) - (roll?.startedAt || 0),
      });
      const phaseForStage = stage => stage.dataset.phase ?? 'cleared';
      const presentationForSnapshot = current => current?.game?.presentation;
      const shouldRecordPhase = (last, previous, phase) => {
        if (!last) return false;
        if (previous && previous.phase === phase) return false;
        return true;
      };
      const observe = () => {
        const { renderer, last, canvas } = preview.inspect();
        const phase = phaseForStage(stage);
        if (!shouldRecordPhase(last, trace.at(-1), phase)) return;
        const roll = presentationForSnapshot(snapshot);
        trace.push({
          phase, renderer, last, canvas, pair: roll?.dice, ...rollTiming(roll), locked: state.presentationBusy,
        });
      };
      new MutationObserver(observe).observe(stage, { attributes: true, attributeFilter: ['data-phase', 'hidden'] });
      window.diceProof = { preview, trace, outgoing, state, snapshot: () => snapshot, latest: () => snapshot?.game?.presentation };
    });
    return { page, context, moduleResponses, requestPaths, alias };
  }

  const host = await seat(parlor ? 'Mica Reed' : entryProof ? 'Ember Wren' : 'Alex Flint');
  const peer = await seat(parlor ? 'Sol Spruce' : entryProof ? 'Moss Quartz' : 'Wren Slate', true);
  await host.page.locator('#open-create-btn').click();
  await host.page.locator('#room-create-name').fill(parlor ? 'Parlor Dice Study' : entryProof ? 'Two Rolls Study' : 'Dice Study');
  await host.page.locator('[data-vis="private"]').click();
  await host.page.locator('#room-create-code').fill(code);
  await host.page.locator('#room-create-btn').click();
  await host.page.locator('#setup-start-btn').click();
  await peer.page.locator('#open-join-btn').click();
  await peer.page.locator('#room-join').fill(code);
  await peer.page.locator('#join-nickname').fill(peer.alias);
  await peer.page.locator('#join-room-submit').click();
  await peer.page.locator('#setup-grid [data-app="1"]').click();
  await peer.page.locator('#setup-start-btn').click();
  await expect(host.page.locator('#player-list')).toContainText(peer.alias, { ignoreCase: true });
  await host.page.bringToFront();
  await host.page.locator('#lobby-start-btn').click();
  for (const [seat, expected] of [[host, 'ready'], [peer, 'unavailable']]) {
    const result = await seat.page.evaluate(async () => {
      const { preview, state } = window.diceProof;
      return { registered: await preview.prepare(), match: state.serverGameStartedAt };
    });
    assert.deepEqual(result, { registered: expected, match });
    await expect(seat.page.locator('#view-game')).toHaveAttribute('data-poorup-dice-hud', 'board');
    await expect(seat.page.locator('#hud-dice')).toBeHidden();
    await expect(seat.page.locator('.poorup-dice-stage')).toHaveAttribute('aria-hidden', 'true');
  }
  assert.deepEqual(drawPaths.map(path => host.moduleResponses.get(path)), [200, 200, 200, 200]);
  assert.deepEqual(drawPaths.filter(path => peer.requestPaths.has(path)), []);
  console.log(`Prepared the original lazy renderer and automatic WebGL fallback at ${viewport.width}×${viewport.height}.`);

  const roll = seat => seat.page.getByRole('button', { name: 'Roll Dice', exact: true }).and(seat.page.locator('#roll-btn'));
  const stage = host.page.locator('.poorup-dice-stage');
  const cdp = await host.context.newCDPSession(host.page);
  const board = await stage.evaluate(node => node.parentElement.getBoundingClientRect().toJSON());
  const placement = await host.page.locator('#view-game').evaluate(view => view.hasAttribute('data-pr-dock') ? 'center' : 'upper');
  assert(board.width > 500 && board.height > 500);
  // Capture the same portion of the real desktop board after each GUI state
  // is painted, excluding unrelated time-dependent HUD decoration.
  const clip = {
    x: Math.round(board.x + board.width * .18), y: Math.round(board.y + board.height * (placement === 'center' ? .28 : .13)),
    width: Math.round(board.width * .63), height: Math.round(board.height * (placement === 'center' ? .37 : .25)), scale: 1,
  };
  const phases = ({ page }, id) => page.evaluate(id => window.diceProof.trace.filter(trace => trace.last.id === id), id);

  async function clickRoll(seat) {
    await expect(roll(seat)).toBeEnabled();
    const box = await roll(seat).boundingBox();
    assert(box);
    await seat.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }

  async function snapOnPhase(id, phase, name, trigger) {
    // Listen before the click. Request the compositor frame as soon as the
    // renderer reports the natural phase, without inserting a timer or RAF.
    const painted = host.page.evaluate(({ id, phase }) => new Promise(resolve => {
      const stage = document.querySelector('.poorup-dice-stage');
      const timeout = setTimeout(() => {
        observer.disconnect();
        const { preview, trace, state, outgoing, latest } = window.diceProof;
        resolve({ error: 'Never reached ' + phase, trace, outgoing, preview: preview.inspect(), phase: stage.dataset.phase,
          view: { documentHidden: document.hidden, room: state.roomCode, turn: state.turn, sequence: state.diceRollSequence, suppress: state.suppressRoomUpdates },
          label: document.querySelector('#roll-label').textContent, presentation: latest() });
      }, 10_000);
      const observer = new MutationObserver(() => {
        const { last } = window.diceProof.preview.inspect();
        if (stage.hidden || stage.dataset.phase !== phase || last?.id !== id) return;
        observer.disconnect();
        clearTimeout(timeout);
        resolve({
          phase: stage.dataset.phase, placement: stage.dataset.placement, total: stage.querySelector('strong').textContent, last,
          legacyVisualSuppressed: document.querySelector('#view-game').dataset.poorupDiceDecorated === 'true',
          pipCounts: [...stage.querySelectorAll('.poorup-dice-face')].map(face => face.querySelectorAll('.is-on').length),
        });
      });
      observer.observe(stage, { attributes: true, attributeFilter: ['data-phase'] });
    }), { id, phase });
    const image = painted.then(async seen => {
      console.log(`Observed phase ${seen.phase ?? 'missing'} for the live roll ${id}.`);
      assert.equal(seen.phase, phase, JSON.stringify(seen));
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false, clip });
      await writeFile(resolve(output, name + '.png'), Buffer.from(data, 'base64'));
      captures.push(name);
      return seen;
    });
    const [didClick, captured] = await Promise.allSettled([trigger(), image]);
    if (captured.status === 'rejected') throw captured.reason;
    if (didClick.status === 'rejected') throw didClick.reason;
    return captured.value;
  }

  await expect(roll(host)).toBeEnabled();
  await host.page.mouse.move(8, 8);
  const native = await snapOnPhase(1, 'settled', first.still, () => clickRoll(host));
  await host.page.evaluate(() => window.releaseSettledDiceStill());
  assert.equal(native.placement, placement);
  assert.equal(native.total, String(total(first)));
  assert.deepEqual(native.last.faces, first.faces);
  assert.deepEqual(native.last.top, first.faces);
  assert.equal(native.last.key, JSON.stringify([code, match, 1]));
  assert.equal(native.last.edge, 'south');
  assert.ok(native.last.frames >= 2, 'real flight frames preceded the settled mesh');
  assert.deepEqual(native.pipCounts, []);
  const [nativeFlight, nativeSettled] = await phases(host, 1);
  assert.equal(nativeFlight.phase, 'flight');
  assert.equal(nativeSettled.phase, 'settled');
  assert.equal(nativeSettled.lead, 1240);
  assert.equal(nativeSettled.locked, true);
  assert.ok(nativeSettled.elapsed >= 740 && nativeSettled.elapsed < 1240, JSON.stringify(nativeSettled));
  const [peerStatic] = await phases(peer, 1);
  assert.equal(peerStatic.renderer, 'unavailable');
  assert.equal(peerStatic.phase, 'instant');
  assert.deepEqual(peerStatic.last.top, native.last.top);
  assert.equal(peerStatic.last.frames, 0);
  console.log(`Native WebGL2 displayed ${native.last.top.join('+')} (${native.last.frames} frames) for the real server roll.`);

  const announce = seat => seat.page.locator('.dice-roll-total[role=status][aria-live=polite]');
  await expect(announce(host)).toHaveAttribute('aria-label', `Dice total: ${total(first)}`);
  const buy = seat => seat.page.locator('#hud-choice-buy:visible,#choice-buy:visible').first();
  const unlocked = seat => expect.poll(() => seat.page.evaluate(() => window.diceProof.state.presentationBusy)).toBe(false);
  await unlocked(host);
  await expect(buy(host)).toBeEnabled();
  await buy(host).click();
  await host.page.getByRole('button', { name: 'End Turn', exact: true }).and(host.page.locator('#roll-btn')).click();
  await expect(roll(peer)).toBeEnabled();

  // A real WebGL context loss takes only the decoration offline. Next player
  // still rolls over the same connection and our host falls back to actual pips.
  await host.page.evaluate(entryProof => {
    const lose = () => {
      const gl = document.querySelector('.poorup-dice-canvas').getContext('webgl2');
      gl.getExtension('WEBGL_lose_context').loseContext();
    };
    if (!entryProof) { lose(); return; }
    const stage = document.querySelector('.poorup-dice-stage');
    const observer = new MutationObserver(() => {
      if (stage.dataset.phase !== 'flight' || window.diceProof.preview.inspect().last?.id !== 2) return;
      observer.disconnect();
      lose();
    });
    observer.observe(stage, { attributes: true, attributeFilter: ['data-phase'] });
  }, entryProof);
  if (!entryProof) await expect.poll(() => host.page.evaluate(() => window.diceProof.preview.inspect().renderer)).toBe('unavailable');
  const fallback = await snapOnPhase(2, 'instant', second.still, () => clickRoll(peer));
  assert.equal(fallback.placement, native.placement);
  assert.equal(fallback.total, String(total(second)));
  assert.deepEqual(fallback.last.faces, second.faces);
  assert.deepEqual(fallback.last.top, second.faces);
  assert.equal(fallback.last.edge, 'north');
  if (!entryProof) assert.equal(fallback.last.frames, 0);
  assert.deepEqual(fallback.pipCounts, second.faces);
  let interruptedRoll = null;
  if (entryProof) {
    const [started, interrupted] = await phases(host, 2);
    assert.deepEqual([started.phase, started.renderer, interrupted.phase, interrupted.renderer], ['flight', 'ready', 'instant', 'unavailable']);
    assert.equal(started.last.key, interrupted.last.key);
    assert.equal(interrupted.locked, true);
    assert.ok(interrupted.elapsed < 1240);
    assert.equal(fallback.legacyVisualSuppressed, true);
    const duplicate = await host.page.evaluate(() => {
      const { preview, snapshot } = window.diceProof;
      const decision = preview.receive(snapshot());
      return { reason: decision.reason, reports: preview.inspect().presentations };
    });
    assert.deepEqual(duplicate, { reason: 'seen', reports: 2 });
    interruptedRoll = { phases: [started.phase, interrupted.phase], renderers: [started.renderer, interrupted.renderer],
      exactPairPreserved: true, noReplay: true, legacyAnnouncementRetained: true };
  }
  await expect(announce(host)).toHaveAttribute('aria-label', `Dice total: ${total(second)}`);
  await expect(stage).toBeHidden();
  await peer.page.bringToFront();
  await unlocked(peer);
  await expect(buy(peer)).toBeEnabled();
  await buy(peer).click();
  await expect(peer.page.locator('#roll-label')).toHaveText('End Turn');
  const final = seat => seat.page.evaluate(() => {
    const { state, outgoing } = window.diceProof;
    return { outgoing, room: state.roomCode, match: state.serverGameStartedAt, players: state.players.map(p => [p.name, p.pos, p.cash]).sort((a, b) => a[0].localeCompare(b[0])) };
  });
  const expected = { outgoing: ['roll-dice'], room: code, match, players: [
    [host.alias.toUpperCase(), first.tile, first.cash], [peer.alias.toUpperCase(), second.tile, second.cash],
  ] };
  for (const seat of [host, peer]) await expect.poll(() => final(seat)).toEqual(expected);

  let bridge = null;
  if (parlor) {
    // Drop the current decoration, reload into the shipped explicit opt-out,
    // then attach the original manual mode only after the actual seat restore.
    await peer.page.evaluate(() => window.diceProof.preview.dispose());
    await expect(peer.page.locator('.poorup-dice-stage')).toHaveCount(0);
    await expect(peer.page.locator('#hud-dice')).toBeVisible();
    await expect(peer.page.locator('#view-game')).not.toHaveAttribute('data-poorup-dice-hud', 'board');
    peer.requestPaths.clear();
    await peer.page.goto(entry + '&dice=legacy');
    await expect(peer.page.locator('html')).toHaveAttribute('data-poorup-preview', 'parlor');
    await expect(peer.page.locator('#roll-label')).toHaveText('End Turn');
    await expect(peer.page.locator('#hud-dice')).toBeVisible();
    await expect(peer.page.locator('.poorup-dice-stage')).toHaveCount(0);
    assert.deepEqual([...peer.requestPaths].filter(path => path.startsWith('/dice/')), []);
    bridge = await peer.page.evaluate(async () => {
      const { state } = await import('/clientState.js');
      const { socket } = await import('/clientSocketAdapter.js');
      const { mountLocalDicePreview } = await import('/dice/legacy-preview.js');
      const manual = mountLocalDicePreview();
      window.parlorManual = manual;
      return {
        room: state.roomCode, match: state.serverGameStartedAt, validReceiver: socket.listeners('update-state').length === 1,
        available: await manual.prepare(), presentations: manual.inspect().presentations, rollSequence: state.diceRollSequence,
        sameIfRepeated: manual === mountLocalDicePreview({ replaceHud: true }),
      };
    });
    assert.deepEqual(bridge, { room: code, match, validReceiver: true, available: 'unavailable',
      presentations: 0, rollSequence: 2, sameIfRepeated: true });
    await expect(peer.page.locator('#hud-dice')).toBeVisible();
    await expect(peer.page.locator('.poorup-dice-stage')).toBeHidden();
    await peer.page.getByRole('button', { name: 'End Turn', exact: true }).and(peer.page.locator('#roll-btn')).click();
    await expect(roll(host)).toBeEnabled();
    await clickRoll(host);
    await expect.poll(() => peer.page.evaluate(() => window.parlorManual.inspect().last?.top)).toEqual([2, 1]);
    await expect(announce(peer)).toHaveAttribute('aria-label', 'Dice total: 3');
    await expect(peer.page.locator('#hud-dice')).toBeVisible();
    await peer.page.evaluate(() => window.parlorManual.dispose());
    await expect(peer.page.locator('.poorup-dice-stage')).toHaveCount(0);
    bridge = { ...bridge, optedOutBeforeManualMount: true, originalHudKept: true, nextRealPair: [2, 1], released: true };
  }
  assert.deepEqual(errors, []);
  await writeFile(resolve(output, 'trace.json'), JSON.stringify({
    viewport, webglDpr, captures, clip, room: code, match, entry: entryPath, placement: native.placement, bridge, interruptedRoll,
    drawPaths: drawPaths.map(path => [path, host.moduleResponses.get(path)]),
    native: { pair: native.last.top, edge: native.last.edge, frames: native.last.frames, elapsed: nativeSettled.elapsed, canvas: nativeSettled.canvas, walkLead: nativeSettled.lead },
    fallback: { pair: fallback.last.top, edge: fallback.last.edge, frames: fallback.last.frames, canStillBuy: true },
    peerWithoutWebGLSkippedModules: true, exactTotalsAndPips: true, settledPurchases: expected.players, errors,
    capture: 'Only the original, naturally settled decorative frame was held for the compositor; gameplay and flight clocks were not changed.',
  }, null, 2) + '\n');
  console.log(`PASS ${viewport.width}x${viewport.height}: real native and fallback rolls, original visuals and unchanged room progression.`);
} finally {
  await browser?.close();
  await fixture.close();
}
