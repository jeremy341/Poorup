import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript-legacy';

function clock(t) {
  const timers = new Map();
  let time = 0, handle = 0;
  t.mock.method(globalThis, 'setTimeout', (run, delay) => {
    timers.set(++handle, { run, at: time + delay, delay });
    return handle;
  });
  t.mock.method(globalThis, 'clearTimeout', id => { timers.delete(id); });
  return {
    durations: () => [...timers.values()].map(timer => timer.delay),
    tick(elapsed) {
      const target = time + elapsed;
      for (;;) {
        const next = [...timers].filter(([, timer]) => timer.at <= target)
          .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!next) break;
        const [id, timer] = next;
        timers.delete(id);
        time = timer.at;
        timer.run();
      }
      time = target;
    },
  };
}

test('the checked action facade keeps the original eight imports in wire order', () => {
  const filename = new URL('../../public/clientGameActions.js', import.meta.url);
  const source = ts.createSourceFile('clientGameActions.js', readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest);
  assert.deepEqual(source.statements.filter(ts.isImportDeclaration).map(node => node.moduleSpecifier.text), [
    './clientDom.js', './clientState.js', './clientBoardData.js', './clientGameModalsUi.js',
    './clientPopupUi.js', './clientRequestController.js', './clientSfx.js', './typed-client/gameplay/turnController.js',
  ]);
});

test('one intent holds the same packet through timeout; retry ignores its expired ACK', async t => {
  const timer = clock(t);
  const { emitIntent, intentInFlight } = await import('../../public/clientRequestController.js?deadline-fixture');
  const key = 'purchase-property:5';
  const payload = Object.freeze({ tileIndex: 5, requestId: 'original-5' });
  const denied = Object.freeze({ success: false, error: 'The deed is unavailable.' });
  const sent = [], effects = [];
  const emitServer = (name, packet, ack) => {
    assert.equal(intentInFlight(key), true);
    assert.deepEqual(timer.durations(), [8_000], 'timer is installed before emit');
    sent.push({ name, packet, ack });
  };
  const submit = () => emitIntent(emitServer, key, 'purchase-property', payload, {
    onTimeout() {
      assert.equal(intentInFlight(key), false);
      effects.push('timeout');
    },
    onResponse(reply) {
      assert.equal(intentInFlight(key), false);
      assert.deepEqual(timer.durations(), []);
      effects.push(reply);
    },
  });
  assert.equal(submit(), true);
  assert.equal(submit(), false);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].name, 'purchase-property');
  assert.equal(sent[0].packet, payload);
  timer.tick(7_999);
  assert.deepEqual(effects, []);
  timer.tick(1);
  assert.deepEqual(effects, ['timeout']);

  assert.equal(submit(), true);
  assert.equal(sent[1].packet, payload);
  sent[0].ack({ success: true });
  assert.equal(intentInFlight(key), true);
  assert.deepEqual(effects, ['timeout']);
  sent[1].ack(denied);
  sent[1].ack({ success: true });
  timer.tick(8_000);
  assert.deepEqual(effects, ['timeout', denied]);
  assert.equal(effects[1], denied);
});

test('the request helper preserves deadline coercion and cancellation without emitting twice', async t => {
  const timer = clock(t);
  const { emitWithTimeout } = await import('../../public/clientRequestController.js?coercion-fixture');
  const payload = Object.freeze({ requestId: 'already-set' });
  for (const [timeoutMs, expected] of [[undefined, 8_000], [0, 8_000], ['bad', 8_000], [-2, 1_000], [5, 1_000], ['1400', 1_400]]) {
    let lateAck, sends = 0;
    const cancel = emitWithTimeout((name, packet, ack) => {
      assert.equal(name, 'end-turn');
      assert.equal(packet, payload);
      lateAck = ack;
      sends++;
    }, 'end-turn', payload, {
      timeoutMs,
      onTimeout: () => assert.fail('cancelled request must not time out'),
      onResponse: () => assert.fail('cancelled request must ignore a late reply'),
    });
    assert.deepEqual(timer.durations(), [expected]);
    cancel();
    cancel();
    lateAck({ success: false });
    timer.tick(expected);
    assert.equal(sends, 1);
    assert.deepEqual(timer.durations(), []);
  }
});

test('a synchronous ordinary denial releases the intent before callback or retry', async t => {
  const timer = clock(t);
  const { emitIntent, intentInFlight } = await import('../../public/clientRequestController.js?synchronous-fixture');
  const key = 'one-action';
  const value = { success: false, error: 'Not your turn.' };
  const received = [];
  const execute = () => emitIntent((event, packet, ack) => {
    assert.equal(event, 'end-turn');
    assert.deepEqual(packet, { requestId: 'end-1' });
    ack(value);
  }, key, 'end-turn', { requestId: 'end-1' }, {
    onResponse(response) {
      assert.equal(intentInFlight(key), false);
      received.push(response);
    },
  });
  assert.equal(execute(), true);
  assert.equal(execute(), true);
  assert.equal(received[0], value);
  assert.equal(received[1], value);
  assert.deepEqual(timer.durations(), []);
});
