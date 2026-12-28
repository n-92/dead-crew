import { CHARACTERS, LIVES, seconds, TICKS_PER_SECOND, type CharacterId } from '../config';
import { fire, heading } from '../crew';
import { angleTo, clamp, distance, nearest } from '../geometry';
import type { Actor, Body, Input, World } from '../types';
import { createWorld } from '../world';
import { LANE, LANES, laneX, type Leg } from './course';

const DT = 1 / TICKS_PER_SECOND;

export const CHASE = {
  /** How fast the water rushes past, in metres a second. */
  scroll: 11,
  /** Where you can ride. The view looks north, so smaller z is further ahead. */
  water: { x: 10.6, front: -5.6, back: 6.6 },
  /** Things come into view here, about four seconds away, and are forgotten behind you. */
  far: -46,
  /** How much of the course is already on the water when the leg begins. */
  lead: 16,
  gone: 13,
  /** Skis are quicker than feet, but take a moment to turn. */
  quicker: 1.32,
  grip: 9,
  hull: 3,
  lives: LIVES,
  radius: 0.55,
  jump: seconds(0.62),
  /** A shorter hop after landing on a boat, ready to land on another. */
  hop: seconds(0.5),
  rest: seconds(0.55),
  safe: { hit: seconds(1.3), wipeout: seconds(2.2) },
  coin: 1.25,
  /** What a jump onto the Landlord's boat does to it. */
  stomp: 60,
  /** His boat is tough: shots do only this share of their damage. Landing on it is what hurts. */
  armour: { juno: 0.85, mika: 0.27 },
  /** Ghosts take this many times longer between shots, so they help but never win it for you. */
  ghostRest: 2,
  /** Coins knocked out of you by a hit. You can catch them again. */
  spill: 4,
  /** Ticks you fly out of control after bouncing off his boat, or being rammed. */
  thrown: seconds(0.3),
  /** Coins for winning: some for every ski still afloat, and one for every few metres left to the harbour. */
  spare: 10, metresPerCoin: 8,
} as const;

export type ThingKind = 'rock' | 'buoy' | 'barrel' | 'coin';
/** Afloat but not steered: it comes towards you with the water. */
export interface Thing extends Body { kind: ThingKind; hp: number; speed: number; vx: number }
export const THINGS: Record<ThingKind, { radius: number; hp: number }> = {
  rock: { radius: 0.95, hp: Infinity }, buoy: { radius: 0.5, hp: Infinity }, barrel: { radius: 0.6, hp: 4 }, coin: { radius: 0.4, hp: Infinity },
};

export type BoatKind = 'skiff' | 'gunboat' | 'landlord';
export interface Boat extends Body { kind: BoatKind; hp: number; age: number; hitAt: number; homeX: number; targetX: number; plan: ChasePlan }
export const BOATS: Record<BoatKind, { radius: number; hp: number; coins: number }> = {
  skiff: { radius: 0.85, hp: 6, coins: 2 },
  gunboat: { radius: 1.05, hp: 14, coins: 4 },
  landlord: { radius: 1.75, hp: 240, coins: 0 },
};
/** Faster than the water, so they really are charging at you. */
const SKIFF = { speed: 12.5, turn: 2.6, apart: 2.5 };
const GUNBOAT = { stop: -7, comes: 10.5, stays: seconds(7.5), reload: seconds(1.7), shotSpeed: 7 };

/** What the Landlord does about the way you ride. Every plan is a fixed set of tricks, so each can be tested. */
export type ChasePlan = 'standard' | 'barrels' | 'swans' | 'ropes' | 'rams';
export const CHASE_PLANS: Record<ChasePlan, { notice: string }> = {
  standard: { notice: '' },
  barrels: { notice: 'He rolls more barrels at you' },
  swans: { notice: 'He sends more swans' },
  ropes: { notice: 'More ropes to jump' },
  rams: { notice: 'He rams twice in a row' },
};
/** Before he turns to fight, a plan sends something down the water every so often. */
const SENDS = { from: seconds(6), every: seconds(8), stop: 60 };

