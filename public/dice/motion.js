// Generated from client-ts/dice/motion.ts. Do not edit directly.
import { Quaternion, Vector3 } from '../vendor/three-dice-r180/three.module.min.js';
import { DIE_RADIUS } from './die-geometry.js';
const UP = new Vector3(0, 1, 0), AX = new Vector3(1, 0, 0), AZ = new Vector3(0, 0, 1);
export const FACE_NORMALS = Object.freeze({
    1: [0, 1, 0], 2: [0, 0, 1], 3: [1, 0, 0], 4: [-1, 0, 0], 5: [0, 0, -1], 6: [0, -1, 0],
});
export const EDGES = ['south', 'north', 'east', 'west'];
const clamp = (v, l = 0, h = 1) => Math.max(l, Math.min(h, v));
const mix = (a, b, u) => a + (b - a) * u;
const smooth = (t) => t * t * (3 - 2 * t);
function seedOf(v) {
    let h = 2166136261;
    for (const c of String(v))
        h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
}
function stream(seed) {
    let s = seedOf(seed);
    return () => {
        s += 0x6d2b79f5;
        let z = Math.imul(s ^ (s >>> 15), 1 | s);
        z ^= z + Math.imul(z ^ (z >>> 7), 61 | z);
        return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
    };
}
export function resolveTop(quaternion) {
    let best = -2, face = 0;
    for (const [number, axis] of Object.entries(FACE_NORMALS)) {
        const d = new Vector3(...axis).applyQuaternion(quaternion).y;
        if (d > best) {
            best = d;
            face = +number;
        }
    }
    return face;
}
export function targetFor(face, yaw) {
    return new Quaternion().setFromAxisAngle(UP, yaw)
        .multiply(new Quaternion().setFromUnitVectors(new Vector3(...FACE_NORMALS[face]), UP)).normalize();
}
export function supportHeight(quaternion, size = 1) {
    return size * ((.5 - DIE_RADIUS) * [AX, UP, AZ].reduce((n, v) => n + Math.abs(v.clone().applyQuaternion(quaternion).y), 0) + DIE_RADIUS);
}
function isFacePair(value) {
    return Array.isArray(value) && value.length === 2
        && value.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 6);
}
function createFlightSchedule({ index, jitter }) {
    const side = index ? 1 : -1, delay = index ? .036 + jitter(.008) : 0;
    const first = delay + (index ? .473 : .441) + jitter(.018);
    const second = first + (index ? .205 : .220) + jitter(.011);
    const third = second + .135 + jitter(.009);
    const boundaries = [delay, first, second, third, third + .106 + jitter(.007)];
    return { side, delay, boundaries };
}
function createStartPosition({ side, edge, lane, jitter }) {
    const xStart = side * (.70 + jitter(.10)) + jitter(.13) + lane;
    const zStart = (edge === 'north' ? -1 : 1) * (7.87 + jitter(.19));
    if (edge === 'south' || edge === 'north')
        return [xStart, zStart];
    return [(edge === 'west' ? -1 : 1) * (6.91 + jitter(.16)), side * (.60 + jitter(.10)) + lane];
}
function createLandingPosition({ side, index, landingZ, jitter }) {
    return [side * (1.02 + jitter(.11)) + jitter(.09), (index ? -.20 : .29) + jitter(.16) + landingZ];
}
function createRotationAxes(start, end, { side, jitter }) {
    const displacement = new Vector3(end[0] - start[0], 0, end[1] - start[1]).normalize();
    const axis1 = new Vector3(-displacement.z + jitter(.22), jitter(.38), displacement.x + jitter(.28)).normalize();
    const axis2 = new Vector3(jitter(.25), side * (.90 + jitter(.11)), jitter(.32)).normalize();
    return { axis1, axis2 };
}
function createMotionProfile({ index, side, jitter }) {
    const bend = side * (.48 + jitter(.15));
    const lift = [(index ? 1.79 : 1.55) + jitter(.14), .33 + jitter(.055), .073 + jitter(.014)];
    const spin = [(index ? 2.45 : 2.79) * Math.PI + jitter(.46), .59 * Math.PI + jitter(.25), .095 * Math.PI + jitter(.06), -.033 * Math.PI + jitter(.02), 0];
    const twist = [(index ? 1.49 : 1.17) * Math.PI + jitter(.51), .21 * Math.PI + jitter(.14), -.035 * Math.PI + jitter(.08), .018 * Math.PI + jitter(.015), 0];
    return { bend, lift, spin, twist };
}
function createNativeDie({ face, index, edge, placement, jitter }) {
    const { landingZ, lane } = placement;
    const { side, delay, boundaries } = createFlightSchedule({ index, jitter });
    const context = { index, side, edge, lane, landingZ, jitter };
    const start = createStartPosition(context);
    const end = createLandingPosition(context);
    const { axis1, axis2 } = createRotationAxes(start, end, context);
    const target = targetFor(face, side * (.31 + jitter(.09)) + jitter(.06));
    const profile = createMotionProfile(context);
    return { face, target, start, end, delay, boundaries, axis1, axis2, ...profile };
}
// Authoritative values enter here. The seeded generator never picks or changes either face.
export function makeRoll(faces, seed = 37, edge = 'south', { landingZ = 0, lane = 0 } = {}) {
    if (!isFacePair(faces)) {
        throw new TypeError('Supply exactly two integer faces from 1 to 6.');
    }
    if (!EDGES.includes(edge))
        throw new TypeError('edge must be north, south, east or west.');
    const r = stream(seed), jitter = (a) => (r() * 2 - 1) * a;
    const placement = { landingZ, lane };
    // Keep the validated faces in input order so the seeded draw order stays stable.
    const dice = [
        createNativeDie({ face: faces[0], index: 0, edge, placement, jitter }),
        createNativeDie({ face: faces[1], index: 1, edge, placement, jitter }),
    ];
    const contacts = dice.flatMap((d, i) => {
        const gains = [i ? .74 : .93, .38, .16];
        // Exactly the three interior bounce boundaries, in the same order as the gains.
        return d.boundaries.slice(1, 4).map((time, bounce) => ({ time, die: i, contact: bounce + 1, gain: gains[bounce] }));
    }).sort((a, b) => a.time - b.time);
    return { faces: [...faces], seed, edge, dice, contacts, settle: Math.max(...dice.map(d => d.boundaries[4])) };
}
export function sampleDie(d, t, size = 1.16) {
    const b = d.boundaries, active = t >= d.delay;
    const clamped = clamp(t, b[0], b[4]);
    const segment = clamped > b[1] ? (clamped > b[2] ? (clamped > b[3] ? 3 : 2) : 1) : 0;
    const next = [1, 2, 3, 4][segment];
    const u = clamp((clamped - b[segment]) / (b[next] - b[segment]));
    const progressStops = [0, .754, .933, .986, 1];
    const decel = segment === 0 ? u * (1.025 - .025 * u) : 1 - (1 - u) ** (segment === 3 ? 1.7 : 1.12);
    const progress = mix(progressStops[segment], progressStops[next], decel);
    const direction = new Vector3(d.end[0] - d.start[0], 0, d.end[1] - d.start[1]).normalize();
    const lateral = d.bend * Math.sin(progress * Math.PI) * (1 - .20 * progress);
    const x = mix(d.start[0], d.end[0], progress) - direction.z * lateral;
    const z = mix(d.start[1], d.end[1], progress) + direction.x * lateral;
    const angleU = segment === 3 ? smooth(u) : u;
    const angle = mix(d.spin[segment], d.spin[next], angleU), twist = mix(d.twist[segment], d.twist[next], angleU);
    const quaternion = new Quaternion().setFromAxisAngle(d.axis1, angle)
        .multiply(new Quaternion().setFromAxisAngle(d.axis2, twist)).multiply(d.target).normalize();
    const flight = segment !== 3 ? (4 * d.lift[segment] * u * (1 - u) + (segment === 0 ? .073 * (1 - u) : 0)) : 0;
    const y = supportHeight(quaternion, size) + flight;
    return { position: new Vector3(x, y, z), quaternion, height: flight, visible: active, size, top: resolveTop(quaternion) };
}
