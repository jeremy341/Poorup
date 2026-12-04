import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const sources = [['current', new URL('../../public/', import.meta.url)]];
if (process.env.POORUP_SAVE_HUD_BASELINE) sources.push(['original', pathToFileURL(resolve(process.env.POORUP_SAVE_HUD_BASELINE, 'public') + '/')]);

// Execute the emitted facades with the actual table session controller and
// stub only browser collaborators. The desktop fixture exercises the live HUD.
async function withComposition(publicUrl, exercise) {
  const temp = await mkdtemp(join(tmpdir(), 'poorup-save-hud-'));
  const dest = file => join(temp, file);
  const items = new Map(), calls = [];
  const state = {
    phase: 'playing', roomCode: 'TEST72', players: [{ name: 'IVY', cash: 1440, pos: 3 }],
    owners: { 3: 'p1' }, houses: {}, mortgaged: {}, pool: 0, turnIndex: 0, dice: [1, 2],
    settings: { startingCash: 1500 }, log: [], messages: [],
    roomPlayerId: 'seat', hostId: 'seat', roomVisibility: 'private', serverTiles: [],
    suppressRoomUpdates: true, gameOver: null, previousTurnKey: 'key',
  };
  const fixture = { state, calls, hud: null, hasSlot: false };
  const globals = {
    __saveHudFixture: fixture, document: { title: 'fixture' }, window: {},
    localStorage: { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value), removeItem: key => items.delete(key) },
  };
  const before = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  try {
    for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    await mkdir(dest('typed-client/gameplay'), { recursive: true });
    await Promise.all(['clientGameSave.js', 'clientHudRender.js', 'typed-client/gameplay/tableSession.js']
      .map(file => copyFile(new URL(file, publicUrl), dest(file))));
    await Promise.all(Object.entries({
      'package.json': '{"type":"module"}',
      'clientState.js': 'export const state = globalThis.__saveHudFixture.state;',
      'clientProfileRender.js': 'export const applyProfileToHomeUI = () => globalThis.__saveHudFixture.calls.push(["profile"]);',
      'clientSocialSurfaces.js': 'export const parlorNotice = (...args) => globalThis.__saveHudFixture.calls.push(["notice", ...args]);',
      'clientRenderer.js': `const fixture = globalThis.__saveHudFixture;
        export function hasClientRenderer(slot) { fixture.calls.push(["has-slot", slot]); return fixture.hasSlot; }
        export function renderClientSlot(slot, target, model) {
          fixture.calls.push(["slot", slot, target, model]);
          return Boolean(target && fixture.hasSlot);
        }`,
      'clientSprites.js': 'export const hydrateSprites = node => globalThis.__saveHudFixture.calls.push(["sprites", node]);',
      'clientDom.js': `const emit = (...args) => globalThis.__saveHudFixture.calls.push(args);
        export let REDUCED_MOTION = false;
        export const setMotion = value => { REDUCED_MOTION = value; };
        export const setHtml = (...args) => emit("html", ...args);
        export const setText = (...args) => emit("text", ...args);`,
      'typed-client/gameplay/hud.js': `export function createHudRenderer(runtime) {
        globalThis.__saveHudFixture.hud = runtime;
        return Object.fromEntries(["configureHudSound","configureHudControls","dismissTurnCoach","renderHud"]
          .map(name => [name, (...args) => globalThis.__saveHudFixture.calls.push([name, ...args])]));
      }`,
    }).map(([file, source]) => writeFile(dest(file), source)));
    const from = file => pathToFileURL(dest(file)).href;
    const [save, hud, dom] = await Promise.all([import(from('clientGameSave.js')), import(from('clientHudRender.js')), import(from('clientDom.js'))]);
    await exercise({ save, hud, dom, fixture, items, calls, globals, state });
  } finally {
    for (const [key, descriptor] of Object.entries(before)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
    await rm(temp, { recursive: true, force: true });
  }
}

for (const [label, publicUrl] of sources) {
  test(`save facade (${label}) retains the marker key and the same accumulated host across real controller acknowledgements`, () => withComposition(publicUrl, ({
    save, state, items, calls,
  }) => {
    save.saveGame();
    const marker = items.get('poorup.save.v1');
    assert(marker);
    assert.deepEqual(JSON.parse(marker), {
      v: 2, roomCode: 'TEST72', players: state.players, owners: state.owners, houses: {}, mortgaged: {},
      pool: 0, turnIndex: 0, dice: [1, 2], settings: state.settings, log: [], messages: [],
    });
    let pending;
    save.configureGameSave({ emitServer(event, packet, ack) { calls.push([event, packet]); pending = ack; } });
    save.configureGameSave({ showView: mode => calls.push(['view', mode]), renderAll: () => calls.push(['render']),
      setConnectionStatus: (...args) => calls.push(['connection', ...args]) });
    save.resumeGame();
    assert.deepEqual(calls, [['restore-session', {}]]);
    assert.equal(state.suppressRoomUpdates, false);
    assert.equal(state.roomCode, 'TEST72');
    pending({ success: true, roomCode: 'FOUND2', visibility: 'public' });
    assert.equal(state.roomCode, 'FOUND2');
    assert.equal(state.roomVisibility, 'public');
    assert.deepEqual(calls.slice(1), [['view', 'game'], ['render']]);
    save.refreshRoomSession();
    pending({ success: false, error: 'Saved seat expired.' });
    assert.deepEqual(calls.slice(3), [['restore-session', {}], ['notice', 'CONNECTION', 'Saved seat expired.', 'error'],
      ['view', 'home'], ['connection', 'online', true], ['render'], ['profile']]);
    assert.equal(state.phase, 'home');
    assert.equal(save.loadSavedGame(), null);
  }));

  test(`HUD facade (${label}) uses the canonical state, live media setting and exact two registered slots`, () => withComposition(publicUrl, ({
    hud, fixture, dom, globals, calls, state,
  }) => {
    const runtime = fixture.hud;
    assert.equal(runtime.state, state);
    assert.equal(runtime.document, globals.document);
    assert.equal(runtime.window, globals.window);
    assert.equal(runtime.storage(), globals.localStorage);
    assert.equal(runtime.reducedMotion(), false);
    dom.setMotion(true);
    assert.equal(runtime.reducedMotion(), true);
    assert.equal(runtime.hasReactActions(), false);
    fixture.hasSlot = true;
    const dice = { faces: [1, 2], waiting: false }, actions = { primary: { label: 'Roll Dice', disabled: false } };
    const target = {};
    assert.equal(runtime.renderDice(null, dice), false);
    assert.equal(runtime.renderDice(target, dice), true);
    assert.equal(runtime.renderActions(target, actions), true);
    runtime.setText(target, 'Turn');
    runtime.setHtml(target, '<i></i>');
    runtime.hydrateSprites(target);
    hud.configureHudSound(null);
    hud.configureHudControls(null);
    hud.renderHud();
    hud.dismissTurnCoach();
    assert.deepEqual(calls, [
      ['has-slot', 'hudActions'], ['slot', 'hudDice', null, dice], ['slot', 'hudDice', target, dice], ['slot', 'hudActions', target, actions],
      ['text', target, 'Turn'], ['html', target, '<i></i>'], ['sprites', target],
      ['configureHudSound', null], ['configureHudControls', null], ['renderHud'], ['dismissTurnCoach'],
    ]);
    assert.equal(calls[2][3], dice);
    assert.equal(calls[3][3], actions);
  }));
}
