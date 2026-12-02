import assert from 'node:assert/strict';
import test from 'node:test';
import { createInactivityUi } from '../../public/clientInactivityUi.js';

test('React owns the countdown while the existing announcer still reports only transitions', () => {
  const region = { textContent: '' };
  const ui = createInactivityUi({
    listHost: null,
    announcementHost: region,
    now: () => 10_000,
    schedule() { assert.fail('Announcer must not create a second timer'); },
  });
  const guest = { name: 'Morgan', serverId: 'seat2', presence: { state: 'inactive', inactiveUntil: 30_000 } };
  ui.update([guest],10_000);
  assert.equal(region.textContent,'Morgan is inactive');
  region.textContent='';
  ui.update([guest],11_000);
  assert.equal(region.textContent,'');
  ui.update([],12_000);
  assert.equal(region.textContent,'Morgan is active again');
  ui.destroy();
  assert.equal(region.textContent,'');
});
