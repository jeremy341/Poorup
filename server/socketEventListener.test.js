import assert from 'node:assert/strict';
import { createSocketEventListener } from './typed/socketEventListener.js';
const handlers = new Map(), calls = [], socket = {};
let options;
const on = createSocketEventListener({
  socket, peerKey: 'peer', registered: new Set(['durable']),
  createSafeOn: opts => { options = opts; return (event, handler) => handlers.set(event, handler); },
  check: (id, peer) => `${id}:${peer}`,
  noteSocketEvent: (...args) => calls.push(['noted', ...args]),
  actions: { accept: (...args) => calls.push(['accepted', ...args]) },
  isDurable: (event, registered) => registered.has(event),
  instrument: handler => (...args) => { calls.push(['instrumented']); return handler(...args); }
});
const handler = (...args) => calls.push(['handled', ...args]);
on('normal', handler); on('durable', handler);
handlers.get('normal')({ n: 1 }, 'ack');
handlers.get('durable')({ n: 2 }, 'ack');
assert.deepEqual(calls, [['instrumented'], ['handled', {n:1}, 'ack'], ['instrumented'], ['accepted', socket, 'durable', handler, {n:2}, 'ack']]);
assert.equal(options.check('id'), 'id:peer');
options.onAccepted('id', 'event');
assert.deepEqual(calls.at(-1), ['noted', 'id', 'event']);
console.log('socket event registration and durable dispatch passed');
