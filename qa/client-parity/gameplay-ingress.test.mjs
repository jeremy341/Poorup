import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRoomIngress } from '../../public/clientRoomProjection.js';

test('a passive presentation fault cannot consume the applied cache-free snapshot', () => {
  const ingress = createRoomIngress();
  const receivers = [], evidence = [];
  const socket = {
    on(event,receiver) { assert.equal(event,'update-state'); receivers.push(receiver); },
    emit() { assert.fail('an applied snapshot cannot create a socket command'); },
  };
  const entry = snapshot => evidence.push(['entry',snapshot]);
  ingress.bindBoard(socket, { apply:snapshot => evidence.push(['apply',snapshot]) });
  ingress.bindLegacyEntry(socket, entry);
  const first = ingress.observeApplied(() => { throw Error('local presentation listener stopped'); });
  const second = ingress.observeApplied(snapshot => evidence.push(['presentation',snapshot]));
  const warn = console.warn;
  const snapshot = {result:'fixture'};
  try {
    console.warn = (message,error) => { evidence.push(['diagnostic',message,error.message]); };
    for (const receive of receivers) receive(snapshot);
  } finally { console.warn = warn; first(); second(); }
  assert.deepEqual(evidence, [
    ['apply',snapshot], ['entry',snapshot],
    ['diagnostic','Optional board presentation failed.','local presentation listener stopped'],
    ['presentation',snapshot],
  ]);
});
