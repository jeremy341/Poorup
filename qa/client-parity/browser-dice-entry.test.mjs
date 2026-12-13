import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

class Target {
  events = new Map();
  addEventListener(name, callback, options) {
    if (!this.events.has(name)) this.events.set(name, new Map());
    this.events.get(name).set(callback, options?.once);
  }
  removeEventListener(name, callback) { this.events.get(name)?.delete(callback); }
  fire(name, event) {
    for (const [callback, once] of this.events.get(name) ?? []) {
      if (once) this.removeEventListener(name, callback);
      callback(event);
    }
  }
  count(name) { return this.events.get(name)?.size ?? 0; }
}

class Element extends Target {
  children = [];
  dataset = {};
  attrs = {};
  hidden = false;
  isConnected = true;
  clientWidth = 984;
  clientHeight = 660;
  width = 8;
  height = 8;
  constructor(tag, ownerDocument) { super(); this.tag = tag; this.ownerDocument = ownerDocument; }
  setAttribute(name, value) { this.attrs[name] = value; }
  removeAttribute(name) {
    delete this.attrs[name];
    if (name === 'data-phase') delete this.dataset.phase;
  }
  append(...nodes) {
    for (const node of nodes) { node.parent = this; this.children.push(node); }
  }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  remove() { this.parent.children = this.parent.children.filter(node => node !== this); }
  getContext(name, options) {
    this.ownerDocument.contextCalls.push([name, options]);
    return this.ownerDocument.gpu;
  }
}

function createEnvironment({ reduced = false, webgl = false } = {}) {
  const timers = new Map(), frames = new Map(), media = new Target(), doc = new Target(), win = new Target();
  const draws = [], builds = [], released = [], prewarms = [];
  let now = 0, id = 0, rendererLoads = 0, resize = null;
  media.matches = reduced;
  win.performance = { now: () => now };
  win.devicePixelRatio = 1;
  win.matchMedia = query => { assert.equal(query, '(prefers-reduced-motion: reduce)'); return media; };
  win.setTimeout = (callback, delay) => { timers.set(++id, { runAt: now + delay, callback }); return id; };
  win.clearTimeout = token => timers.delete(token);
  win.requestAnimationFrame = callback => { frames.set(++id, callback); return id; };
  win.cancelAnimationFrame = token => frames.delete(token);
  win.ResizeObserver = class {
    constructor(callback) { resize = callback; }
    observe() {}
    disconnect() { resize = null; }
  };
  const host = new Element('board', doc), root = new Element('main', doc);
  doc.createElement = tag => new Element(tag, doc);
  doc.defaultView = win;
  doc.head = doc.createElement('head');
  doc.hidden = false;
  doc.contextCalls = [];
  doc.gpu = webgl ? { isContextLost: () => false, getExtension: () => ({ loseContext: () => released.push('context') }) } : null;
  doc.makeRenderer = () => {
    rendererLoads++;
    return {
      prewarm(width, height, dpr) { prewarms.push([width, height, dpr]); },
      build(event, placement) {
        builds.push({ event, placement });
        return { faces: event.faces, contacts: [
          { atMs: 10, time: .01, die: 0, contact: 1, gain: .93 },
          { atMs: 230, time: .23, die: 1, contact: 1, gain: .74 },
          { atMs: 400, time: .4, die: 0, contact: 2, gain: .38 },
          { atMs: 690, time: .69, die: 1, contact: 3, gain: .16 },
        ] };
      },
      draw(animation, elapsed, width, height, dpr) {
        draws.push([elapsed, width, height, dpr]);
        return elapsed >= 800 ? [...animation.faces] : null;
      },
      dispose() { released.push('renderer'); },
    };
  };
  return {
    doc, win, host, root, media, draws, builds, released, prewarms,
    get rendererLoads() { return rendererLoads; },
    setNow(value) { now = value; },
    frame(value) {
      now = value;
      const callbacks = [...frames.values()];
      frames.clear();
      callbacks.forEach(callback => callback(now));
    },
    advance(value) {
      while (true) {
        const next = [...timers.entries()].sort((a, b) => a[1].runAt - b[1].runAt)[0];
        if (!next || next[1].runAt > value) break;
        timers.delete(next[0]);
        now = next[1].runAt;
        next[1].callback();
      }
      now = value;
    },
    resize() { resize?.(); },
    get pendingFrames() { return frames.size; },
  };
}

