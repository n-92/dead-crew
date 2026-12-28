import * as THREE from 'three';
import type { GameEvent } from '../sim/types';
import { beltAt, LAUNDRY, placeOf, type Bundle, type LaundryWorld } from '../sim/laundry/laundry';
import type { Colour } from '../sim/laundry/loads';
import type { CameraRig } from './camera';
import { Shape, type Effects } from './effects';
import { INK, toon } from './materials';
import type { Herd, Prop, Puppet } from './models';
import { clamp01, damp } from './motion';
import { knock, ring, TownView, type Frame } from './town';

const LOOKS: Record<Colour | 'sock', { model: Prop; tint: number }> = {
  red: { model: 'shirt', tint: 0xff5a4d }, blue: { model: 'jeans', tint: 0x4a9bff }, yellow: { model: 'dress', tint: 0xffcf3f }, green: { model: 'beanie', tint: 0x4fd07f }, sock: { model: 'sock', tint: 0xa79ec4 },
};
const KINDS = Object.keys(LOOKS) as (keyof typeof LOOKS)[];
/** Clothes lean back, so the camera sees them face on. */
const LEAN = -0.78;
const FRONT = placeOf(0, LAUNDRY.full).z - LAUNDRY.step / 2;

interface Item { x: number; y: number; z: number; size: number; kind: Bundle['kind']; fly: number }

/** The Laundromat: nine belts of washing on their way out of nine machines. */
export class LaundryView extends TownView<LaundryWorld> {
  readonly around = 'beach';
  override readonly hold = LAUNDRY.hold;
  private herds = new Map<keyof typeof LOOKS, Herd>(KINDS.map((kind) => [kind, this.cast.many(LOOKS[kind].model, 80)]));
  private items = new Map<number, Item>();
  /** What an overflow throws off the belts, on its way over the front edge. */
  private spilt: (Item & { age: number; vx: number; turn: number })[] = [];
  private spilling = false;
  private hands = new Map<Colour, Puppet>();
  private nexts = new Map<Colour, Puppet>();
  private washers: { model: Puppet; kick: number }[] = [];
  private tread: THREE.CanvasTexture | null = null;
  private roll = 0;
  private lane!: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private line!: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;

  constructor(...args: ConstructorParameters<typeof TownView>) {
    super(...args);
    this.group.add(...this.herds.values());
    for (const map of [this.hands, this.nexts]) for (const colour of ['red', 'blue', 'yellow', 'green'] as const) {
      const model = this.cast.make(LOOKS[colour].model);
      map.set(colour, model);
      this.group.add(model);
    }
  }

  protected open(): void {
    this.items.clear();
    this.spilt = [];
    this.spilling = false;
    if (this.washers.length === 0) this.furnish();
  }

