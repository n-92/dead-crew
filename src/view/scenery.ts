import * as THREE from 'three';
import { ARENA } from '../sim/config';
import { deck } from './deck';
import { ground, SAND_LEVEL } from './ground';
import { INK, toon } from './materials';
import type { Cast, Prop, Puppet } from './models';
import { sky } from './sky';
import type { Around } from './town';

type Placement = [name: Prop, x: number, z: number, turn: number, size?: number];

const BEACH: Placement[] = [
  ['hut', 0.5, -12.4, 0, 1.1],
  ['palm', -16.6, -10.2, 0.4, 1.15], ['palm', -18.6, -6.2, 2.2, 0.95], ['palm', 16.9, -10.6, 2.6, 1.2], ['palm', 19.0, -6.6, 0.9, 1.0],
  ['palm', -7.6, -13.2, 3.6, 1.0], ['palm', 9.4, -13.4, 5.6, 1.05], ['palm', -18.4, 7.4, 1.2, 1.0], ['palm', 18.8, 8.2, 3.3, 1.05],
  ['rockA', -20.3, -9.4, 0.4, 1.2], ['rockB', 20.4, -10.2, 2.2, 1.1], ['rockC', -15.6, 2.2, 1, 1], ['rockC', 16.0, -3.4, 2.4, 1.2], ['rockA', 20.0, 3.6, 3.7, 0.9],
  ['rockC', -10.2, -14.0, 0.5, 1.3], ['rockB', -21.0, 3.4, 4.2, 0.9], ['rockC', 6.6, -13.6, 4, 0.8],
  ['fern', -15.8, -10.6, 0, 1.1], ['fern', -17.6, -8.0, 1, 0.9], ['fern', 15.8, -10.0, 2, 1.2], ['fern', 18.2, -8.4, 3, 1], ['fern', -4.4, -12.6, 4, 0.9],
  ['fern', 17.6, 7.2, 5, 1], ['fern', -17.4, 8.4, 1, 1], ['bloom', -15.2, -8.9, 0, 1.15], ['bloom', 15.4, -8.4, 2, 1.15], ['bloom', -6.6, -12.0, 4, 1],
  ['bloom', 8.0, -12.2, 3, 1.05], ['bloom', -16.0, 5.6, 1, 1], ['bloom', 16.4, 5.4, 2, 1], ['bloom', 19.4, -4.8, 2, 0.9],
  ['parasol', -11.4, -11.8, 0.4, 1], ['lounger', -12.7, -11.4, 0.35, 1.1], ['lounger', -10.1, -11.6, -0.2, 1.1], ['parasol', 12.7, -11.9, 1.1, 1], ['lounger', 13.9, -11.2, -0.4, 1.1],
  ['towel', 11.3, -11.3, 0.5, 1.15], ['cooler', -8.9, -10.6, 0.5, 1], ['ball', 10.2, -10.6, 0, 1], ['castle', 15.6, 0.6, 0.4, 1.0], ['star', 15.2, 2.6, 1, 1], ['star', -15.4, -1.2, 2, 1.1],
  ['towel', -16.6, -3.4, 1.4, 1.15], ['ball', -15.4, -5.2, 1, 0.9], ['parasol', 17.6, -1.4, 2, 0.95],
  ['crate', 5.2, -11.7, 0.2, 1], ['crate', 5.3, -11.8, 0.7, 0.8], ['barrel', -3.3, -11.5, 0, 1.05], ['barrel', 6.4, -11.4, 0, 1],
];

/** Everything around the arena, and its small movements: palms, boats, gulls and lights. */
export class Scenery {
  readonly group = new THREE.Group();
  /** The deck with its fence, and what stands beside it. A road through town replaces both. */
  private deck = new THREE.Group();
  private beside = new THREE.Group();
  private swaying: { part: THREE.Object3D; phase: number }[] = [];
  private floating: { model: Puppet; y: number; phase: number }[] = [];
  private gulls: { model: Puppet; radius: number; speed: number; height: number; phase: number }[] = [];

  constructor(private cast: Cast, maxTexture: number) {
    this.deck.add(deck(ARENA.halfWidth, ARENA.halfDepth, maxTexture));
    this.group.add(sky(), ground(), this.deck, this.beside);
    BEACH.forEach(([name, x, z, turn, size = 1], i) => {
      const model = this.put(name, x, SAND_LEVEL, z, turn, size, z > -11.6 ? this.beside : this.group);
      if (name === 'palm') this.swaying.push({ part: model.part('crown'), phase: i });
      if (name === 'crate' && size < 1) model.position.y += 0.9;
    });
    this.fence();
    this.lights();

    for (const [name, x, z, turn, size, y] of [
      ['boat', -27, -27, 0.5, 1.2, -1.15], ['boat', 34, -38, 2.7, 1.4, -1.15], ['boat', -58, -70, 0.2, 1.6, -1.15],
      ['buoy', -12, -23.5, 0, 1, -1.1], ['buoy', 13, -24, 0, 1, -1.1], ['buoy', 30, -6, 0, 1, -1.1], ['buoy', -30, -3, 0, 1, -1.1],
    ] as const) this.floating.push({ model: this.put(name, x, y, z, turn, size), y, phase: x });
    this.put('islandA', -78, SAND_LEVEL, -165, 0.2, 3.2);
    this.put('islandB', 92, SAND_LEVEL, -150, -0.3, 3.0);
    this.put('islandB', 22, SAND_LEVEL, -230, 0.5, 2.4);
    for (let i = 0; i < 4; i++) {
      this.gulls.push({ model: this.put('gull', 0, 0, 0, 0, 1.0), radius: 17 + i * 6, speed: 0.13 + i * 0.02, height: 6.5 + i * 1.1, phase: i * 1.9 });
    }
  }

