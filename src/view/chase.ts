import * as THREE from 'three';
import { BOATS, CHASE, fansOf, LANDLORD, ramTime, roundOf, THINGS, type Boat, type ChaseWorld, type Thing } from '../sim/chase/chase';
import { TICKS_PER_SECOND } from '../sim/config';
import type { GameEvent } from '../sim/types';
import { cheer, type CrewActor } from './actors';
import type { CameraRig } from './camera';
import { Shape, type Effects } from './effects';
import { BOSS_FLASH, FLASH, GHOST_SOLID, INK, PLAYER_AT, SAFE, toon } from './materials';
import type { Cast, Prop, Puppet } from './models';
import { clamp01, damp, dampAngle, Spring } from './motion';
import { sea, skirt, TRAVEL, wake } from './sea';
import { sky } from './sky';

const DT = 1 / TICKS_PER_SECOND;
const SKI = 1.12;
/** Where a rider's feet are above the water. */
const DECK = 0.44 * SKI;
const LOOKS = {
  skiff: { hull: 'swan', rider: 'roller', hullSize: 1.05, riderSize: 1.15, deck: 0.5, back: 0.25, turn: 0 },
  gunboat: { hull: 'tug', rider: 'popper', hullSize: 1.2, riderSize: 1.1, deck: 0.68, back: 0.55, turn: Math.PI },
  landlord: { hull: 'speedboat', rider: 'boss', hullSize: 1.3, riderSize: 0.74, deck: 0.98, back: 0.5, turn: Math.PI },
} as const;
const BITS = { skiff: [0xfffaf5, 0xe4daff, 0x33265e], gunboat: [0x7a86d8, 0xf6dcb4, 0xff6b57], landlord: [0x5b4a9e, 0xffc02e, 0x33265e] };

interface Ski { model: Puppet; wake: THREE.Mesh; roll: number; pitch: number; age: number }
interface Vessel { group: THREE.Group; hull: Puppet; rider: Puppet; wake: THREE.Object3D; hit: boolean; rested: number; kick: Spring; kind: Boat['kind']; yaw: number }
interface Sinking { vessel: Vessel; age: number; side: number; burst: number }

/** The Getaway: rushing water, everything afloat on it, and what waits at the end. */
export class ChaseView {
  readonly group = new THREE.Group();
  /** Whatever the water carries. It keeps moving for a moment after a leg is over. */
  private carried = new THREE.Group();
  private fleet = new THREE.Group();
  private water = sea();
  private world: ChaseWorld | null = null;
  private skis = new Map<number, Ski>();
  private vessels = new Map<number, Vessel>();
  private things = new Map<number, THREE.Group>();
  private sinking: Sinking[] = [];
  private passing: { model: THREE.Object3D; at: number; bob: boolean }[] = [];
  private gulls: Puppet[] = [];
  private gate = new THREE.Group();
  private harbour = new THREE.Group();
  private coins: THREE.InstancedMesh;
  private coinLines: THREE.InstancedMesh;
  private helper = new THREE.Object3D();
  private coast = 0;
  private away = 0;
  private speed: number = CHASE.scroll;

