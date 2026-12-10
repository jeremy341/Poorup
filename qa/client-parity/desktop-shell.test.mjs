import assert from 'node:assert/strict';
import test from 'node:test';
import { bootDesktop, desktopRenderer, startLocalPreviews } from '../../public/typed-client/desktop/boot.js';
import { boardHeaderModel, boardTurnLabel, connectionView } from '../../public/typed-client/desktop/topNav.js';
import { createViewRouter, resolveInitialRoute, startInitialPage } from '../../public/typed-client/desktop/pages.js';
import { renderPageHeaders } from '../../public/typed-client/desktop/headerMarkup.js';
import { asRoomPanel, homeSignalModel, isValidRoomCode, matchedRooms, normalizedAlias, normalizedRoomCode, projectDirectoryRoom } from '../../public/typed-client/desktop/rooms.js';

test('a configured page establishes the renderer default; only loopback can override it for one tab', () => {
  let stored;
  const getSessionStorage = () => ({ getItem: () => stored ?? null, setItem: (_key, value) => { stored = value; } });
  const choose = (hostname, search, pageDefault) => desktopRenderer({ hostname, search, pageDefault, getSessionStorage });
  assert.equal(choose('example.test', '?client=react', undefined), 'legacy');
  assert.equal(choose('example.test', '?client=legacy', 'react'), 'react');
  assert.equal(choose('127.0.0.1', '', undefined), 'legacy');
  assert.equal(choose('[::1]', '?client=react', undefined), 'react');
  assert.equal(choose('localhost', '', undefined), 'react');
  assert.equal(choose('localhost', '?client=legacy', 'react'), 'legacy');
  assert.equal(choose('localhost', '', 'react'), 'legacy');
  assert.equal(choose('127.0.0.1.example.test', '?client=react', undefined), 'legacy');
  assert.equal(desktopRenderer({ hostname: 'localhost', search: '?client=react', getSessionStorage: () => { throw Error('denied'); } }), 'react');
});

test('missing React falls back before one app boot, with the shell inert until its controls bind', async () => {
  const events = [], shell = { inert: false };
  const host = {
    shell,
    chooseRenderer: () => 'react',
    activateReact: async () => {
      events.push('react');
      assert.equal(shell.inert, true);
      throw new Error('module missing');
    },
    bindApplication: async () => { events.push('boot'); assert.equal(shell.inert, true); },
    markReady: actual => events.push(actual),
    warn: (_message, err) => events.push(err.message),
  };
  assert.equal(await bootDesktop(host), 'legacy');
  assert.equal(shell.inert, false);
  assert.deepEqual(events, ['react', 'module missing', 'boot', 'legacy']);
  events.length = 0;
  await assert.rejects(bootDesktop({
    ...host, activateReact: async () => { events.push('react'); },
    bindApplication: async () => { events.push('boot'); throw Error('failed after binding'); },
  }), /failed after binding/);
  assert.equal(shell.inert, false);
  assert.deepEqual(events, ['react', 'boot']);
});

test('React starts 3D dice by default while Parlor and flat-dice comparisons stay local', async () => {
  const events = [];
  const host = {
    hostname: 'poorup.example', search: '',
    activateParlor: async () => { events.push('parlor'); return true; },
    activateDice: async () => { events.push('three'); },
    warn: () => assert.fail('unexpected dice startup error'),
  };
  await startLocalPreviews('legacy', host);
  assert.deepEqual(events, []);
  await startLocalPreviews('react', host);
  assert.deepEqual(events.splice(0), ['three']);
  await startLocalPreviews('react', { ...host, search: '?design=parlor&dice=legacy' });
  assert.deepEqual(events.splice(0), ['three']);
  await startLocalPreviews('react', { ...host, hostname: 'localhost', search: '?design=parlor' });
  assert.deepEqual(events.splice(0), ['parlor', 'three']);
  await startLocalPreviews('react', { ...host, hostname: 'localhost', search: '?design=parlor&dice=legacy' });
  assert.deepEqual(events, ['parlor']);
});

test('startup preserves direct rules chapters, About history, and operator routing ownership', () => {
  assert.deepEqual(resolveInitialRoute({ pathname: '/rules', hash: '#rules-bankruptcy' }), { kind: 'rules', chapter: 'bankruptcy' });
  assert.deepEqual(resolveInitialRoute({ pathname: '/rules', hash: '#not-a-chapter' }), { kind: 'rules', chapter: 'start-here' });
  const events = [];
  const host = {
    location: { pathname: '/about', hash: '' },
    setDocumentMeta: meta => events.push(meta.view), renderAll: () => events.push('paint'),
    initAnalytics: () => false, initAdminAiProvider: () => events.push('provider'),
    openAboutSurface: ({ history }) => events.push('history:' + history), openRulesSurface: section => events.push(section),
    showView: view => events.push('view:' + view), openCardPreviewFromUrl: () => events.push('card'), openSurfaceFromUrl: () => events.push('rail'),
  };
  startInitialPage(host);
  assert.deepEqual(events, ['home', 'paint', 'history:false']);
  events.length = 0;
  startInitialPage({ ...host, location: { pathname: '/admin/analytics', hash: '' }, initAnalytics: () => true });
  assert.deepEqual(events, ['analytics', 'paint', 'provider']);
  events.length = 0;
  startInitialPage({ ...host, location: { pathname: '/', hash: '' } });
  assert.deepEqual(events, ['home', 'paint', 'view:home', 'card', 'rail']);
});

