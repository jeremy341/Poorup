import * as THREE from '../vendor/three-dice-r188/three.module.min.js';

export type DieFace = 1 | 2 | 3 | 4 | 5 | 6;
export type Coordinates3 = readonly [number, number, number];
export type DiceStyle = 'chamfer' | 'sprite' | 'notch';
type Point2 = readonly [number, number];
type Frame = readonly [normal: Coordinates3, tangentU: Coordinates3, tangentV: Coordinates3, face: DieFace];
type FaceBasis = (u: number, v: number, w: number) => Coordinates3;

// The one switch for the pixel-art look. Not a player setting.
//   'chamfer' — crisp native-resolution die with a single flat bevel (default)
//   'sprite'  — the same solid drawn in large art pixels and upscaled without smoothing
//   'notch'   — voxel die with square stair-stepped edges
export const DICE_STYLE: DiceStyle = 'chamfer';

// Contact radius used by the toss physics. The drawn edges are sharper than this;
// changing it would change the flight path, so it stays put.
export const DIE_RADIUS = 0.135;

// cut: how much of each edge is bevelled or notched away. pip: half the square pip side.
export const DIE_SHAPES: Readonly<Record<DiceStyle, { readonly cut: number; readonly pip: number; readonly glint: boolean }>> = {
  chamfer: { cut: 0.065, pip: 0.082, glint: true },
  sprite: { cut: 0.09, pip: 0.09, glint: false },
  notch: { cut: 0.085, pip: 0.08, glint: true },
};
const HALF = 0.5, P = 0.238, WELL_DEPTH = 0.03;

