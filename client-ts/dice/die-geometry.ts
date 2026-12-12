import * as THREE from '../vendor/three-dice-r180/three.module.min.js';

export type DieFace = 1 | 2 | 3 | 4 | 5 | 6;
export type Coordinates3 = readonly [number, number, number];
type Point2 = readonly [number, number];
type Frame = readonly [normal: Coordinates3, tangentU: Coordinates3, tangentV: Coordinates3, face: DieFace];
type WellRing = readonly [radial: number, depth: number, slope: number, color: THREE.Color];

// A unit solid with all six sides built into one indexed, vertex-coloured mesh.
// Local +X / -X / +Y / -Y / +Z / -Z show 3 / 4 / 1 / 6 / 2 / 5.
export const DIE_RADIUS = 0.135;
const HALF = 0.5, FLAT = HALF - DIE_RADIUS, PIP_RADIUS = 0.087;
const SEGMENTS = 28, BEVEL_SUBDIVISIONS = 7, P = 0.238;
const BONE = new THREE.Color('#f0e2c7');
const PIPS: Readonly<Record<DieFace, readonly Point2[]>> = {
  1: [[0, 0]], 2: [[-P,-P],[P,P]], 3: [[-P,-P],[0,0],[P,P]],
  4: [[-P,-P],[P,-P],[-P,P],[P,P]],
  5: [[-P,-P],[P,-P],[0,0],[-P,P],[P,P]],
  6: [[-P,-P],[P,-P],[-P,0],[P,0],[-P,P],[P,P]],
};
// Each tangent frame is right-handed: U × V = face normal.
const FRAMES: readonly Frame[] = [
  [[1,0,0],[0,0,-1],[0,1,0],3], [[-1,0,0],[0,0,1],[0,1,0],4],
  [[0,1,0],[1,0,0],[0,0,-1],1], [[0,-1,0],[1,0,0],[0,0,1],6],
  [[0,0,1],[1,0,0],[0,1,0],2], [[0,0,-1],[-1,0,0],[0,1,0],5],
];
// Radial distance, depth below the flat facet, slope dz/dr, pigment.
// The first two rings are the polished ivory lip; the remainder is an inked well.
const WELL: readonly WellRing[] = [
  [1,.000,0,BONE], [.948,.0018,.48,new THREE.Color('#dccba8')],
  [.875,.0085,1.14,new THREE.Color('#655d48')], [.791,.0180,1.13,new THREE.Color('#252b26')],
  [.637,.0305,.68,new THREE.Color('#151c19')], [.350,.0400,.24,new THREE.Color('#171d1a')],
];
const HUB_COLOR = new THREE.Color('#191f1c');
const clampInner = (x: number) => Math.max(-FLAT, Math.min(FLAT, x));
const V2 = (x: number, y: number) => new THREE.Vector2(x, y);
type Axis = 0 | 1 | 2;
const mapAxes = (fn: (i: Axis) => number): Coordinates3 => [fn(0), fn(1), fn(2)];

type FaceBasis = (u: number, v: number, w: number) => Coordinates3;

function createMeshBuffers() {
  const xyz: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  const vertex = (p: Coordinates3, n: Coordinates3, color: THREE.Color) => {
    xyz.push(...p); normals.push(...n); colors.push(color.r,color.g,color.b);
    return xyz.length/3-1;
  };
  // Orient even triangles from the hole triangulator by their actual surface normals.
  // Every triangle index comes from vertex() in this builder.
  const tri = (a: number, b: number, c: number) => {
    const ai=a*3, bi=b*3, ci=c*3;
    const ux=xyz[bi]!-xyz[ai]!, uy=xyz[bi+1]!-xyz[ai+1]!, uz=xyz[bi+2]!-xyz[ai+2]!;
    const vx=xyz[ci]!-xyz[ai]!, vy=xyz[ci+1]!-xyz[ai+1]!, vz=xyz[ci+2]!-xyz[ai+2]!;
    const dx=uy*vz-uz*vy, dy=uz*vx-ux*vz, dz=ux*vy-uy*vx;
    const dot=dx*(normals[ai]!+normals[bi]!+normals[ci]!)+dy*(normals[ai+1]!+normals[bi+1]!+normals[ci+1]!)+dz*(normals[ai+2]!+normals[bi+2]!+normals[ci+2]!);
    indices.push(a,dot<0?c:b,dot<0?b:c);
  };
  return { xyz, normals, colors, indices, vertex, tri };
}

type MeshBuffers = ReturnType<typeof createMeshBuffers>;

function bevelCuts() {
  const cuts: number[] = [];
  // A single large center quad is cut out of each patch and replaced below.
  for (let k=0;k<=BEVEL_SUBDIVISIONS;k++) cuts.push(-HALF+DIE_RADIUS*k/BEVEL_SUBDIVISIONS);
  for (let k=0;k<=BEVEL_SUBDIVISIONS;k++) cuts.push(FLAT+DIE_RADIUS*k/BEVEL_SUBDIVISIONS);
  // Explicit equality guarantees that the center square and the bevel have identical seams.
  cuts[BEVEL_SUBDIVISIONS]=-FLAT; cuts[BEVEL_SUBDIVISIONS+1]=FLAT;
  return cuts;
}

