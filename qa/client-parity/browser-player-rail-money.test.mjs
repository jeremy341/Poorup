import assert from 'node:assert/strict';
import test from 'node:test';
import { formatMoney } from '../../public/clientMoney.js';

test('shared cash formatting keeps its fixed locale, order of signs, rounding and Number coercion', () => {
  for (const [value, expected] of [
    [1500, '$1,500'], ['-45', '-$45'], [1_234_567.89, '$1,234,567.89'],
    [-0, '$0'], [-0.0001, '-$0'], [0.0001, '$0'], [1.2346, '$1.235'],
    [NaN, '$0'], [Infinity, '$0'], [-Infinity, '$0'], [null, '$0'], [undefined, '$0'],
    [true, '$1'], ['  -2.25  ', '-$2.25'], ['1,000', '$0'], [10n, '$10'],
    [{ valueOf: () => -1000 }, '-$1,000'],
  ]) assert.equal(formatMoney(value), expected);
  assert.throws(() => formatMoney(Symbol('fixture')), TypeError);
  const marker = new Error('ordinary coercion failure');
  assert.throws(() => formatMoney({ valueOf() { throw marker; } }), error => error === marker);
  const original = Number.prototype.toLocaleString;
  const calls = [];
  try {
    Number.prototype.toLocaleString = function (locale) {
      calls.push([Number(this), locale]);
      return original.call(this, locale);
    };
    assert.equal(formatMoney(-10), '-$10');
    assert.deepEqual(calls, [[10, 'en-US']]);
  } finally {
    Number.prototype.toLocaleString = original;
  }
});

test('the public rail adapter keeps legacy cash, role and labels until its registered renderer owns the same list', async () => {
  let writes = 0, content = '', fallbackClockReads = 0;
  const list = {
    firstChild: null,
    lastChild: null,
    querySelector: () => null,
    get innerHTML() { return content; },
    set innerHTML(html) { writes++; content = html; },
  };
  const globals = {
    document: { querySelector: selector => selector === '#player-list' ? list : null },
    window: { matchMedia: () => ({ matches: false }) },
    localStorage: { getItem: () => null, setItem() {} },
    sessionStorage: { getItem: () => null },
  };
  const saved = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.assign(globalThis, globals);
  try {
    const { state } = await import('../../public/clientState.js');
    const { installClientRenderers } = await import('../../public/clientRenderer.js');
    const { configurePlayerRail, renderPlayers } = await import('../../public/clientPlayerRail.js');
    const { PLAYER_RAIL_MARKS } = await import('../../public/playerRailMarks.js');
    assert.throws(() => renderPlayers(), TypeError, 'configuration remains required before rendering');
    Object.assign(state, {
      phase: 'lobby', hostId: 'owner-seat', turnIndex: 0, settings: { ...state.settings, maxPlayers: 3 },
      players: [
        { id: 'p1', serverId: 'owner-seat', name: 'ION & EMBER', online: true, isHost: false, cash: 1500, visualCash: 1200, color: '#286ea1' },
        { id: 'p2', serverId: 'guest-seat', name: 'RIVER', online: true, cash: -45, color: '#d74438', presence: { state: 'inactive', inactiveUntil: 31_000 } },
      ],
    });
    configurePlayerRail({ currentServerTime: () => { fallbackClockReads++; return 1000; } });
    assert.equal(renderPlayers(), undefined);
    assert.equal(writes, 1);
    assert.equal(fallbackClockReads, 1);
    assert.match(content, /data-player-id="owner-seat" aria-label="Open player card for ION &amp; EMBER"/);
    assert.match(content, /player-row-tag-host t-micro">HOST</);
    assert.ok(content.includes(`$${(1200).toLocaleString()}</div>`));
    assert.ok(content.includes(`$${(-45).toLocaleString()}</div>`), 'the rail does not adopt the separate fixed-locale formatter');
    assert.match(content, /data-add-computer/);
    assert.doesNotMatch(content, /role="timer"/);

    state.phase = 'playing';
    state.turnIndex = 1;
    renderPlayers();
    assert.equal(writes, 2);
    assert.match(content, /class="player-row player-row-action is-active"[^>]+data-player-id="guest-seat"/);
    assert.match(content, /data-timer-player="guest-seat" data-urgent="true" role="timer"/);
    assert.match(content, />0:30<\/span>/);
    assert.doesNotMatch(content, /player-row-tag-host|data-add-computer/);

    const frames = [];
    installClientRenderers({ players(target, model) { frames.push([target, model]); } });
    const updatedClock = () => 10_000;
    configurePlayerRail({ currentServerTime: updatedClock });
    assert.equal(renderPlayers(), undefined);
    assert.equal(writes, 2, 'renderer ownership bypasses the legacy HTML writer');
    assert.equal(fallbackClockReads, 2);
    assert.equal(frames.length, 1);
    const [target, model] = frames[0];
    assert.equal(target, list);
    assert.equal(model.marks, PLAYER_RAIL_MARKS);
    assert.equal(model.now, updatedClock);
    assert.equal(model.formatTime(31_000 - model.now()), '0:21');
    assert.equal(model.addSeat, false);
    assert.deepEqual(model.players.map(({ id, name, active, status, cash, role, timer }) => ({ id, name, active, status, cash, role, timer })), [
      { id: 'owner-seat', name: 'ION & EMBER', active: false, status: 'YOU', cash: (1200).toLocaleString(), role: null, timer: null },
      { id: 'guest-seat', name: 'RIVER', active: true, status: 'ONLINE', cash: (-45).toLocaleString(), role: null, timer: { playerId: 'guest-seat', deadline: 31_000 } },
    ]);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
