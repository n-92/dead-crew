import * as THREE from 'three';
import type { GameEvent } from '../sim/types';
import { gust, ROOFS, type RoofsWorld } from '../sim/roofs/roofs';
import { BLOCKS, type Block, type Roof } from '../sim/roofs/roofs-map';
import type { CameraRig } from './camera';
import { Shape, type Effects } from './effects';
import { toon } from './materials';
import type { Prop, Puppet } from './models';
import { clamp01, damp, Spring } from './motion';
import { sea } from './sea';
import { sky } from './sky';
import { css } from './interior';
import { knock, ring, sparkle, TownView, type Frame } from './town';

/** From the feet of a ghost to the top of its head, where you stand. */
const TALL = 2.3;
const STREET = -13;
const FACE = 1.25;
const BACK = -4.4;
const WALLS = [[0xff8f73, 0xd9694f], [0xffc861, 0xdc9a35], [0x4fc3b5, 0x2f988c], [0xa68be0, 0x7c62bd], [0xff9fb0, 0xd87285], [0x7fb8f0, 0x5590cd]] as const;

/** The Rooftops, seen from the side: houses to run over, awnings to bounce on, and the town behind. */
export class RoofsView extends TownView<RoofsWorld> {
  readonly around = 'nothing';
  private block: Block | null = null;
  private rollers = new Map<number, Puppet>();
  private cloths: { mesh: THREE.Object3D; spring: Spring; x: number }[] = [];
  private fans: Puppet[] = [];
  private town = new THREE.Group();
  private far = new THREE.Group();
  private spin = 0;
  private flag: THREE.Object3D | null = null;
  private air = 0;

  constructor(...args: ConstructorParameters<typeof TownView>) {
    super(...args);
    const water = sea(false);
    water.reef.value = 0.8;
    water.mesh.position.set(45, STREET - 0.4, 0);
    this.far.add(sky(), water.mesh);
    this.group.add(this.far, this.town);
    this.buildTown();
  }

  protected open(world: RoofsWorld): void {
    for (const model of this.rollers.values()) this.group.remove(model);
    this.rollers.clear();
    this.air = 0;
    if (world.roofs.block !== this.block) this.raise(this.block = world.roofs.block);
    for (const fan of this.fans) fan.visible = world.roofs.plan === 'gusts';
    for (const roller of world.roofs.rollers) {
      const model = this.cast.make('roller');
      model.scale.setScalar(1.12);
      this.rollers.set(roller.id, model);
      this.group.add(model);
    }
  }

