import assert from 'node:assert/strict';
import test from 'node:test';

function mockGlobal(t, name, descriptor) {
  const saved = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, ...descriptor });
  t.after(() => {
    if (saved) Object.defineProperty(globalThis, name, saved);
    else Reflect.deleteProperty(globalThis, name);
  });
}

function installTimers(t) {
  const pending = [];
  let id = 0;
  mockGlobal(t, 'setTimeout', { value: (callback, ms) => {
    pending.push({ callback, ms });
    return ++id;
  } });
  return {
    count: () => pending.length,
    flush() {
      const job = pending.shift();
      assert.ok(job, 'the queue has one scheduled tick');
      assert.equal(job.ms, 800);
      job.callback();
    },
  };
}

test('the polite queue flushes immediately, deduplicates queued repeats and preserves order', async t => {
  const writes = [];
  const announcer = { set textContent(value) { writes.push(value); } };
  const error = { textContent: 'Keep assertive status untouched.' };
  mockGlobal(t, 'document', { value: {
    querySelector: selector => selector === '#system-announcer' ? announcer : error,
  } });
  const timers = installTimers(t);
  const { announceSystemLine } = await import('../../public/clientAnnouncer.js?queue');
  announceSystemLine('Opening line');
  announceSystemLine(17);
  announceSystemLine('17');
  announceSystemLine('Opening line');
  assert.deepEqual(writes, ['Opening line']);
  assert.equal(timers.count(), 1);
  timers.flush();
  assert.deepEqual(writes, ['Opening line', '17']);
  timers.flush();
  assert.deepEqual(writes, ['Opening line', '17', 'Opening line']);
  timers.flush();
  assert.equal(timers.count(), 0);
  announceSystemLine('Opening line');
  assert.deepEqual(writes, ['Opening line', '17', 'Opening line', 'Opening line']);
  assert.equal(error.textContent, 'Keep assertive status untouched.');
});

test('one toggle updates every label, attempts storage first and announces exactly once', async t => {
  const events = [];
  const toggle = name => {
    let click;
    return {
      get click() { return click; },
      querySelector(selector) {
        assert.equal(selector, '.t-label');
        return { set textContent(value) { events.push([name, value]); } };
      },
      set title(value) { events.push([name + ':title', value]); },
      addEventListener(event, listener) { assert.equal(event, 'click'); click = listener; },
    };
  };
  const buttons = [toggle('header'), toggle('table')];
  mockGlobal(t, 'localStorage', { get() { throw new Error('storage blocked'); } });
  mockGlobal(t, 'document', { value: {
    querySelectorAll: selector => selector === '[data-shortcut-toggle]' ? buttons : [],
    querySelector: selector => selector === '#system-announcer'
      ? { set textContent(value) { events.push(['announcement', value]); } } : null,
  } });
  const timers = installTimers(t);
  const preferences = await import('../../public/clientShortcutPrefs.js?blocked-browser');
  assert.equal(preferences.SHORTCUTS_STORAGE_KEY, 'poorup.shortcuts.v1');
  assert.equal(preferences.shortcutsEnabled(), true);
  preferences.bindShortcutToggles();
  assert.deepEqual(events.filter(([name]) => !name.endsWith(':title')), [
    ['header', 'KEYS: ON'], ['table', 'KEYS: ON'],
  ]);
  events.length = 0;
  buttons[1].click();
  assert.equal(preferences.shortcutsEnabled(), false);
  assert.deepEqual(events, [
    ['header', 'KEYS: OFF'], ['header:title', 'Single-key shortcuts are off. Click to turn them on.'],
    ['table', 'KEYS: OFF'], ['table:title', 'Single-key shortcuts are off. Click to turn them on.'],
    ['announcement', 'Single-key shortcuts off.'],
  ]);
  timers.flush();
  events.length = 0;

  const saved = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => saved.get(key),
    setItem(key, value) { saved.set(key, value); events.push(['storage', key, value]); },
  } });
  buttons[0].click();
  assert.deepEqual(events[0], ['storage', preferences.SHORTCUTS_STORAGE_KEY, 'on']);
  assert.deepEqual(events.at(-1), ['announcement', 'Single-key shortcuts on.']);
  preferences.setShortcutsEnabled(false);
  assert.equal((await import('../../public/clientShortcutPrefs.js?new-page')).shortcutsEnabled(), false);
  assert.equal(saved.get(preferences.SHORTCUTS_STORAGE_KEY), 'off');
});