/** The Landlord's round of tricks, in seconds. A round is the same every time, so it can be learned. */
export const LANDLORD = {
  z: -7.2, from: -34, round: seconds(8), arrives: seconds(1.6),
  fans: [seconds(0.9), seconds(7.2)],
  barrels: [seconds(2.1), seconds(2.8)],
  ram: { at: seconds(3.9), warn: seconds(1.2), down: seconds(0.55), stay: seconds(0.25), back: seconds(1.0), z: 5.4 },
  /** Below this much health, each round also brings a rope of buoys that has to be jumped. */
  angryBelow: 0.5, rope: seconds(0.2),
  shotSpeed: 7.5, close: 6.5,
  /** With the plan for it, he rams again at once, and the round is longer to make room. */
  twice: { again: seconds(7.1), round: seconds(11.2), fans: [seconds(0.9), seconds(10.4)] },
  /** With the plan for it, barrels roll off the back at these times instead. */
  moreBarrels: [seconds(2.1), seconds(2.8), seconds(7.4)],
} as const;
export const roundOf = (b: Boat): number => (b.plan === 'rams' ? LANDLORD.twice.round : LANDLORD.round);
export const fansOf = (b: Boat): readonly number[] => (b.plan === 'rams' ? LANDLORD.twice.fans : LANDLORD.fans);

export type Hazard = 'rock' | 'buoy' | 'barrel' | 'swan' | 'tug' | 'shot' | 'ram';
const HAZARDS: Record<BoatKind, Hazard> = { skiff: 'swan', gunboat: 'tug', landlord: 'ram' };

export interface ChaseState {
  leg: Leg;
  plan: ChasePlan;
  /** What hit you last. */
  hurtBy: Hazard | null;
  /** Metres covered so far. */
  gone: number;
  nextRow: number;
  vx: number;
  vz: number;
  /** Ticks left in the air, and how long this jump is altogether. */
  air: number;
  jump: number;
  things: Thing[];
  boats: Boat[];
  coins: number;
  /** Skis left, counting this one. */
  lives: number;
  /** Coins for winning well: skis still afloat, and catching him early. */
  bonus: { skis: number; early: number };
  /** Ticks left out of control. */
  thrown: number;
  /** Set when the leg is lost: every ski is sunk, or he reached the harbour. */
  lost: 'sunk' | 'away' | null;
}
export type ChaseWorld = World & { chase: ChaseState };

export function createChase(character: CharacterId, leg: Leg, plan: ChasePlan = 'standard'): ChaseWorld {
  const world = createWorld(character, []);
  Object.assign(world.player, { x: 0, z: 3, prevX: 0, prevZ: 3, hp: CHASE.hull });
  return { ...world, chase: { leg, plan, hurtBy: null, gone: 0, nextRow: 0, vx: 0, vz: 0, air: 0, jump: CHASE.jump, things: [], boats: [], coins: 0, bonus: { skis: 0, early: 0 }, thrown: 0, lives: CHASE.lives, lost: null } };
}

/** Takes the ghosts into the next leg. You get three fresh skis there. */
export function carryOver(from: ChaseWorld, to: ChaseWorld): void {
  to.ghosts = from.ghosts.map((g) => ({ ...g, id: to.nextId++, gunCooldown: 0 }));
}

export const landlordOf = ({ chase }: ChaseWorld): Boat | null => chase.boats.find((b) => b.kind === 'landlord') ?? null;

/** Advances the chase by one tick. The same inputs always give the same result. */
export function stepChase(world: ChaseWorld, input: Input): void {
  world.events = [];
  if (world.status !== 'running') return;
  world.tick++;
  const { chase } = world;
  chase.gone += CHASE.scroll * DT;
  bringRows(world);
  followPlan(world);
  ride(world, input);
  for (const crew of [world.player, ...world.ghosts]) shoot(world, crew);
  moveThings(world);
  for (const boat of chase.boats) moveBoat(world, boat);
  moveShots(world);
  touch(world);
  sweep(world);
  if (world.status !== 'running' || chase.gone < chase.leg.length) return;
  if (chase.leg.fight === null) win(world);
  else { chase.lost = 'away'; world.status = 'dead'; }
}

function win(world: ChaseWorld): void {
  const { chase } = world;
  world.status = 'won';
  const early = chase.leg.fight === null ? 0 : Math.floor(Math.max(0, chase.leg.length - chase.gone) / CHASE.metresPerCoin);
  chase.bonus = { skis: (chase.lives - 1) * CHASE.spare, early };
  chase.coins += chase.bonus.skis + early;
}