// Raw display (sRGB) values: the pixel shader writes them out without colour conversion.
const ink = (hex: number) => new THREE.Color().setRGB((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255);
const IVORY = ink(0xfbf7ea), EDGE = ink(0xfffdf5), STEP = ink(0xd6ccb6);
const PIP = ink(0x1c1e26), PIP_WALL = ink(0x30323c), PIP_GLINT = ink(0x666b7e);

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
type Axis = 0 | 1 | 2;
const mapAxes = (fn: (i: Axis) => number): Coordinates3 => [fn(0), fn(1), fn(2)];

function createMeshBuffers() {
  const xyz: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  const vertex = (p: Coordinates3, n: Coordinates3, color: THREE.Color) => {
    xyz.push(...p); normals.push(...n); colors.push(color.r,color.g,color.b);
    return xyz.length/3-1;
  };
  // Wind every triangle to agree with its flat normal.
  const tri = (a: number, b: number, c: number) => {
    const ai=a*3, bi=b*3, ci=c*3;
    const ux=xyz[bi]!-xyz[ai]!, uy=xyz[bi+1]!-xyz[ai+1]!, uz=xyz[bi+2]!-xyz[ai+2]!;
    const vx=xyz[ci]!-xyz[ai]!, vy=xyz[ci+1]!-xyz[ai+1]!, vz=xyz[ci+2]!-xyz[ai+2]!;
    const dx=uy*vz-uz*vy, dy=uz*vx-ux*vz, dz=ux*vy-uy*vx;
    const dot=dx*normals[ai]!+dy*normals[ai+1]!+dz*normals[ai+2]!;
    indices.push(a,dot<0?c:b,dot<0?b:c);
  };
  // Corners in order around the quad; no vertices are shared, so every facet stays flat.
  const quad = (corners: readonly Coordinates3[], normal: Coordinates3, color: THREE.Color) => {
    const [a,b,c,d] = corners.map(p => vertex(p, normal, color));
    tri(a!,b!,c!); tri(a!,c!,d!);
  };
  return { xyz, normals, colors, indices, vertex, tri, quad };
}

type MeshBuffers = ReturnType<typeof createMeshBuffers>;

function rect(basis: FaceBasis, u0: number, u1: number, v0: number, v1: number, w: number): Coordinates3[] {
  return [basis(u0,v0,w), basis(u1,v0,w), basis(u1,v1,w), basis(u0,v1,w)];
}

// A square well: four short walls, a dark floor and one lighter "pixel" of shine.
function writePip(mesh: MeshBuffers, basis: FaceBasis, normal: Coordinates3, [x,y]: Point2, half: number, shine: boolean) {
  const floor = HALF - WELL_DEPTH;
  const corners: readonly Point2[] = [[-half,-half],[half,-half],[half,half],[-half,half]];
  corners.forEach(([u,v], i) => {
    const [s,t] = corners[(i+1)%4]!;
    const inward = basis(-(u+s)/(2*half), -(v+t)/(2*half), 0);
    mesh.quad([basis(x+u,y+v,HALF), basis(x+s,y+t,HALF), basis(x+s,y+t,floor), basis(x+u,y+v,floor)], inward, PIP_WALL);
  });
  mesh.quad(rect(basis, x-half, x+half, y-half, y+half, floor), normal, PIP);
  if (!shine) return;
  const glint = half*.62;
  mesh.quad(rect(basis, x-glint, x-glint*.2, y+glint*.2, y+glint, floor+.001), normal, PIP_GLINT);
}

// Grid lines shared by a face and its bevel, so no seam has a stray vertex.
function gridLines(flat: number, pip: number) {
  return [-flat, -P-pip, -P+pip, -pip, pip, P-pip, P+pip, flat];
}

function writeFacet(mesh: MeshBuffers, basis: FaceBasis, normal: Coordinates3, face: DieFace, lines: readonly number[], { pip, glint }: (typeof DIE_SHAPES)[DiceStyle]) {
  for (let i=0;i<lines.length-1;i++) for (let j=0;j<lines.length-1;j++) {
    const u0=lines[i]!, u1=lines[i+1]!, v0=lines[j]!, v1=lines[j+1]!;
    const center = PIPS[face].find(([x,y]) => Math.abs((u0+u1)/2-x) < 1e-9 && Math.abs((v0+v1)/2-y) < 1e-9);
    if (center) writePip(mesh, basis, normal, center, pip, glint);
    else mesh.quad(rect(basis,u0,u1,v0,v1,HALF), normal, IVORY);
  }
}

// Voxel edge: a wall drops from each side of the face. Neighbouring walls close the notch.
function writeNotch(mesh: MeshBuffers, basis: FaceBasis, flat: number, lines: readonly number[]) {
  const sides: readonly Point2[] = [[1,0],[-1,0],[0,1],[0,-1]];
  for (const [su,sv] of sides) for (let k=0;k<lines.length-1;k++) {
    const at = (t: number, w: number) => su ? basis(su*flat,t,w) : basis(t,sv*flat,w);
    const a=lines[k]!, b=lines[k+1]!;
    mesh.quad([at(a,HALF), at(b,HALF), at(b,flat), at(a,flat)], basis(su,sv,0), STEP);
  }
}

// Single flat bevel: one strip along each of the twelve edges and a triangle at each corner.
function writeChamfer(mesh: MeshBuffers, flat: number, lines: readonly number[]) {
  const point = (values: readonly number[]) => mapAxes(i => values[i]!);
  const signs = [-1,1] as const;
  for (const [a,b,c] of [[0,1,2],[1,2,0],[2,0,1]] as const) for (const sa of signs) for (const sb of signs) {
    const normal = [0,0,0]; normal[a]=sa*Math.SQRT1_2; normal[b]=sb*Math.SQRT1_2;
    for (let k=0;k<lines.length-1;k++) {
      const at = (onA: boolean, t: number) => {
        const p=[0,0,0]; p[a]=sa*(onA?HALF:flat); p[b]=sb*(onA?flat:HALF); p[c]=t;
        return point(p);
      };
      mesh.quad([at(true,lines[k]!), at(false,lines[k]!), at(false,lines[k+1]!), at(true,lines[k+1]!)], point(normal), EDGE);
    }
  }
  const third = Math.sqrt(1/3);
  for (const x of signs) for (const y of signs) for (const z of signs) {
    const normal: Coordinates3 = [x*third,y*third,z*third];
    const [a,b,c] = ([[x*HALF,y*flat,z*flat],[x*flat,y*HALF,z*flat],[x*flat,y*flat,z*HALF]] as const).map(p => mesh.vertex(p, normal, EDGE));
    mesh.tri(a!,b!,c!);
  }
}

export function makeDieGeometry(style: DiceStyle = DICE_STYLE) {
  const mesh = createMeshBuffers();
  const shape = DIE_SHAPES[style], { cut, pip } = shape;
  const flat = HALF - cut;
  const lines = gridLines(flat, pip);
  for (const [N,U,V,face] of FRAMES) {
    const basis: FaceBasis = (u, v, w) => mapAxes(i => U[i] * u + V[i] * v + N[i] * w);
    writeFacet(mesh, basis, N, face, lines, shape);
    if (style === 'notch') writeNotch(mesh, basis, flat, lines);
  }
  if (style !== 'notch') writeChamfer(mesh, flat, lines);
  const geometry=new THREE.BufferGeometry();
  geometry.name='Ivory pixel die with recessed square pips';
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(mesh.xyz,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(mesh.normals,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(mesh.colors,3));
  geometry.setIndex(mesh.indices); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}