  /** Two rows of quiet, hazy houses further back, and the palms along the street. */
  private buildTown(): void {
    const pale = new THREE.Color(0xffc9a0);
    const boxes: { mesh: THREE.BoxGeometry; colour: THREE.Color; at: THREE.Vector3 }[] = [];
    for (const [z, haze, tall, step] of [[-15, 0.42, 9, 8.5], [-30, 0.66, 13, 11]] as const) for (let i = 0; i < 17; i++) {
      const height = tall + Math.sin(i * 2.6 + z) * 3.4;
      const width = step * (0.72 + 0.2 * Math.sin(i * 4.1));
      boxes.push({ mesh: new THREE.BoxGeometry(width, height, 6), colour: new THREE.Color(WALLS[(i * 5 + (z < -20 ? 2 : 0)) % WALLS.length]![0]).lerp(pale, haze), at: new THREE.Vector3(-26 + i * step, STREET + height / 2, z) });
    }
    for (const { mesh, colour, at } of boxes) {
      const house = new THREE.Mesh(mesh, toon({ color: colour }, 0));
      house.position.copy(at);
      this.town.add(house);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(mesh.parameters.width + 0.5, 0.5, 6.4), toon({ color: colour.clone().lerp(new THREE.Color(0xffffff), 0.4) }, 0));
      cap.position.copy(at).setY(at.y + mesh.parameters.height / 2);
      this.town.add(cap);
      // A few lit windows.
      const { width, height } = mesh.parameters;
      for (let k = 0; k < 5; k++) {
        const pane = new THREE.Mesh(PANE, PANES[(k + Math.round(at.x)) & 1]!);
        pane.position.set(at.x + (((k * 0.37 + 0.13) % 1) - 0.5) * (width - 1.6), STREET + height - 1.6 - (k % 3) * 1.9, at.z + 3.02);
        this.town.add(pane);
      }
    }
    const ground = new THREE.Mesh(new THREE.BoxGeometry(260, 1, 60), toon({ color: 0xf0c993 }, 0));
    ground.position.set(45, STREET - 0.5, -10);
    this.town.add(ground);
    for (let i = 0; i < 12; i++) {
      const palm = this.cast.make('palm');
      palm.position.set(-14 + i * 10.3, STREET, -8.6 - (i % 2) * 2);
      palm.scale.setScalar(1.9 + (i % 3) * 0.35);
      palm.rotation.y = i * 1.7;
      this.town.add(palm);
    }
  }

  private raise(block: Block): void {
    this.clear();
    this.cloths = [];
    this.fans = [];
    this.flag = null;
    const which = BLOCKS.indexOf(block);
    block.roofs.forEach((roof, i) => this.house(roof, WALLS[(i * 2 + which) % WALLS.length]!, i + which * 3, block));
    for (const awning of block.awnings) this.shop(awning);
    const last = block.roofs[block.roofs.length - 1]!;
    if (which === BLOCKS.length - 1) {
      const tower = this.cast.make('tower');
      tower.position.set(last.to - 2.6, last.y, -2.3);
      this.built.add(tower);
    } else {
      this.box(this.built, [0.14, 4.2, 0.14], [block.goal + 0.9, last.y, -0.9], 0xfff4e2, 0.04);
      const flag = new THREE.Group();
      this.box(flag, [1.9, 1.15, 0.06], [0.95, -0.55, 0], 0xffc93c, 0.05);
      this.box(flag, [0.5, 0.5, 0.02], [0.95, -0.2, 0.05], 0xfff4e2, 0);
      flag.position.set(block.goal + 0.98, last.y + 3.5, -0.9);
      this.built.add(flag);
      this.flag = flag;
    }
  }

  private house(roof: Roof, [wall, shade]: readonly [number, number], look: number, block: Block): void {
    const width = roof.to - roof.from;
    const middle = (roof.from + roof.to) / 2;
    const tall = 17;
    const depth = FACE - BACK;
    this.box(this.built, [width - 0.1, tall, depth], [middle, roof.y - tall - 0.3, (FACE + BACK) / 2], shade, 0.07);
    // The front, with its windows, shutters and washing lines.
    const map = this.picture(width - 0.1, tall, 34, (c) => {
      c.fillStyle = css(wall); c.fillRect(0, 0, width, tall);
      c.fillStyle = css(shade);
      for (let y = 0.7; y < tall; y += 4.1) c.fillRect(0, y + 3.3, width, 0.22);
      const count = Math.max(1, Math.floor((width - 1) / 2.7));
      const gap = (width - 0.1) / count;
      for (let y = 1.0; y < tall; y += 4.1) for (let k = 0; k < count; k++) {
        const x = gap * (k + 0.5);
        const n = (k * 7 + Math.round(y) * 3 + look * 5) % 11;
        c.fillStyle = css(0x231540); c.fillRect(x - 0.62, y - 0.07, 1.24, 1.84);
        c.fillStyle = n % 3 === 0 ? '#ffe9a8' : '#5b7fc4'; c.fillRect(x - 0.53, y, 1.06, 1.66);
        c.fillStyle = n % 3 === 0 ? '#fff6d8' : '#8fb4ea'; c.beginPath(); c.moveTo(x - 0.53, y + 1.2); c.lineTo(x + 0.2, y); c.lineTo(x + 0.53, y); c.lineTo(x - 0.53, y + 1.66); c.fill();
        c.fillStyle = css(0x231540); c.fillRect(x - 0.04, y, 0.08, 1.66); c.fillRect(x - 0.53, y + 0.72, 1.06, 0.08);
        c.fillStyle = '#fff4e2'; for (const s of [-1, 1]) c.fillRect(x + s * 0.85 - 0.2, y - 0.07, 0.4, 1.84);
        if (n % 4 === 1) { c.fillStyle = '#ff5f4e'; c.fillRect(x - 0.7, y + 1.8, 1.4, 0.3); c.fillStyle = '#4fae62'; for (let f = 0; f < 5; f++) { c.beginPath(); c.arc(x - 0.56 + f * 0.28, y + 1.78, 0.17, 0, 7); c.fill(); } }
      }
    });
    const front = new THREE.Mesh(this.own(new THREE.PlaneGeometry(width - 0.1, tall)), this.own(toon({ map }, 0)));
    front.position.set(middle, roof.y - tall / 2 - 0.3, FACE + 0.02);
    front.receiveShadow = true;
    this.built.add(front);
    // The roof itself: a thick pale lip, so where you can stand is never in doubt.
    this.box(this.built, [width, 0.34, depth + 0.5], [middle, roof.y - 0.34, (FACE + BACK) / 2 + 0.1], 0xfff0d6, 0.07);
    this.box(this.built, [width - 0.5, 0.42, 0.25], [middle, roof.y, BACK + 0.2], wall, 0.05);

    // Things people keep on roofs, all behind the path.
    const put = (name: Prop, x: number, z: number, turn: number, size: number) => { const m = this.cast.make(name); m.position.set(x, roof.y, z); m.rotation.y = turn; m.scale.setScalar(size); this.built.add(m); return m; };
    const kind = look % 5;
    const [a, b] = [roof.from + width * 0.28, roof.from + width * 0.72];
    if (kind === 0) { put('parasol', a, -2.9, 0.4, 0.95); put('lounger', a + 1.4, -2.7, 0.5, 1); put('fern', b, -3.2, 1, 0.8); }
    if (kind === 1) this.line(a - 0.5, b + 0.5, roof.y, look);
    if (kind === 2) { put('crate', a, -3, 0.3, 1); put('crate', a + 1.3, -3.2, 0.9, 0.85); put('barrel', b, -3.1, 0, 1); }
    if (kind === 3) { this.box(this.built, [2.1, 1.5, 1.4], [a, roof.y, -3], 0x9fb0e8, 0.05); this.box(this.built, [1.5, 0.3, 0.05], [a, roof.y + 0.9, -2.28], 0x33265e, 0); put('bloom', b, -3.1, 1, 0.9); }
    if (kind === 4) { this.box(this.built, [1.9, 2.3, 1.8], [b, roof.y, -3.2], shade, 0.06); this.box(this.built, [0.95, 1.7, 0.06], [b, roof.y, -2.28], 0x33265e, 0.03); put('cooler', a, -2.8, 0.4, 1); }
    // His fans wait here until he turns them on.
    if (width > 8 && roof.from > 0 && roof.from < block.goal - 14) { const fan = put('fan', roof.to - 1.4, -2.6, -0.5, 1.15); this.fans.push(fan); }
  }

  private line(from: number, to: number, y: number, look: number): void {
    for (const x of [from, to]) this.box(this.built, [0.12, 2.7, 0.12], [x, y, -2.7], 0x8a5a45, 0.04);
    this.box(this.built, [to - from, 0.05, 0.05], [(from + to) / 2, y + 2.5, -2.7], 0x231540, 0);
    const clothes = ['shirt', 'jeans', 'dress', 'sock'] as const;
    for (let x = from + 0.9, i = look; x < to - 0.5; x += 1.45, i++) { const m = this.cast.make(clothes[i % 4]!); m.position.set(x, y + 1.95, -2.7); m.rotation.z = Math.sin(i * 3) * 0.08; this.built.add(m); }
  }

  /** A little shop between two houses, with a striped awning to bounce on. */
  private shop({ from, to, y }: { from: number; to: number; y: number }): void {
    const width = to - from;
    const middle = (from + to) / 2;
    this.box(this.built, [width + 0.2, 14, 3.4], [middle, y - 15.2, BACK + 2.6], 0xffe1b8, 0.06);
    const map = this.picture(width, 2.6, 60, (c) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#fff4e2' : '#ff5f4e'; c.fillRect((i * width) / 8, 0, width / 8 + 0.01, 2.6); } });
    const cloth = new THREE.Group();
    const top = this.box(cloth, [width, 0.18, 2.7], [0, -0.18, -0.1], 0xff5f4e, 0.07);
    top.material = this.own(toon({ map }, 0));
    const flap = this.box(cloth, [width, 0.55, 0.08], [0, -0.68, 1.27], 0xff5f4e, 0.05);
    flap.material = top.material;
    cloth.position.set(middle, y, 0);
    this.built.add(cloth);
    for (const x of [from + 0.2, to - 0.2]) this.box(this.built, [0.12, 1.6, 0.12], [x, y - 1.8, 1.0], 0x33265e, 0.03);
    this.cloths.push({ mesh: cloth, spring: new Spring(260, 9), x: middle });
  }

  react(events: readonly GameEvent[], world: RoofsWorld, fx: Effects, rig: CameraRig): number {
    let still = 0;
    const { y } = world.roofs;
    for (const e of events) {
      if (e.type === 'hop') fx.puff(e.x, 0, 5, { size: 0.24, speed: 2.4 });
      if (e.type === 'thud') { fx.puff(e.x, 0, 6, { size: 0.26, speed: 2.8 }); }
      if (e.type === 'boing') {
        this.cloths.find((c) => Math.abs(c.x - e.x) < 0.1)?.spring.kick(-22);
        fx.shockwave(e.x, 0, 2.6, 0xffffff, 0.35);
        rig.shake(0.18);
      }
      if (e.type === 'squashed') { fx.impact(e.x, 0.4, 0, 2, 0xffe28a, 0.17); fx.shockwave(e.x, 0, 2.6, 0xffffff, 0.35); fx.chunk(e.x, 0, 8, [0x8b76c9, 0x43346f, 0xffc93c], 6, 0.22); rig.shake(0.3); still = 0.06; }
      if (e.type === 'bonk') still = knock(fx, rig, e.x, 0, 0);
      if (e.type === 'fellOff') { still = knock(fx, rig, e.x, 0.5, 0) * 0.6; }
      if (e.type === 'landed') { fx.impact(e.x, 1.4, 0, 2.2, 0xffd257, 0.2); fx.chunk(e.x, 0, 24, [0xffffff], 7, 0.26, true, 1.2); rig.shake(0.2); sparkle(fx, e.x, y - fx.floor, 0, 0xffd257); }
    }
    return still;
  }

  override floorOf(id: number): number { const r = this.world!.roofs; return id === this.world!.player.id ? r.y : r.heads[id]! - TALL; }

  update(world: RoofsWorld, { crew, blend, dt, now, fx }: Frame): void {
    const { roofs: r, player } = world;
    const actor = crew.get(player.id)!;
    const { model } = actor;
    const y = r.prevY + (r.y - r.prevY) * blend;
    if (world.status !== 'won') {
      model.position.y = y + (world.status === 'dead' ? 0.3 : 0);
      // Turned a little towards the camera, so you can see who it is.
      model.rotation.y *= 0.8;
      this.air = damp(this.air, r.onGround ? 0 : 1, 18, dt);
      const rising = clamp01(r.vy / 9 * 0.5 + 0.5);
      for (const [leg, up, down] of [['legL', -1.15, -0.35], ['legR', 0.75, 0.5]] as const) {
        const part = model.part(leg);
        part.rotation.x += ((down + (up - down) * rising) - part.rotation.x) * this.air;
      }
      model.part('arms').rotation.x -= this.air * (0.25 + (1 - rising) * 0.7);
      if (r.lift) model.rotation.z = Math.sin((r.lift.ticks / ROOFS.lift) * Math.PI) * 0.35;
      const stretch = this.air * Math.abs(r.vy) * 0.008;
      model.scale.set(model.scale.x * (1 - stretch * 0.5), model.scale.y * (1 + stretch), model.scale.z);
    }
    // A shadow straight below says where you are going to land.
    const under = Math.max(-99, ...r.block.roofs.filter((o) => player.x > o.from - 0.2 && player.x < o.to + 0.2 && o.y <= y + 0.1).map((o) => o.y), ...r.block.awnings.filter((o) => player.x > o.from && player.x < o.to && o.y <= y + 0.1).map((o) => o.y));
    if (under > -99) { const small = clamp01(1 - (y - under) / 9); fx.stamp(Shape.Shadow, model.position.x, under + 0.04, 0, 0.75 * (0.5 + small * 0.5), 0.55 * (0.5 + small * 0.5), 0, 0xffffff, true, 0.5 + small * 0.5); }

    for (const g of world.ghosts) {
      const head = r.heads[g.id]!;
      const ghost = crew.get(g.id)!.model;
      if (world.status !== 'won') ghost.position.y = head - TALL + Math.sin(now * 2.4 + g.id) * 0.04;
      ghost.rotation.y = 0.35;
      // The top of a ghost is a step, so it gets an edge you can aim for.
      fx.stamp(Shape.Glow, g.x, head, 0, 1.5, 0.45, 0, 0x8ff2ff, false, 0.7);
      ring(fx, g.x, head + 0.02, 0, 0.82, 0xd8fbff, 0.8);
    }
    for (const roller of r.rollers) {
      const robot = this.rollers.get(roller.id);
      if (!robot) continue;
      robot.position.set(roller.prevX + (roller.x - roller.prevX) * blend, roller.y, 0);
      robot.rotation.y = damp(robot.rotation.y, roller.way * 1.15, 9, dt);
      robot.scale.set(roller.flat ? 1.5 : 1.12, damp(robot.scale.y, roller.flat ? 0.16 : 1.12 + Math.abs(Math.sin(now * 8)) * 0.04, 20, dt), roller.flat ? 1.5 : 1.12);
    }
    for (const { mesh, spring } of this.cloths) {
      const v = spring.step(0, dt);
      mesh.position.y = mesh.position.y; mesh.scale.y = 1 + v * 0.25;
      mesh.rotation.x = v * 0.1;
    }
    if (this.flag) { this.flag.rotation.y = Math.sin(now * 2.6) * 0.3 - 0.15; this.flag.scale.x = 1 + Math.sin(now * 5) * 0.04; }
    if (r.block.goal - player.x < 26) { const top = r.block.roofs[r.block.roofs.length - 1]!.y; fx.stamp(Shape.Glow, r.block.goal + 0.8, top + 0.05, 0, 2.2, 1.6, 0, 0xffd257, true, 0.6 + 0.2 * Math.sin(now * 4)); }

    const wind = gust(world);
    this.spin += dt * (2 + wind * 26);
    for (const fan of this.fans) if (fan.visible) fan.part('blades').rotation.z = this.spin;
    if (wind > 0.2 && Math.random() < wind * 0.7) fx.add({ shape: Shape.Streak, x: player.x + 4 + Math.random() * 10, y: y - fx.floor + Math.random() * 5 - 0.5, z: 0.8, width: 0.05, height: 1.2, turn: Math.PI / 2, color: 0xffffff, life: 0.45, vx: -22 });
    // The backdrop drifts slower than the street, which makes it feel far away.
    this.town.position.x = player.x * 0.12;
    this.far.position.x = player.x;
  }
}
const PANE = new THREE.PlaneGeometry(0.9, 1.1);
const PANES = [new THREE.MeshBasicMaterial({ color: 0xffeebb }), new THREE.MeshBasicMaterial({ color: 0xc98fb0 })];
