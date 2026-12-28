import { CHARACTERS, seconds, type CharacterId } from '../config';
import { pick, roll, type Dice } from '../dice';
import { clamp } from '../geometry';
import { callBack, GHOSTS_OUT, leaveGhost, stroll, type Leaving } from '../indoors';
import type { Input, World } from '../types';
import { createWorld } from '../world';
import { COLOURS, type Colour, type Load } from './loads';

export const LAUNDRY = {
  belts: 9, beltWidth: 2.3,
  /** Bundles that fit on a belt. One more and the machine overflows. */
  full: 7, step: 1.45, back: -6.2,
  /** You walk along the front, in this much space. */
  walk: { x: 10.4, from: 4.9, to: 6.9 },
  /** Hold the button this long and your ghost goes in as a sheet. Let go sooner and you throw the bundle. */
  hold: seconds(0.4),
  fly: seconds(0.2),
  pop: seconds(0.26),
  chances: 3,
  /** How long a ghost takes to dry before you can use it again. */
  dry: seconds(14),
  /** Overflow leaves this many rows on each belt. */
  kept: 3,
} as const;

export type LaundryPlan = 'standard' | 'hurry' | 'socks' | 'gentle';
export const LAUNDRY_PLANS: Record<LaundryPlan, { notice: string; every: number; socks: number }> = {
  standard: { notice: '', every: 1, socks: 0 },
  hurry: { notice: 'New rows come sooner', every: 0.78, socks: 0 },
  socks: { notice: 'He mixes in odd socks', every: 1, socks: 0.16 },
  gentle: { notice: 'The belts slow down', every: 1.5, socks: 0 },
};

/** A sheet is one of your ghosts. It matches everything, and washes every bundle of the colours it touches. An odd sock matches nothing, but goes when something beside it does. */
export interface Bundle { id: number; kind: Colour | 'sheet' | 'sock' }
export interface LaundryState extends Leaving {
  load: Load;
  /** Bundles on each belt, from the back to the front. */
  belts: Bundle[][];
  hand: Colour;
  next: Colour;
  washed: number;
  chances: number;
  /** Ticks to the next row, and between rows. */
  row: number;
  every: number;
  socks: number;
  /** Ticks until what just landed is looked at. While it runs, nothing can be thrown. */
  busy: number;
  /** Pops in a row from one throw. */
  chain: number;
  bestChain: number;
  /** Ticks until each used ghost is dry. */
  drying: number[];
  /** The belt the last bundle was thrown on. */
  thrown: { belt: number; id: number } | null;
  dice: Dice;
}
export type LaundryWorld = World & { laundry: LaundryState };

/** Ghosts ready to go in as a sheet. */
export const sheetsReady = (world: LaundryWorld): number => GHOSTS_OUT - world.ghosts.length - world.laundry.drying.length;
export const beltAt = (x: number): number => clamp(Math.round(x / LAUNDRY.beltWidth) + (LAUNDRY.belts - 1) / 2, 0, LAUNDRY.belts - 1);
export const placeOf = (belt: number, row: number): { x: number; z: number } => ({ x: (belt - (LAUNDRY.belts - 1) / 2) * LAUNDRY.beltWidth, z: LAUNDRY.back + row * LAUNDRY.step });

export function createLaundry(character: CharacterId, load: Load, plan: LaundryPlan = 'standard'): LaundryWorld {
  const { every, socks } = LAUNDRY_PLANS[plan];
  const base = createWorld(character, []);
  const { player } = base;
  player.x = player.prevX = 0;
  player.z = player.prevZ = 6;
  player.safeTicks = 0;
  const state: LaundryState = {
    load, belts: Array.from({ length: LAUNDRY.belts }, () => []), hand: 'red', next: 'red', washed: 0, chances: LAUNDRY.chances,
    every: seconds(load.every * every), row: seconds(load.every * every), socks: 0, busy: 0, chain: 0, bestChain: 0, thrown: null, drying: [], dice: { seed: load.seed }, leaving: 0, placed: 0,
  };
  const world: LaundryWorld = { ...base, laundry: state };
  for (let i = 0; i < load.rows; i++) addRow(world);
  state.socks = socks;
  state.hand = draw(state);
  state.next = draw(state);
  world.events = [];
  return world;
}

