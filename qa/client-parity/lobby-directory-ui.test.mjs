import assert from 'node:assert/strict';
import test from 'node:test';
import { createLobbyUi } from '../../public/typed-client/desktop/lobbyUi.js';
import { createRoomsUi } from '../../public/typed-client/desktop/roomsUi.js';

const noop = () => {};

test('setup-only changes reach the room without saving the account, while the active design persists normally', async () => {
  const calls = [];
  let setup;
  const state = { appearance: 0, tableAppearanceOverride: null, profiles: [], account: { account: {} },
    players: [], phase: 'setup', alias: 'LOCAL QA', settings: { bots: 0, maxPlayers: 4 } };
  const doc = { querySelector: () => null, activeElement: null };
  const lobby = createLobbyUi({
    state, getDocument: () => doc, escape: String, hasClientRenderer: () => false, renderClientSlot: () => false,
    activeAppearance: () => state.tableAppearanceOverride ?? state.appearance,
    getAppearanceMeta: choice => ({ color: choice === 1 ? '#010101' : '#020202' }),
    saveActiveDesignId: choice => calls.push(['save', choice]),
    syncLocalAppearance: () => calls.push(['local']),
    applyProfileToHomeUI: () => calls.push(['home']),
    renderAccountPanel: () => calls.push(['account']),
    renderProfileLibrary: () => calls.push(['library']),
    renderSetup: () => calls.push(['setup']),
    bindSetupControls: controls => { setup = controls; },
    accountAppearancePayload: choice => { calls.push(['payload', choice]); return { color: '#ffc000', avatarGrid: [] }; },
    saveFaceToAccount: async face => { calls.push(['face', face]); return { success: false, error: 'Ordinary refusal' }; },
    warn: (...args) => calls.push(['warn', ...args]),
  });
  lobby.configureLobbyUi({
    renderPlayers: () => calls.push(['players']),
    emitServer: (event, payload) => calls.push([event, payload]),
  });
  lobby.bindLobbyUi();
  assert(setup);
  setup.setTableAppearanceOverride(1);
  assert.equal(state.tableAppearanceOverride, 1);
  assert.equal(state.appearance, 0);
  assert.deepEqual(calls, [
    ['local'], ['players'], ['setup'],
    ['set-player-appearance', { nickname: 'LOCAL QA', color: '#010101', avatarGrid: null }],
  ]);
  setup.clearTableAppearanceOverride();
  assert.equal(state.tableAppearanceOverride, null);
  assert.deepEqual(calls.slice(4), [
    ['local'], ['players'], ['setup'],
    ['set-player-appearance', { nickname: 'LOCAL QA', color: '#020202', avatarGrid: null }],
  ]);
  lobby.setActiveAppearance(1);
  assert.equal(state.appearance, 1);
  await Promise.resolve();
  assert.deepEqual(calls.slice(8), [
    ['save', 1], ['local'], ['home'], ['account'], ['library'], ['payload', 1],
    ['face', { color: '#ffc000', avatarGrid: [] }],
    ['warn', 'Could not save your face to the account:', 'Ordinary refusal'],
  ]);
});

test('Home paints every existing skyline layer using the current theme on each render', () => {
  const skyline = ['#home-skyline', '#home-skyline-copy', '#home-skyline-copy-2', '#home-skyline-copy-3'];
  const elements = new Map(skyline.map((selector, index) => [selector, { index }]));
  const state = { themeId: 'original', phase: 'home', connectionStatus: 'offline' };
  const calls = [];
  const rooms = createRoomsUi({
    state, getDocument: () => ({ querySelector: selector => elements.get(selector) ?? null }),
    escape: String, setText: noop, hasClientRenderer: () => false, renderSlot: () => false,
    updateDesktopNavigation: () => true, updateDesktopHomeTab: () => true,
    getTheme: id => ({ skyline: { home: [[0, 0, 1, 2]] }, palette: { far: id } }),
    paintSkyline: (node, art, palette) => calls.push([node.index, art, palette.far]),
    renderHomeLocalTime: noop, renderPatrolHud: noop, renderConnectionStatus: noop,
    renderAccountPanel: noop, applyProfileToHomeUI: noop, hydrateSprites: noop,
  });
  rooms.renderHome();
  state.themeId = 'winter';
  rooms.renderHome();
  assert.deepEqual(calls, ['original', 'winter'].flatMap(theme => [...elements.values()].map(({ index }) => [index, [[0, 0, 1, 2]], theme])));
});
