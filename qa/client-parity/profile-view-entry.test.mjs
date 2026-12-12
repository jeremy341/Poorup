import assert from 'node:assert/strict';
import test from 'node:test';

const resumeVisibility = [];
const resume = { classList: {
  toggle(name, hidden) {
    assert.equal(name, 'is-hidden');
    resumeVisibility.push(hidden);
  },
} };
globalThis.window = { matchMedia: () => ({ matches: false }) };
globalThis.document = {
  querySelector: selector => selector === '#resume-btn' ? resume : null,
  querySelectorAll: () => [],
};
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.sessionStorage = { getItem: () => null, setItem() {} };

const profile = await import('../../public/clientProfileRender.js');
const history = await import('../../public/clientProfileHistory.js');
const details = await import('../../public/clientProfileHistoryDetails.js');
const statistics = await import('../../public/clientProfileStatistics.js');
const { state } = await import('../../public/clientState.js');

test('Profile and its compatibility modules share the same history and statistics functions', () => {
  for (const name of [
    'profileHistoryToggleAccessibleName', 'profileHistoryRowHTML', 'setProfileHistoryExpanded',
    'selectProfileHistoryDetailTab', 'profileHistorySummary', 'filterProfileHistory',
    'profileHistoryCountLabel', 'historyPanelHTML', 'setProfileHistoryFilter',
    'setAllProfileHistoryRowsExpanded', 'renderProfileHistory', 'historyNetWorthChartSpec',
  ]) assert.equal(profile[name], history[name], name);
  for (const [name, value] of Object.entries(details)) assert.equal(value, history[name], name);
  for (const name of ['formatStatDate', 'profileStatisticsHTML', 'renderProfileStatistics']) {
    assert.equal(profile[name], statistics[name], name);
  }
});

test('Account, Home and Design rendering see the late Profile hook registration and partial replacements', () => {
  profile.renderAccountPanel();
  profile.applyProfileToHomeUI();
  assert.deepEqual(resumeVisibility, [true], 'before bootstrap there is no saved table');

  const calls = [];
  profile.configureProfileRender({
    renderAchievements: () => calls.push('achievement display'),
    loadSavedGame: () => { calls.push('saved table'); return { roomCode: 'LOCAL1' }; },
    renderHomeSignals: () => calls.push('home status'),
  });
  profile.renderAccountPanel();
  profile.applyProfileToHomeUI();
  assert.deepEqual(calls.splice(0), ['achievement display', 'saved table', 'home status']);
  assert.deepEqual(resumeVisibility, [true, false]);

  profile.configureProfileRender({ renderAchievements: () => calls.push('new achievement display') });
  state.profileDraft = { designName: 'QA DRAFT', color: '#286ea1', grid: [[null]], tool: 'paint', paintColor: '#cfa75f' };
  profile.paintFaceCell(0, 0);
  assert.equal(state.profileDraft.grid[0][0], '#cfa75f');
  profile.applyProfileToHomeUI();
  assert.deepEqual(calls, ['new achievement display', 'saved table', 'home status']);
  assert.deepEqual(resumeVisibility, [true, false, false]);
});
