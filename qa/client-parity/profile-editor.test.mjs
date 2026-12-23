import assert from 'node:assert/strict';
import test from 'node:test';
import { createProfileEditor } from '../../public/typed-client/desktop/profileEditor.js';
import { createProfileDesigns } from '../../public/typed-client/desktop/profileDesigns.js';

const noop = () => {};
const profile = { id: 'pf_sample', designName: 'NIGHT GRID', color: '#286ea1', avatarGrid: [['#286ea1', null], [null, null]] };
const freshGrid = () => [[null, null], [null, null]];

function editorFixture({ limited = false, signedIn = false } = {}) {
  const calls = [];
  const status = { textContent: '' };
  const error = { textContent: '' };
  const state = {
    appearance: profile.id, profiles: [structuredClone(profile)], editingProfileId: null, profileDraft: null,
    profileSubject: { name: 'Computer fixture' }, profileTab: 'overview',
    account: signedIn ? { account: { color: '#153c65', avatarGrid: [['#153c65', null], [null, null]] } } : null,
    homeReturnView: 'home',
  };
  const editor = createProfileEditor({
    state, maxProfiles: 4, getDocument: () => ({
      querySelector: selector => selector === '#profile-save-status' ? status : selector === '#error-announcer' ? error : null,
      querySelectorAll: () => [],
    }),
    onNextFrame: run => run(), random: () => 0.1234,
    getProfileById: id => state.profiles.find(p => p.id === id) || null,
    upsertProfile: saved => { calls.push(['upsert', structuredClone(saved)]); return limited ? 'limit' : saved; },
    profileDesignName: design => design.designName, emptyFaceGrid: freshGrid,
    faceGridFromPreset: (_seed, color) => [[color, null], [null, null]],
    cloneFaceGrid: grid => grid.map(row => [...row]),
    saveFaceToAccount: async data => { calls.push(['account face', structuredClone(data)]); return { success: false, error: 'Fixture write rejected' }; },
    renderProfileSummary: noop, renderProfileLibrary: noop, renderProfileEditor: noop, renderAccountPanel: noop,
    closeRoomsModal: () => calls.push(['close rooms']),
    showView: view => calls.push(['view', view]),
    setActiveAppearance: id => calls.push(['active', id]),
    leaveRoomForHome: () => calls.push(['home guard']),
    renderHome: () => calls.push(['home paint']),
    renderSetup: () => calls.push(['setup']),
    renderLobbyRail: () => calls.push(['rail']),
  });
  return { editor, state, status, error, calls };
}

test('existing profile drafts are detached and saving from setup returns to the same setup controls', () => {
  const { editor, state, calls } = editorFixture();
  const saved = state.profiles[0];
  editor.openProfileEditor('setup', saved.id);
  assert.equal(state.profileSubject, null);
  assert.equal(state.profileTab, 'designs');
  assert.equal(state.profileDraft.paintColor, saved.color);
  assert.notEqual(state.profileDraft.grid[0], saved.avatarGrid[0]);
  state.profileDraft.designName = '  NEXT FACE ';
  state.profileDraft.grid[1][1] = '#d74438';
  assert.equal(saved.avatarGrid[1][1], null);
  editor.closeProfileEditor(true);
  assert.equal(state.profileDraft, null);
  assert.equal(state.editingProfileId, null);
  assert.deepEqual(calls, [
    ['close rooms'], ['view', 'profile'],
    ['upsert', { id: saved.id, designName: 'NEXT FACE', color: saved.color, avatarGrid: [['#286ea1', null], [null, '#d74438']] }],
    ['active', saved.id], ['view', 'game'], ['setup'], ['rail'],
  ]);
});

