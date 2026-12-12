import assert from 'node:assert/strict';
import { createPubSubAdapter, MAX_TOPIC_LENGTH } from './pubsubAdapter.js';

const bus = createPubSubAdapter();
const messages = [];
const unsubscribe = bus.subscribe('room-state', payload => messages.push(payload));
assert.equal(bus.publish('room-state', { roomCode: 'ABC', version: 1 }).delivered, 1);
assert.deepEqual(messages, [{ roomCode: 'ABC', version: 1 }]);
unsubscribe();
assert.equal(bus.publish('room-state', { version: 2 }).delivered, 0);
assert.equal(bus.subscribe('../secret', () => true) instanceof Function, true);
assert.equal(bus.publish('room-state', { value: BigInt(1) }).success, false);
bus.close();
assert.equal(bus.publish('room-state', {}).success, false);

// A repeated unsubscribe must not remove a topic another subscriber re-created.
{
  const adapter = createPubSubAdapter();
  const stale = adapter.subscribe('lobby', () => {});
  stale();
  const live = [];
  adapter.subscribe('lobby', payload => live.push(payload));
  stale();
  assert.equal(adapter.publish('lobby', { n: 1 }).delivered, 1, 'the live subscriber survives a stale second unsubscribe');
  assert.deepEqual(live, [{ n: 1 }]);
  assert.equal(adapter.topicCount(), 1);
}

// Null is a valid payload, and a topic over the limit is rejected, not truncated into another topic.
{
  const adapter = createPubSubAdapter();
  const seen = [];
  adapter.subscribe('nulls', payload => seen.push(payload));
  assert.equal(adapter.publish('nulls', null).success, true);
  assert.equal(adapter.publish('nulls', undefined).delivered, 1);
  assert.deepEqual(seen, [null, null]);
  const prefix = 'a'.repeat(MAX_TOPIC_LENGTH);
  adapter.subscribe(prefix, () => {});
  assert.equal(adapter.publish(`${prefix}-other`, {}).delivered, 0, 'a longer topic does not collide with its prefix');
  assert.equal(adapter.publish(`${prefix}-other`, {}).success, false);
  assert.equal(adapter.subscribe(`${prefix}-other`, () => {}) instanceof Function, true);
  assert.equal(adapter.topicCount(), 2, 'an over-long subscription registers nothing');
}
// Delivery copies and failures stay local to each subscriber.
{
  const adapter = createPubSubAdapter();
  const values = [];
  adapter.subscribe('updates', payload => {
    payload.counter.value = 99;
    throw new Error('test subscriber failed');
  });
  adapter.subscribe('updates', payload => values.push(payload));
  const original = { counter: { value: 1 } };
  assert.deepEqual(adapter.publish('updates', original), { success: true, delivered: 1 });
  assert.deepEqual(values, [{ counter: { value: 1 } }]);
  assert.deepEqual(original, { counter: { value: 1 } });
}

// Oversized payloads don't deliver; closing drops every subscription.
{
  const adapter = createPubSubAdapter();
  const seen = [];
  adapter.subscribe('updates', payload => seen.push(payload));
  assert.equal(adapter.publish('updates', 'x'.repeat(100_001)).success, false);
  assert.deepEqual(seen, []);
  adapter.close();
  adapter.close();
  assert.equal(adapter.topicCount(), 0);
  assert.equal(adapter.publish('updates', null).success, false);
}

console.log('pubsub adapter: 7 passed, 0 failed');
