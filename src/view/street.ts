import * as THREE from 'three';
import { ghostTime, isConvoy, STREET, type StreetWorld } from '../sim/street/street';
import type { GameEvent } from '../sim/types';
import type { CameraRig } from './camera';
import { Shape, type Effects } from './effects';
import { toon } from './materials';
import type { Puppet } from './models';
import { clamp01, damp } from './motion';
import { knock, ring, sparkle, TownView, type Frame } from './town';

const SIZE = { width: 72, back: -12.5, front: 11 };
const BOX = 1.15;

/** Moving Day: a road through the beach, robot carts, a pile of boxes and the crew's van. */
export class StreetView extends TownView<StreetWorld> {
  readonly around = 'road';
  override readonly hold = STREET.hold;
  private carts = this.cast.many('cart', 110);
  private carried: Puppet = this.cast.make('carton');
  private pile: Puppet[] = [];
  private van = this.cast.make('van');
  private vanKick = 0;
  /** How far each cart leans as it brakes. */
  private lean = new Map<number, number>();
  private road: StreetWorld['street']['street'] | null = null;

  protected open(world: StreetWorld): void {
    this.lean.clear();
    const { street } = world.street;
    if (street !== this.road) { this.road = street; this.layRoad(world); }
    this.carried.visible = false;
  }

  private layRoad({ street: { street, lanes } }: StreetWorld): void {
    this.clear();
    const { width, back, front } = SIZE;
    const depth = front - back;
    const half = STREET.lane / 2;
    const map = this.picture(width, depth, 46, (c) => {
      c.translate(width / 2, -back);
      // Paving slabs in two warm tones on both sides.
      c.fillStyle = '#f3dcb8'; c.fillRect(-width / 2, back, width, depth);
      for (let x = -width / 2; x < width / 2; x += 1.6) for (let z = back; z < front; z += 1.6) {
        c.fillStyle = (Math.round(x / 1.6) * 7 + Math.round(z / 1.6) * 5) % 3 ? '#f8e6c8' : '#edd2a8';
        c.beginPath(); c.roundRect(x + 0.04, z + 0.04, 1.52, 1.52, 0.1); c.fill();
      }
      const top = Math.min(...lanes.map((l) => l.z)) - half;
      const bottom = Math.max(...lanes.map((l) => l.z)) + half;
      // Kerbs.
      for (const z of [top - 0.42, bottom + 0.06]) { c.fillStyle = '#231540'; c.fillRect(-width / 2, z - 0.05, width, 0.46); c.fillStyle = '#fff4e2'; c.fillRect(-width / 2, z, width, 0.36); }
      for (const lane of lanes) {
        const convoy = isConvoy(lane);
        c.fillStyle = convoy ? '#5a4a86' : '#7d76a8';
        c.fillRect(-width / 2, lane.z - half, width, half * 2);
        // Arrows show which way each lane runs. The ones with groups of carts are striped like a warning.
        for (let x = -width / 2; x < width / 2; x += convoy ? 2.4 : 7.2) {
          c.save(); c.translate(x, lane.z); c.scale(lane.way, 1);
          c.fillStyle = convoy ? '#ffb02e' : 'rgb(255 244 226 / .55)';
          c.beginPath();
          c.moveTo(0.42, 0); c.lineTo(0, -0.42); c.lineTo(-0.26, -0.42); c.lineTo(0.16, 0); c.lineTo(-0.26, 0.42); c.lineTo(0, 0.42);
          c.fill(); c.restore();
        }
        for (let i = 0; i < 70; i++) { c.fillStyle = 'rgb(35 21 64 / .07)'; c.beginPath(); c.ellipse(((i * 7.37) % width) - width / 2, lane.z - half + ((i * 0.73) % (half * 2)), 0.5, 0.07, 0, 0, 7); c.fill(); }
      }
      // The lines between lanes are the safe places, so they are the brightest thing on the road.
      for (const lane of lanes) if (lane.z + half < bottom - 0.1) { c.fillStyle = '#fff4e2'; for (let x = -width / 2; x < width / 2; x += 2) { c.beginPath(); c.roundRect(x + 0.14, lane.z + half - 0.2, 1.72, 0.4, 0.12); c.fill(); } }
    });
    const top = new THREE.Mesh(this.own(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2)), this.own(toon({ map }, 0)));
    top.position.set(0, 0.012, (front + back) / 2);
    top.receiveShadow = true;
    this.built.add(top);
    this.box(this.built, [width, 1.6, depth], [0, -1.6, (front + back) / 2], 0xd9b184, 0.06);

