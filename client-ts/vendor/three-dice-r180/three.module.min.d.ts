// The board-dice subset used from the unchanged public Three.js r180 files.
// rootDirs lets these types describe the original browser URL without adding a runtime wrapper.
export class Quaternion {
  constructor(x?: number, y?: number, z?: number, w?: number);
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
  setFromAxisAngle(axis: Vector3, angle: number): this;
  setFromUnitVectors(from: Vector3, to: Vector3): this;
  multiply(quaternion: Quaternion): this;
  copy(quaternion: Quaternion): this;
  normalize(): this;
}

export class Vector3 {
  constructor(x?: number, y?: number, z?: number);
  x: number;
  y: number;
  z: number;
  set(x: number, y: number, z: number): this;
  setScalar(value: number): this;
  copy(vector: Vector3): this;
  applyQuaternion(quaternion: Quaternion): this;
  clone(): Vector3;
  normalize(): this;
}

export class Vector2 {
  constructor(x?: number, y?: number);
  readonly x: number;
  readonly y: number;
}

export class Color {
  constructor(color: string);
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export class Float32BufferAttribute {
  constructor(array: number[], itemSize: number);
}

export class BufferGeometry {
  name: string;
  setAttribute(name: 'position' | 'normal' | 'color', attribute: Float32BufferAttribute): this;
  setIndex(indices: number[]): this;
  computeBoundingBox(): void;
  computeBoundingSphere(): void;
  dispose(): void;
}

export const ShapeUtils: {
  triangulateShape(contour: Vector2[], holes: Vector2[][]): [a: number, b: number, c: number][];
};

export const SRGBColorSpace: 'srgb';
export const ACESFilmicToneMapping: 4;
export const PCFSoftShadowMap: 2;

declare class Object3D {
  readonly position: Vector3;
  readonly rotation: { x: number };
  readonly scale: Vector3;
  readonly quaternion: Quaternion;
  visible: boolean;
  castShadow: boolean;
  receiveShadow: boolean;
  renderOrder: number;
}

export class Scene extends Object3D {
  add(...nodes: Object3D[]): this;
}

export class OrthographicCamera extends Object3D {
  constructor(left: number, right: number, top: number, bottom: number, near?: number, far?: number);
  left: number;
  right: number;
  top: number;
  bottom: number;
  near: number;
  far: number;
  lookAt(x: number, y: number, z: number): void;
  updateMatrixWorld(): void;
  updateProjectionMatrix(): void;
}

export class HemisphereLight extends Object3D {
  constructor(skyColor: number, groundColor: number, intensity: number);
}

export class DirectionalLight extends Object3D {
  constructor(color: number, intensity: number);
  readonly target: Object3D;
  readonly shadow: {
    readonly camera: OrthographicCamera;
    readonly mapSize: { set(width: number, height: number): void };
    bias: number;
    normalBias: number;
    dispose(): void;
  };
}

export class PlaneGeometry extends BufferGeometry {
  constructor(width: number, height: number);
}

declare class Material {
  opacity: number;
  dispose(): void;
}

interface MaterialOptions {
  opacity?: number;
  transparent?: boolean;
  depthWrite?: boolean;
  toneMapped?: boolean;
}

export class MeshStandardMaterial extends Material {
  constructor(options: MaterialOptions & { color?: number; vertexColors?: boolean; metalness?: number; roughness?: number });
}

export class ShadowMaterial extends Material {
  constructor(options: MaterialOptions);
}

export class MeshBasicMaterial extends Material {
  constructor(options: MaterialOptions & { map?: CanvasTexture });
}

export class CanvasTexture {
  constructor(canvas: HTMLCanvasElement);
  colorSpace: typeof SRGBColorSpace;
  dispose(): void;
}

export class Mesh<Geometry extends BufferGeometry, Surface extends Material> extends Object3D {
  constructor(geometry: Geometry, material: Surface);
  readonly geometry: Geometry;
  readonly material: Surface;
}

export class WebGLRenderer {
  constructor(options: { canvas: HTMLCanvasElement; context: WebGL2RenderingContext; alpha: boolean; antialias: boolean });
  outputColorSpace: typeof SRGBColorSpace;
  toneMapping: typeof ACESFilmicToneMapping;
  toneMappingExposure: number;
  readonly shadowMap: { enabled: boolean; type: typeof PCFSoftShadowMap };
  setClearColor(color: number, alpha: number): void;
  setSize(width: number, height: number, updateStyle: boolean): void;
  render(scene: Scene, camera: OrthographicCamera): void;
  dispose(): void;
  forceContextLoss(): void;
}
