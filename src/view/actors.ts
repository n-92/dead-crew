import { BOSS, ENEMIES, TACTICS, TICKS_PER_SECOND, type BossMove, type CharacterId } from '../sim/config';
import type { Actor, Body, Enemy, World } from '../sim/types';
import { bossIsWindingUp } from '../sim/robots';
import { BOSS_FLASH, FLASH } from './materials';
import type { Cast, Puppet } from './models';
import { clamp01, damp, dampAngle, ease, Spring, turnBetween } from './motion';

/** Drawn larger than their rule size, so faces and hair read from above. */
export const CREW_SIZE = 1.5;
export const MUZZLE: Record<CharacterId, number> = { juno: 1.35, mika: 1.75 };

/** Turns the rules' positions into a character that runs, leans, aims and recoils. */
export class CrewActor {
  readonly model: Puppet;
  private yaw: number;
  private stride = 0;
  private speed = 0;
  private leanX = 0;
  private leanZ = 0;
  private legTurn = 0;
  private recoil = new Spring(420, 24);
  private squash = new Spring(330, 15);

  constructor(cast: Cast, readonly character: CharacterId, readonly ghost: boolean, facing: number, mop = false) {
    this.model = ghost ? cast.ghost(character) : cast.make(character);
    this.model.scale.setScalar(CREW_SIZE);
    this.holdMop(mop);
    this.yaw = facing;
    for (const leg of ['legL', 'legR']) this.model.part(leg).rotation.order = 'YXZ';
  }

  /** How far a ghost is drawn from its true path, so it never stands inside the player. */
  private aside = { x: 0, z: 0 };
  stepAside(player: Actor, dt: number, room = 1.9): void {
    const { position } = this.model;
    let dx = position.x - player.x;
    let dz = position.z - player.z;
    const away = Math.hypot(dx, dz);
    if (away < 0.25) { dx = this.model.id % 2 ? 1 : -1; dz = -0.35; }
    const length = Math.hypot(dx, dz) || 1;
    const push = Math.max(0, room - away) * 0.8;
    this.aside.x = damp(this.aside.x, (dx / length) * push, 9, dt);
    this.aside.z = damp(this.aside.z, (dz / length) * push, 9, dt);
    position.x += this.aside.x;
    position.z += this.aside.z;
  }

  mop = false;
  holdMop(on: boolean): void { this.mop = on; this.model.holdMop(on); }

  fire(): void { this.recoil.kick(this.character === 'juno' ? 11 : 5); if (this.character === 'juno') this.squash.kick(-2.2); }
  bounce(amount: number): void { this.squash.kick(amount); }

  update(actor: Actor, blend: number, dt: number, now: number): void {
    const { model } = this;
    model.position.set(actor.prevX + (actor.x - actor.prevX) * blend, 0, actor.prevZ + (actor.z - actor.prevZ) * blend);
    const vx = (actor.x - actor.prevX) * TICKS_PER_SECOND;
    const vz = (actor.z - actor.prevZ) * TICKS_PER_SECOND;
    const going = Math.hypot(vx, vz);
    this.speed = damp(this.speed, Math.min(going, 9), 18, dt);
    this.yaw = dampAngle(this.yaw, actor.facing, 22, dt);
    this.pose(dt, now, going > 0.3 ? Math.atan2(vx, vz) : null, actor.dashTicks > 0, actor.id);
  }

