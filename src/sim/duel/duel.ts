import { CHARACTERS, TICKS_PER_SECOND, type CharacterId } from '../config';
import { roll, type Dice } from '../dice';
import { clamp } from '../geometry';
import { GHOSTS_OUT } from '../indoors';
import type { Ghost, Input, World } from '../types';
import { createWorld } from '../world';
import type { Round } from './rounds';

/** What the Landlord can do. Every move has one clear answer: block a punch, jump a coin, run from a leap. */
export type Move = 'punch' | 'coin' | 'leap';
export type Doing = Move | 'rest' | 'tired' | 'stunned';

/** All tuning for the Showdown. Distances are in metres from middle to middle, times in ticks. */
export const DUEL = {
  edge: 7.5, hp: 100,
  /** Nobody can walk through him. */
  apart: 2.3,
  gravity: 34, jump: 12.2, blocking: 0.62,
  /** Hold the button this long to send a ghost. A tap is a hit. */
  hold: 17,
  /** Your three hits in a row: how long each takes, when it lands, how far it reaches and what it does. */
  hits: [{ length: 15, lands: 5, reach: 3.15, damage: 4 }, { length: 15, lands: 5, reach: 3.25, damage: 4 }, { length: 27, lands: 10, reach: 3.9, damage: 9 }],
  /** A tap this soon after a hit goes on to the next one. */
  chain: 16,
  airHit: { reach: 3.3, damage: 7 },
  /** His vault takes little harm while it is shut. His lid pops open while he gets his breath back. */
  shut: 0.4, counter: 1.5,
  strength: { juno: 1.12, mika: 1 } as Record<CharacterId, number>,
  haste: { juno: 1, mika: 0.86 } as Record<CharacterId, number>,
  /** A full meter calls a ghost to your side. */
  spirit: { full: 100, hit: 6, heavy: 10, block: 24, dodge: 24, hurt: 14 },
  ghost: { speed: 21, damage: 15, stun: 82 },
  safe: 70,
  boss: {
    speed: 2.3, near: 2.9,
    punch: { warn: 40, strike: 11, tired: 58, lunge: 1.5, reach: 3.35, damage: 15 },
    coin: { warn: 42, strike: 12, tired: 46, between: 52, speed: 8.6, radius: 0.95, high: 1.15, damage: 13 },
    leap: { warn: 34, air: 50, tired: 66, height: 5, reach: 2.65, damage: 18 },
    angryBelow: 0.35,
  },
} as const;

/** How the Landlord fights the next round. `puffed` is for somebody who needs a hand. */
export type DuelPlan = 'standard' | 'fists' | 'coins' | 'leaps' | 'puffed';
export const DUEL_PLANS: Record<DuelPlan, { notice: string }> = {
  standard: { notice: '' },
  fists: { notice: 'More punches. Step back to block' },
  coins: { notice: 'More coins. Jump!' },
  leaps: { notice: 'More leaps. Keep moving' },
  puffed: { notice: 'He’s out of breath. Longer rests' },
};
const FAVOURITE: Partial<Record<DuelPlan, Move>> = { fists: 'punch', coins: 'coin', leaps: 'leap' };

export interface Landlord {
  x: number; prevX: number; y: number; prevY: number;
  /** Which way he faces: 1 is right. */
  way: 1 | -1;
  hp: number; hurtAt: number;
  doing: Doing;
  /** Ticks since he began it, and how long a rest or a stun lasts. */
  t: number; wait: number;
  /** Where a leap starts and ends. */
  from: number; to: number;
  /** Speed of a shove, which soon fades. */
  shove: number;
  thrown: number; struck: boolean;
  last: Move | null;
}
export interface Coin { id: number; x: number; prevX: number; way: 1 | -1; cleared: boolean }

export interface DuelState {
  round: Round; plan: DuelPlan;
  boss: Landlord; coins: Coin[];
  hp: number;
  y: number; prevY: number; vy: number; onGround: boolean;
  /** The hit under way: which of the three, or 3 for one in the air. */
  hit: { step: number; t: number; landed: boolean } | null;
  /** The next hit in a row, and how long is left to throw it. */
  next: number; chain: number; queued: boolean;
  guarding: boolean; blockedAt: number;
  shove: number;
  spirit: number;
  /** Ghosts on their way to him, by id. */
  sent: number[];
  held: number; wasUp: boolean; wasDown: boolean;
  lastHurtBy: Move | null;
  /** For the hints: what the player has already managed. */
  blocks: number; dodges: number; ghostsSent: number; landed: number;
  dice: Dice;
}
export type DuelWorld = World & { duel: DuelState };