  constructor(private cast: Cast) {
    const round = (r: number, thick: number) => new THREE.CylinderGeometry(r, r, thick, 12).rotateX(Math.PI / 2);
    this.coins = new THREE.InstancedMesh(round(0.44, 0.14), toon({ color: 0xffd257, emissive: 0x8a5200 }), 90);
    this.coinLines = new THREE.InstancedMesh(round(0.53, 0.24), new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }), 90);
    this.coins.frustumCulled = this.coinLines.frustumCulled = false;
    this.coins.castShadow = true;
    this.group.add(sky(), this.water.mesh, this.carried, this.fleet, this.gate, this.harbour, this.coins, this.coinLines);
    this.passBy();
    this.buildGate();
    this.buildHarbour();
    this.group.visible = false;
  }

  show(world: ChaseWorld | null): void {
    this.group.visible = world !== null;
    if (world === this.world) return;
    this.world = world;
    this.coast = 0;
    this.speed = CHASE.scroll;
    this.carried.clear();
    this.fleet.clear();
    this.away = 0;
    for (const { model, wake: foam } of this.skis.values()) this.group.remove(model, foam);
    this.skis.clear();
    this.vessels.clear();
    this.things.clear();
    this.sinking = [];
    if (!world) return;
    this.water.reef.value = world.chase.leg.name === 'The Reef' ? 1 : 0.25;
    this.gate.visible = world.chase.leg.fight === null;
    this.harbour.visible = !this.gate.visible;
  }

  /** Splashes and bangs. Returns how long the game should hold still. */
  react(events: readonly GameEvent[], fx: Effects, rig: CameraRig): number {
    let hold = 0;
    for (const e of events) {
      switch (e.type) {
        case 'jump': splash(fx, e.x, e.z, 8, 0.9); break;
        case 'splash': splash(fx, e.x, e.z, 16, 1.25); rig.shake(0.12); break;
        case 'coin':
          fx.add({ shape: Shape.Star, x: e.x, y: 0.9, z: e.z, size: 0.75, color: 0xffd257, life: 0.13, turn: Math.random() * 6 });
          fx.chunk(e.x, e.z, 1, [0xffffff], 2, 0.2, true, 1);
          break;
        case 'burst':
          fx.impact(e.x, 0.8, e.z, 1.5, 0xffb52e, 0.15);
          fx.chunk(e.x, e.z, 7, [0xa9744f, 0x7a4a3a, 0xffc93c], 6, 0.24);
          splash(fx, e.x, e.z, 6, 0.8);
          break;
        case 'stomp':
          fx.impact(e.x, 1.4, e.z, 2.4, 0xffe28a, 0.17);
          fx.shockwave(e.x, e.z, 3.2, 0xffffff, 0.4);
          rig.shake(0.35);
          hold = 0.06;
          break;
        case 'sunk': {
          const big = e.kind === 'landlord';
          fx.impact(e.x, 1.1, e.z, big ? 3.4 : 2, 0xffb52e, 0.19);
          fx.shockwave(e.x, e.z, big ? 7 : 2.6, 0xffe0a0, big ? 0.6 : 0.36);
          fx.chunk(e.x, e.z, big ? 30 : 10, BITS[e.kind], big ? 11 : 7, big ? 0.4 : 0.26);
          splash(fx, e.x, e.z, big ? 30 : 12, big ? 2 : 1.1);
          rig.shake(big ? 0.9 : 0.22);
          hold = Math.max(hold, big ? 0.16 : 0.035);
          break;
        }
        case 'wipeout':
          splash(fx, e.x, e.z, 26, 1.7);
          fx.impact(e.x, 1.3, e.z, 2.6, 0x8ff2ff, 0.2);
          fx.shockwave(e.x, e.z, 4.4, 0x9ff4ff, 0.6);
          fx.chunk(e.x, e.z, 10, [0xfff4e0, 0xff6b57, 0x33265e], 7, 0.26);
          for (let i = 0; i < 14; i++) fx.add({ shape: Shape.Glow, x: e.x + (Math.random() - 0.5) * 1.6, y: 0.3 + Math.random() * 1.6, z: e.z + (Math.random() - 0.5), size: 0.28, color: 0x8ff2ff, life: 0.5 + Math.random() * 0.5, vy: 1.6 + Math.random() * 2 });
          rig.shake(0.7);
          hold = 0.13;
          break;
      }
    }
    return hold;
  }

  update(world: ChaseWorld, crew: Map<number, CrewActor>, blend: number, dt: number, now: number, fx: Effects): void {
    const { chase } = world;
    // Once a leg is over the rules stand still, but the water never does.
    if (world.status !== 'running') {
      this.speed = damp(this.speed, world.status === 'won' ? CHASE.scroll * 0.7 : 1.5, 1.6, dt);
      this.coast += this.speed * dt;
    }
    const gone = chase.gone - (1 - blend) * CHASE.scroll * DT;
    const travel = TRAVEL.value = gone + this.coast;
    this.carried.position.z = this.coast;
    // Whoever still floats when you go under speeds off with the rent.
    if (world.status === 'dead') this.away += Math.min(16, 4 + this.away * 1.6) * dt;
    this.fleet.position.z = -this.away;
    this.gate.position.z = 1 - chase.leg.length + travel;
    this.harbour.position.z = LANDLORD.z - 12 - chase.leg.length + travel;
    this.scenery(travel, now);
    this.drawSkis(world, crew, blend, dt, now, fx);
    this.drawBoats(world, blend, dt, now, fx);
    this.drawThings(chase.things, blend, now);
    this.sink(dt, fx);
  }

  // --- The crew ---

  private drawSkis(world: ChaseWorld, crew: Map<number, CrewActor>, blend: number, dt: number, now: number, fx: Effects): void {
    const { chase, player } = world;
    GHOST_SOLID.value = 0.55;
    [player, ...world.ghosts].forEach((rider, index) => {
      const mine = rider === player;
      const actor = crew.get(rider.id)!;
      let ski = this.skis.get(rider.id);
      if (!ski) {
        ski = { model: mine ? this.cast.make('ski') : this.cast.ghost(rider.character, 'ski'), wake: wake(3.6, 6.5), roll: 0, pitch: 0, age: 0 };
        ski.model.scale.setScalar(SKI);
        this.skis.set(rider.id, ski);
        this.group.add(ski.model, ski.wake);
      }
      const { x, z } = actor.model.position;
      const vx = mine ? chase.vx : 0;
      const vz = mine ? chase.vz : 0;
      const over = world.status !== 'running';
      const air = mine && chase.air > 0 && !over ? 1 - (chase.air - blend) / chase.jump : 0;
      ski.age += dt;
      // A new ghost bursts up out of the water before it settles into its lane.
      const rise = mine ? 0 : Math.sin(clamp01(ski.age / 0.8) * Math.PI) * 2.3;
      if (!mine && ski.age < 1.3) PLAYER_AT.value.set(999, 999);
      const height = mine ? Math.sin(clamp01(air) * Math.PI) * 2.1 : rise;
      if (rise > 0.1 && Math.random() < dt * 40) fx.add({ shape: Shape.Glow, x: x + (Math.random() - 0.5) * 1.4, y: rise + Math.random(), z: z + (Math.random() - 0.5) * 2, size: 0.3, color: 0x8ff2ff, life: 0.6, vy: 1 });
      const bob = Math.sin(now * 5.2 + index * 2) * 0.05 + Math.sin(now * 3.1 + index) * 0.04;
      ski.roll = damp(ski.roll, -vx * 0.045, 10, dt);
      ski.pitch = damp(ski.pitch, air > 0 ? 0.42 * Math.cos(air * Math.PI) : 0.05 - vz * 0.02, 12, dt);
      const y = height > 0 ? height : bob;
      ski.model.position.set(x, y, z);
      ski.model.rotation.set(-ski.pitch, Math.PI - vx * 0.035, 0, 'YXZ');
      ski.model.rotation.z = -ski.roll;
      ski.wake.position.set(x, 0, z + 0.9);
      ski.wake.visible = height < 0.15 && !(mine && world.status === 'dead');
      actor.model.position.y = y + DECK;
      if (mine && world.status === 'dead') this.swim(actor, ski, now);
      else {
        if (world.status === 'won') { actor.stand(x, z, 0, dt, now, index); actor.model.position.y = y + DECK; cheer(actor, now, index, 0.5); }
        // Knees bent and weight into the turn.
        actor.model.rotation.z += ski.roll * 0.8;
        if (height > 0) for (const [leg, s] of [['legL', 1], ['legR', -1]] as const) actor.model.part(leg).rotation.x -= 0.28 * s;
      }
      if (!mine) return;
      const blink = world.player.safeTicks > 0 && Math.floor(world.tick / 5) % 2 === 0 && !over;
      ski.model.cover(blink ? SAFE : null);
      if (height > 0) fx.stamp(Shape.Shadow, x, 0.05, z, 0.95, 1.7, 0, 0xffffff, true, 1);
      // Spray off the side you are turning away from.
      if (height === 0 && !over && Math.abs(vx) > 3 && Math.random() < dt * 34) fx.puff(x - Math.sign(vx) * 0.5, z + 0.7, 1, { size: 0.26, speed: 3, turn: -Math.sign(vx) * 1.1, spread: 0.8, up: 2.2, life: 0.42, color: 0xffffff });
    });
    for (const [id, ski] of this.skis) if (id !== player.id && !world.ghosts.some((g) => g.id === id)) { this.group.remove(ski.model, ski.wake); this.skis.delete(id); }
  }

  /** Nobody is hurt: they bob up beside the upturned ski, looking cross. */
  private swim(actor: CrewActor, ski: Ski, now: number): void {
    const { model } = actor;
    model.position.y = -0.95 + Math.sin(now * 2.4) * 0.08;
    model.rotation.set(0, Math.sin(now * 1.3) * 0.12, Math.sin(now * 2) * 0.05);
    ski.model.position.x += 1.9;
    ski.model.position.y = 0.1 + Math.sin(now * 2.1) * 0.06;
    ski.model.rotation.set(0.1, Math.PI * 0.8, Math.PI * 0.86, 'YXZ');
  }

  // --- The Landlord's fleet ---

  private launch(boat: Boat): Vessel {
    const look = LOOKS[boat.kind];
    const group = new THREE.Group();
    const hull = this.cast.make(look.hull);
    hull.scale.setScalar(look.hullSize);
    hull.rotation.y = look.turn;
    const rider = this.cast.make(look.rider);
    rider.scale.setScalar(look.riderSize);
    rider.position.set(0, look.deck, look.back);
    const { radius } = BOATS[boat.kind];
    const foam = boat.kind === 'skiff' ? skirt(radius * 1.25) : wake(radius * 4.4, radius * 7.5);
    if (boat.kind !== 'skiff') foam.position.z = radius;
    group.add(hull, rider, foam);
    this.fleet.add(group);
    return { group, hull, rider, wake: foam, hit: false, rested: 1, kick: new Spring(260, 15), kind: boat.kind, yaw: 0 };
  }

  private drawBoats(world: ChaseWorld, blend: number, dt: number, now: number, fx: Effects): void {
    const { boats } = world.chase;
    for (const boat of boats) {
      let v = this.vessels.get(boat.id);
      if (!v) this.vessels.set(boat.id, v = this.launch(boat));
      const x = boat.prevX + (boat.x - boat.prevX) * blend;
      const z = boat.prevZ + (boat.z - boat.prevZ) * blend;
      const vx = (boat.x - boat.prevX) * TICKS_PER_SECOND;
      const { hull, rider, group } = v;
      group.position.set(x, Math.sin(now * 3.3 + boat.id) * 0.07, z);
      group.rotation.z = -vx * 0.02 + Math.sin(now * 2.7 + boat.id * 1.7) * 0.04;
      // A few flashes a second at most, however fast the shots land.
      v.rested += dt;
      const flash = world.status === 'running' && world.tick - boat.hitAt < 4 && (v.hit ? v.rested < 0.07 : v.rested > 0.24);
      if (flash !== v.hit) { v.hit = flash; v.rested = 0; if (boat.kind !== 'landlord') hull.cover(flash ? FLASH : null); rider.cover(flash ? (boat.kind === 'landlord' ? BOSS_FLASH : FLASH) : null); if (flash) v.kick.kick(-1.6); }
      const squash = 1 + v.kick.step(0, dt);
      rider.scale.setScalar(LOOKS[boat.kind].riderSize);
      rider.scale.y *= squash;
      if (boat.kind === 'skiff') {
        hull.rotation.y = boat.facing;
        rider.rotation.y = boat.facing;
        rider.position.y = LOOKS.skiff.deck + Math.abs(Math.sin(now * 8 + boat.id)) * 0.1;
        hull.rotation.x = Math.sin(now * 8 + boat.id) * 0.06;
      } else if (boat.kind === 'gunboat') {
        v.yaw = dampAngle(v.yaw, boat.facing, 10, dt);
        rider.rotation.y = v.yaw;
      } else this.landlord(world, boat, v, now, fx);
    }
    for (const b of world.bullets) if (b.from === 'popper' && b.prevX === b.x - b.vx && b.life >= Math.ceil(30 / 7 * TICKS_PER_SECOND) - 1) {
      const from = [...this.vessels.values()].find((v) => v.kind === 'gunboat' && Math.hypot(v.group.position.x - b.x, v.group.position.z - b.z) < 1.2);
      from?.kick.kick(-3);
      fx.add({ shape: Shape.Star, x: b.x + Math.sin(b.facing) * 1.1, y: 1.4, z: b.z + Math.cos(b.facing) * 1.1, size: 0.8, color: 0xff2f6d, life: 0.1 });
    }
    for (const [id, vessel] of this.vessels) {
      if (boats.some((b) => b.id === id)) continue;
      this.vessels.delete(id);
      vessel.hull.cover(null);
      vessel.rider.cover(null);
      const { z } = vessel.group.position;
      if (z < CHASE.gone - 1 && z > CHASE.far) this.sinking.push({ vessel, age: 0, side: vessel.group.position.x > 0 ? 1 : -1, burst: 0 });
      else this.fleet.remove(vessel.group);
    }
  }

  /** He stands at the back of his boat, facing you, and enjoys himself. */
  private landlord(world: ChaseWorld, boat: Boat, { rider, hull, group, wake: foam }: Vessel, now: number, fx: Effects): void {
    const t = (boat.age - LANDLORD.arrives) % roundOf(boat);
    const fan = fansOf(boat).map((at) => t - at).find((d) => d > -26 && d < 16);
    const back = fan !== undefined && fan < 0 ? 1 + fan / 26 : 0;
    const punch = fan !== undefined && fan >= 0 ? 1 - fan / 16 : 0;
    const ram = ramTime(boat);
    const { warn, down } = LANDLORD.ram;
    const winding = ram !== null && ram < warn;
    // His wake would wash out the red lane behind him.
    foam.visible = !winding;
    const charging = ram !== null && ram >= warn && ram < warn + down;
    const angry = boat.hp < BOATS.landlord.hp * LANDLORD.angryBelow;
    const laugh = Math.abs(Math.sin(now * (angry ? 9 : 5)));
    rider.part('body').rotation.set(-0.1 - back * 0.28 + punch * 0.3 + (charging ? -0.35 : 0), 0, Math.sin(now * 2.2) * 0.05);
    rider.part('body').position.y = 0.6 + laugh * 0.07;
    for (const [side, s] of [['fistL', 1], ['fistR', -1]] as const) {
      rider.part(side).position.set(s * (1.62 - punch * 0.45), 0.55 + s * Math.sin(now * 3) * 0.12 + back * 0.7 + (winding ? 0.9 : 0), 0.35 - back * 0.9 + punch * 1.5);
    }
    rider.part('hat').rotation.z = Math.sin(now * 2.2) * 0.06;
    hull.rotation.x = charging ? 0.10 : -0.05;
    if (winding) group.position.x += Math.sin(now * 75) * 0.05;
    if (charging && Math.random() < 0.6) splash(fx, group.position.x, group.position.z + 2.6, 3, 1.1);
    if ((angry && world.tick % 9 === 0) || (winding && world.tick % 4 === 0)) {
      fx.puff(group.position.x + (world.tick % 2 ? 0.7 : -0.7), group.position.z + 2.6, 1, { size: 0.42, speed: 1.2, y: 1.5, up: 2.8, life: 0.6, color: angry ? 0xffb4a8 : 0xffffff });
    }
  }

  private sink(dt: number, fx: Effects): void {
    this.sinking = this.sinking.filter((s) => {
      const { group, kind } = s.vessel;
      const big = kind === 'landlord';
      s.age += dt;
      s.burst -= dt;
      const t = s.age / (big ? 3.2 : 0.8);
      s.vessel.wake.visible = false;
      group.rotation.z += dt * s.side * (big ? 0.28 : 1.7);
      group.rotation.x = -t * (big ? 0.6 : 0.5);
      group.position.y = -(t ** 2) * (big ? 4.4 : 2.6) + (big ? 0 : Math.sin(Math.min(1, t * 2.5) * Math.PI) * 0.7);
      if (!big) group.position.z += CHASE.scroll * 0.6 * dt;
      if (big && s.burst <= 0 && t < 0.8) {
        s.burst = 0.13;
        const { x, z } = group.position;
        const [ax, az] = [x + (Math.random() - 0.5) * 3.4, z + (Math.random() - 0.5) * 5];
        fx.impact(ax, 0.8 + Math.random() * 1.6, az, 1.5, 0xffb52e, 0.16);
        splash(fx, ax, az, 4, 1.2);
        // All that rent goes everywhere.
        fx.chunk(ax, az, 7, [0xffffff], 9, 0.28, true, 1.6);
      }
      if (t < 1) return true;
      this.fleet.remove(group);
      return false;
    });
  }

  // --- What the water carries ---

  private float(thing: Thing, all: readonly Thing[]): THREE.Group {
    const group = new THREE.Group();
    const add = (name: Prop, size: number) => { const m = this.cast.make(name); m.scale.setScalar(size); group.add(m); return m; };
    const { radius } = THINGS[thing.kind];
    if (thing.kind === 'rock') {
      const model = add((['rockA', 'rockB'] as const)[thing.id % 2]!, 0.95);
      model.rotation.y = thing.id * 2.4;
      model.position.y = -0.35;
    } else if (thing.kind === 'barrel') add('barrel', 1.05).position.y = -0.2;
    else {
      add('buoy', 1.15);
      // A line of buoys with no gaps is a rope: something to jump, not to squeeze through.
      const next = all.some((o) => o.kind === 'buoy' && Math.abs(o.z - thing.z) < 0.1 && Math.abs(o.x - thing.x - 2) < 0.1);
      // The best place to take off, painted on the water in front of a wall with no way round.
      if (thing.x === 0 && all.filter((o) => o.kind === 'buoy' && Math.abs(o.z - thing.z) < 0.1).length >= 9) {
        const line = new THREE.Mesh(TAKE_OFF, TAKE_OFF_PAINT);
        line.position.set(0, 0.06, 4);
        group.add(line);
      }
      if (next) {
        const line = new THREE.Mesh(ROPE, ROPE_PAINT);
        const ink = new THREE.Mesh(ROPE_LINE, ROPE_INK);
        for (const m of [line, ink]) { m.position.set(1, 0.42, 0); group.add(m); }
      }
    }
    group.add(skirt(radius * 1.1));
    this.carried.add(group);
    return group;
  }

  private drawThings(things: readonly Thing[], blend: number, now: number): void {
    const h = this.helper;
    let coins = 0;
    const seen = new Set<number>();
    for (const t of things) {
      const x = t.prevX + (t.x - t.prevX) * blend;
      const z = t.prevZ + (t.z - t.prevZ) * blend;
      if (t.kind === 'coin') {
        if (coins >= 90) continue;
        h.position.set(x, 0.72 + Math.sin(now * 3 + t.id) * 0.07, z + this.coast);
        h.rotation.set(0, now * 3.4 + t.id * 0.5, 0);
        h.updateMatrix();
        this.coins.setMatrixAt(coins, h.matrix);
        this.coinLines.setMatrixAt(coins++, h.matrix);
        continue;
      }
      seen.add(t.id);
      let group = this.things.get(t.id);
      if (!group) this.things.set(t.id, group = this.float(t, things));
      group.position.set(x, t.kind === 'rock' ? 0 : Math.sin(now * 2.6 + t.x) * 0.08, z);
      if (t.kind === 'barrel') group.children[0]!.rotation.set(Math.sin(now * 4 + t.id) * 0.3, now * 1.5, Math.cos(now * 3 + t.id) * 0.25);
      else if (t.kind === 'buoy') group.children[0]!.rotation.z = Math.sin(now * 2.1 + t.x * 0.8) * 0.12;
    }
    for (const mesh of [this.coins, this.coinLines]) { mesh.count = coins; mesh.instanceMatrix.needsUpdate = true; }
    for (const [id, group] of this.things) if (!seen.has(id)) { this.carried.remove(group); this.things.delete(id); }
  }

  // --- Scenery ---

  /** Islets and sails to the side, so you can feel the speed. They come round again. */
  private passBy(): void {
    const put = (at: number, x: number, props: [Prop, number, number, number, number][], bob = false) => {
      const model = new THREE.Group();
      for (const [name, dx, dz, size, y] of props) {
        const m = this.cast.make(name);
        m.position.set(dx, y, dz);
        m.rotation.y = at + dx * 2;
        m.scale.setScalar(size);
        model.add(m);
      }
      model.position.x = x;
      if (!bob) { const foam = skirt(3.4); model.add(foam); }
      this.group.add(model);
      this.passing.push({ model, at, bob });
    };
    const islet = (size: number): [Prop, number, number, number, number][] => [['rockA', 0, 0, 1.7 * size, -0.6], ['rockB', 1.8 * size, 0.7, 1.3 * size, -0.5], ['palm', 0.2, -0.2, 0.9 * size, 0.4], ['fern', 1.4 * size, 0.5, size, 0.3]];
    put(4, -17.5, islet(1));
    put(22, 18.5, islet(1.1));
    put(36, -21, [['boat', 0, 0, 1.4, 0]], true);
    put(50, 16.6, [['rockB', 0, 0, 1.9, -0.6], ['rockC', 1.6, 1, 1.6, -0.3]]);
    put(63, -18.8, islet(1.2));
    put(78, 22, [['boat', 0, 0, 1.6, 0]], true);
    put(88, -16.4, [['rockA', 0, 0, 1.8, -0.6], ['bloom', 0.2, 0.6, 1.1, 0.5]]);
    put(101, 19.5, islet(1));
    for (let i = 0; i < 3; i++) { const gull = this.cast.make('gull'); gull.rotation.order = 'YXZ'; this.gulls.push(gull); this.group.add(gull); }
  }

  private scenery(travel: number, now: number): void {
    const round = 112;
    for (const { model, at, bob } of this.passing) {
      // Sails move too, so they slip past more slowly.
      model.position.z = ((at + travel * (bob ? 0.75 : 1)) % round) - 90;
      if (bob) { model.position.y = Math.sin(now * 1.3 + at) * 0.12; model.rotation.z = Math.sin(now + at) * 0.07; }
    }
    this.gulls.forEach((gull, i) => {
      gull.position.set((i - 1) * 9 + Math.sin(now * 0.33 + i * 2) * 4, 5.2 + Math.sin(now * 0.9 + i) * 0.4, -15 - i * 3 + Math.sin(now * 0.21 + i * 3) * 6);
      gull.rotation.set(0, Math.PI + Math.cos(now * 0.33 + i * 2) * 0.3, 0);
      const flap = Math.sin(now * 9 + i * 2) * Math.max(0, Math.sin(now * 0.8 + i * 3));
      gull.part('wingL').rotation.z = flap * 0.55;
      gull.part('wingR').rotation.z = -flap * 0.55;
    });
  }

  private post(x: number, height: number, r: number, stripes: [number, number], bands: number): THREE.Group {
    const group = new THREE.Group();
    const step = height / bands;
    for (let i = 0; i < bands; i++) {
      const [a, b] = [r * (1 - 0.32 * (i / bands)), r * (1 - 0.32 * ((i + 1) / bands))];
      const band = new THREE.Mesh(new THREE.CylinderGeometry(b, a, step, 10), toon({ color: stripes[i % 2]! }));
      band.position.y = step * (i + 0.5);
      band.castShadow = true;
      group.add(band);
    }
    const ink = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.68 + 0.07, r + 0.07, height + 0.08, 10), ROPE_INK);
    ink.position.y = height / 2;
    group.add(ink, skirt(r * 2));
    group.position.x = x;
    return group;
  }

  /** Two striped posts and a string of flags across the end of a leg. */
  private buildGate(): void {
    const height = 5.4;
    for (const x of [-11.8, 11.8]) this.gate.add(this.post(x, height, 0.42, [0xff6b57, 0xfff4e0], 5));
    const at = (t: number) => new THREE.Vector3((t * 2 - 1) * 11.6, height - 0.3 - Math.sin(t * Math.PI) * 1.1, 0);
    this.gate.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => at(i / 12))), 40, 0.05, 5), new THREE.MeshBasicMaterial({ color: INK })));
    const triangle = (w: number, h: number, z: number) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, z, 0, -h, z, w, 0, z], 3));
    const tints = [0xff6b57, 0xffc93c, 0x22c3b6, 0xfff4e0];
    for (let i = 0; i < 17; i++) {
      const place = at((i + 0.7) / 17.4);
      const flag = new THREE.Mesh(triangle(0.5, 1.05, 0.02), new THREE.MeshBasicMaterial({ color: tints[i % 4]!, side: THREE.DoubleSide }));
      const ink = new THREE.Mesh(triangle(0.62, 1.28, 0), new THREE.MeshBasicMaterial({ color: INK, side: THREE.DoubleSide }));
      flag.position.copy(place);
      ink.position.copy(place).add(new THREE.Vector3(0, 0.06, 0));
      this.gate.add(ink, flag);
    }
  }

  /** Two lighthouses and a wall of rocks. If he gets here, he has got away. */
  private buildHarbour(): void {
    for (const s of [-1, 1]) {
      const tower = this.post(s * 13, 6.5, 1.3, [0xfff4e0, 0xff6b57], 5);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.9, 8), new THREE.MeshBasicMaterial({ color: 0xffe08a }));
      lamp.position.y = 6.95;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.1, 8), toon({ color: 0x33265e }));
      roof.position.y = 7.95;
      tower.add(lamp, roof);
      this.harbour.add(tower);
      for (let i = 0; i < 8; i++) {
        const rock = this.cast.make(i % 2 ? 'rockA' : 'rockB');
        rock.position.set(s * (15.5 + i * 2.9), -0.6, -1 + Math.sin(i * 2.3));
        rock.rotation.y = i * 1.9;
        rock.scale.setScalar(1.9);
        this.harbour.add(rock);
      }
      const hut = this.cast.make('hut');
      hut.position.set(s * 21, 0, -6);
      this.harbour.add(hut);
    }
  }
}

