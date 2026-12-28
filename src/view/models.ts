import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { CharacterId, EnemyKind } from '../sim/config';
import { DEPTH_ONLY, GHOSTS, GLOW, OUTLINE, PAINT, toon, withWindow } from './materials';

/** The models are built by art/build_cast.py in Blender. Everything faces +z, which is angle 0 in the rules. */
const FILE = `${import.meta.env.BASE_URL}models/cast.glb`;
export type Prop = 'palm' | 'parasol' | 'hut' | 'rockA' | 'rockB' | 'rockC' | 'fern' | 'bloom' | 'crate' | 'barrel' | 'lounger' | 'towel'
  | 'cart' | 'carton' | 'van' | 'tower' | 'washer' | 'fan' | 'shirt' | 'jeans' | 'dress' | 'beanie' | 'sock' | 'drums' | 'bass' | 'keys'
  | 'ball' | 'cooler' | 'star' | 'castle' | 'boat' | 'buoy' | 'gull' | 'post' | 'lamp' | 'speaker' | 'islandA' | 'islandB';
export type Vessel = 'ski' | 'swan' | 'tug' | 'speedboat';
export type ModelName = CharacterId | EnemyKind | 'guard' | Vessel | Prop;

const MATERIALS: Record<string, THREE.Material> = { paint: PAINT, glow: GLOW, ink: OUTLINE };

/** The boss gets his own copies, because he can be seen through and nobody else can. */
const BOSS_MATERIALS = new Map<THREE.Material, THREE.Material>([
  [PAINT, withWindow(toon({ vertexColors: true }))],
  [GLOW, withWindow(GLOW.clone())],
  [OUTLINE, withWindow(OUTLINE.clone())],
]);
const isOutline = (m: THREE.Material | undefined) => m === OUTLINE || m === BOSS_MATERIALS.get(OUTLINE);

/** A model plus its movable pieces, by short name: legL, head, tail, hat… */
export class Puppet extends THREE.Group {
  readonly parts: Record<string, THREE.Object3D> = {};
  /** Where each piece rests, so animation can always start from a clean pose. */
  private rest = new Map<THREE.Object3D, THREE.Vector3>();
  private paints: THREE.Mesh[] = [];
  private normal: THREE.Material[] = [];

  constructor(name: ModelName, source: THREE.Object3D) {
    super();
    this.add(source.clone(true));
    this.traverse((o) => {
      if (o.name.startsWith(`${name}_`)) {
        this.parts[o.name.slice(name.length + 1)] = o;
        this.rest.set(o, o.position.clone());
      }
      if (!(o instanceof THREE.Mesh)) return;
      if (name === 'boss') o.material = BOSS_MATERIALS.get(o.material as THREE.Material) ?? o.material;
      o.castShadow = !isOutline(o.material as THREE.Material);
      this.paints.push(o);
      this.normal.push(o.material as THREE.Material);
    });
    if (this.parts.frown) this.frown(false);
    if (this.parts.mop) this.holdMop(false);
  }

  private gun: THREE.Object3D | undefined;
  /** Everybody has two pairs of arms: one with a gun, and one with a mop or broom for the Showdown. */
  holdMop(on: boolean): void {
    this.gun ??= this.part('arms');
    const mop = this.part('mop');
    this.gun.visible = !on;
    mop.visible = on;
    this.parts.arms = on ? mop : this.gun;
  }

  /** Swaps the smile for a frown, or back. */
  frown(on: boolean): void { this.part('mouth').visible = !on; this.part('frown').visible = on; }

  part(name: string): THREE.Object3D { return this.parts[name]!; }

  /** Puts every piece back where Blender left it. */
  relax(): void {
    for (const [part, position] of this.rest) { part.position.copy(position); part.rotation.set(0, 0, 0); part.scale.setScalar(1); }
  }

  /** Covers the whole model in one material for a moment, or puts its own back. Outlines stay. */
  cover(material: THREE.Material | null): void {
    this.paints.forEach((mesh, i) => { if (!isOutline(this.normal[i])) mesh.material = material ?? this.normal[i]!; });
  }

  /** Replaces every material for good. */
  dress(material: THREE.Material, line: THREE.Material | null): this {
    for (const mesh of [...this.paints]) {
      mesh.castShadow = false;
      mesh.renderOrder = 2;
      if (mesh.material === OUTLINE) { mesh.visible = line !== null; if (line) mesh.material = line; continue; }
      mesh.material = material;
      const mask = new THREE.Mesh(mesh.geometry, DEPTH_ONLY);
      mask.renderOrder = 1;
      mesh.add(mask);
    }
    return this;
  }
}

/** Many copies of one model with no moving parts, drawn together so a crowd costs no more than one. */
export class Herd extends THREE.Group {
  private copies: { mesh: THREE.InstancedMesh; at: THREE.Matrix4 }[] = [];
  private helper = new THREE.Object3D();
  private full = new THREE.Matrix4();
  private used = 0;

  constructor(source: THREE.Object3D, private max: number) {
    super();
    const root = source.clone(true);
    root.position.set(0, 0, 0);
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mesh = new THREE.InstancedMesh(o.geometry as THREE.BufferGeometry, o.material as THREE.Material, max);
      mesh.castShadow = o.material !== OUTLINE;
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.copies.push({ mesh, at: o.matrixWorld.clone() });
      this.add(mesh);
    });
  }

  /** Adds one more to this frame. Call `finish` after the last. */
  put(place: (spot: THREE.Object3D) => void): void {
    if (this.used >= this.max) return;
    const { helper } = this;
    helper.position.set(0, 0, 0); helper.rotation.set(0, 0, 0); helper.scale.setScalar(1);
    place(helper);
    helper.updateMatrix();
    for (const { mesh, at } of this.copies) mesh.setMatrixAt(this.used, this.full.multiplyMatrices(helper.matrix, at));
    this.used++;
  }

  finish(): void {
    for (const { mesh } of this.copies) { mesh.count = this.used; mesh.instanceMatrix.needsUpdate = true; }
    this.used = 0;
  }

  dispose(): void { for (const { mesh } of this.copies) mesh.dispose(); }
}

export class Cast {
  private constructor(private scene: THREE.Object3D) {
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) o.material = MATERIALS[(o.material as THREE.Material).name] ?? PAINT;
    });
  }

  static async load(): Promise<Cast> {
    return new Cast((await new GLTFLoader().loadAsync(FILE)).scene);
  }

  make(name: ModelName): Puppet {
    const source = this.scene.getObjectByName(name);
    if (!source) throw new Error(`No model called ${name}`);
    return new Puppet(name, source);
  }

  many(name: Prop, max: number): Herd {
    const source = this.scene.getObjectByName(name);
    if (!source) throw new Error(`No model called ${name}`);
    return new Herd(source, max);
  }

  ghost(who: CharacterId, model: ModelName = who): Puppet { return this.make(model).dress(GHOSTS[who].body, GHOSTS[who].line); }
}