export const isWarning = ({ round, plan, boss }: DuelState): boolean => boss.doing in WARNS && boss.t < warnOf(round, plan, boss.doing as Move);
const WARNS = { punch: DUEL.boss.punch.warn, coin: DUEL.boss.coin.warn, leap: DUEL.boss.leap.warn };
export const warnOf = (round: Round, plan: DuelPlan, move: Move): number => Math.round(WARNS[move] * round.pace * (plan === 'puffed' ? 1.2 : 1));
export const isOpen = ({ doing }: Landlord): boolean => doing === 'tired' || doing === 'stunned';
export const isAngry = ({ boss, round }: DuelState): boolean => boss.hp < round.hp * DUEL.boss.angryBelow;
export const hitLength = (who: CharacterId, step: number): number => Math.round(DUEL.hits[step]!.length * DUEL.haste[who]);
export const hitLands = (who: CharacterId, step: number): number => Math.round(DUEL.hits[step]!.lands * DUEL.haste[who]);

/** `helpers`: ghosts who stand with you from the start. Every fallen self comes back as one. */
export function createDuel(character: CharacterId, round: Round, plan: DuelPlan = 'standard', helpers = 1): DuelWorld {
  const base = createWorld(character, []);
  const { player } = base;
  player.x = player.prevX = -3.6;
  player.z = player.prevZ = 0;
  player.facing = Math.PI / 2;
  player.safeTicks = 0;
  const world: DuelWorld = { ...base, duel: {
    round, plan,
    boss: { x: 3.4, prevX: 3.4, y: 0, prevY: 0, way: -1, hp: round.hp, hurtAt: -99, doing: 'rest', t: 0, wait: round.rest + 40, from: 0, to: 0, shove: 0, thrown: 0, struck: false, last: null },
    coins: [], hp: DUEL.hp, y: 0, prevY: 0, vy: 0, onGround: true, hit: null, next: 0, chain: 0, queued: false, guarding: false, blockedAt: -99, shove: 0,
    spirit: 0, sent: [], held: 0, wasUp: false, wasDown: false, lastHurtBy: null, blocks: 0, dodges: 0, ghostsSent: 0, landed: 0, dice: { seed: round.seed },
  } };
  for (let i = 0; i < Math.min(GHOSTS_OUT, helpers); i++) callGhost(world);
  world.events = [];
  return world;
}

/** Advances the duel by one tick. The same inputs always give the same result. */
export function stepDuel(world: DuelWorld, input: Input): void {
  world.events = [];
  if (world.status !== 'running') return;
  world.tick++;
  fight(world, input);
  helpers(world);
  scheme(world);
  if (world.status === 'running') rollCoins(world);
  keepApart(world);
}

/** Positive when he is to the player's right. */
const sideOf = ({ duel, player }: DuelWorld): 1 | -1 => (duel.boss.x >= player.x ? 1 : -1);
const gap = ({ duel, player }: DuelWorld): number => Math.abs(duel.boss.x - player.x);

function fight(world: DuelWorld, input: Input): void {
  const { duel: d, player: p } = world;
  p.prevX = p.x;
  d.prevY = d.y;
  if (p.safeTicks > 0) p.safeTicks--;
  const side = sideOf(world);
  const stunned = p.safeTicks > DUEL.safe - 16;
  if (!d.hit) p.facing = (side * Math.PI) / 2;

  // A tap hits. Holding on sends a ghost.
  const pressed = input.dash && !d.wasDown;
  d.wasDown = input.dash;
  d.held = input.dash ? d.held + 1 : 0;
  if (d.held === DUEL.hold) sendGhost(world);
  if (pressed && !stunned) d.queued = true;

  if (d.hit) d.hit.t++;
  if (d.hit && d.hit.step < 3 && d.hit.t >= hitLength(p.character, d.hit.step)) { d.next = (d.hit.step + 1) % 3; d.chain = DUEL.chain; d.hit = null; }
  else if (d.chain > 0 && --d.chain === 0) d.next = 0;
  if (stunned) { d.hit = null; d.queued = false; d.next = 0; }
  if (d.queued && !d.hit) {
    d.queued = false;
    d.hit = { step: d.onGround ? d.next : 3, t: 0, landed: false };
    world.events.push({ type: 'swing', x: p.x, z: 0, step: d.hit.step });
  }

  const up = input.moveZ < -0.55;
  if (up && !d.wasUp && d.onGround && !stunned && (!d.hit || d.hit.landed)) {
    d.hit = null;
    d.vy = DUEL.jump;
    d.onGround = false;
    world.events.push({ type: 'hop', x: p.x, z: 0 });
  }
  d.wasUp = up;

  const push = Math.abs(input.moveX) > 0.2 ? clamp(input.moveX, -1, 1) : 0;
  const away = push * side < 0;
  d.guarding = d.onGround && !d.hit && !stunned && (away || input.moveZ > 0.55);
  const speed = CHARACTERS[p.character].speed * (d.guarding ? DUEL.blocking : 0.92);
  if (d.hit && d.onGround) p.x += (side * (d.hit.t < 7 ? 2.2 : 0)) / TICKS_PER_SECOND;
  else if (!stunned && !(d.guarding && !away)) p.x += (push * speed) / TICKS_PER_SECOND;
  p.x += d.shove / TICKS_PER_SECOND;
  d.shove *= 0.86;

  if (!d.onGround) {
    d.vy -= DUEL.gravity / TICKS_PER_SECOND;
    d.y += d.vy / TICKS_PER_SECOND;
    if (d.y <= 0) { d.y = d.vy = 0; d.onGround = true; if (d.hit?.step === 3) d.hit = null; world.events.push({ type: 'thud', x: p.x, z: 0 }); }
  }
  land(world);
  // The ring at your feet shows how close the next ghost is.
  p.dashCooldown = world.ghosts.length >= GHOSTS_OUT ? 0 : Math.round(54 * (1 - d.spirit / DUEL.spirit.full));
}