/** Whatever is drawn on the course comes into view far ahead. */
function bringRows(world: ChaseWorld): void {
  const { chase } = world;
  const { leg } = chase;
  const seen = chase.gone + CHASE.lead;
  while (chase.nextRow < leg.rows.length && chase.nextRow * LANE <= seen) {
    const z = CHASE.far + seen - chase.nextRow * LANE;
    // Nothing new arrives that you would never reach before the end.
    const late = leg.fight === null && chase.nextRow * LANE > leg.length - 24;
    for (const { mark, x } of late ? [] : leg.rows[chase.nextRow]!) {
      if (mark === 'skiff' || mark === 'gunboat') addBoat(world, mark, x, z);
      else addThing(world, mark, x, z);
    }
    chase.nextRow++;
  }
  if (leg.fight !== null && chase.gone >= leg.fight && !landlordOf(world)) {
    addBoat(world, 'landlord', 0, LANDLORD.from);
    world.events.push({ type: 'bossArrives' });
  }
}

/** While he only runs, his plan is something extra on the water now and then. */
function followPlan(world: ChaseWorld): void {
  const { chase, player } = world;
  const { leg, plan } = chase;
  const since = world.tick - SENDS.from;
  if (leg.fight !== null || plan === 'standard' || since < 0 || since % SENDS.every !== 0 || chase.gone > leg.length - SENDS.stop) return;
  if (plan === 'swans') for (const x of [-6, 6]) addBoat(world, 'skiff', x, CHASE.far);
  if (plan === 'barrels') for (const x of [-5, 0, 5]) addThing(world, 'barrel', clamp(player.x + x, -CHASE.water.x, CHASE.water.x), CHASE.far, 13);
  // Only your half of the water, so there is always a way round as well as over.
  if (plan === 'ropes') for (let lane = 0; lane < 6; lane++) addThing(world, 'buoy', laneX(player.x < 0 ? lane : LANES - 1 - lane), CHASE.far);
}

function addThing(world: ChaseWorld, kind: ThingKind, x: number, z: number, speed: number = CHASE.scroll, vx = 0): void {
  world.chase.things.push({ id: world.nextId++, kind, x, z, prevX: x, prevZ: z, facing: 0, hp: THINGS[kind].hp, speed, vx });
}

function addBoat(world: ChaseWorld, kind: BoatKind, x: number, z: number): void {
  world.chase.boats.push({ id: world.nextId++, kind, x, z, prevX: x, prevZ: z, facing: 0, hp: BOATS[kind].hp, age: 0, hitAt: -Infinity, homeX: x, targetX: x, plan: world.chase.plan });
}

function ride(world: ChaseWorld, input: Input): void {
  const { chase, player: p } = world;
  p.prevX = p.x;
  p.prevZ = p.z;
  if (p.safeTicks > 0) p.safeTicks--;
  if (p.dashCooldown > 0 && chase.air === 0) p.dashCooldown--;
  const go = chase.thrown > 0 ? null : heading(input);
  const speed = CHARACTERS[p.character].speed * CHASE.quicker;
  const grip = chase.thrown > 0 ? 0 : 1 - Math.exp(-CHASE.grip * DT);
  if (chase.thrown > 0) chase.thrown--;
  chase.vx += ((go?.x ?? 0) * speed - chase.vx) * grip;
  chase.vz += ((go?.z ?? 0) * speed - chase.vz) * grip;
  p.x = clamp(p.x + chase.vx * DT, -CHASE.water.x, CHASE.water.x);
  p.z = clamp(p.z + chase.vz * DT, CHASE.water.front, CHASE.water.back);
  p.facing = Math.PI;
  if (chase.air > 0) {
    if (--chase.air === 0) world.events.push({ type: 'splash', x: p.x, z: p.z });
  } else if (input.dash && p.dashCooldown === 0) leap(world, CHASE.jump);
}

function leap(world: ChaseWorld, ticks: number): void {
  const { chase, player } = world;
  chase.air = chase.jump = ticks;
  player.dashCooldown = CHASE.rest;
  world.events.push({ type: 'jump', x: player.x, z: player.z });
}