  /** `heading` is the direction of travel, or null when standing still. */
  pose(dt: number, now: number, heading: number | null, dashing: boolean, phase: number): void {
    const { model } = this;
    const run = clamp01(this.speed / 6);
    this.stride += dt * (6 + this.speed * 1.55);
    const swing = Math.sin(this.stride);
    const recoil = this.recoil.step(0, dt);
    const squash = this.squash.step(0, dt);

    // Legs follow the feet while the body keeps aiming. Past a right angle, they run backwards instead of twisting.
    let twist = heading === null ? 0 : turnBetween(this.yaw, heading);
    let stepSign = 1;
    if (Math.abs(twist) > Math.PI * 0.6) { twist = turnBetween(Math.PI, twist); stepSign = -1; }
    this.legTurn = dampAngle(this.legTurn, twist, 16, dt);
    const legSwing = swing * 0.95 * run * stepSign;
    model.part('legL').rotation.set(-legSwing, this.legTurn, 0, 'YXZ');
    model.part('legR').rotation.set(legSwing, this.legTurn, 0, 'YXZ');

    // Lean into the run, and right over in a dash.
    const lean = heading === null ? 0 : dashing ? 0.55 : 0.17 * run;
    const relative = heading === null ? 0 : turnBetween(this.yaw, heading);
    this.leanX = damp(this.leanX, Math.cos(relative) * lean, 16, dt);
    this.leanZ = damp(this.leanZ, -Math.sin(relative) * lean, 16, dt);
    const breathe = Math.sin(now * 2.6 + phase);
    const body = model.part('body');
    const hop = Math.abs(Math.cos(this.stride)) * 0.085 * run;
    body.position.y = 0.56 + hop + (this.ghost ? 0.12 + Math.sin(now * 2 + phase) * 0.05 : 0);
    body.rotation.set(this.leanX - recoil * 0.55, 0, this.leanZ + swing * 0.045 * run);
    model.part('arms').position.z = -recoil * 0.55;
    model.part('arms').rotation.set(breathe * 0.02 - recoil * 0.5, swing * 0.07 * run, 0);
    model.part('head').rotation.set(faceUp(this.yaw) * 0.24 - this.leanX * 0.55 + breathe * 0.02 + recoil * 0.25, 0, -this.leanZ * 0.5 - swing * 0.05 * run);
    if (model.parts.tail) {
      model.parts.tail.rotation.set(0.12 + run * 0.6 + Math.sin(this.stride * 2) * 0.10 * run + breathe * 0.04 - recoil * 0.6, -swing * 0.24 * run - this.leanZ * 1.5, Math.sin(now * 1.7) * 0.05);
    }
    const stretch = 1 + squash + (dashing ? 0.05 : 0) + breathe * 0.006;
    model.scale.set(CREW_SIZE / Math.sqrt(stretch), CREW_SIZE * stretch, CREW_SIZE / Math.sqrt(stretch));
    model.rotation.set(0, this.yaw, 0);
  }

  stand(x: number, z: number, yaw: number, dt: number, now: number, phase: number): void {
    this.speed = 0;
    this.model.position.x = x;
    this.model.position.z = z;
    this.yaw = dampAngle(this.yaw, yaw, 9, dt);
    this.pose(dt, now, null, false, phase);
    // A mop or broom is held upright, like somebody taking a break from sweeping.
    if (this.mop) { this.model.part('arms').rotation.x -= 0.32; return; }
    // Weapons lowered: nobody is fighting yet.
    const juno = this.character === 'juno';
    this.model.part('arms').rotation.x += juno ? 0.5 : 0.45;
    this.model.part('arms').rotation.y += juno ? -0.75 : 0.7;
  }
}

/** One jump for joy: crouch, spring up with the weapon high, land softly. */
export function cheer(actor: CrewActor, now: number, offset: number, height = 0.75): void {
  const { model } = actor;
  const t = ((now * 1.25 + offset * 0.31) % 1 + 1) % 1;
  const air = clamp01((t - 0.24) / 0.5);
  const up = Math.sin(air * Math.PI);
  const crouch = t < 0.24 ? Math.sin((t / 0.24) * Math.PI) : t > 0.74 ? Math.sin(((t - 0.74) / 0.26) * Math.PI) * 0.8 : 0;
  model.position.y += up * height;
  const stretch = 1 - crouch * 0.16 + up * 0.07;
  model.scale.set(CREW_SIZE / Math.sqrt(stretch), CREW_SIZE * stretch, CREW_SIZE / Math.sqrt(stretch));
  model.part('legL').rotation.x = -up * 0.75;
  model.part('legR').rotation.x = up * 0.95;
  model.part('arms').rotation.x += actor.mop ? -0.1 - up * 0.45 : -0.55 - up * 0.75;
  model.part('head').rotation.z += Math.sin(now * 4 + offset) * 0.09;
}

