import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const normalizedJson = data => JSON.stringify(data, (_key, value) => Object.is(value, -0) ? '-0' : value);
const sha256 = value => createHash('sha256').update(value).digest('hex');
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, `${a} vs ${b}`);

export function describeDieGeometry(makeDieGeometry) {
  const mesh = makeDieGeometry();
  try {
    assert.equal(mesh.name, 'Rounded ivory die with recessed inked pips');
    assert.equal(mesh.index.count, 9798 * 3);
    const attributes = Object.fromEntries(['position', 'normal', 'color'].map(key => {
      const attribute = mesh.getAttribute(key);
      assert.equal(attribute.itemSize, 3);
      assert.ok(attribute.array.every(Number.isFinite));
      const { buffer, byteOffset, byteLength } = attribute.array;
      return [key, { vertices: attribute.count, sha256: sha256(Buffer.from(buffer, byteOffset, byteLength)) }];
    }));
    assert.equal(attributes.position.vertices, 5109);
    assert.equal(attributes.normal.vertices, attributes.position.vertices);
    assert.equal(attributes.color.vertices, attributes.position.vertices);
    assert.ok(mesh.index.array.every(index => index < attributes.position.vertices));
    for (const axis of ['x', 'y', 'z']) {
      assert.equal(mesh.boundingBox.min[axis], -.5);
      assert.equal(mesh.boundingBox.max[axis], .5);
    }
    assert.deepEqual(mesh.boundingSphere.center.toArray(), [0, 0, 0]);
    assert.ok(mesh.boundingSphere.radius > .75 && mesh.boundingSphere.radius < .80);
    const { buffer, byteOffset, byteLength } = mesh.index.array;
    return {
      name: mesh.name, bounds: [mesh.boundingBox.min.toArray(), mesh.boundingBox.max.toArray()],
      radius: mesh.boundingSphere.radius, attributes, triangles: mesh.index.count / 3,
      indexSha256: sha256(Buffer.from(buffer, byteOffset, byteLength)),
    };
  } finally { mesh.dispose(); }
}

function assertRollContacts(roll) {
  assert.equal(roll.contacts.length, 6);
  roll.contacts.forEach(({ die, contact, time, gain }, index) => {
    assert.equal(time, roll.dice[die].boundaries[contact]);
    assert.equal(gain, [die ? .74 : .93, .38, .16][contact - 1]);
    if (index > 0) assert.ok(time > roll.contacts[index - 1].time);
  });
}

function assertRollIdentity(roll, faces, seed, edge) {
  assert.notEqual(roll.faces, faces);
  assert.deepEqual(roll.faces, faces);
  assert.equal(roll.seed, seed);
  assert.equal(roll.edge, edge);
  assert.equal(roll.settle, Math.max(...roll.dice.map(d => d.boundaries[4])));
  assertRollContacts(roll);
}

function motionPath(roll) {
  return roll.dice.map(({ delay, boundaries, start, end, axis1, axis2, bend, lift, spin, twist }) => ({
    delay, boundaries, start, end, axis1: axis1.toArray(), axis2: axis2.toArray(), bend, lift, spin, twist,
  }));
}

function assertDieEndpoints(sampleDie, die, { face, settle, size }) {
  assert.equal(die.face, face);
  assert.equal(die.delay, die.boundaries[0]);
  assert.ok(die.boundaries.slice(1).every((time, index) => time > die.boundaries[index]));
  const final = sampleDie(die, settle, size);
  assert.equal(final.top, die.face);
  assert.equal(final.visible, true);
  assert.equal(final.height, 0);
  close(final.position.y, .5 * size);
  close(final.position.x, die.end[0]);
  close(final.position.z, die.end[1]);
  assert.deepEqual(sampleDie(die, settle + .25, size), final);
  const first = sampleDie(die, die.delay, size);
  assert.equal(first.visible, true);
  close(first.position.x, die.start[0]);
  close(first.position.z, die.start[1]);
  assert.equal(sampleDie(die, die.delay - .001, size).visible, false);
}

function timesAroundBoundary(time, next) {
  const nearby = [time - 1e-6, time, time + 1e-6];
  if (next === undefined) return nearby;
  return [...nearby, ...[.25, .50, .75].map(t => time + t * (next - time))];
}