/** Everyone shoots whatever is nearest: a boat, or a barrel on its way. */
function shoot(world: ChaseWorld, crew: Actor): void {
  const { weapon } = CHARACTERS[crew.character];
  if (crew.gunCooldown > 0) crew.gunCooldown--;
  const { boats, things } = world.chase;
  const near = [
    ...boats.filter((b) => distance(crew, b) - BOATS[b.kind].radius <= weapon.range),
    ...things.filter((t) => t.kind === 'barrel' && distance(crew, t) <= weapon.range * 0.7),
  ];
  const target = nearest(crew, near);
  if (!target) { crew.facing = Math.PI; return; }
  // Boats move while the shot is on its way, so aim a little ahead of them.
  const flight = distance(crew, target) / weapon.speed * TICKS_PER_SECOND;
  crew.facing = angleTo(crew, { x: target.x + (target.x - target.prevX) * flight, z: target.z + (target.z - target.prevZ) * flight });
  if (crew.gunCooldown > 0) return;
  crew.gunCooldown = weapon.cooldown * (crew === world.player ? 1 : CHASE.ghostRest);
  for (let i = 0; i < weapon.pellets; i++) {
    const offset = weapon.pellets === 1 ? 0 : (i / (weapon.pellets - 1) - 0.5) * weapon.spread;
    fire(world, crew.x, crew.z, crew.facing + offset, weapon.speed, weapon.range, weapon.damage, null);
  }
  world.events.push({ type: 'shot', x: crew.x, z: crew.z, character: crew.character, ghost: crew !== world.player });
}

function moveThings({ chase }: ChaseWorld): void {
  for (const t of chase.things) {
    t.prevX = t.x;
    t.prevZ = t.z;
    t.x += t.vx * DT;
    t.z += t.speed * DT;
  }
}

function moveBoat(world: ChaseWorld, b: Boat): void {
  b.prevX = b.x;
  b.prevZ = b.z;
  if (b.kind === 'skiff') {
    // They swing towards you, and give up once they are close, so a late swerve works.
    const { player } = world;
    if (b.z < player.z - 4) b.x += clamp(player.x - b.x, -1, 1) * SKIFF.turn * DT;
    // Side by side, never on top of each other, so they can be counted and landed on.
    for (const o of world.chase.boats) {
      const gap = b.x - o.x || (b.id > o.id ? 1 : -1);
      if (o !== b && o.kind === 'skiff' && Math.abs(gap) < SKIFF.apart && Math.abs(o.z - b.z) < SKIFF.apart) b.x += Math.sign(gap) * SKIFF.turn * 1.4 * DT;
    }
    b.z += SKIFF.speed * DT;
    // They are not very good at steering.
    if (world.chase.things.some((t) => t.kind === 'rock' && distance(b, t) < THINGS.rock.radius + 0.5)) b.hp = 0;
    b.facing = Math.atan2(b.x - b.prevX, b.z - b.prevZ);
  } else if (b.kind === 'gunboat') {
    const leaving = b.age > GUNBOAT.stays;
    if (leaving) b.z -= GUNBOAT.comes * DT;
    else if (b.z < GUNBOAT.stop) b.z = Math.min(GUNBOAT.stop, b.z + GUNBOAT.comes * DT);
    b.x = b.homeX + Math.sin(b.age * 0.022) * 1.6;
    b.facing = angleTo(b, world.player);
    if (!leaving && b.z >= GUNBOAT.stop && b.age % GUNBOAT.reload === 0) fire(world, b.x, b.z, b.facing, GUNBOAT.shotSpeed, 30, 1, 'popper');
  } else driveLandlord(world, b);
  b.age++;
}

/** Ticks since the current ram began, warning included, or null. His lane is known from the first one on. */
export function ramTime(b: Boat): number | null {
  const since = ramming(b);
  return since === 0 ? null : since;
}

function ramming(b: Boat): number | null {
  const { at, warn, down, stay, back } = LANDLORD.ram;
  const t = (b.age - LANDLORD.arrives) % roundOf(b);
  const since = t - (b.plan === 'rams' && t >= LANDLORD.twice.again ? LANDLORD.twice.again : at);
  return b.age >= LANDLORD.arrives && since >= 0 && since < warn + down + stay + back ? since : null;
}

