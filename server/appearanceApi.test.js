import assert from 'node:assert/strict';
import test from 'node:test';
import { APPEARANCE_PRESET_COLORS, AVATAR_GRID_ERROR, appearanceApi, faceSignature, isValidAvatarGrid, resolveFreeAppearanceColor } from './appearanceApi.js';

const [red, blue] = APPEARANCE_PRESET_COLORS;
const seat = (color, avatarGrid, patch = {}) => ({ color, avatarGrid, nickname: 'Fixture Seat', ...patch });

test('appearance lookup uses both color and face and keeps the original fallback order', () => {
  const custom = '#8844aa';
  const look = [['#abcdef']];
  const occupied = [seat(custom.toUpperCase(), [['#ABCDEF']]), seat(red, null)];
  assert.equal(resolveFreeAppearanceColor(occupied, custom, null, look), blue);
  assert.equal(resolveFreeAppearanceColor(occupied, custom, null, [['#654321']]), custom);
  assert.equal(resolveFreeAppearanceColor(occupied, custom, occupied[0], look), custom);
  assert.equal(resolveFreeAppearanceColor([seat(custom, look, { disconnected: true })], custom, null, look), custom);
  assert.equal(resolveFreeAppearanceColor([seat(custom, look, { bankrupt: true })], custom, null, look), custom);
  assert.equal(resolveFreeAppearanceColor(APPEARANCE_PRESET_COLORS.map(color => seat(color, null)), red), red);
  assert.equal(resolveFreeAppearanceColor(occupied, null), null);
  assert.equal(faceSignature([['#ABCDEF', null, 0]]), faceSignature([['#abcdef', null, 0]]));
  assert.equal(faceSignature([[0, null]]), 'generic');
});

test('the appearance mixin maintains rejection order and freezes only the name in a live round', () => {
  const host = seat(red, [['#ffffff']], { nickname: 'Fixture Host' });
  const guest = seat(red, [['#000000']], { nickname: 'Fixture Guest' });
  const game = { ...appearanceApi, getPlayerBySocket: id => id === 'guest' ? guest : null, players: [host, guest], started: false };
  assert.deepEqual(game.setPlayerAppearance('missing', { avatarGrid: {} }), { success: false, error: 'Player not found.' });
  assert.deepEqual(game.setPlayerAppearance('guest', { avatarGrid: {}, nickname: 10 }), { success: false, error: AVATAR_GRID_ERROR });
  assert.deepEqual(game.setPlayerAppearance('guest', { avatarGrid: [['#FFFFFF']], nickname: 'Fixture Host' }),
    { success: false, error: 'That icon is already taken at this table.' });
  assert.deepEqual(guest, seat(red, [['#000000']], { nickname: 'Fixture Guest' }));
  assert.equal(isValidAvatarGrid([[1, 0], [0, 1]]), true);
  assert.equal(isValidAvatarGrid([['red']]), false);
  assert.equal(game.setPlayerAppearance('guest', { nickname: 'Fresh Fixture', avatarGrid: [[1, 0], [0, 1]] }).success, true);
  assert.equal(guest.nickname, 'Fresh Fixture');
  game.started = true;
  assert.deepEqual(game.setPlayerAppearance('guest', { nickname: 'Fixture Host', color: blue, avatarGrid: null }), { success: true });
  assert.deepEqual(guest, seat(blue, null, { nickname: 'Fresh Fixture' }));
});