/** Checks whether the hit under way reaches him. */
function land(world: DuelWorld): void {
  const { duel: d, player: p } = world;
  const { hit, boss } = d;
  if (!hit || hit.landed) return;
  const air = hit.step === 3;
  const { reach, damage } = air ? DUEL.airHit : DUEL.hits[hit.step]!;
  if (air ? hit.t < 3 : hit.t !== hitLands(p.character, hit.step)) return;
  if (gap(world) > reach || Math.abs(boss.y - d.y) > 2.6) return;
  hit.landed = true;
  d.landed++;
  const heavy = hit.step >= 2;
  const counter = isOpen(boss);
  hurtBoss(world, damage * DUEL.strength[p.character] * (counter ? DUEL.counter : DUEL.shut), heavy, counter);
  charge(world, heavy ? DUEL.spirit.heavy : DUEL.spirit.hit);
  // The last hit in a row sends him back a step, so nobody wins by standing still and tapping.
  if (hit.step === 2) boss.shove = sideOf(world) * 9;
}

function hurtBoss(world: DuelWorld, damage: number, heavy: boolean, counter: boolean): void {
  const { boss } = world.duel;
  boss.hp = Math.max(0, boss.hp - damage);
  boss.hurtAt = world.tick;
  world.events.push({ type: 'whack', x: boss.x - sideOf(world) * 1.1, z: 0, heavy, counter });
  if (boss.hp > 0) return;
  world.status = 'won';
  world.events.push({ type: 'toppled', x: boss.x, z: 0 });
}

function charge(world: DuelWorld, amount: number): void {
  const { duel: d } = world;
  if (world.ghosts.length >= GHOSTS_OUT) { d.spirit = 0; return; }
  d.spirit += amount;
  if (d.spirit < DUEL.spirit.full) return;
  d.spirit = 0;
  callGhost(world);
}

function callGhost(world: DuelWorld): void {
  const { player: p, ghosts } = world;
  const x = clamp(p.x - sideOf(world) * (1.5 + ghosts.length * 1.1), -DUEL.edge - 2.4, DUEL.edge + 2.4);
  ghosts.push({ ...p, id: world.nextId++, x, prevX: x, z: -1.1, prevZ: -1.1, safeTicks: 0, recording: { character: p.character, frames: [] } });
  world.events.push({ type: 'ghostLeft', x, z: -1.1 });
}

function sendGhost(world: DuelWorld): void {
  const { duel: d } = world;
  const ghost = world.ghosts.find((g) => !d.sent.includes(g.id));
  if (!ghost) { world.events.push({ type: 'refused', x: world.player.x, z: 0 }); return; }
  d.sent.push(ghost.id);
  d.ghostsSent++;
  world.events.push({ type: 'ghostGo', x: ghost.x, z: ghost.z });
}