function driveLandlord(world: ChaseWorld, b: Boat): void {
  if (b.age < LANDLORD.arrives) {
    const t = b.age / LANDLORD.arrives;
    b.z = LANDLORD.from + (LANDLORD.z - LANDLORD.from) * (1 - (1 - t) ** 2);
    return;
  }
  const { ram } = LANDLORD;
  const age = b.age - LANDLORD.arrives;
  const t = age % roundOf(b);
  const round = Math.floor(age / roundOf(b));
  const angry = b.hp < BOATS.landlord.hp * LANDLORD.angryBelow;
  const since = ramming(b);
  if (since === null) {
    // He swings from side to side, and always ends a ram where he began it.
    b.targetX = Math.sin(age * 0.016) * 7;
    b.x += clamp(b.targetX - b.x, -1, 1) * 5.5 * DT;
    b.z += (LANDLORD.z - b.z) * 0.08;
  } else {
    // First he lines up with you and holds still. The lane is fixed from here, so it can be dodged.
    if (since === 0) { b.targetX = clamp(world.player.x, -8.5, 8.5); world.events.push({ type: 'bossWindup' }); }
    if (since < ram.warn) b.x += (b.targetX - b.x) * 0.14;
    const down = clamp((since - ram.warn) / ram.down, 0, 1);
    const back = clamp((since - ram.warn - ram.down - ram.stay) / ram.back, 0, 1);
    b.z = LANDLORD.z + (ram.z - LANDLORD.z) * (down * down - back * back * (3 - 2 * back));
  }
  // His guns can't reach anyone right beside him, so coming in close is a safe place to be brave.
  if (fansOf(b).includes(t) && distance(b, world.player) > LANDLORD.close) {
    const shots = angry ? 7 : 5;
    const aim = angleTo(b, world.player);
    for (let i = 0; i < shots; i++) fire(world, b.x, b.z + 1, aim + (i - (shots - 1) / 2) * 0.24, LANDLORD.shotSpeed, 30, 1, 'boss');
  }
  // Two rows of barrels roll off the back. The second fills the gaps the first one left.
  const row = (b.plan === 'barrels' ? LANDLORD.moreBarrels : LANDLORD.barrels as readonly number[]).findIndex((at) => at === t);
  if (row >= 0) {
    const odd = (row + round) % 2;
    for (let i = 0; i < 3 - odd; i++) {
      const x = (i - (2 - odd) / 2) * 5.6;
      addThing(world, 'barrel', b.x, b.z + 1.6, 7.5, (x - b.x) / 1.1);
    }
  }
  if ((angry || b.plan === 'ropes') && t === LANDLORD.rope) for (let lane = 0; lane < LANES; lane++) addThing(world, 'buoy', laneX(lane), LANDLORD.from);
  // Buoys in his way are his problem.
  for (const o of world.chase.things) if (o.kind === 'buoy' && distance(o, b) < BOATS.landlord.radius + 0.6) o.hp = 0;
  if ((angry || b.plan === 'swans') && t === seconds(7.4)) for (const x of [-8, 8]) addBoat(world, 'skiff', x, LANDLORD.from);
}

function moveShots(world: ChaseWorld): void {
  const { chase, ghosts, player } = world;
  world.bullets = world.bullets.filter((b) => {
    b.prevX = b.x;
    b.prevZ = b.z;
    b.x += b.vx;
    b.z += b.vz;
    if (--b.life <= 0 || Math.abs(b.x) > 16 || b.z > CHASE.gone || b.z < CHASE.far) return false;
    if (b.friendly) {
      const hit = [...chase.boats, ...chase.things.filter((t) => t.kind === 'barrel')]
        .find((o) => o.hp > 0 && distance(o, b) < radiusOf(o) + 0.2);
      if (!hit) return true;
      hit.hp -= b.damage * (hit.kind === 'landlord' ? CHASE.armour[player.character] : 1);
      if ('hitAt' in hit) hit.hitAt = world.tick;
      world.events.push({ type: 'spark', x: b.x, z: b.z });
      return false;
    }
    const reach = CHASE.radius + 0.24;
    if (ghosts.some((g) => distance(g, b) < reach + 0.25)) { world.events.push({ type: 'blocked', x: b.x, z: b.z }); return false; }
    return !(distance(player, b) < reach && hurt(world, 'shot'));
  });
}

const radiusOf = (o: Thing | Boat): number => (o.kind in BOATS ? BOATS[o.kind as BoatKind] : THINGS[o.kind as ThingKind]).radius;