/** Shoulders down, eyes on the floor. */
export function sulk(actor: CrewActor, now: number, offset: number): void {
  const { model } = actor;
  model.frown(true);
  const sigh = Math.sin(now * 1.3 + offset) * 0.03;
  model.part('head').rotation.x += 0.24 + sigh;
  model.part('head').rotation.z += offset % 2 ? 0.14 : -0.12;
  model.part('body').rotation.x += 0.13 + sigh * 0.6;
  model.part('arms').rotation.x += 0.16;
}

/** The camera looks down, so anyone facing it lifts their chin a little. Otherwise you only see hats. */
const faceUp = (yaw: number) => -Math.max(0, Math.cos(yaw));

/** Seconds a robot takes to drop from the sky. */
const DROP: Record<Enemy['kind'], number> = { roller: 0.3, popper: 0.32, boss: 0.5 };
export interface RobotNews { landed: boolean; slammed: boolean; charging: boolean }

export class RobotActor {
  readonly model: Puppet;
  private yaw: number;
  private travelled = 0;
  private landed = false;
  private wasHigh = false;
  private flashing = false;
  private rested = 1;
  private squash: Spring;
  private recoil = new Spring(300, 18);
  private lean = 0;

  constructor(cast: Cast, readonly robot: Enemy) {
    this.model = cast.make(robot.kind);
    this.yaw = robot.facing;
    this.squash = robot.kind === 'boss' ? new Spring(190, 11) : new Spring(330, 13);
  }

  fire(): void { this.recoil.kick(5); this.squash.kick(-2); }

  update(world: World, blend: number, dt: number, now: number, calm: boolean): RobotNews {
    const { robot, model } = this;
    const news: RobotNews = { landed: false, slammed: false, charging: false };
    const body = robot as Body;
    model.position.set(body.prevX + (body.x - body.prevX) * blend, 0, body.prevZ + (body.z - body.prevZ) * blend);
    const moved = Math.hypot(robot.x - robot.prevX, robot.z - robot.prevZ) * TICKS_PER_SECOND;
    this.travelled += moved * dt;
    this.yaw = dampAngle(this.yaw, robot.facing, robot.kind === 'boss' ? 9 : 13, dt);
    model.rotation.set(0, this.yaw, 0);

    const age = (robot.age + blend) / TICKS_PER_SECOND;
    const fall = clamp01(age / DROP[robot.kind]);
    const height = (1 - fall * fall) * (robot.kind === 'boss' ? 15 : 9);
    if (fall >= 1 && !this.landed) { this.landed = news.landed = true; this.squash.kick(robot.kind === 'boss' ? -5.5 : -6); }

    // At most a few flashes a second, however fast the shots land.
    this.rested += dt;
    const flash = world.status === 'running' && world.tick - robot.hitAt < 4 && (this.flashing ? this.rested < 0.07 : this.rested > 0.26);
    if (flash !== this.flashing) { this.flashing = flash; this.rested = 0; model.cover(flash ? (robot.kind === 'boss' ? BOSS_FLASH : FLASH) : null); if (flash && robot.kind !== 'boss') this.squash.kick(-2.2); }

    const recoil = this.recoil.step(0, dt);
    let stretch = 1 + this.squash.step(0, dt) + (1 - fall) * 0.25;
    if (robot.kind === 'roller') {
      const hop = Math.abs(Math.sin(this.travelled * 2.1 + robot.id));
      model.position.y = height + hop * 0.32;
      stretch += (hop - 0.45) * 0.20;
      model.part('body').rotation.set(0.16 + faceUp(this.yaw) * 0.34 + Math.sin(this.travelled * 4.2 + robot.id) * 0.12, 0, Math.sin(this.travelled * 2.1 + robot.id) * 0.10);
    } else if (robot.kind === 'popper') {
      const step = Math.sin(this.travelled * 5 + robot.id);
      const loaded = clamp01((robot.age % 132) / 132) ** 3;
      model.position.y = height + Math.abs(step) * 0.07;
      stretch -= loaded * 0.10;
      model.part('body').rotation.set(-recoil * 0.6 - loaded * 0.08, 0, step * 0.09);
    } else {
      news.slammed = this.boss(world, robot, now, age, recoil, calm);
      news.charging = moved > 6;
      model.position.y += height;
    }
    const wide = 1 / Math.sqrt(Math.max(0.4, stretch));
    model.scale.set(wide, stretch, wide);
    return news;
  }

