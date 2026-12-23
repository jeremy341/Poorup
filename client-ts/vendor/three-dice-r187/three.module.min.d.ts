// The board-dice subset used from the minified public Three.js r187 module.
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
  constructor(color?: string);
  readonly r: number;
  readonly g: number;
  readonly b: number;
  setRGB(r: number, g: number, b: number): this;
}

export class Float32BufferAttribute {
  constructor(array: number[], itemSize: number);
  readonly array: Float32Array;
  needsUpdate: boolean;
}

export class BufferGeometry {
  name: string;
  setAttribute(name: 'position' | 'normal' | 'color', attribute: Float32BufferAttribute): this;
  setIndex(indices: number[]): this;
  setDrawRange(start: number, count: number): void;
  computeBoundingBox(): void;
  computeBoundingSphere(): void;
  dispose(): void;
}

export const SRGBColorSpace: 'srgb';
export const BackSide: 1;
export const DoubleSide: 2;
export const NearestFilter: 1003;

declare class Object3D {
  readonly position: Vector3;
  readonly scale: Vector3;
  readonly quaternion: Quaternion;
  visible: boolean;
  renderOrder: number;
  frustumCulled: boolean;
  add(...nodes: Object3D[]): this;
}

export class Scene extends Object3D {}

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
  depthTest?: boolean;
  side?: typeof BackSide | typeof DoubleSide;
}

export class MeshBasicMaterial extends Material {
  constructor(options: MaterialOptions & { color?: number });
}

export class ShaderMaterial extends Material {
  constructor(options: MaterialOptions & {
    vertexShader: string;
    fragmentShader: string;
    vertexColors?: boolean;
    uniforms?: Record<string, { value: unknown }>;
  });
}

export class WebGLRenderTarget {
  constructor(width: number, height: number, options: { magFilter?: typeof NearestFilter; minFilter?: typeof NearestFilter });
  readonly texture: unknown;
  setSize(width: number, height: number): void;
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
  setClearColor(color: number, alpha: number): void;
  setSize(width: number, height: number, updateStyle: boolean): void;
  setRenderTarget(target: WebGLRenderTarget | null): void;
  render(scene: Scene, camera: OrthographicCamera): void;
  dispose(): void;
  forceContextLoss(): void;
}
