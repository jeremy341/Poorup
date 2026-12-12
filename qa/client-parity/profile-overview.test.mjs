import assert from 'node:assert/strict';
import test from 'node:test';
import { createProfileOverview } from '../../public/typed-client/desktop/profileOverview.js';
import { createComputerProfile } from '../../public/typed-client/desktop/computerProfile.js';

function node(id = '') {
  const values = new Map(), classes = new Set();
  return {
    id, dataset: {}, disabled: false, value: '', innerHTML: '', textContent: '', values, classes,
    classList: { toggle(className, active) { if (active) classes.add(className); else classes.delete(className); } },
    replaceChildren(text) { this.textContent = text; },
    setAttribute(key, value) { values.set(key, value); },
    removeAttribute(key) { values.delete(key); },
    focus(opts) { this.focused = opts; },
  };
}

function fixture({ react = true } = {}) {
  const names = ['#view-profile', '#profile-main > .profile-hero', '#profile-overview-mode', '#profile-overview-status', '#profile-overview-sync',
    '#profile-overview-avatar', '#profile-hero-avatar', '#profile-hero-name', '#profile-hero-handle', '#account-guest-state', '#account-signed-state', '#account-panel-badge', '#account-panel-title', '#account-edit-btn',
    '#home-alias', '#home-alias-error', '#home-alias-form', '#resume-btn', '#chair-name', '#chair-avatar'];
  const nodes = Object.fromEntries(names.map(name => [name, node()]));
  const globalName = node(), globalAvatar = node();
  const tabs = ['overview', 'stats', 'designs', 'history', 'achievements', 'account'].map(key => {
    const tab = node('profile-tab-' + key);
    tab.dataset.profileTab = key;
    return tab;
  });
  const panels = tabs.map(tab => node('profile-panel-' + tab.dataset.profileTab));
  const account = {
    username: 'test_owner', displayName: 'Owner Ada', color: '#333333', avatarGrid: [['#333333']],
    stats: { gamesPlayed: '6', wins: 3, bankruptcies: 1 }, passwordHash: 'DO-NOT-PROJECT',
  };
  const draft = { designName: 'Drafting', color: '#555555', grid: [['#555555']], tool: 'paint', paintColor: '#555555' };
  const saved = { id: 'pf_qatest', designName: 'Saved', color: '#444444', avatarGrid: [['#444444']] };
  const state = {
    account: { account }, alias: 'Local Ada', appearance: saved.id, profileDraft: draft,
    connectionStatus: 'reconnecting', sound: false, music: false, profileTab: 'overview',
  };
  const lists = {
    '[data-global-you-name]': [globalName],
    '[data-global-you-avatar]': [globalAvatar],
    '#profile-tabs [data-profile-tab]': tabs,
    '#view-profile .profile-tab-panel': panels,
  };
  const heroes = [], rights = [], refresh = [], lookups = [];
  let resume = true;
  const controller = createProfileOverview({
    state, getDocument: () => ({ querySelector: key => nodes[key] || null, querySelectorAll: key => lists[key] || [], createTextNode: String }),
    getProfileById: id => { lookups.push(id); return id === saved.id ? saved : null; }, getAppearanceMeta: () => ({ color: '#222222', label: 'PRESET' }),
    profileDesignName: design => design.designName,
    spriteFromGrid: (grid, size) => `grid:${grid[0][0]}:${size}`, avatarHTML: ({ color }, size) => `avatar:${color}:${size}`,
    avatarFaceView: ({ avatarGrid, color }, size) => ({ grid: avatarGrid || [[color]], size }),
    hasClientRenderer: () => react,
    renderClientSlot: (key, root, bits) => { assert.equal(key, 'profileHeader'); assert.equal(root, nodes['#profile-main > .profile-hero']); heroes.push(bits); return true; },
    renderProfileStatistics: () => refresh.push('stats'), renderProfileHistory: () => refresh.push('history'),
    renderAchievements: () => refresh.push('achievements'), renderAccountRights: source => rights.push(source),
    renderHomeSignals: () => refresh.push('home'), loadSavedGame: () => resume,
  });
  return { controller, state, account, saved, nodes, tabs, panels, globalName, globalAvatar, heroes, rights, refresh, lookups, setResume: value => { resume = value; } };
}

test('overview projects the active draft for its hero but only a saved design for the shared home display', () => {
  const { controller, state, nodes, globalName, globalAvatar, heroes, refresh, setResume } = fixture();
  controller.renderProfileSummary();
  assert.equal(heroes[0].name, 'OWNER ADA');
  assert.equal(heroes[0].handle, '@test_owner · DRAFTING');
  assert.equal(heroes[0].stats.rate, '50%');
  assert.equal(heroes[0].face.grid[0][0], '#555555');
  assert.equal(nodes['#profile-overview-status'].textContent, 'RECONNECTING…');
  assert.doesNotMatch(JSON.stringify(heroes[0]), /DO-NOT-PROJECT|passwordHash/);
  controller.applyProfileToHomeUI();
  assert.equal(globalName.textContent, 'Owner Ada');
  assert.equal(globalAvatar.innerHTML, 'grid:#444444:3');
  assert.equal(nodes['#chair-avatar'].innerHTML, 'grid:#444444:4');
  assert.equal(nodes['#home-alias-form'].classes.has('is-hidden'), true);
  assert.deepEqual(refresh, ['stats', 'history', 'achievements', 'home']);
  state.profileDraft = state.account = null;
  state.alias = '    ';
  assert.equal(controller.requireGuestAlias(), false);
  assert.deepEqual(nodes['#home-alias'].focused, { preventScroll: true });
  assert.equal(nodes['#home-alias'].values.get('aria-describedby'), 'home-alias-error');
  setResume(false);
  state.alias = 'Local Ada';
  controller.applyProfileToHomeUI();
  assert.equal(nodes['#home-alias'].values.has('aria-describedby'), false);
  assert.equal(nodes['#resume-btn'].classes.has('is-hidden'), true);
  assert.equal(nodes['#home-alias-form'].classes.has('is-hidden'), false);
  assert.equal(controller.requireGuestAlias(), true);
});