    this.van.position.set(street.van.x, 0, street.van.z - 1.7);
    this.van.scale.setScalar(1.12);
    this.built.add(this.van, this.carts, this.carried);
    this.carried.scale.setScalar(BOX);
    this.pile = Array.from({ length: street.boxes }, () => { const box = this.cast.make('carton'); box.scale.setScalar(BOX * 1.1); this.built.add(box); return box; });
    // A little street life, clear of the way.
    const put = (name: 'palm' | 'parasol' | 'bloom' | 'lamp' | 'barrel' | 'lounger', x: number, z: number, turn = 0, size = 1) => {
      const model = this.cast.make(name); model.position.set(x, 0, z); model.rotation.y = turn; model.scale.setScalar(size); this.built.add(model);
    };
    const away = -Math.sign(street.van.x);
    put('lamp', away * 2.4, -9.2); put('lamp', -away * 13.4, -9.2); put('lamp', away * 13.4, -9.2);
    put('parasol', away * 8.6, -9.9, 0.4); put('lounger', away * 7.0, -9.6, 0.4, 1.05); put('lounger', away * 10.3, -9.6, -0.3, 1.05);
    put('palm', away * 15.6, -10.6, 1); put('palm', -away * 15.8, -10.4, 2.4, 1.1); put('bloom', away * 4.6, -10.4); put('bloom', -away * 11.6, -10.6, 2); put('barrel', away * 12.2, -9.6);
  }

  react(events: readonly GameEvent[], _world: StreetWorld, fx: Effects, rig: CameraRig): number {
    let still = 0;
    for (const e of events) {
      if (e.type === 'bump') { still = knock(fx, rig, e.x, 0, e.z); fx.puff(e.x, e.z, 8, { size: 0.4, speed: 3.4 }); }
      if (e.type === 'boxUp') { fx.impact(e.x, 1.2, e.z, 1.1, 0xffe08a, 0.14); fx.puff(e.x, e.z, 7, { size: 0.3, speed: 2.4 }); }
      if (e.type === 'boxIn') {
        this.vanKick = 1;
        fx.impact(e.x, 1.6, e.z, 2, 0xffd257, 0.18);
        fx.shockwave(e.x, e.z, 3.2, 0xffd257, 0.5);
        fx.chunk(e.x, e.z, 14, [0xffffff], 5.5, 0.24, true, 1.2);
        rig.shake(0.15);
      }
      if (e.type === 'honk') { fx.shockwave(e.x, e.z, 2.6, 0xffb02e, 0.4); rig.shake(0.08); }
    }
    return still;
  }

  update(world: StreetWorld, { crew, blend, dt, now, fx }: Frame): void {
    const { street: s, player } = world;
    const alive = new Set<number>();
    for (const lane of s.lanes) for (const cart of lane.carts) {
      alive.add(cart.id);
      const lean = damp(this.lean.get(cart.id) ?? 0, cart.waiting ? 0 : cart.v < lane.speed * 0.95 ? -0.09 : 0, 10, dt);
      this.lean.set(cart.id, lean);
      const honking = cart.waiting && world.ghosts.some((g) => ghostTime(world, g.id) < STREET.honk && Math.abs(g.z - lane.z) <= STREET.brake && Math.abs(g.x - cart.x) < 3.4);
      this.carts.put((o) => {
        o.position.set(cart.prevX + (cart.x - cart.prevX) * blend, cart.waiting ? 0 : Math.abs(Math.sin(now * 13 + cart.id)) * 0.05, lane.z);
        o.rotation.set(0, (lane.way * Math.PI) / 2, honking ? Math.sin(now * 40) * 0.07 : 0);
        o.rotation.x = lean;
        const hop = honking ? 1 + Math.abs(Math.sin(now * 20)) * 0.12 : 1;
        o.scale.set(1.0 / Math.sqrt(hop), 0.8 * hop, 0.84);
      });
      if (honking && Math.floor(now * 7) !== Math.floor((now - dt) * 7)) fx.add({ shape: Shape.Star, x: cart.x + lane.way * 0.8, y: 1.9, z: lane.z, size: 0.55, color: 0xffb02e, life: 0.13, turn: now });
    }
    this.carts.finish();
    for (const id of this.lean.keys()) if (!alive.has(id)) this.lean.delete(id);

    // Whatever is left to carry, stacked by the kerb.
    const { pile, van, boxes } = s.street;
    const left = boxes - s.delivered - (s.carrying ? 1 : 0);
    this.pile.forEach((box, i) => {
      box.visible = i < left;
      box.position.set(pile.x + [-0.56, 0.56, 0][i]!, i === 2 ? 0.8 : 0, pile.z + (i === 1 ? 0.1 : 0));
      box.rotation.y = [0.1, -0.16, 0.4][i]!;
    });
    const me = crew.get(player.id)!.model;
    this.carried.visible = s.carrying && world.status !== 'dead';
    this.carried.position.set(me.position.x, 2.42 + Math.abs(Math.sin(now * 9)) * 0.07, me.position.z);
    this.carried.rotation.set(0, me.rotation.y, Math.sin(now * 9) * 0.05);
    if (s.carrying) me.part('arms').rotation.x -= 0.9;

    this.vanKick = damp(this.vanKick, 0, 7, dt);
    this.van.scale.set(1.12 * (1 + this.vanKick * 0.07), 1.12 * (1 - this.vanKick * 0.1), 1.12);
    this.van.rotation.z = Math.sin(this.vanKick * 14) * this.vanKick * 0.05;
    if (world.status === 'running') {
      const goal = s.carrying ? van : pile;
      const beat = 0.5 + 0.5 * Math.sin(now * 4);
      fx.stamp(Shape.Glow, goal.x, 0.06, goal.z, 2.4, 2.1, 0, s.carrying ? 0x54f0a0 : 0xffb52e, true, 0.45 + beat * 0.3);
      ring(fx, goal.x, 0.07, goal.z, 1.5 + beat * 0.2, s.carrying ? 0x9dffd0 : 0xffe08a);
    }
    // The ring around a ghost closes as the carts lose patience.
    for (const g of world.ghosts) {
      const time = ghostTime(world, g.id);
      const flash = time < STREET.honk && Math.sin(now * 24) > 0;
      fx.stamp(Shape.Glow, g.x, 0.06, g.z, 1.8, 1.5, 0, flash ? 0xffb02e : 0x6fe9ff, true, 0.5);
      ring(fx, g.x, 0.08, g.z, 0.6 + 1.0 * clamp01(time / s.patience), flash ? 0xffb02e : 0x9ff4ff);
    }
    if (world.status === 'won' && Math.random() < dt * 9) sparkle(fx, van.x, 1, van.z, 0xffd257, 3);
  }
}