  /** The boss shows what is coming: he leans back before a throw, and jumps before a ring. */
  private boss(world: World, robot: Enemy, now: number, age: number, recoil: number, calm: boolean): boolean {
    const { model } = this;
    const time = age % (BOSS.cycle / TICKS_PER_SECOND);
    const angry = robot.hp < ENEMIES.boss.hp * BOSS.angryBelow;
    const until = (move: BossMove) => {
      let best = Infinity;
      for (const [at, kind] of TACTICS[world.tactic].moves) if (kind === move && Math.abs(at - time) < Math.abs(best)) best = at - time;
      return best;
    };
    const waddle = Math.sin(now * (angry ? 9 : 6));
    const winding = bossIsWindingUp(world, robot);
    const charging = !winding && Math.hypot(robot.x - robot.prevX, robot.z - robot.prevZ) * TICKS_PER_SECOND > 6;

    const throwing = until('fan');
    const back = throwing > 0 && throwing < 0.45 ? ease(1 - throwing / 0.45) : 0;
    const punch = throwing <= 0 && throwing > -0.35 ? 1 - ease(-throwing / 0.35) : 0;
    const ring = until('ring');
    const jump = ring > 0 && ring < 0.5 ? Math.sin((1 - ring / 0.5) * Math.PI) : 0;
    const high = jump > 0.05;
    const slammed = this.wasHigh && !high;
    this.wasHigh = high;
    if (slammed) this.squash.kick(-4.5);

    this.lean = damp(this.lean, charging ? 0.42 : winding ? -0.24 : back * -0.2 + punch * 0.22, 15, 1 / 60);
    model.position.y = jump * 1.9 + Math.abs(waddle) * 0.10;
    if (winding && !calm) model.position.x += Math.sin(now * 75) * 0.06;
    const body = model.part('body');
    body.rotation.set(this.lean + faceUp(this.yaw) * 0.26 - recoil * 0.1, 0, winding || charging ? 0 : waddle * 0.055);
    for (const [side, s] of [['fistL', 1], ['fistR', -1]] as const) {
      const fist = model.part(side);
      const lift = winding ? 0.9 : jump * 1.3;
      fist.position.set(s * (1.62 + jump * 0.2 - punch * 0.45), 0.55 + s * waddle * 0.13 + lift + back * 0.5, 0.35 - back * 0.9 + punch * 1.5 + (charging ? 0.9 : 0));
      fist.rotation.set(back * -0.7 + punch * 0.4, 0, s * jump * 0.4);
    }
    const hat = model.part('hat');
    hat.position.y = 1.86 + jump * 0.45 + Math.max(0, -this.squash.speed) * 0.03;
    hat.rotation.set(-this.lean * 0.4, Math.sin(now * 2) * 0.05, -waddle * 0.05);
    return slammed;
  }
}