for (const react of [false, true]) {
  test('overview fallback and computer identity stay separate from saved home appearance (' + (react ? 'React' : 'legacy') + ')', () => {
    const { controller, state, saved, nodes, globalAvatar, heroes, lookups } = fixture({ react });
    state.profileDraft = { ...state.profileDraft, grid: null, color: '' };
    controller.renderProfileSummary();
    assert.equal(nodes['#profile-overview-avatar'].innerHTML, 'grid:#333333:5');
    assert.deepEqual(lookups, [], 'even a draft without its own pixels does not read the saved design');
    if (react) {
      assert.equal(heroes.at(-1).handle, '@test_owner · DRAFTING');
      assert.equal(heroes.at(-1).face.grid[0][0], '#333333');
    } else {
      assert.equal(nodes['#profile-hero-handle'].textContent, '@test_owner · DRAFTING');
      assert.equal(nodes['#profile-hero-avatar'].innerHTML, 'grid:#333333:6');
    }

    state.profileSubject = { name: 'Dice Goblin', difficulty: 'house', gamesPlayed: 8, wins: 2 };
    controller.renderProfileSummary();
    assert.equal(nodes['#profile-overview-avatar'].innerHTML, 'avatar:#286ea1:5');
    assert.deepEqual(lookups, []);
    const heading = react ? heroes.at(-1).handle : nodes['#profile-hero-handle'].textContent;
    assert.equal(heading, 'COMPUTER · HOUSE');
    assert.doesNotMatch(JSON.stringify(react ? heroes.at(-1) : nodes['#profile-hero-handle']), /test_owner|DO-NOT-PROJECT/);

    saved.avatarGrid = null;
    controller.applyProfileToHomeUI();
    assert.equal(globalAvatar.innerHTML, 'avatar:#444444:3', 'home uses the saved design without falling through to account pixels');
    assert.deepEqual(lookups, [saved.id]);
  });
}

test('a pending account disables the other tabs, and restoration releases the lock without replacing state', () => {
  const { controller, state, account, nodes, tabs, panels, rights } = fixture();
  account.accountDeactivated = true;
  controller.renderAccountPanel();
  assert.equal(state.profileTab, 'account');
  assert.equal(nodes['#account-edit-btn'].disabled, true);
  assert.equal(nodes['#account-panel-badge'].textContent, 'DELETION PENDING');
  assert.deepEqual(tabs.map(tab => tab.disabled), [true, true, true, true, true, false]);
  assert.deepEqual(panels.map(panel => panel.classes.has('is-hidden')), [true, true, true, true, true, false]);
  assert.equal(rights[0], account, 'rights controller still receives the owner record, not a React view model');
  account.accountDeactivated = false;
  controller.renderAccountPanel();
  assert.equal(nodes['#account-edit-btn'].disabled, false);
  assert.equal(nodes['#account-panel-badge'].textContent, 'ACCOUNT ACTIVE');
  assert(tabs.every(tab => !tab.disabled && !tab.values.has('aria-disabled')));
});

test('computer profile opening emits the same persona request and separates official records from failures', () => {
  const calls = [];
  let reply;
  const { openComputerProfile } = createComputerProfile({
    emit: (event, payload, callback) => { calls.push([event, payload]); reply = callback; },
    notice: message => calls.push(['notice', message]), showProfile: subject => calls.push(['show', subject]),
  });
  openComputerProfile('dice-goblin');
  assert.deepEqual(calls, [['get-computer-profile', { personaId: 'dice-goblin' }]]);
  reply({ success: false, error: 'Computer player not found.' });
  assert.deepEqual(calls.at(-1), ['notice', 'Computer player not found.']);
  openComputerProfile('dice-goblin');
  reply({ success: true, profile: { id: 'dice-goblin', name: 'Dice Goblin', difficulty: 'house', gamesPlayed: '4', unlocked: [{ achievementId: 'first-deed' }], secret: 'private' }, matches: [{ completedAt: null, placement: 2, players: 2 }] });
  assert.deepEqual(calls.at(-1), ['show', {
    id: 'dice-goblin', name: 'Dice Goblin', difficulty: 'house', gamesPlayed: 4, wins: 0,
    unlockedIds: new Set(['first-deed']), matches: [{ completedAt: null, placement: 2, players: 2 }],
  }]);
});
