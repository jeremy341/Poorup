import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as engine from '../../public/clientSprites.js';
import { faceVariants, glyphVariants, hydratedVariants, spriteNames } from './sprite-vectors.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
// These hashes are the original public module's outputs from commit `5d04f566`, the
// before checkout, not normalized markup re-created by the new renderer.
const original = {
  glyphs: 'e597d6e29eb701af3304d471d6409d7ad395e2680de245c44f2c4d34f2ba725f',
  faces: 'f16be0658f38f43d537c499b1520bf8e31c01a689e6c027f684ba622ed4976a1',
  hydration: 'f1a63e1758a8c0126dd788e315cf88983630ea86dc08f4455f530fce73b4b1ff',
};

test('all 39 legacy glyphs retain the original SVG bytes, sizes and theme tokens', () => {
  const js = readFileSync(new URL('../../public/clientSprites.js', import.meta.url), 'utf8');
  assert.match(js, /Generated from client-ts\/clientSprites\.ts\./);
  assert.equal(spriteNames.length, 39);
  assert.equal(digest(glyphVariants(engine)), original.glyphs);
  assert.equal(engine.spriteHTML('unknown-glyph'), '');
  assert.match(engine.spriteHTML('board-pawn', 2), /var\(--piece-color\)/);
});

test('preset, custom, numeric legacy ink and building geometry keep their original projections', () => {
  const faces = faceVariants(engine);
  assert.equal(digest(faces), original.faces);
  assert.equal(faces.svg, faces.custom);
  assert.match(faces.svg, /fill="9"/);
  assert.doesNotMatch(faces.svg, /not-a-hex/);
  assert.equal(faces.blank.length, 8);
  assert(faces.blank.every(row => row.length === 8 && row.every(cell => cell === null)));
  const grid = [['#Ab0142', null], [null, 1]];
  const clone = engine.avatarFaceView({ avatarGrid: grid }).grid;
  assert.notEqual(clone, grid);
  assert.notEqual(clone[0], grid[0]);
  clone[0][0] = '#000000';
  assert.equal(grid[0][0], '#Ab0142');
});

test('sprite data attributes hydrate once and keep unknown and already mounted markup', () => {
  const variants = hydratedVariants(engine);
  assert.equal(digest(variants), original.hydration);
  assert.equal(variants.first[0].innerHTML, variants.repeat[0].innerHTML);
  assert.equal(variants.repeat[6].innerHTML, 'retain unknown');
  assert.equal(variants.repeat[7].innerHTML, 'already hydrated');
});