/** Advances the laundromat by one tick. The same inputs always give the same result. */
export function stepLaundry(world: LaundryWorld, input: Input): void {
  world.events = [];
  if (world.status !== 'running') return;
  world.tick++;
  const { laundry: s, player } = world;
  stroll(world, input, CHARACTERS[player.character].speed * 1.15);
  player.x = clamp(player.x, -LAUNDRY.walk.x, LAUNDRY.walk.x);
  player.z = clamp(player.z, LAUNDRY.walk.from, LAUNDRY.walk.to);
  s.drying = s.drying.map((t) => t - 1).filter((t) => t > 0);
  const pressed = s.leaving;
  s.leaving = input.dash ? s.leaving + 1 : 0;
  if (s.busy > 0) {
    if (--s.busy === 0) settle(world);
    // A press that began while something was in the air still counts.
  } else if (s.leaving === LAUNDRY.hold) toss(world, 'sheet');
  else if (!input.dash && pressed > 0 && pressed < LAUNDRY.hold) toss(world, s.hand);
  if (s.busy === 0 && world.status === 'running' && --s.row <= 0) { addRow(world); checkFull(world); s.row = s.every; }
  for (const ghost of world.ghosts) follow(s, ghost);
}

/** A ghost on a belt moves along with it. */
function follow(s: LaundryState, ghost: { id: number; x: number; z: number; prevX: number; prevZ: number; facing: number }): void {
  ghost.prevX = ghost.x;
  ghost.prevZ = ghost.z;
  ghost.facing = 0;
  s.belts.forEach((belt, b) => belt.forEach((bundle, r) => {
    if (bundle.id !== ghost.id) return;
    const to = placeOf(b, r);
    ghost.x += (to.x - ghost.x) * 0.25;
    ghost.z += (to.z - ghost.z) * 0.25;
  }));
}

function toss(world: LaundryWorld, kind: Colour | 'sheet'): void {
  const { laundry: s, player } = world;
  const b = beltAt(player.x);
  const belt = s.belts[b]!;
  if (belt.length >= LAUNDRY.full || (kind === 'sheet' && sheetsReady(world) <= 0)) { world.events.push({ type: 'refused', x: player.x, z: player.z }); return; }
  let id = world.nextId++;
  if (kind === 'sheet') {
    leaveGhost(world, s);
    id = world.ghosts[world.ghosts.length - 1]!.id;
  } else {
    s.hand = s.next;
    s.next = draw(s);
    world.events.push({ type: 'toss', x: player.x, z: player.z });
  }
  belt.push({ id, kind });
  s.thrown = { belt: b, id };
  s.busy = LAUNDRY.fly;
  s.chain = 0;
}

/** Washes every group of three, then looks again, because what slides up may match too. */
function settle(world: LaundryWorld): void {
  const { laundry: s } = world;
  const gone = groups(s.belts);
  if (gone.size === 0) {
    if (s.chain === 0) world.events.push({ type: 'land', ...spotOfThrown(s) });
    if (s.washed >= s.load.bundles) world.status = 'won';
    return;
  }
  s.chain++;
  s.bestChain = Math.max(s.bestChain, s.chain);
  spread(s, gone);
  // Odd socks beside a wash go with it.
  s.belts.forEach((belt, b) => belt.forEach((bundle, r) => {
    if (bundle.kind === 'sock' && beside(s.belts, b, r).some((o) => o.kind !== 'sock' && gone.has(o.id))) gone.add(bundle.id);
  }));
  s.belts.forEach((belt, b) => belt.forEach((bundle, r) => {
    if (!gone.has(bundle.id)) return;
    s.washed++;
    world.events.push({ type: 'washed', ...placeOf(b, r), look: bundle.kind, chain: s.chain });
    if (bundle.kind === 'sheet') dryOff(world, bundle.id);
  }));
  s.belts = s.belts.map((belt) => belt.filter((bundle) => !gone.has(bundle.id)));
  // Never leave the player with nothing to match.
  if (s.belts.every((belt) => belt.length < 2)) { addRow(world); addRow(world); s.row = s.every; }
  s.busy = LAUNDRY.pop;
}