/** Ghosts wait just behind you. A sent one runs straight at him, and knocks over any coin on the way. */
function helpers(world: DuelWorld): void {
  const { duel: d, player: p } = world;
  const side = sideOf(world);
  let place = 0;
  for (const g of [...world.ghosts]) {
    g.prevX = g.x;
    g.prevZ = g.z;
    if (!d.sent.includes(g.id)) { follow(g, p.x - side * (1.5 + place++ * 1.1), side); continue; }
    const way = Math.sign(d.boss.x - g.x) || side;
    g.facing = (way * Math.PI) / 2;
    g.x += (way * DUEL.ghost.speed) / TICKS_PER_SECOND;
    g.z *= 0.8;
    d.coins = d.coins.filter((c) => { const hit = Math.abs(c.x - g.x) < 1; if (hit) world.events.push({ type: 'burst', x: c.x, z: 0 }); return !hit; });
    if (Math.abs(d.boss.x - g.x) > 1.5) continue;
    world.ghosts = world.ghosts.filter((o) => o !== g);
    d.sent = d.sent.filter((id) => id !== g.id);
    const { boss } = d;
    Object.assign(boss, { doing: 'stunned', t: 0, wait: DUEL.ghost.stun, shove: way * 7 } satisfies Partial<Landlord>);
    world.events.push({ type: 'ghostHit', x: g.x, z: 0 });
    hurtBoss(world, DUEL.ghost.damage, true, false);
    if (world.status !== 'running') return;
  }
}

function follow(g: Ghost, x: number, side: number): void {
  const to = clamp(x, -DUEL.edge - 2.4, DUEL.edge + 2.4);
  g.x += (to - g.x) * 0.12;
  g.facing = (side * Math.PI) / 2;
}

/** The Landlord: rest, warn, strike, get his breath back. */
function scheme(world: DuelWorld): void {
  const { duel: d, player: p } = world;
  const { boss, round, plan } = d;
  if (world.status !== 'running') return;
  boss.prevX = boss.x;
  boss.prevY = boss.y;
  boss.t++;
  boss.x += boss.shove / TICKS_PER_SECOND;
  boss.shove *= 0.86;
  // Knocked out of the air, he drops.
  if (boss.doing !== 'leap' && boss.y > 0) boss.y = Math.max(0, boss.y - 0.3);
  const warn = boss.doing in WARNS ? warnOf(round, plan, boss.doing as Move) : 0;
  if (boss.doing === 'rest' || boss.t <= warn * 0.7) boss.way = p.x < boss.x ? -1 : 1;

  switch (boss.doing) {
    case 'rest': {
      const far = gap(world) - DUEL.boss.near;
      if (Math.abs(far) > 0.15 && boss.t > 14) boss.x += (boss.way * Math.sign(far) * DUEL.boss.speed * (far > 2.5 ? 1.6 : 1)) / TICKS_PER_SECOND;
      if (boss.t >= boss.wait) begin(world, choose(world));
      return;
    }
    case 'tired': case 'stunned': if (boss.t >= boss.wait) rest(d); return;
    case 'punch': {
      const move = DUEL.boss.punch;
      if (boss.t <= warn) return;
      if (boss.t === warn + 1) world.events.push({ type: 'swoosh', x: boss.x, z: 0 });
      if (boss.t <= warn + 5) boss.x += (boss.way * move.lunge) / 5;
      if (!boss.struck && (p.x - boss.x) * boss.way > -0.5 && gap(world) < move.reach && d.y < 1.9) boss.struck = strike(world, 'punch', move.damage);
      if (boss.t >= warn + move.strike) tire(d, move.tired);
      return;
    }
    case 'coin': {
      const move = DUEL.boss.coin;
      const many = Math.max(1, round.coins - (plan === 'puffed' ? 1 : 0));
      if (boss.t === warn + 1 + boss.thrown * move.between && boss.thrown < many) {
        boss.thrown++;
        d.coins.push({ id: world.nextId++, x: boss.x + boss.way * 1.6, prevX: boss.x + boss.way * 1.6, way: boss.way, cleared: false });
        world.events.push({ type: 'coinOut', x: boss.x + boss.way * 1.6, z: 0 });
      }
      if (boss.t >= warn + (many - 1) * move.between + move.strike) tire(d, move.tired);
      return;
    }
    case 'leap': {
      const move = DUEL.boss.leap;
      if (boss.t <= warn) return;
      const air = boss.t - warn;
      if (air === 1) { boss.from = boss.x; boss.to = p.x; world.events.push({ type: 'leapUp', x: boss.x, z: 0 }); }
      // He can still steer a little on the way up. After that, the mark on the ground is where he lands.
      if (air < move.air * 0.4) boss.to += clamp(p.x - boss.to, -0.09, 0.09);
      const t = air / move.air;
      boss.x = boss.from + (boss.to - boss.from) * t;
      boss.y = Math.sin(Math.min(1, t) * Math.PI) * move.height;
      if (t < 1) return;
      boss.y = 0;
      world.events.push({ type: 'leapDown', x: boss.x, z: 0 });
      if (Math.abs(p.x - boss.x) < move.reach && d.y < 1) strike(world, 'leap', move.damage);
      else if (gap(world) < 5.5) { d.dodges++; charge(world, DUEL.spirit.dodge); }
      tire(d, move.tired);
      return;
    }
  }
}

