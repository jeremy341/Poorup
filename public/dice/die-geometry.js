// Generated from client-ts/dice/die-geometry.ts. Do not edit directly.
import * as THREE from '../vendor/three-dice-r180/three.module.min.js';
// A unit solid with all six sides built into one indexed, vertex-coloured mesh.
// Local +X / -X / +Y / -Y / +Z / -Z show 3 / 4 / 1 / 6 / 2 / 5.
export const DIE_RADIUS = 0.135;
const HALF = 0.5, FLAT = HALF - DIE_RADIUS, PIP_RADIUS = 0.087;
const SEGMENTS = 28, BEVEL_SUBDIVISIONS = 7, P = 0.238;
const BONE = new THREE.Color('#f0e2c7');
const PIPS = {
    1: [[0, 0]], 2: [[-P, -P], [P, P]], 3: [[-P, -P], [0, 0], [P, P]],
    4: [[-P, -P], [P, -P], [-P, P], [P, P]],
    5: [[-P, -P], [P, -P], [0, 0], [-P, P], [P, P]],
    6: [[-P, -P], [P, -P], [-P, 0], [P, 0], [-P, P], [P, P]],
};
// Each tangent frame is right-handed: U × V = face normal.
const FRAMES = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0], 3], [[-1, 0, 0], [0, 0, 1], [0, 1, 0], 4],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1], 1], [[0, -1, 0], [1, 0, 0], [0, 0, 1], 6],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0], 2], [[0, 0, -1], [-1, 0, 0], [0, 1, 0], 5],
];
// Radial distance, depth below the flat facet, slope dz/dr, pigment.
// The first two rings are the polished ivory lip; the remainder is an inked well.
const WELL = [
    [1, .000, 0, BONE], [.948, .0018, .48, new THREE.Color('#dccba8')],
    [.875, .0085, 1.14, new THREE.Color('#655d48')], [.791, .0180, 1.13, new THREE.Color('#252b26')],
    [.637, .0305, .68, new THREE.Color('#151c19')], [.350, .0400, .24, new THREE.Color('#171d1a')],
];
const HUB_COLOR = new THREE.Color('#191f1c');
const clampInner = (x) => Math.max(-FLAT, Math.min(FLAT, x));
const V2 = (x, y) => new THREE.Vector2(x, y);
const mapAxes = (fn) => [fn(0), fn(1), fn(2)];
export function makeDieGeometry() {
    const xyz = [], normals = [], colors = [], indices = [];
    const vertex = (p, n, color) => {
        xyz.push(...p);
        normals.push(...n);
        colors.push(color.r, color.g, color.b);
        return xyz.length / 3 - 1;
    };
    // Orient even triangles from the hole triangulator by their actual surface normals.
    // Every triangle index comes from vertex() in this builder.
    const tri = (a, b, c) => {
        const ai = a * 3, bi = b * 3, ci = c * 3;
        const ux = xyz[bi] - xyz[ai], uy = xyz[bi + 1] - xyz[ai + 1], uz = xyz[bi + 2] - xyz[ai + 2];
        const vx = xyz[ci] - xyz[ai], vy = xyz[ci + 1] - xyz[ai + 1], vz = xyz[ci + 2] - xyz[ai + 2];
        const dx = uy * vz - uz * vy, dy = uz * vx - ux * vz, dz = ux * vy - uy * vx;
        const dot = dx * (normals[ai] + normals[bi] + normals[ci]) + dy * (normals[ai + 1] + normals[bi + 1] + normals[ci + 1]) + dz * (normals[ai + 2] + normals[bi + 2] + normals[ci + 2]);
        indices.push(a, dot < 0 ? c : b, dot < 0 ? b : c);
    };
    const cuts = [];
    // A single large center quad is cut out of each patch and replaced below.
    for (let k = 0; k <= BEVEL_SUBDIVISIONS; k++)
        cuts.push(-HALF + DIE_RADIUS * k / BEVEL_SUBDIVISIONS);
    for (let k = 0; k <= BEVEL_SUBDIVISIONS; k++)
        cuts.push(FLAT + DIE_RADIUS * k / BEVEL_SUBDIVISIONS);
    // Explicit equality guarantees that the center square and the bevel have identical seams.
    cuts[BEVEL_SUBDIVISIONS] = -FLAT;
    cuts[BEVEL_SUBDIVISIONS + 1] = FLAT;
    for (const [N, U, V, face] of FRAMES) {
        const basis = (u, v, w) => mapAxes(i => U[i] * u + V[i] * v + N[i] * w);
        const edge = [];
        for (const u of cuts) {
            const column = [];
            edge.push(column);
            for (const v of cuts) {
                const cube = basis(u, v, HALF), anchor = mapAxes(i => clampInner(cube[i]));
                const d = mapAxes(i => cube[i] - anchor[i]), length = Math.hypot(...d), n = mapAxes(i => d[i] / length);
                column.push(vertex(mapAxes(i => anchor[i] + DIE_RADIUS * n[i]), n, BONE));
            }
        }
        for (let i = 0; i < cuts.length - 1; i++)
            for (let j = 0; j < cuts.length - 1; j++) {
                if (i === BEVEL_SUBDIVISIONS && j === BEVEL_SUBDIVISIONS)
                    continue;
                const a = edge[i][j], b = edge[i + 1][j], c = edge[i + 1][j + 1], d = edge[i][j + 1];
                tri(a, b, c);
                tri(a, c, d);
            }
        const contour = [V2(-FLAT, -FLAT), V2(FLAT, -FLAT), V2(FLAT, FLAT), V2(-FLAT, FLAT)];
        const facetIds = contour.map(p => vertex(basis(p.x, p.y, HALF), N, BONE));
        const holes = [];
        for (const [x, y] of PIPS[face]) {
            const hole = [];
            holes.push(hole);
            let previous = null;
            for (const [radial, depth, slope, color] of WELL) {
                const ring = [];
                for (let i = 0; i < SEGMENTS; i++) {
                    const angle = -i * Math.PI * 2 / SEGMENTS, co = Math.cos(angle), si = Math.sin(angle);
                    const u = x + PIP_RADIUS * radial * co, v = y + PIP_RADIUS * radial * si, len = Math.hypot(1, slope);
                    const id = vertex(basis(u, v, HALF - depth), basis(-slope * co / len, -slope * si / len, 1 / len), color);
                    ring.push(id);
                    if (previous === null) {
                        hole.push(V2(u, v));
                        facetIds.push(id);
                    }
                }
                if (previous)
                    for (let j = 0; j < SEGMENTS; j++) {
                        const k = (j + 1) % SEGMENTS;
                        tri(previous[j], previous[k], ring[j]);
                        tri(previous[k], ring[k], ring[j]);
                    }
                previous = ring;
            }
            const hub = vertex(basis(x, y, HALF - .043), N, HUB_COLOR);
            // WELL has at least one ring, each with SEGMENTS vertices.
            for (let j = 0; j < SEGMENTS; j++)
                tri(previous[j], previous[(j + 1) % SEGMENTS], hub);
        }
        for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, holes))
            tri(facetIds[a], facetIds[b], facetIds[c]);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.name = 'Rounded ivory die with recessed inked pips';
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
}