const beside = (belts: Bundle[][], b: number, r: number) => [[b - 1, r], [b + 1, r], [b, r - 1], [b, r + 1]].flatMap(([c, q]) => belts[c!]?.[q!] ?? []);

/** A sheet in the wash takes every bundle of the colours beside it, wherever they are. */
function spread({ belts }: LaundryState, gone: Set<number>): void {
  const colours = new Set(belts.flatMap((belt, b) => belt.flatMap((o, r) => (o.kind === 'sheet' && gone.has(o.id) ? beside(belts, b, r).filter((n) => gone.has(n.id)).map((n) => n.kind) : []))));
  for (const o of belts.flat()) if (o.kind !== 'sock' && o.kind !== 'sheet' && colours.has(o.kind)) gone.add(o.id);
}

function dryOff(world: LaundryWorld, id: number): void {
  callBack(world, id);
  world.laundry.drying.push(LAUNDRY.dry);
}

function spotOfThrown({ belts, thrown }: LaundryState): { x: number; z: number } {
  return thrown ? placeOf(thrown.belt, Math.max(0, belts[thrown.belt]!.findIndex((b) => b.id === thrown.id))) : { x: 0, z: 0 };
}

/** The ids of everything in a touching group of three or more. Sheets count as every colour. */
export function groups(belts: readonly (readonly Bundle[])[]): Set<number> {
  const gone = new Set<number>();
  for (const colour of COLOURS) {
    const seen = new Set<number>();
    const fits = (b: number, r: number) => { const o = belts[b]?.[r]; return o && (o.kind === colour || o.kind === 'sheet') && !seen.has(o.id) ? o : null; };
    belts.forEach((belt, b) => belt.forEach((first, r) => {
      if (first.kind !== colour || seen.has(first.id)) return;
      const group: Bundle[] = [];
      const todo: [number, number][] = [[b, r]];
      while (todo.length > 0) {
        const [c, q] = todo.pop()!;
        const o = fits(c, q);
        if (!o) continue;
        seen.add(o.id);
        group.push(o);
        todo.push([c - 1, q], [c + 1, q], [c, q - 1], [c, q + 1]);
      }
      if (group.length >= 3) for (const o of group) gone.add(o.id);
    }));
  }
  return gone;
}

/** A new row slides in at the back. It never comes with a match already made. */
function addRow(world: LaundryWorld): void {
  const { laundry: s } = world;
  s.belts.forEach((belt, b) => {
    let kind: Bundle['kind'] = pick(s.dice, COLOURS.slice(0, s.load.colours));
    if (s.socks > 0 && roll(s.dice) < s.socks) kind = 'sock';
    const bundle: Bundle = { id: world.nextId++, kind };
    belt.unshift(bundle);
    // Only what is already on earlier belts of this row, and the row in front, can touch it.
    const sofar = s.belts.map((o, i) => (i <= b ? o : [{ id: -1 - i, kind: 'sock' as const }, ...o]));
    for (let i = 0; i < s.load.colours && groups(sofar).has(bundle.id); i++) bundle.kind = COLOURS[(COLOURS.indexOf(bundle.kind as Colour) + 1) % s.load.colours]!;
  });
  world.events.push({ type: 'newRow', x: 0, z: LAUNDRY.back });
}

/** Too much washing: a ghost sweeps the front rows away and you keep going. */
function checkFull(world: LaundryWorld): void {
  const { laundry: s, player } = world;
  if (s.belts.every((belt) => belt.length <= LAUNDRY.full)) return;
  s.chances--;
  world.events.push({ type: 'overflow', x: player.x, z: LAUNDRY.walk.from - 1 });
  if (s.chances === 0) { world.status = 'dead'; return; }
  for (const bundle of s.belts.flatMap((belt) => belt.slice(LAUNDRY.kept))) if (bundle.kind === 'sheet') dryOff(world, bundle.id);
  s.belts = s.belts.map((belt) => belt.slice(0, LAUNDRY.kept));
}

/** The next bundle is always a colour that is somewhere on the belts. */
function draw(s: LaundryState): Colour {
  const there = s.belts.flat().map((b) => b.kind).filter((k): k is Colour => k !== 'sheet' && k !== 'sock');
  return there.length > 0 ? pick(s.dice, there) : pick(s.dice, COLOURS.slice(0, s.load.colours));
}