function snapshot(id, { start = 12000, serverTime = start + 50, room = 'TEST77', match = 11000, faces = [5, 2] } = {}) {
  const presentation = id ? { id, dice: faces, gameStartedAt: match, startedAt: start, readyAt: start + 3100 } : null;
  return { room: { roomCode: room }, game: { started: true, startedAt: match, presentation, diceRollSequence: id }, serverTime };
}

async function makeEntry(publicPath, exercise) {
  const temp = await mkdtemp(join(tmpdir(), 'poorup-entry-'));
  const dest = file => join(temp, file);
  try {
    await mkdir(dest('dice'));
    await Promise.all(['gamePresentationTiming.js', 'dice/identity.js', 'dice/entry.js'].map(file => copyFile(new URL(file, publicPath), dest(file))));
    await writeFile(dest('package.json'), '{"type":"module"}');
    await writeFile(dest('dice/renderer.js'), 'export const createDiceRenderer = canvas => canvas.ownerDocument.makeRenderer();');
    const { mountDicePresentation: mount } = await import(pathToFileURL(dest('dice/entry.js')).href);
    await exercise(mount);
  } finally { await rm(temp, { recursive: true, force: true }); }
}

const sources = [['current', new URL('../../public/', import.meta.url)]];
if (process.env.POORUP_DICE_ENTRY_BASELINE) sources.push(['original', pathToFileURL(resolve(process.env.POORUP_DICE_ENTRY_BASELINE, 'public') + '/')]);
for (const [label, publicPath] of sources) {
  const scenario = (name, exercise) => test(`dice entry (${label}): ${name}`, () => makeEntry(publicPath, exercise));

  scenario('disabled mounts are inert and stylesheet denial keeps the old HUD', async mount => {
    const env = createEnvironment();
    const off = mount({ mount: env.host });
    assert.ok(Object.isFrozen(off));
    assert.deepEqual(off.inspect(), { enabled: false, renderer: 'disabled' });
    assert.deepEqual(off.receive(snapshot(1)), { reason: 'disabled' });
    assert.equal(await off.prepare(), 'disabled');
    assert.equal(env.host.children.length, 0);
    const yes = mount({ enabled: true, mount: env.host, legacyRoot: env.root, replaceHud: true });
    const another = mount({ enabled: true, mount: new Element('board', env.doc) });
    const a = yes.prepare(), b = another.prepare();
    assert.equal(env.doc.head.children.length, 1, 'style load deduplicated per owner document');
    assert.ok(env.doc.head.children[0].href.endsWith('/dice/overlay.css'));
    env.doc.head.children[0].fire('error');
    assert.deepEqual(await Promise.all([a, b]), ['deferred', 'deferred']);
    assert.equal(env.doc.head.children.length, 0);
    assert.equal(env.root.dataset.poorupDiceHud, undefined);
    assert.equal(env.doc.contextCalls.length, 0);
    yes.dispose();
    another.dispose();
  });

  scenario('a recovered stylesheet transfers dice ownership from the legacy HUD', async mount => {
    const env = createEnvironment({ webgl: true });
    const overlay = mount({ enabled: true, mount: env.host, legacyRoot: env.root, replaceHud: true });
    const initial = overlay.prepare();
    env.doc.head.children[0].fire('error');
    assert.equal(await initial, 'deferred');
    assert.equal(env.root.dataset.poorupDiceHud, undefined, 'legacy HUD remains available until CSS loads');
    assert.equal(overlay.receive(snapshot(0)).reason, 'baseline');
    assert.equal(overlay.receive(snapshot(1)).reason, 'style-or-mount-unavailable');
    const retry = overlay.prepare();
    assert.equal(env.doc.head.children.length, 1);
    env.doc.head.children[0].fire('load');
    assert.equal(await retry, 'ready');
    assert.equal(env.root.dataset.poorupDiceHud, 'board', 'legacy HUD must yield after CSS recovers');
    assert.equal(overlay.receive(snapshot(2)).rendered, 'webgl2');
    assert.equal(overlay.inspect().presentations, 1, 'missed rolls are not replayed');
    overlay.dispose();
    assert.equal(env.root.dataset.poorupDiceHud, undefined);
  });

  scenario('reduced motion never opens WebGL and a hidden or rebound seat never replays', async mount => {
    const env = createEnvironment({ reduced: true, webgl: true });
    const overlay = mount({ enabled: true, mount: env.host, legacyRoot: env.root, replaceHud: true, placement: 'center' });
    const ready = overlay.prepare();
    env.doc.head.children[0].fire('load');
    assert.equal(await ready, 'deferred');
    assert.equal(env.root.dataset.poorupDiceHud, 'board');
    const [stage] = env.host.children;
    assert.equal(stage.attrs['aria-hidden'], 'true');
    assert.equal(stage.dataset.placement, 'center');
    assert.equal(overlay.receive(snapshot(5)).reason, 'baseline');
    assert.equal(overlay.inspect().presentations, 0);
    env.doc.hidden = true;
    env.doc.fire('visibilitychange');
    assert.equal(overlay.receive(snapshot(6)).reason, 'not-visible');
    env.doc.hidden = false;
    env.doc.fire('visibilitychange');
    assert.equal(overlay.receive(snapshot(6)).reason, 'seen');
    const shown = overlay.receive(snapshot(7));
    assert.equal(shown.rendered, 'static');
    assert.deepEqual(overlay.inspect().last.top, [5, 2]);
    assert.deepEqual(stage.children[1].children.map(die => die.children.filter(pip => pip.className.endsWith('is-on')).length), [5, 2]);
    assert.equal(stage.children[2].children[1].textContent, '7');
    assert.equal(env.doc.contextCalls.length, 0);
    overlay.suspend();
    assert.equal(stage.hidden, true);
    assert.equal(overlay.receive(snapshot(8)).reason, 'baseline');
    assert.equal(overlay.receive(snapshot(7)).reason, 'seen');
    assert.equal(overlay.inspect().presentations, 1);
    overlay.dispose();
    assert.equal(env.host.children.length, 0);
    assert.equal(env.doc.count('visibilitychange'), 0);
    assert.equal(env.win.count('pagehide'), 0);
    assert.equal(env.media.count('change'), 0);
    assert.equal(env.root.dataset.poorupDiceHud, undefined);
    assert.equal(overlay.receive(snapshot(9)).reason, 'disposed');
  });

  scenario('late packet aging uses the monotonic server anchor and avoids catch-up decoration', async mount => {
    const env = createEnvironment();
    const overlay = mount({ enabled: true, mount: env.host });
    const ready = overlay.prepare();
    env.doc.head.children[0].fire('load');
    assert.equal(await ready, 'unavailable');
    assert.equal(overlay.receive(snapshot(0, { start: 12000, serverTime: 12005 })).reason, 'baseline');
    env.setNow(1400);
    assert.equal(overlay.receive(snapshot(1, { start: 12050, serverTime: 12065 })).reason, 'expired');
    assert.equal(overlay.inspect().presentations, 0);
    overlay.suspend();
    assert.equal(overlay.receive(snapshot(2, { start: 12050, serverTime: 12070 })).reason, 'baseline');
    const next = overlay.receive(snapshot(3, { start: 12060, serverTime: 12090 }));
    assert.equal(next.rendered, 'static');
    assert.equal(next.event.elapsedMs, 30);
    assert.equal(overlay.inspect().visible, true);
    overlay.dispose();
  });

  scenario('native settlement skips missed audio contacts and does not flash the old badge', async mount => {
    const env = createEnvironment({ webgl: true });
    const attempted = [];
    const overlay = mount({ enabled: true, mount: env.host, legacyRoot: env.root,
      soundEnabled: () => true,
      onContact(contact) { attempted.push(contact.atMs); if (contact.atMs === 690) throw Error('unavailable audio'); return true; },
    });
    const ready = overlay.prepare();
    env.doc.head.children[0].fire('load');
    assert.equal(await ready, 'ready');
    assert.equal(env.rendererLoads, 1);
    if (label === 'current') {
      assert.deepEqual(env.prewarms, [[env.host.clientWidth, env.host.clientHeight, env.win.devicePixelRatio]]);
      assert.equal(overlay.inspect().visible, false, 'prewarming must not show a roll');
      assert.equal(overlay.inspect().presentations, 0);
    }
    assert.equal(overlay.receive(snapshot(0)).reason, 'baseline');
    assert.equal(overlay.receive(snapshot(1)).rendered, 'webgl2');
    assert.equal(env.draws.length, 0, 'GPU does not run inline in the room callback');
    assert.equal(overlay.inspect().last.phase, 'flight');
    env.frame(180);
    env.frame(500);
    env.frame(640);
    env.advance(750);
    assert.deepEqual(attempted, [230, 690], 'pre-receipt and late contacts never play');
    assert.equal(overlay.inspect().last.contactSounds, 1, 'only a successful audible contact counts');
    assert.equal(overlay.inspect().last.phase, 'settled');
    assert.deepEqual(overlay.inspect().last.top, [5, 2]);
    assert.equal(env.pendingFrames, 0);
    env.resize(); // settled resize must not replay contact audio
    assert.deepEqual(attempted, [230, 690]);
    const report = overlay.inspect();
    report.last.top[0] = 2;
    assert.deepEqual(overlay.inspect().last.top, [5, 2], 'inspect is detached');
    assert.deepEqual(env.draws.at(-1), [800, 984, 660, 1]);
    env.advance(1190);
    assert.equal(overlay.inspect().visible, false);
    assert.equal(env.root.dataset.poorupDiceDecorated, 'true', 'the old visual remains suppressed through the walk start');
    env.advance(1715);
    assert.equal(env.root.dataset.poorupDiceDecorated, undefined);
    overlay.dispose();
    assert.deepEqual(env.released, ['renderer']);
  });

  scenario('losing context during a flight settles the same result only once', async mount => {
    const env = createEnvironment({ webgl: true });
    const overlay = mount({ enabled: true, mount: env.host });
    const ready = overlay.prepare();
    env.doc.head.children[0].fire('load');
    assert.equal(await ready, 'ready');
    assert.equal(overlay.receive(snapshot(0)).reason, 'baseline');
    const roll = snapshot(1, { faces: [1, 6] });
    overlay.receive(roll);
    assert.equal(overlay.inspect().last.phase, 'flight');
    assert.equal(env.pendingFrames, 1);
    let lossHandled = 0;
    env.host.children[0].children[0].fire('webglcontextlost', { preventDefault() { lossHandled++; } });
    assert.equal(lossHandled, 1);
    assert.equal(env.pendingFrames, 0);
    assert.equal(overlay.inspect().renderer, 'unavailable');
    assert.equal(overlay.inspect().last.phase, 'instant');
    assert.deepEqual(overlay.inspect().last.top, [1, 6]);
    assert.equal(overlay.receive(roll).reason, 'seen');
    assert.equal(overlay.inspect().presentations, 1);
    assert.equal(await overlay.prepare(), 'unavailable');
    assert.deepEqual(env.released, ['renderer']);
    overlay.dispose();
  });
}