function bevelVertex(mesh: MeshBuffers, basis: FaceBasis, u: number, v: number) {
  const cube = basis(u, v, HALF), anchor = mapAxes(i => clampInner(cube[i]));
  const d = mapAxes(i => cube[i] - anchor[i]), length = Math.hypot(...d), n = mapAxes(i => d[i] / length);
  return mesh.vertex(mapAxes(i => anchor[i] + DIE_RADIUS * n[i]), n, BONE);
}

function writeBevelStrip(mesh: MeshBuffers, edge: number[][], i: number) {
  for (let j=0;j<edge.length-1;j++) {
    if (i===BEVEL_SUBDIVISIONS && j===BEVEL_SUBDIVISIONS) continue;
    const a = edge[i]![j]!, b = edge[i+1]![j]!, c = edge[i+1]![j+1]!, d = edge[i]![j+1]!;
    mesh.tri(a,b,c); mesh.tri(a,c,d);
  }
}

function writeFaceBevel(mesh: MeshBuffers, basis: FaceBasis, cuts: readonly number[]) {
  const edge = cuts.map(u => cuts.map(v => bevelVertex(mesh, basis, u, v)));
  for (let i=0;i<cuts.length-1;i++) writeBevelStrip(mesh, edge, i);
}

function writePipRing(mesh: MeshBuffers, basis: FaceBasis, [x,y]: Point2, [radial,depth,slope,color]: WellRing, hole?: THREE.Vector2[]) {
  const ring: number[] = [];
  for (let i=0;i<SEGMENTS;i++) {
    const angle=-i*Math.PI*2/SEGMENTS, co=Math.cos(angle), si=Math.sin(angle);
    const u=x+PIP_RADIUS*radial*co, v=y+PIP_RADIUS*radial*si, len=Math.hypot(1,slope);
    ring.push(mesh.vertex(basis(u,v,HALF-depth),basis(-slope*co/len,-slope*si/len,1/len),color));
    hole?.push(V2(u,v));
  }
  return ring;
}

function joinPipRings(mesh: MeshBuffers, previous: number[], ring: number[]) {
  for (let j=0;j<SEGMENTS;j++) {
    const k=(j+1)%SEGMENTS;
    mesh.tri(previous[j]!, previous[k]!, ring[j]!); mesh.tri(previous[k]!, ring[k]!, ring[j]!);
  }
}

function writePip(mesh: MeshBuffers, basis: FaceBasis, normal: Coordinates3, center: Point2, facetIds: number[]) {
  // The outer ring shares indices with the cutout in the flat facet.
  const hole: THREE.Vector2[] = [];
  let previous = writePipRing(mesh, basis, center, WELL[0]!, hole);
  facetIds.push(...previous);
  for (const spec of WELL.slice(1)) {
    const ring = writePipRing(mesh, basis, center, spec);
    joinPipRings(mesh, previous, ring);
    previous = ring;
  }
  const hub = mesh.vertex(basis(center[0],center[1],HALF-.043),normal,HUB_COLOR);
  for (let j=0;j<SEGMENTS;j++) mesh.tri(previous[j]!, previous[(j+1)%SEGMENTS]!, hub);
  return hole;
}

function writeDieFacet(mesh: MeshBuffers, basis: FaceBasis, normal: Coordinates3, face: DieFace) {
  const contour=[V2(-FLAT,-FLAT),V2(FLAT,-FLAT),V2(FLAT,FLAT),V2(-FLAT,FLAT)];
  const facetIds=contour.map(p=>mesh.vertex(basis(p.x,p.y,HALF),normal,BONE));
  const holes = PIPS[face].map(center => writePip(mesh, basis, normal, center, facetIds));
  for (const [a,b,c] of THREE.ShapeUtils.triangulateShape(contour,holes)) mesh.tri(facetIds[a]!, facetIds[b]!, facetIds[c]!);
}

function writeDieFace(mesh: MeshBuffers, cuts: readonly number[], [N,U,V,face]: Frame) {
  const basis: FaceBasis = (u, v, w) => mapAxes(i => U[i] * u + V[i] * v + N[i] * w);
  writeFaceBevel(mesh, basis, cuts);
  writeDieFacet(mesh, basis, N, face);
}

export function makeDieGeometry() {
  const mesh = createMeshBuffers();
  const cuts = bevelCuts();
  for (const frame of FRAMES) writeDieFace(mesh, cuts, frame);
  const geometry=new THREE.BufferGeometry();
  geometry.name='Rounded ivory die with recessed inked pips';
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(mesh.xyz,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(mesh.normals,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(mesh.colors,3));
  geometry.setIndex(mesh.indices); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}