const TAKE_OFF = new THREE.PlaneGeometry(21, 1.3).rotateX(-Math.PI / 2);
/** A dashed line with little arrows pointing the way. */
const TAKE_OFF_PAINT = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: 'varying vec2 vP; void main() { vP = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec2 vP; void main() {
    float x = abs(fract(vP.x * 14.0) - 0.5) * 2.0, e = fwidth(vP.y) * 1.5;
    float a = 1.0 - smoothstep(0.17, 0.17 + e, abs(vP.y - 0.78 + x * 0.55));
    if (a < 0.02) discard;
    gl_FragColor = vec4(1.0, 0.98, 0.9, a * 0.95);
    #include <colorspace_fragment>
  }`,
});
const ROPE = new THREE.CylinderGeometry(0.09, 0.09, 2, 6).rotateZ(Math.PI / 2);
const ROPE_LINE = new THREE.CylinderGeometry(0.15, 0.15, 2, 6).rotateZ(Math.PI / 2);
const ROPE_PAINT = toon({ color: 0xffe08a });
const ROPE_INK = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

/** White water thrown up and outwards. */
function splash(fx: Effects, x: number, z: number, count: number, size: number): void {
  fx.puff(x, z, count, { size: 0.3 * size, speed: 3.4 * size, up: 4.2 * size, life: 0.55, color: 0xffffff });
  fx.shockwave(x, z, 1.7 * size, 0xffffff, 0.42);
}