function dieSampleTimes(die, settle) {
  return [
    die.delay - .001,
    ...die.boundaries.flatMap((time, index) => timesAroundBoundary(time, die.boundaries[index + 1])),
    settle, settle + .25,
  ];
}

function sampleReceipt({ sampleDie, supportHeight }, die, time, size) {
  const sampled = sampleDie(die, time, size);
  const { position, quaternion, height, visible, top } = sampled;
  assert.equal(sampled.size, size);
  assert.equal(visible, time >= die.delay);
  assert.ok(top >= 1 && top <= 6 && height >= 0);
  close(position.y, supportHeight(quaternion, size) + height);
  close(quaternion.length(), 1);
  return normalizedJson([time, position.toArray(), quaternion.toArray(), height, visible, top]);
}

function recordDieSamples(motion, sha, die, { face, settle, size }) {
  assertDieEndpoints(motion.sampleDie, die, { face, settle, size });
  const times = dieSampleTimes(die, settle);
  for (const time of times) sha.update(sampleReceipt(motion, die, time, size));
  return times.length;
}

function recordRollSamples(motion, sha, roll, faces, size) {
  let count = 0;
  for (const [seat, die] of roll.dice.entries()) {
    count += recordDieSamples(motion, sha, die, { face: faces[seat], settle: roll.settle, size });
  }
  return count;
}

const DIE_FACES = [1, 2, 3, 4, 5, 6];
const facePairs = () => DIE_FACES.flatMap(a => DIE_FACES.map(b => [a, b]));

function recordPlacement(motion, sha, { edge, seed, landingZ, lane, size }) {
  const { makeRoll } = motion;
  const pairs = facePairs();
  let pathWithoutFace;
  let samples = 0;
  for (const faces of pairs) {
    const roll = makeRoll(faces, seed, edge, { landingZ, lane });
    assertRollIdentity(roll, faces, seed, edge);
    const path = motionPath(roll);
    // A face can change the target orientation but never consumes the seeded
    // physical path differently or changes the contacts/landing schedule.
    if (pathWithoutFace) assert.deepEqual(path, pathWithoutFace);
    else pathWithoutFace = path;
    sha.update(normalizedJson([faces, seed, edge, landingZ, lane, size, path, roll.contacts]));
    samples += recordRollSamples(motion, sha, roll, faces, size);
  }
  return { rolls: pairs.length, samples };
}

function motionPlacements(edges, seeds, placements) {
  return edges.flatMap(edge => seeds.flatMap(seed => placements.map(([landingZ, lane, size]) => ({
    edge, seed, landingZ, lane, size,
  }))));
}

export function describeNativeMotion(motion) {
  const { EDGES, FACE_NORMALS } = motion;
  assert.deepEqual(EDGES, ['south', 'north', 'east', 'west']);
  assert.deepEqual(FACE_NORMALS, { 1: [0, 1, 0], 2: [0, 0, 1], 3: [1, 0, 0], 4: [-1, 0, 0], 5: [0, 0, -1], 6: [0, -1, 0] });
  const sha = createHash('sha256');
  let rolls = 0, samples = 0;
  const seeds = [0, 91, -71, 'pips/ß/🎲'];
  const placements = [[-2.54, 0, 1.14], [0, 0, 1.14], [-2.54, -.55, 1.16], [0, 1.65, 1.25]];
  for (const scenario of motionPlacements(EDGES, seeds, placements)) {
    const totals = recordPlacement(motion, sha, scenario);
    rolls += totals.rolls;
    samples += totals.samples;
  }
  return { rolls, samples, seeds, placements, sha256: sha.digest('hex') };
}

// Optional same-runtime byte/float comparison with the unmodified checkout.
// The committed invariants don't depend on Git history or one V8/platform's exact FP bytes.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { checkout: { type: 'string', default: '.' } } });
  const moduleUrl = file => pathToFileURL(resolve(values.checkout, 'public/dice', file)).href;
  const [geometry, motion] = await Promise.all([import(moduleUrl('die-geometry.js')), import(moduleUrl('motion.js'))]);
  console.log(JSON.stringify({ mesh: describeDieGeometry(geometry.makeDieGeometry), motion: describeNativeMotion(motion) }, null, 2));
}