  private furnish(): void {
    const width = 26.4;
    const depth = 17.4;
    const tiles = this.picture(width, depth, 60, (c) => {
      for (let x = 0; x < width; x += 1.2) for (let z = 0; z < depth; z += 1.2) {
        c.fillStyle = (Math.round(x / 1.2) + Math.round(z / 1.2)) % 2 ? '#cdf0ea' : '#fff7ea';
        c.fillRect(x, z, 1.21, 1.21);
      }
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2), toon({ map: tiles }, 0));
    floor.position.y = 0.015;
    floor.receiveShadow = true;
    this.built = new THREE.Group();
    this.group.add(this.built);
    this.built.add(floor);
    // Back wall and sides, open to the beach above.
    this.box(this.built, [width, 2.9, 0.35], [0, 0, -9], 0xff9a76, 0.06);
    this.box(this.built, [width, 0.34, 0.5], [0, 2.75, -9], 0xfff4e2, 0.05);
    for (const s of [-1, 1]) this.box(this.built, [0.35, 1.05, depth - 0.2], [s * (width / 2), 0, -0.2], 0xffe9cf, 0.06);
    this.box(this.built, [width, 0.35, 0.35], [0, 0, 8.55], 0xffe9cf, 0.06);
    const sign = this.picture(9, 1.3, 70, (c) => {
      c.fillStyle = '#231540'; c.beginPath(); c.roundRect(0, 0, 9, 1.3, 0.3); c.fill();
      c.fillStyle = '#fff4e2'; c.beginPath(); c.roundRect(0.1, 0.1, 8.8, 1.1, 0.24); c.fill();
      c.fillStyle = '#ff5f4e'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '900 0.86px "Avenir Next", "Trebuchet MS", sans-serif'; c.fillText('LAUNDROMAT', 4.5, 0.7);
    });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.3), new THREE.MeshBasicMaterial({ map: sign, transparent: true }));
    board.position.set(0, 3.55, -8.9);
    board.rotation.x = -0.35;
    this.built.add(board);

    this.tread = this.picture(1, 1, 96, (c) => {
      c.fillStyle = '#6d62a0'; c.fillRect(0, 0, 1, 1);
      c.fillStyle = '#7f74b4'; c.beginPath(); c.moveTo(0, 0.1); c.lineTo(0.5, 0.42); c.lineTo(1, 0.1); c.lineTo(1, 0.4); c.lineTo(0.5, 0.72); c.lineTo(0, 0.4); c.fill();
    });
    this.tread.wrapS = this.tread.wrapT = THREE.RepeatWrapping;
    const length = FRONT + 0.5 + 7.2;
    this.tread.repeat.set(1, length / 1.45);
    const cloth = toon({ map: this.tread }, 0);
    for (let b = 0; b < LAUNDRY.belts; b++) {
      const { x } = placeOf(b, 0);
      this.box(this.built, [2.06, 0.3, length], [x, 0, -7.2 + length / 2], 0x4a3f7c, 0.05);
      const top = new THREE.Mesh(new THREE.PlaneGeometry(1.86, length).rotateX(-Math.PI / 2), cloth);
      top.position.set(x, 0.31, -7.2 + length / 2);
      top.receiveShadow = true;
      this.built.add(top);
      const model = this.cast.make('washer');
      model.position.set(x, 0, -7.9);
      model.scale.setScalar(1.06);
      this.built.add(model);
      this.washers.push({ model, kick: 0 });
    }
    this.lane = new THREE.Mesh(new THREE.PlaneGeometry(1.9, length).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.3, depthWrite: false }));
    this.lane.position.set(0, 0.325, -7.2 + length / 2);
    this.line = new THREE.Mesh(new THREE.BoxGeometry(LAUNDRY.belts * LAUNDRY.beltWidth, 0.1, 0.16), new THREE.MeshBasicMaterial({ color: 0xff5f4e }));
    this.line.position.set(0, 0.36, FRONT + 0.1);
    const under = new THREE.Mesh(new THREE.BoxGeometry(LAUNDRY.belts * LAUNDRY.beltWidth + 0.1, 0.08, 0.27), new THREE.MeshBasicMaterial({ color: INK }));
    under.position.set(0, 0.34, FRONT + 0.1);
    this.built.add(this.lane, under, this.line);
  }

  react(events: readonly GameEvent[], _world: LaundryWorld, fx: Effects, rig: CameraRig): number {
    let still = 0;
    let washed = 0;
    let chain = 0;
    for (const e of events) {
      if (e.type === 'washed') {
        washed++;
        chain = e.chain;
        const tint = e.look === 'sheet' ? 0xffffff : LOOKS[e.look].tint;
        fx.impact(e.x, 0.9, e.z, 1.15, tint, 0.16);
        fx.chunk(e.x, e.z, 3, [tint, 0xffffff], 5, 0.18);
        // Soap bubbles.
        for (let i = 0; i < 4; i++) fx.add({ shape: Shape.Orb, x: e.x + (Math.random() - 0.5) * 1.2, y: 0.8, z: e.z + (Math.random() - 0.5), size: 0.12 + Math.random() * 0.16, color: 0xbdf4ff, life: 0.5 + Math.random() * 0.5, vy: 2 + Math.random() * 2.4 });
      }
      if (e.type === 'toss') fx.puff(e.x, e.z - 0.6, 3, { size: 0.2, speed: 1.8 });
      if (e.type === 'land') fx.puff(e.x, e.z, 4, { size: 0.2, speed: 1.8, y: 0.4 });
      if (e.type === 'refused') fx.impact(e.x, 1.6, e.z - 0.6, 0.8, 0xff5f4e, 0.12);
      if (e.type === 'newRow') for (const w of this.washers) w.kick = 1;
      if (e.type === 'overflow') { this.spilling = true; still = knock(fx, rig, e.x, 0, e.z); for (let i = 0; i < LAUNDRY.belts; i++) fx.puff(placeOf(i, 0).x, FRONT, 4, { size: 0.5, speed: 3.5, up: 2.4, color: 0xffffff }); }
    }
    if (washed > 0) { rig.shake(Math.min(0.4, 0.08 + washed * 0.015 + chain * 0.05)); if (washed >= 8 || chain > 1) rig.zoom(0.3); }
    return still;
  }

  update(world: LaundryWorld, { crew, dt, now, fx }: Frame): void {
    const { laundry: s, player } = world;
    const seen = new Set<number>();
    const me = crew.get(player.id)!.model;
    const deepest = Math.max(...s.belts.map((b) => b.length));
    s.belts.forEach((belt, b) => belt.forEach((bundle, r) => {
      seen.add(bundle.id);
      const to = placeOf(b, r);
      let item = this.items.get(bundle.id);
      if (!item) {
        const thrown = s.thrown?.id === bundle.id;
        item = thrown ? { x: me.position.x, y: 2.2, z: me.position.z - 0.6, size: 1.1, kind: bundle.kind, fly: 1 } : { x: to.x, y: 0.7, z: to.z - LAUNDRY.step, size: 0.4, kind: bundle.kind, fly: 0 };
        this.items.set(bundle.id, item);
      }
      const rate = item.fly > 0 ? 15 : 11;
      item.x = damp(item.x, to.x, rate, dt);
      item.z = damp(item.z, to.z, rate, dt);
      item.y = damp(item.y, 0.95, 12, dt);
      item.size = damp(item.size, 1.12, 12, dt);
      item.fly = Math.max(0, item.fly - dt * 3);
      if (bundle.kind === 'sheet') return;
      // The last ones before the edge fidget.
      const panic = r >= LAUNDRY.full - 1 ? Math.sin(now * 28 + b) * 0.09 : 0;
      this.herds.get(bundle.kind)!.put((o) => {
        o.position.set(item.x, item.y + Math.sin(now * 2.4 + b * 0.7 + r) * 0.03, item.z);
        o.rotation.set(LEAN + item.fly * -5, 0, panic + Math.sin(bundle.id * 2.7) * 0.06);
        o.scale.setScalar(item.size);
      });
    }));
    for (const [id, item] of this.items) {
      if (seen.has(id)) continue;
      this.items.delete(id);
      if (this.spilling && item.kind !== 'sheet') this.spilt.push({ ...item, age: 0, vx: Math.sin(id * 7.3) * 2.2, turn: Math.sin(id * 3.1) * 7 });
    }
    this.spilling = false;
    this.spilt = this.spilt.filter((s) => {
      s.age += dt;
      s.x += s.vx * dt;
      s.z += (5 + s.age * 16) * dt;
      s.y = Math.max(0.35, 0.95 + Math.sin(Math.min(1, s.age / 0.55) * Math.PI) * 1.3 - (s.age > 0.55 ? (s.age - 0.55) * 4 : 0));
      if (s.kind !== 'sheet') this.herds.get(s.kind)!.put((o) => {
        o.position.set(s.x, s.y, s.z);
        o.rotation.set(LEAN + s.age * 6, 0, s.age * s.turn);
        o.scale.setScalar(s.size * clamp01((1 - s.age) * 4));
      });
      return s.age < 1;
    });
    for (const herd of this.herds.values()) herd.finish();

    // What you hold, and what comes after it.
    const running = world.status === 'running';
    for (const [colour, model] of this.hands) {
      model.visible = running && s.hand === colour;
      model.position.set(me.position.x, 1.8 + Math.sin(now * 3) * 0.05, me.position.z - 1.75);
      model.rotation.set(LEAN, 0, Math.sin(now * 2.2) * 0.07);
      model.scale.setScalar(damp(model.scale.x, model.visible ? 1.05 : 0.3, 14, dt));
    }
    for (const [colour, model] of this.nexts) {
      model.visible = running && s.next === colour;
      model.position.set(me.position.x + 1.45, 1.2, me.position.z - 0.7);
      model.rotation.set(LEAN, 0, 0.12);
      model.scale.setScalar(0.55);
    }
    const belt = beltAt(player.x);
    const tint = LOOKS[s.hand].tint;
    this.lane.visible = running;
    this.lane.position.x = damp(this.lane.position.x, placeOf(belt, 0).x, 24, dt);
    this.lane.material.color.set(tint);
    const spot = placeOf(belt, s.belts[belt]!.length);
    if (running && s.belts[belt]!.length < LAUNDRY.full && s.busy === 0) {
      ring(fx, this.lane.position.x, 0.42, spot.z, 0.72 + 0.06 * Math.sin(now * 6), 0xffffff, 0.55);
      fx.stamp(Shape.Glow, this.lane.position.x, 0.4, spot.z, 1.1, 1.0, 0, tint, true, 0.8);
    }

    // The machines shudder before a new row, and the line at the front turns red as the belts fill.
    const soon = running ? clamp01(1 - s.row / 70) : 0;
    this.washers.forEach((w, i) => {
      w.kick = damp(w.kick, 0, 6, dt);
      w.model.rotation.z = Math.sin(now * 46 + i) * 0.035 * soon;
      w.model.scale.set(1.06 * (1 + w.kick * 0.08), 1.06 * (1 - w.kick * 0.12 + soon * 0.03), 1.06);
    });
    this.roll = damp(this.roll, Math.floor(world.tick / 6) * 0.02, 10, dt);
    this.tread!.offset.y = this.roll % 1;
    const danger = clamp01((deepest - 4) / 3);
    if (this.spilt.length > 0) this.line.material.color.set(Math.sin(now * 40) > 0 ? 0xffffff : 0xff2f3e);
    else this.line.material.color.set(0xffe08a).lerp(this.alarm, danger * (deepest >= LAUNDRY.full ? 0.6 + 0.4 * Math.sin(now * 14) : 1));
    for (const g of world.ghosts) fx.stamp(Shape.Glow, g.x, 0.42, g.z, 1.5, 1.3, 0, 0x6fe9ff, true, 0.7);
  }
  private alarm = new THREE.Color(0xff2f3e);
  override floorOf(id: number): number { return this.world?.ghosts.some((g) => g.id === id) ? 0.32 : 0; }
}
