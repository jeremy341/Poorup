import assert from 'node:assert/strict';
import test from 'node:test';

const home = { dataset: { pageHeader: 'home' }, querySelector: () => null };
const rules = { dataset: { pageHeader: 'rules' }, querySelector: () => ({ dataset: { topSurface: 'rules' } }) };
const ignored = { dataset: { pageHeader: 'not-a-page' } };
const roomHeader = {}, turnLabel = {};
globalThis.window = { matchMedia: () => ({ matches: false }) };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.sessionStorage = { getItem: () => null, setItem() {} };
globalThis.document = {
  querySelector: selector => selector === '#view-game .topnav-group' ? roomHeader
    : selector === '#view-game .topnav-turn' ? turnLabel : null,
  querySelectorAll: selector => selector === 'header[data-page-header]' ? [home, rules, ignored] : [],
};

const desktop = await import('../../public/clientDesktopShell.js');
const nav = await import('../../public/clientTopNavRender.js');
const owner = await import('../../public/typed-client/desktop/topNav.js');
const { installClientRenderers } = await import('../../public/clientRenderer.js');
const { state } = await import('../../public/clientState.js');

test('navigation and connection adapters retain their existing high-level projections and slot targets', () => {
  assert.equal(nav.CONNECTION_COPY, owner.CONNECTION_COPY);
  assert.equal(desktop.updateDesktopNavigation('home', 'rooms'), false, 'stock header remains with legacy fallback');
  assert.equal(desktop.updateDesktopHomeTab('play'), false);
  const headers = [], room = [], turn = [];
  installClientRenderers({
    pageHeader: (target, model) => headers.push([target, model]),
    gameRoomHeader: (target, model) => room.push([target, model]),
    gameTurnLabel: (target, model) => turn.push([target, model]),
  });
  assert.equal(desktop.updateDesktopNavigation('home', 'rooms'), true);
  assert.deepEqual(headers.splice(0), [
    [home, { page: 'home', activeHomeTab: 'rooms', activeSurface: 'home' }],
    [rules, { page: 'rules', activeHomeTab: 'rooms', activeSurface: 'home' }],
  ]);
  assert.equal(desktop.updateDesktopHomeTab('play'), true);
  assert.deepEqual(headers, [
    [home, { page: 'home', activeHomeTab: 'play', activeSurface: undefined }],
    [rules, { page: 'rules', activeHomeTab: 'play', activeSurface: 'rules' }],
  ]);
  assert.equal(desktop.updateDesktopNavigation('unknown', 'play'), false);
  assert.equal(headers.length, 2);

  Object.assign(state, { roomCode: 'HDRPRV', roomVisibility: 'private', boardVariant: 'metro-52',
    connectionStatus: 'reconnecting', players: [{ name: 'NAV QA', online: true }], turnIndex: 0, phase: 'playing' });
  nav.renderTopNav();
  assert.deepEqual(room, [[roomHeader, { publicRoom: false, room: 'HDRPRV', copyLabel: 'Copy room code HDRPRV',
    lobby: 'METRO-52 · HDRPRV', online: 'RECONNECTING…' }]]);
  assert.deepEqual(turn, [[turnLabel, { turn: 'NAV QA' }]]);
  assert.equal(nav.turnTagText(), 'NAV QA');
  state.roomVisibility = 'public';
  state.connectionStatus = 'online';
  nav.renderConnectionStatus();
  assert.deepEqual(room.at(-1), [roomHeader, { publicRoom: true, room: 'PUBLIC', copyLabel: 'Public room',
    lobby: 'METRO-52 · PUBLIC', online: '1 ONLINE' }]);
  assert.equal(turn.length, 1, 'connection refresh does not replace the turn slot');
});