test('a blank signed-in draft falls back to the preset, and an account write failure still uses the existing announcer', async () => {
  const { editor, state, calls, error } = editorFixture({ signedIn: true });
  editor.openProfileEditor('home');
  assert.equal(state.profileDraft.color, '#153c65');
  assert.notEqual(state.profileDraft.grid, state.account.account.avatarGrid);
  state.profileDraft.grid = freshGrid();
  editor.closeProfileEditor(true);
  const saved = calls.find(([kind]) => kind === 'upsert')[1];
  assert.match(saved.id, /^pf_[a-z0-9]{7}$/);
  assert.equal(saved.designName, 'UNTITLED DESIGN');
  assert.deepEqual(saved.avatarGrid, [['#153c65', null], [null, null]]);
  assert.deepEqual(calls.find(([kind]) => kind === 'account face')[1], { color: saved.color, avatarGrid: saved.avatarGrid });
  assert.deepEqual(calls.slice(-2), [['home guard'], ['home paint']]);
  await Promise.resolve();
  assert.equal(error.textContent, 'Fixture write rejected');
});

test('Profile opens on Overview unless the caller names a tab', () => {
  const { editor, state } = editorFixture();
  editor.openProfileEditor('home', profile.id);
  assert.equal(state.profileTab, 'overview');
  editor.openProfileEditor('home', profile.id, 'designs');
  assert.equal(state.profileTab, 'designs');
  editor.openProfileEditor('home');
  assert.equal(state.profileTab, 'overview');
});

test('a rejected local design cap keeps the editor on its unsaved draft', () => {
  const { editor, state, status, calls } = editorFixture({ limited: true });
  editor.openProfileEditor('home');
  const draft = state.profileDraft;
  editor.closeProfileEditor(true);
  assert.equal(state.profileDraft, draft);
  assert.equal(status.textContent, 'You can only save up to 4 designs. Delete one to make room.');
  assert.equal(calls.some(([kind]) => kind === 'active' || kind === 'home guard'), false);
});

test('both view paths use detached tiles and paint without replacing the canvas during a stroke', () => {
  const library = {}, canvas = {}, preview = {}, pixel = { style: {} };
  const nodes = {
    '#profile-library-list': library,
    '#face-canvas': canvas,
    '#profile-preview-av': { closest: () => preview },
    '#face-canvas .face-cell[data-x="1"][data-y="1"]': pixel,
  };
  const saved = { ...structuredClone(profile), ignoredAccountData: 'never show this' };
  const state = {
    profiles: [saved], appearance: saved.id, editingProfileId: saved.id,
    profileDraft: { designName: 'LIVE NAME', color: '#d74438', paintColor: '#f0d9ac', tool: 'paint', grid: freshGrid() },
  };
  const calls = [];
  const view = createProfileDesigns({
    state, maxProfiles: 4,
    getDocument: () => ({ querySelector: selector => nodes[selector] || null }),
    profileDesignName: design => design.designName, escape: String,
    avatarFaceView: (entity, size) => ({ grid: entity.avatarGrid.map(row => [...row]), size }),
    renderClientSlot: (key, node, model) => { calls.push({ key, node, model }); return true; },
    renderProfileSummary: noop,
  });
  view.setFaceFocus(1, 0);
  view.renderProfileEditor();
  const { model: libraryModel } = calls.find(call => call.node === library);
  assert.deepEqual(libraryModel.tiles, [{
    id: 'pf_sample', name: 'LIVE NAME', color: '#d74438', draft: false, selected: true, editing: true,
    face: { grid: freshGrid(), size: 3 },
  }]);
  assert.doesNotMatch(JSON.stringify(libraryModel), /ignoredAccountData/);
  const { model: canvasModel } = calls.find(call => call.node === canvas);
  assert.deepEqual(canvasModel.cells.filter(cell => cell.tabIndex === 0).map(({ x, y }) => [x, y]), [[1, 0]]);
  calls.length = 0;
  view.paintFaceCell(1, 1);
  assert.equal(pixel.style.backgroundColor, '#f0d9ac');
  assert.equal(state.profileDraft.grid[1][1], '#f0d9ac');
  assert.equal(libraryModel.tiles[0].face.grid[1][1], null);
  assert.equal(calls.some(call => call.node === canvas), false, 'keep pointer capture and focus through redraw of the previews');
  assert.equal(calls.find(call => call.node === preview).model.face.grid[1][1], '#f0d9ac');
  state.profileDraft.tool = 'erase';
  view.paintFaceCell(1, 1);
  assert.equal(pixel.style.backgroundImage, '');
  assert.equal(state.profileDraft.grid[1][1], null);
  view.paintFaceCell(99, 99);
});