  show(around: Around): void {
    this.group.visible = around !== 'nothing';
    this.deck.visible = this.beside.visible = around === 'beach';
  }

  private put(name: Prop, x: number, y: number, z: number, turn: number, size: number, into: THREE.Group = this.group): Puppet {
    const model = this.cast.make(name);
    model.position.set(x, y, z);
    model.rotation.y = turn;
    model.scale.setScalar(size);
    into.add(model);
    return model;
  }

  /** Posts and sagging rope show where the arena ends without hiding anything. */
  private fence(): void {
    const x = ARENA.halfWidth + 0.85;
    const z = ARENA.halfDepth + 0.85;
    const posts: [number, number][] = [];
    const wide = 7;
    const tall = 4;
    for (let i = 0; i < wide; i++) posts.push([-x + (2 * x * i) / wide, -z]);
    for (let i = 0; i < tall; i++) posts.push([x, -z + (2 * z * i) / tall]);
    for (let i = 0; i < wide; i++) posts.push([x - (2 * x * i) / wide, z]);
    for (let i = 0; i < tall; i++) posts.push([-x, z - (2 * z * i) / tall]);
    const rope = toon({ color: 0xf3dcae });
    const ink = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
    posts.forEach(([px, pz], i) => {
      this.put('post', px, 0, pz, 0, 1, this.deck);
      const [nx, nz] = posts[(i + 1) % posts.length]!;
      const curve = new THREE.CatmullRomCurve3(Array.from({ length: 7 }, (_, k) => {
        const t = k / 6;
        return new THREE.Vector3(px + (nx - px) * t, 0.46 - Math.sin(t * Math.PI) * 0.24, pz + (nz - pz) * t);
      }));
      const line = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.055, 6), rope);
      line.castShadow = true;
      this.deck.add(line, new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.085, 6), ink));
    });
  }

  private lights(): void {
    const z = -ARENA.halfDepth - 1.5;
    const poles = [-13.6, -5.2, 6.2, 14.0];
    for (const x of poles) this.put('lamp', x, SAND_LEVEL, z, 0, 1, this.beside);
    const bulbs: THREE.Vector3[] = [];
    const wire = new THREE.MeshBasicMaterial({ color: INK });
    for (let i = 0; i + 1 < poles.length; i++) {
      const [a, b] = [poles[i]!, poles[i + 1]!];
      const at = (t: number) => new THREE.Vector3(a + (b - a) * t, 1.95 - Math.sin(t * Math.PI) * 0.75, z);
      const curve = new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, k) => at(k / 11)));
      this.beside.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.022, 4), wire));
      for (let k = 1; k < 9; k++) bulbs.push(at(k / 9).add(new THREE.Vector3(0, -0.13, 0)));
    }
    const colors = [0xffe08a, 0xff8f7a, 0x8af0e0, 0xffc3ea].map((c) => new THREE.Color(c));
    const glass = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.12, 1), new THREE.MeshBasicMaterial(), bulbs.length);
    const outline = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.155, 1), new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }), bulbs.length);
    bulbs.forEach((p, i) => {
      const m = new THREE.Matrix4().setPosition(p);
      glass.setMatrixAt(i, m);
      outline.setMatrixAt(i, m);
      glass.setColorAt(i, colors[i % colors.length]!);
    });
    this.beside.add(glass, outline);
  }

  update(now: number): void {
    for (const { part, phase } of this.swaying) {
      const gust = Math.sin(now * 0.9 + phase) * 0.6 + Math.sin(now * 2.3 + phase * 2.1) * 0.25;
      part.rotation.set(gust * 0.035, Math.sin(now * 0.5 + phase) * 0.05, gust * 0.055);
    }
    for (const { model, y, phase } of this.floating) {
      model.position.y = y + Math.sin(now * 1.1 + phase) * 0.12;
      model.rotation.z = Math.sin(now * 0.9 + phase) * 0.07;
      model.rotation.x = Math.sin(now * 0.7 + phase * 2) * 0.05;
    }
    for (const { model, radius, speed, height, phase } of this.gulls) {
      const a = now * speed + phase;
      model.position.set(Math.sin(a) * radius * 1.3, height + Math.sin(now * 0.6 + phase) * 0.8, -58 + Math.cos(a) * radius * 0.55);
      model.rotation.set(0, a + Math.PI / 2, -0.28, 'YXZ');
      // Flap for a while, then glide.
      const flap = Math.sin(now * 9 + phase) * Math.max(0, Math.sin(now * 0.7 + phase * 3));
      model.part('wingL').rotation.z = flap * 0.55;
      model.part('wingR').rotation.z = -flap * 0.55;
    }
  }
}
