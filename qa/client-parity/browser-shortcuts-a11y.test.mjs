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

test('retired shortcut preferences are removed without failing when storage is denied', async t => {
  const keys = [];
  mockGlobal(t, 'localStorage', { value: { removeItem: key => keys.push(key) } });
  const { retireShortcutPreference } = await import('../../public/clientShortcutPrefs.js');
  retireShortcutPreference();
  assert.deepEqual(keys, ['poorup.shortcuts.v1']);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('storage blocked'); } });
  assert.doesNotThrow(retireShortcutPreference);
});
