import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DIE_RADIUS, makeDieGeometry } from '../../public/dice/die-geometry.js';
import * as motion from '../../public/dice/motion.js';
import { describeDieGeometry, describeNativeMotion } from '../v2-dice/physics-fixture.mjs';

test('the public die keeps its indexed, bounded and vertex-coloured rounded solid', () => {
  assert.equal(DIE_RADIUS, .135);
  describeDieGeometry(makeDieGeometry);
});

test('native toss keeps every server face across all four edges, seeds and landings', () => {
  const { rolls, samples } = describeNativeMotion(motion);
  assert.equal(rolls, 36 * 4 * 4 * 4);
  assert.equal(samples, rolls * 2 * 30);
});

test('motion keeps original default options, copy semantics and boundary errors', () => {
  const { makeRoll, sampleDie } = motion;
  const faces = [1, 6];
  const roll = makeRoll(faces);
  assert.deepEqual(roll, makeRoll(faces, 37, 'south', { landingZ: 0, lane: 0 }));
  assert.deepEqual(sampleDie(roll.dice[0], roll.settle), sampleDie(roll.dice[0], roll.settle, 1.16));
  faces[0] = 4;
  assert.deepEqual(roll.faces, [1, 6]);
  for (const bad of [null, '1,6', [1], [1, 6, 2], [.1, 6], [1, '6'], [0, 6], [1, Infinity], [1, 7]]) {
    assert.throws(() => makeRoll(bad), { name: 'TypeError', message: 'Supply exactly two integer faces from 1 to 6.' });
  }
  for (const bad of [null, 'North', 0]) {
    assert.throws(() => makeRoll([1, 6], 37, bad), { name: 'TypeError', message: 'edge must be north, south, east or west.' });
  }
});