function rest(d: DuelState): void {
  const { boss, round, plan } = d;
  // Nearly beaten, he hurries.
  const wait = round.rest * (plan === 'puffed' ? 1.5 : 1) * (isAngry(d) ? 0.65 : 1);
  Object.assign(boss, { doing: 'rest', t: 0, wait: Math.round(wait * (0.8 + roll(d.dice) * 0.4)) } satisfies Partial<Landlord>);
}
function tire({ boss, plan }: DuelState, wait: number): void {
  Object.assign(boss, { doing: 'tired', t: 0, wait: Math.round(wait * (plan === 'puffed' ? 1.35 : 1)) } satisfies Partial<Landlord>);
}
function begin(world: DuelWorld, move: Move): void {
  const { boss } = world.duel;
  Object.assign(boss, { doing: move, t: 0, thrown: 0, struck: false, last: move } satisfies Partial<Landlord>);
  world.events.push({ type: 'windup', x: boss.x, z: 0, move });
}

function choose(world: DuelWorld): Move {
  const { duel: d } = world;
  const extra = FAVOURITE[d.plan];
  let options: Move[] = extra ? [...d.round.moves, extra, extra] : [...d.round.moves];
  // A punch from far away would only hit air.
  if (gap(world) > 5) options = options.filter((m) => m !== 'punch');
  const fresh = options.filter((m) => m !== d.boss.last);
  if (fresh.length > 0 && roll(d.dice) < 0.6) options = fresh;
  return options[Math.floor(roll(d.dice) * options.length)] ?? 'coin';
}

/** One of his moves has reached the player. Returns true once it has been dealt with. */
function strike(world: DuelWorld, by: Move, damage: number): boolean {
  const { duel: d, player: p } = world;
  if (p.safeTicks > 0) return false;
  const back = -sideOf(world);
  if (by === 'punch' && d.guarding) {
    d.blocks++;
    d.blockedAt = world.tick;
    d.shove = back * 9;
    world.events.push({ type: 'guarded', x: p.x - back * 0.8, z: 0 });
    charge(world, DUEL.spirit.block);
    return true;
  }
  d.hp = Math.max(0, d.hp - damage);
  d.lastHurtBy = by;
  d.shove = back * 13;
  d.guarding = false;
  p.safeTicks = DUEL.safe;
  world.events.push({ type: 'ouch', x: p.x, z: 0, by });
  if (d.hp === 0) world.status = 'dead';
  else charge(world, DUEL.spirit.hurt);
  return true;
}

function rollCoins(world: DuelWorld): void {
  const { duel: d, player: p } = world;
  const { speed, radius, high, damage } = DUEL.boss.coin;
  d.coins = d.coins.filter((c) => {
    c.prevX = c.x;
    c.x += (c.way * speed) / TICKS_PER_SECOND;
    if (Math.abs(c.x - p.x) < radius && d.y < high && strike(world, 'coin', damage)) { world.events.push({ type: 'burst', x: c.x, z: 0 }); return false; }
    if (!c.cleared && (c.x - p.x) * c.way > radius) { c.cleared = true; if (p.safeTicks === 0) { d.dodges++; charge(world, DUEL.spirit.dodge); world.events.push({ type: 'cleared', x: p.x, z: 0 }); } }
    return Math.abs(c.x) < DUEL.edge + 5;
  });
}

/** Keeps both on the stage and out of each other, except while he flies overhead. */
function keepApart(world: DuelWorld): void {
  const { duel: d, player: p } = world;
  const { boss } = d;
  p.x = clamp(p.x, -DUEL.edge, DUEL.edge);
  boss.x = clamp(boss.x, -DUEL.edge + 0.6, DUEL.edge - 0.6);
  const overlap = DUEL.apart - Math.abs(boss.x - p.x);
  if (overlap <= 0 || boss.y > 1.6) return;
  const side = sideOf(world);
  // The player gives way first. Against the wall, he has to.
  const to = clamp(p.x - side * overlap, -DUEL.edge, DUEL.edge);
  const moved = Math.abs(to - p.x);
  p.x = to;
  boss.x = clamp(boss.x + side * (overlap - moved), -DUEL.edge + 0.6, DUEL.edge - 0.6);
}
