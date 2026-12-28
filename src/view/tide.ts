import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA } from '../sim/config';
import type { GameEvent } from '../sim/types';
import { boardAt, isHeld, middleOfBoard, TIDE, waveFront, type TideWorld } from '../sim/tide/tide';
import type { CameraRig } from './camera';
import { Shape, type Effects } from './effects';
import { INK, toon } from './materials';
import type { Puppet } from './models';
import { clamp01, damp, ease } from './motion';
import { sea, skirt } from './sea';
import { sky } from './sky';
import { knock, ring, TownView, type Frame } from './town';

const WATER = -1.05;
const COUNT = TIDE.across * TIDE.deep;
const WOOD = { solid: [0xe9b98a, 0xe0a878, 0xefc79b], creaking: 0xd8694a, held: 0xfff3d6 };
const SIZES = { ball: 1.05, cooler: 1.0, lounger: 0.95, crate: 0.95, star: 1.35, barrel: 1.0 };

/** High Tide: a pier of loose boards over open sea, and the waves that come for it. */
export class TideView extends TownView<TideWorld> {
  readonly around = 'nothing';
  override readonly hold = TIDE.hold;
  private boards: THREE.InstancedMesh;
  private edges: THREE.InstancedMesh;
  private depths = new Float32Array(COUNT);
  private wave = this.makeWave();
  private things = new Map<number, Puppet>();
  private saved: { model: Puppet; age: number }[] = [];
  /** A bright line around the boards each ghost is holding up. */
  private frames = [0, 1].map(() => {
    const frame = new THREE.Group();
    const paint = new THREE.MeshBasicMaterial({ color: 0x8ff2ff });
    const half = TIDE.board * 1.5;
    for (const [w, d, x, z] of [[1, 0.05, 0, -0.5], [1, 0.05, 0, 0.5], [0.05, 1, -0.5, 0], [0.05, 1, 0.5, 0]] as const) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(w * half * 2, 0.12, d * half * 2), paint);
      side.position.set(x * half * 2, 0.1, z * half * 2);
      frame.add(side);
    }
    return frame;
  });
  private helper = new THREE.Object3D();
  private tint = new THREE.Color();
  private floating: { model: THREE.Object3D; y: number; phase: number }[] = [];

  constructor(...args: ConstructorParameters<typeof TownView>) {
    super(...args);
    const water = sea(false);
    water.reef.value = 0.6;
    water.mesh.position.y = WATER;
    this.group.add(sky(), water.mesh, this.wave, ...this.frames);
    const planks = (grow: number) => mergeGeometries([-0.63, 0, 0.63].map((x) => new THREE.BoxGeometry(0.57 + grow, 0.2 + grow, 1.9 + grow).translate(x, -0.1, 0)));
    this.boards = new THREE.InstancedMesh(planks(0), toon({}, 0), COUNT);
    this.edges = new THREE.InstancedMesh(planks(0.07), new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }), COUNT);
    this.boards.castShadow = this.boards.receiveShadow = true;
    this.boards.frustumCulled = this.edges.frustumCulled = false;
    this.group.add(this.boards, this.edges);
    for (let i = 0; i < COUNT; i++) this.boards.setColorAt(i, this.tint.set(WOOD.solid[i % 3]!));
    const put = (name: 'islandA' | 'islandB' | 'buoy' | 'boat' | 'post' | 'rockA' | 'rockB', x: number, y: number, z: number, turn: number, size: number) => {
      const model = this.cast.make(name);
      model.position.set(x, y, z); model.rotation.y = turn; model.scale.setScalar(size);
      this.group.add(model);
      return model;
    };
    put('islandA', -70, WATER, -150, 0.2, 3.2); put('islandB', 84, WATER, -140, -0.3, 3);
    for (const [x, z, n] of [[-19, -13, 'buoy'], [18, -17, 'buoy'], [-22, 6, 'buoy'], [27, -34, 'boat'], [-34, -44, 'boat']] as const) this.floating.push({ model: put(n, x, WATER, z, x, 1.2), y: WATER, phase: x });
    // What still stands of the pier's railings: piles at the corners and along the edges.
    for (const [x, z] of [[-13.7, -8.7], [13.7, -8.7], [-13.7, 8.7], [13.7, 8.7], [-13.7, 0], [13.7, 0], [-6.5, -8.7], [6.5, -8.7]] as const) {
      const pile = put('post', x, WATER - 0.3, z, 0, 1.7);
      pile.scale.y = 2.6;
      const foam = skirt(0.55);
      foam.position.set(x, WATER, z);
      this.group.add(foam);
    }
  }

  protected open(): void {
    this.depths.fill(0);
    for (const model of this.things.values()) this.group.remove(model);
    for (const { model } of this.saved) this.group.remove(model);
    this.things.clear();
    this.saved = [];
    this.wave.visible = false;
  }

  /** A long curling wall of water. Its crest breaks into white, in facets like everything else. */
  private makeWave(): THREE.Mesh {
    // From the back of the wave, over the lip, to its foot. z then height.
    const profile = [[-7, 0], [-5, 0.7], [-3.2, 1.7], [-1.6, 2.7], [-0.2, 3.25], [0.9, 3.2], [1.45, 2.7], [1.2, 2.1], [0.55, 1.6], [0.35, 0.9], [0.7, 0]] as const;
    const across = 44;
    const width = 84;
    const at: number[] = [];
    const colours: number[] = [];
    const shades = [0x1f93c9, 0x1f93c9, 0x27a9d3, 0x35c0d8, 0xdffaff, 0xffffff, 0xffffff, 0xbdf3f4, 0x5ed6de, 0x2fb7d2, 0x1f9fcb].map((h) => new THREE.Color(h));
    const point = (i: number, k: number) => {
      const x = (i / across - 0.5) * width;
      const [z, y] = profile[k]!;
      const wild = k >= 3 && k <= 7 ? 1 : 0.3;
      return [x + Math.sin(i * 2.3 + k) * 0.35, y * (1 + 0.12 * Math.sin(i * 1.7) + 0.08 * Math.sin(i * 0.6 + 2)) * (0.97 + wild * 0.06 * Math.sin(i * 4.1 + k * 2)), z + Math.sin(i * 0.9) * 0.55 + wild * 0.25 * Math.sin(i * 3.3 + k)];
    };
    for (let i = 0; i < across; i++) for (let k = 0; k + 1 < profile.length; k++) {
      const quad = [point(i, k), point(i, k + 1), point(i + 1, k + 1), point(i + 1, k)];
      const colour = shades[k + (Math.sin(i * 5.3 + k * 3) > 0.55 ? 1 : 0)]!;
      for (const n of [0, 1, 2, 0, 2, 3]) { at.push(...quad[n]!); colours.push(colour.r, colour.g, colour.b); }
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    shape.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    shape.computeVertexNormals();
    const mesh = new THREE.Mesh(shape, toon({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.93, emissive: 0x2a7fa8, emissiveIntensity: 0.25 }, 0));
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.visible = false;
    return mesh;
  }

  react(events: readonly GameEvent[], world: TideWorld, fx: Effects, rig: CameraRig): number {
    let still = 0;
    for (const e of events) {
      if (e.type === 'boardGone') this.splash(fx, e.x, e.z, 7, 0.8);
      if (e.type === 'fellIn') { still = knock(fx, rig, e.x, 0, e.z); this.splash(fx, e.x, e.z, 18, 1.3); }
      if (e.type === 'waveHits') rig.shake(0.6);
      if (e.type === 'saved') {
        fx.impact(e.x, 1, e.z, 1.5, 0xffd257, 0.16);
        fx.shockwave(e.x, e.z, 2.4, 0xffd257, 0.4);
        const id = [...this.things.keys()].find((key) => !world.tide.things.some((t) => t.id === key));
        const model = id === undefined ? undefined : this.things.get(id);
        if (model) { this.things.delete(id!); this.saved.push({ model, age: 0 }); }
      }
    }
    return still;
  }

  private splash(fx: Effects, x: number, z: number, count: number, size: number): void {
    fx.shockwave(x, z, 1.7 * size, 0xffffff, 0.45);
    fx.puff(x, z, count, { size: 0.34 * size, speed: 3 * size, up: 5 * size, life: 0.5, color: 0xf2feff });
  }

  override floorOf(): number { return 0; }

  update(world: TideWorld, { crew, blend, dt, now, fx }: Frame): void {
    const { tide, player } = world;
    const front = waveFront(tide);
    const coming = tide.wave > 0 && tide.wave <= TIDE.warn;
    tide.boards.forEach((board, i) => {
      const { x, z } = middleOfBoard(i);
      const held = isHeld(world, i);
      const worn = board.state === 'creaking' ? board.at / tide.crack : 0;
      const gone = board.state === 'under';
      this.depths[i] = damp(this.depths[i]!, gone ? 2.3 : worn * 0.2, gone ? 7 : 9, dt);
      const shake = worn > 0 ? 0.03 + worn * 0.07 : 0;
      this.helper.position.set(x + Math.sin(now * 47 + i) * shake * 0.5, -this.depths[i]! + (held ? 0.05 : 0) + Math.sin(now * 1.6 + x * 0.5 + z * 0.35) * 0.035, z);
      this.helper.rotation.set(Math.sin(now * 31 + i) * shake * 0.5 + this.depths[i]! * 0.16, 0, Math.cos(now * 37 + i) * shake * 0.6 + this.depths[i]! * (i % 2 ? 0.12 : -0.12));
      this.helper.updateMatrix();
      this.boards.setMatrixAt(i, this.helper.matrix);
      this.edges.setMatrixAt(i, this.helper.matrix);
      this.tint.set(WOOD.solid[(i * 7) % 3]!);
      if (held) this.tint.lerp(this.other.set(WOOD.held), 0.22);
      else if (worn > 0) this.tint.lerp(this.other.set(WOOD.creaking), 0.25 + worn * 0.75);
      // The edge the wave will hit flashes before it lands.
      if (coming && z < -ARENA.halfDepth + TIDE.board) this.tint.lerp(this.other.set(0xe8fdff), 0.35 + 0.35 * Math.sin(now * 12));
      this.boards.setColorAt(i, this.tint);
      if (gone && this.depths[i]! > 0.8 && tide.wave > 0 && board.at < TIDE.under) ring(fx, x, WATER + 0.06, z, 0.4 + 0.5 * ((now * 0.5 + i * 0.37) % 1), 0x9fe6ea, 0.3);
    });
    this.boards.instanceMatrix.needsUpdate = this.edges.instanceMatrix.needsUpdate = true;
    this.boards.instanceColor!.needsUpdate = true;

    for (const actor of [player, ...world.ghosts]) {
      const drawn = crew.get(actor.id)!.model;
      drawn.position.y = actor === player && world.status === 'dead' ? damp(drawn.position.y, -2.4, 3, 1) : drawn.position.y - Math.min(0.25, this.depths[boardAt(actor)]!);
      if (actor !== player) fx.stamp(Shape.Glow, actor.x, 0.07, actor.z, 3.4, 3.4, 0, 0x6fe9ff, true, 0.24 + 0.06 * Math.sin(now * 3));
    }

    this.frames.forEach((frame, i) => {
      const ghost = world.ghosts[i];
      frame.visible = ghost !== undefined;
      if (!ghost) return;
      const m = middleOfBoard(boardAt(ghost));
      frame.position.set(m.x, 0, m.z);
    });

    for (const thing of tide.things) {
      let model = this.things.get(thing.id);
      if (!model) { model = this.cast.make(thing.kind); model.scale.setScalar(0.01); this.things.set(thing.id, model); this.group.add(model); }
      model.scale.setScalar(damp(model.scale.x, SIZES[thing.kind], 9, dt));
      // It floats when the board under it is gone.
      const sunk = this.depths[boardAt(thing)]!;
      model.position.set(thing.x, Math.max(WATER - 0.1, 0.05 - sunk) + Math.abs(Math.sin(now * 3.2 + thing.id)) * 0.16, thing.z);
      model.rotation.y = now * 0.9 + thing.id;
      if (sunk > 0.5) continue;
      fx.stamp(Shape.Glow, thing.x, 0.06, thing.z, 1.9, 1.7, 0, 0xffb52e, true, 0.62);
      ring(fx, thing.x, 0.07, thing.z, 1.05 + 0.12 * Math.sin(now * 4), 0xffe08a);
    }
    const me = crew.get(player.id)!.model.position;
    this.saved = this.saved.filter((s) => {
      s.age += dt * 2.6;
      s.model.position.lerp(this.probe.set(me.x, 2.8 + s.age, me.z), 1 - Math.exp(-14 * dt));
      s.model.scale.setScalar(Math.max(0.01, 1 - s.age));
      s.model.rotation.y += dt * 14;
      if (s.age < 1) return true;
      this.group.remove(s.model);
      return false;
    });

    // It swells on the horizon, races in, rolls over the pier and dies away in front of it.
    const passed = front !== null && front > ARENA.halfDepth;
    this.wave.visible = coming || front !== null;
    if (coming) {
      const t = 1 - (tide.wave - blend) / TIDE.warn;
      this.wave.position.set(Math.sin(now * 0.8) * 1.5, WATER - 0.4 - (1 - ease(clamp01(t * 1.6))) * 3, -ARENA.halfDepth - 1.4 - (1 - t) * 21);
      this.wave.scale.set(1, 0.7 + 0.35 * t, 1);
    } else if (front !== null) {
      const step = (ARENA.halfDepth * 2 + 2) / TIDE.roll;
      this.wave.position.z = front + blend * step - 0.6;
      this.wave.position.y = WATER - 0.4 - (passed ? Math.min(4, (front - ARENA.halfDepth) * 0.45) : 0);
      if (!passed) for (let i = 0; i < 3; i++) fx.puff((Math.random() - 0.5) * 30, front + 0.6, 2, { size: 0.34, speed: 2.4, up: 4, y: 1.4 + Math.random(), life: 0.4, color: 0xffffff });
    }
    for (const { model, y, phase } of this.floating) {
      model.position.y = y + Math.sin(now * 1.1 + phase) * 0.14;
      model.rotation.z = Math.sin(now * 0.9 + phase) * 0.09;
    }
  }
  private other = new THREE.Color();
  private probe = new THREE.Vector3();
}