test('view transitions retain lifecycle ordering and refuse unknown views', () => {
  const events = [];
  const emit = key => () => events.push(key);
  const route = createViewRouter({
    clearProfileSubject: emit('clear profile'), closeHeaderMenus: emit('close settings'),
    isNightShiftActive: () => true, stopNightShift: emit('stop patrol'),
    closePanelMenu: options => events.push(options.restore ? 'wrong restore' : 'close panels'),
    paintView: view => events.push(view), syncGlobalNavigation: emit('highlight'),
    syncAboutNavigation: emit('history'), setViewMeta: emit('meta'),
    scrollToTop: emit('scroll'), syncSurfaceA11y: emit('a11y'),
    startHomeClock: emit('start clock'), scheduleHomeHelicopter: emit('schedule helicopter'),
    stopHomeClock: emit('stop clock'), stopHomeHelicopter: emit('stop helicopter'),
    syncHomeMusic: emit('music'), syncRoomPresenceUi: emit('presence'),
  });
  assert.equal(route('unknown'), false);
  assert.deepEqual(events, []);
  assert.equal(route('game'), true);
  assert.deepEqual(events, ['clear profile', 'close settings', 'stop patrol', 'game', 'highlight', 'history', 'meta', 'scroll',
    'a11y', 'stop clock', 'stop helicopter', 'music', 'presence']);
  events.length = 0;
  assert.equal(route('home'), true);
  assert.deepEqual(events, ['clear profile', 'close settings', 'close panels', 'home', 'highlight', 'history', 'meta', 'scroll',
    'a11y', 'start clock', 'schedule helicopter', 'music', 'presence']);
});

test('board header preserves public/private intent, connection status, and safe turn presentation', () => {
  const state = { roomCode: 'QA2WEB', roomVisibility: 'private', boardVariant: 'metro-52',
    players: [{ name: 'ALEX', online: true }, { name: 'MORGAN', online: false }], phase: 'playing', turnIndex: 1 };
  assert.deepEqual(boardHeaderModel(state, connectionView('online')), {
    publicRoom: false, room: 'QA2WEB', copyLabel: 'Copy room code QA2WEB', lobby: 'METRO-52 · QA2WEB', online: '1 ONLINE',
  });
  assert.deepEqual(boardHeaderModel({ ...state, roomVisibility: 'public' }, connectionView('reconnecting')), {
    publicRoom: true, room: 'PUBLIC', copyLabel: 'Public room', lobby: 'METRO-52 · PUBLIC', online: 'RECONNECTING…',
  });
  assert.equal(boardTurnLabel(state), 'MORGAN');
  assert.equal(boardTurnLabel({ ...state, turnIndex: 10 }), 'SYNCING');
  assert.equal(boardTurnLabel({ ...state, phase: 'lobby' }), 'LOBBY');
  assert.equal(boardTurnLabel({ ...state, phase: 'setup' }), 'SETUP');
});

test('typed directory preserves filtering, code and alias normalization, room tab labels, and guest identity', () => {
  const rows = [
    { roomId: 'pub', name: 'Open table', visibility: 'public', code: 'PUBLIC', seats: 1, cap: 2 },
    { roomId: 'priv', name: 'Private club', visibility: 'private', code: 'CLOSED', seats: 2, cap: 2, state: 'live', privateWireField: 'ignored' },
  ];
  assert.deepEqual(matchedRooms(rows, 'all', '  CLOSED  '), [rows[1]]);
  assert.deepEqual(matchedRooms(rows, 'all', 'PUBLIC'), []);
  assert.deepEqual(matchedRooms(rows, 'open', ''), [rows[0]]);
  assert.deepEqual(matchedRooms(rows, 'live', ''), [rows[1]]);
  assert.equal(projectDirectoryRoom(rows[1]).privateWireField, undefined);
  assert.equal(asRoomPanel('invalid'), null);
  assert.equal(asRoomPanel('join'), 'join');
  assert.equal(normalizedRoomCode(' a-B z12q9 '), 'ABZ12Q');
  assert.equal(isValidRoomCode('ABZ12Q'), true);
  assert.equal(normalizedAlias('ALEX 😀 123456789'), 'ALEX  123456');
  assert.equal(homeSignalModel({ status: 'online', directoryLoaded: true, directoryLoading: true, directoryCount: 1 }).lobbies.value, '1 LOBBY');
  assert.equal(homeSignalModel({ status: 'offline', directoryLoaded: false, directoryLoading: false, directoryCount: 0 }).entry.signedIn, false);
});

test('SSR page headers still include route-specific audio, settings, and visible navigation', () => {
  const ssr = renderPageHeaders('<header data-page-header="home">old</header><header data-page-header="about">old</header>');
  assert.match(ssr, /id="home-nav" data-global-nav aria-label="Parlor navigation"/);
  assert.match(ssr, /data-about-back aria-label="Back to the previous view"/);
  assert.match(ssr, /id="about-music-toggle-btn"/);
  assert.doesNotMatch(ssr, />old</);
});
