import assert from 'node:assert/strict';

globalThis.window = { matchMedia: () => ({ matches: false }) };
globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.sessionStorage = { getItem: () => null, setItem() {} };

const { configureSocketListeners } = await import('../public/clientSocketListeners.js');
const { state } = await import('../public/clientState.js');

const handlers = new Map();
const socket = {
  on(event, listener) {
    const listeners = handlers.get(event) || [];
    listeners.push(listener);
    handlers.set(event, listeners);
  },
};

const first = { name: 'SAME NAME', serverId: 'seat-a', textColor: '#112233' };
const sender = { name: 'SAME NAME', serverId: 'seat-b', textColor: '#557788' };
state.players = [first, sender];

const calls = [];
configureSocketListeners(socket, {
  addActivityNotice: text => calls.push(['activity', text]),
  renderAll: () => calls.push(['table redraw']),
  say: (text, author) => calls.push(['chat', text, author]),
  renderChat: () => calls.push(['chat redraw']),
});

function dispatch(event, packet) {
  const handlersForPacket = handlers.get(event);
  assert.equal(handlersForPacket?.length, 1, `${event} must be registered once`);
  handlersForPacket[0](packet);
}

dispatch('system-message', { text: 'The seat reconnected.' });
assert.deepEqual(calls.splice(0), [
  ['activity', 'The seat reconnected.'],
  ['table redraw'],
], 'a system broadcast makes one activity notice and never becomes chat');

dispatch('chat-message', { nickname: 'SAME NAME', senderId: sender.serverId, text: 'Your turn.' });
assert.deepEqual(calls, [
  ['chat', 'Your turn.', sender],
  ['chat redraw'],
], 'the actual registered listener preserves the server seat identity even when nicknames collide');

console.log('PASS system notices route to activity once and chat preserves the sender');