/** Everything you can run into, land on or pick up. */
function touch(world: ChaseWorld): void {
  const { chase, ghosts, player } = world;
  for (const t of chase.things) {
    const away = distance(player, t);
    if (t.kind === 'coin') {
      if (away >= CHASE.coin) continue;
      t.hp = 0;
      chase.coins++;
      world.events.push({ type: 'coin', x: t.x, z: t.z });
    } else {
      // A ghost shoulders barrels aside, so the lane behind one is safe.
      if (t.kind === 'barrel' && ghosts.some((g) => distance(g, t) < THINGS.barrel.radius + CHASE.radius + 0.2)) { t.hp = 0; continue; }
      if (away < THINGS[t.kind].radius + CHASE.radius && hurt(world, t.kind) && t.kind === 'barrel') t.hp = 0;
    }
  }
  for (const b of chase.boats) {
    if (b.hp <= 0) continue;
    if (b.kind !== 'landlord' && ghosts.some((g) => distance(g, b) < BOATS[b.kind].radius + CHASE.radius)) { b.hp = 0; continue; }
    if (distance(player, b) >= BOATS[b.kind].radius + CHASE.radius) continue;
    // On the way down from a jump you land on them. On the way up you sail over.
    if (chase.air > 0) {
      if (chase.air > chase.jump * 0.55) continue;
      b.hp -= b.kind === 'landlord' ? CHASE.stomp : BOATS[b.kind].hp;
      b.hitAt = world.tick;
      world.events.push({ type: 'stomp', x: b.x, z: b.z });
      leap(world, CHASE.hop);
      // He bucks you off backwards, so every landing has to be earned again.
      if (b.kind === 'landlord') throwBack(world, chase.vx * 0.4, 14);
    } else if (b.kind === 'landlord' && ramTime(b) === null) {
      // Coming in close is the point, so brushing his boat only shoves you off. The ram is what hurts.
      if (chase.thrown === 0) throwBack(world, player.x > b.x ? 5 : -5, 11);
    } else if (hurt(world, HAZARDS[b.kind])) {
      if (b.kind === 'landlord') throwBack(world, player.x > b.x ? 13 : -13, 3);
      else b.hp = 0;
    }
  }
}

function throwBack({ chase }: ChaseWorld, vx: number, vz: number): void {
  Object.assign(chase, { vx, vz, thrown: CHASE.thrown });
}

/** True if it counted. The last knock sinks the ski: a ghost rides on in that lane, and you come up on a new one. */
function hurt(world: ChaseWorld, by: Hazard): boolean {
  const { chase, player: p } = world;
  if (chase.air > 0 || p.safeTicks > 0 || world.status !== 'running') return false;
  p.safeTicks = CHASE.safe.hit;
  chase.hurtBy = by;
  const spilt = Math.min(chase.coins, CHASE.spill);
  chase.coins -= spilt;
  for (let i = 0; i < spilt; i++) addThing(world, 'coin', p.x, p.z - 3, 3.5, (i - (spilt - 1) / 2) * 3);
  if (--p.hp > 0) { world.events.push({ type: 'hurt', x: p.x, z: p.z, by: 'roller' }); return true; }
  world.events.push({ type: 'wipeout', x: p.x, z: p.z });
  if (--chase.lives === 0) { chase.lost = 'sunk'; world.status = 'dead'; return true; }
  if (world.ghosts.length === CHASE.lives) world.ghosts.shift();
  world.ghosts.push({ ...p, id: world.nextId++, prevX: p.x, prevZ: p.z, gunCooldown: 0, recording: { character: p.character, frames: [] } });
  p.hp = CHASE.hull;
  p.safeTicks = CHASE.safe.wipeout;
  return true;
}

function sweep(world: ChaseWorld): void {
  const { chase } = world;
  chase.boats = chase.boats.filter((b) => {
    if (b.hp > 0) return b.z < CHASE.gone && b.z > CHASE.far - 2;
    world.events.push({ type: 'sunk', x: b.x, z: b.z, kind: b.kind });
    const { coins } = BOATS[b.kind];
    for (let i = 0; i < coins; i++) addThing(world, 'coin', clamp(b.x + (i - (coins - 1) / 2) * 1.1, -CHASE.water.x, CHASE.water.x), b.z - 0.8, 5.5);
    if (b.kind === 'landlord') win(world);
    return false;
  });
  chase.things = chase.things.filter((t) => {
    if (t.hp > 0) return t.z < CHASE.gone;
    if (t.kind !== 'coin') world.events.push({ type: 'burst', x: t.x, z: t.z });
    return false;
  });
}
