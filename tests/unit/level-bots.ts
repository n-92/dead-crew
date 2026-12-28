import { CHARACTERS, TICKS_PER_SECOND } from '../../src/sim/config';
import { roll, type Dice } from '../../src/sim/dice';
import { DUEL, isOpen, isWarning, type DuelWorld } from '../../src/sim/duel/duel';
import { distance } from '../../src/sim/geometry';
import { beltAt, groups, LAUNDRY, placeOf, sheetsReady, type LaundryWorld } from '../../src/sim/laundry/laundry';
import type { Colour } from '../../src/sim/laundry/loads';
import { middleOfTile, onTile, PARTY, type PartyWorld } from '../../src/sim/party/party';
import { gapAt, ROOFS, type RoofsWorld } from '../../src/sim/roofs/roofs';
import { ghostTime, isClear, isConvoy, stops, STREET, type StreetWorld } from '../../src/sim/street/street';
import { boardAt, isHeld, middleOfBoard, TIDE, type TideWorld } from '../../src/sim/tide/tide';
import type { Input, World } from '../../src/sim/types';

export const STILL: Input = { moveX: 0, moveZ: 0, dash: false, aim: null };
type Bot<W extends World> = (world: W) => Input;
const go = (moveX: number, moveZ: number, dash = false): Input => ({ moveX, moveZ, dash, aim: null });
const towards = (from: { x: number; z: number }, to: { x: number; z: number }, dash = false): Input => {
  const d = distance(from, to);
  return d < 0.12 ? go(0, 0, dash) : go((to.x - from.x) / Math.max(d, 0.5), (to.z - from.z) / Math.max(d, 0.5), dash);
};

/** Bots of any skill from 0 to 1. Less skill means reacting late, misjudging gaps and picking worse moves. `ghosts: false` never leaves one on purpose. */
export interface Habits { skill: number; seed?: number; ghosts?: boolean }

/** Crosses lane by lane, waiting on the white lines, and leaves a ghost beside a line of carts. */
export function streetBot({ skill, seed = 1, ghosts = true }: Habits): Bot<StreetWorld> {
  const dice: Dice = { seed: seed * 7919 };
  let hold = 0;
  let nerve = 0;
  return (world) => {
    const { street: s, player: p } = world;
    if (hold > 0) { hold--; return go(0, 0, hold > 1); }
    const to = s.carrying ? s.street.van : s.street.pile;
    const way = Math.sign(to.z - p.z);
    const lines = s.lanes.map((l) => l.z).sort((a, b) => (a - b) * way);
    const next = lines.find((z) => (z - p.z) * way > 0.2);
    if (next === undefined) return way && (p.z - (lines[lines.length - 1] ?? 0)) * way < 0.95 ? go(0, way) : towards(p, to);
    const lane = s.lanes.find((l) => l.z === next)!;
    const line = next - way * (STREET.lane / 2);
    // Still inside the last lane: keep going.
    if ((line - p.z) * way > 0.12) return towards(p, { x: p.x + Math.sign(to.x - p.x) * ((line - p.z) * way > 1.2 && Math.abs(to.x - p.x) > 1 ? 0.8 : 0), z: line });
    // Once off the line there is no going back.
    if ((p.z - line) * way > 0.15) return go(0, way);
    const ghost = world.ghosts.find((g) => stops(lane, g) && ghostTime(world, g.id) > 45);
    if (isConvoy(lane) && !ghost && ghosts) return hold = STREET.hold + 1, go(0, 0, true);
    // Walk back beside the ghost, where nothing drives.
    if (ghost && isConvoy(lane) && Math.abs(ghost.x - p.x) > 0.5) return towards(p, { x: ghost.x, z: p.z });
    const pace = CHARACTERS[p.character].speed * (s.carrying ? STREET.carrying : 1);
    const ticks = (STREET.lane / pace) * TICKS_PER_SECOND;
    if (world.tick % 20 === 0) nerve = roll(dice);
    // A clumsy player sometimes steps out without looking far enough.
    const care = nerve > skill ? 0.35 : 1.05;
    return isClear(lane, p.x, ticks * care) ? go(0, way) : go(0, 0);
  };
}

export function tideBot({ skill, seed = 1, ghosts = true }: Habits): Bot<TideWorld> {
  const dice: Dice = { seed: seed * 104729 };
  let hold = 0;
  let distracted = 0;
  return (world) => {
    const { tide: t, player: p } = world;
    if (hold > 0) { hold--; return go(0, 0, hold > 1); }
    const here = boardAt(p);
    const soon = t.wave < 85;
    if (soon) {
      if (isHeld(world, here)) return towards(p, middleOfBoard(here));
      if (ghosts && t.wave > 0 && roll(dice) < 0.03 + skill * 0.4) { hold = TIDE.hold + 1; return go(0, 0, true); }
      const near = world.ghosts[0];
      if (near) return towards(p, near);
    }
    if (distracted > 0) { distracted--; return go(0, 0); }
    if (roll(dice) < (1 - skill) * 0.006) distracted = 40;
    const step = route(t.boards.map((b, i) => b.state === 'under' && !isHeld(world, i)), here, new Set(t.things.map(boardAt)));
    return step === null ? towards(p, middleOfBoard(here)) : step === here ? towards(p, t.things.find((o) => boardAt(o) === here) ?? middleOfBoard(here)) : towards(p, middleOfBoard(step));
  };
}
function route(blocked: boolean[], from: number, to: Set<number>): number | null {
  if (to.has(from)) return from;
  const came = new Map<number, number>([[from, from]]);
  const todo = [from];
  for (const at of todo) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const x = (at % TIDE.across) + dx;
    const z = Math.floor(at / TIDE.across) + dz;
    const next = z * TIDE.across + x;
    if (x < 0 || z < 0 || x >= TIDE.across || z >= TIDE.deep || blocked[next] || came.has(next)) continue;
    came.set(next, at);
    if (!to.has(next)) { todo.push(next); continue; }
    let step = next;
    while (came.get(step) !== from) step = came.get(step)!;
    return step;
  }
  return null;
}

/** Throws where it washes the most, or beside the same colour. */
export function laundryBot({ skill, seed = 1, ghosts = true }: Habits): Bot<LaundryWorld> {
  const dice: Dice = { seed: seed * 15485863 % 2147483647 };
  let target: { belt: number; hold: number } | null = null;
  let hold = 0;
  let wait = 0;
  return (world) => {
    const { laundry: s, player: p } = world;
    if (hold > 0) { hold--; return go(0, 0, hold > 0); }
    if (s.busy > 0) { target = null; return go(0, 0); }
    if (wait > 0) { wait--; return go(0, 0); }
    if (!target) {
      const worth = (kind: Colour | 'sheet') => s.belts.map((belt, b) => {
        if (belt.length >= LAUNDRY.full) return -99;
        const tried = s.belts.map((o, i) => (i === b ? [...o, { id: -1, kind }] : o));
        const gone = groups(tried);
        const washed = gone.size + (kind === 'sheet' && gone.size > 0 ? 6 : 0);
        const beside = [s.belts[b - 1]?.[belt.length], s.belts[b + 1]?.[belt.length], belt[belt.length - 1]].filter((o) => o?.kind === kind).length;
        return washed * 10 + beside * 3 - belt.length;
      });
      const best = (list: number[]) => list.indexOf(Math.max(...list));
      const plain = worth(s.hand);
      const sheet = worth('sheet');
      const full = Math.max(...s.belts.map((b) => b.length)) >= LAUNDRY.full - 1;
      if (ghosts && sheetsReady(world) > 0 && Math.max(...sheet) > Math.max(...plain) + 5 && (full || roll(dice) < 0.3)) target = { belt: best(sheet), hold: LAUNDRY.hold + 1 };
      else target = { belt: roll(dice) > 0.35 + skill * 0.65 ? Math.floor(roll(dice) * LAUNDRY.belts) : best(plain), hold: 1 };
      wait = Math.round((1 - skill) * 70 + 22);
    }
    const x = placeOf(target.belt, 0).x;
    if (beltAt(p.x) !== target.belt || Math.abs(p.x - x) > 0.6) return go(Math.sign(Math.min(LAUNDRY.walk.x, Math.max(-LAUNDRY.walk.x, x)) - p.x), 0);
    hold = target.hold;
    target = null;
    return go(0, 0, true);
  };
}

/** Runs right, jumps at edges and in front of walls, and boosts whenever a jump falls short. */
export function roofsBot({ skill, seed = 1, ghosts = true }: Habits): Bot<RoofsWorld> {
  const dice: Dice = { seed: seed * 32452843 % 2147483647 };
  let slip = 0;
  let was = false;
  const press = (x: number) => { was = !was; return go(x, 0, was); };
  return ({ roofs: r, player: p }) => {
    if (r.onGround) {
      const on = r.block.roofs.find((o) => p.x >= o.from - 0.5 && p.x <= o.to + 0.5 && Math.abs(o.y - r.y) < 0.1);
      const robot = r.rollers.find((o) => !o.flat && Math.abs(o.y - r.y) < 1 && o.x > p.x && o.x - p.x < 2.1 - slip);
      if (!on) return press(1);
      const wall = r.block.roofs.find((o) => o.from === on.to && o.y > r.y);
      const edge = on.to - p.x < (wall ? 1.1 : 0.25 + slip);
      if (edge || robot) { slip = roll(dice) > skill ? roll(dice) * 1.1 : 0; return press(1); }
      was = false;
      return go(1, 0);
    }
    if (r.lift) { was = false; return go(0, 0); }
    const next = r.block.roofs.find((o) => o.from > p.x - 0.4);
    const above = r.block.roofs.some((o) => p.x > o.from - 0.3 && p.x < o.to + 0.3 && o.y <= r.y + 0.1);
    const cloth = r.block.awnings.some((a) => p.x > a.from - 3 && p.x < a.to && a.y < r.y);
    const wall = next && next.from - p.x < 1.2 && next.y > r.y;
    if ((!above || wall) && next && !cloth && ghosts && r.vy < 0.5 + (1 - skill) * -6) {
      // Time left before this fall passes the next roof, against the time to reach it.
      const drop = r.y - next.y;
      const falls = drop < 0 ? 0 : (r.vy + Math.sqrt(r.vy * r.vy + 2 * ROOFS.gravity * drop)) / ROOFS.gravity;
      if (falls < (next.from - p.x) / CHARACTERS[p.character].speed || drop < 0) return press(1);
    }
    was = false;
    // Hold still over an awning rather than fly past it.
    const under = r.block.awnings.find((a) => p.x > a.from + 0.3 && p.x < a.to && r.y > a.y && r.vy < 0);
    return go(under && gapAt(r.block, p.x) && next && next.y > r.y ? 0.3 : 1, 0);
  };
}

/** Walks to the next tile and waits there. */
export function partyBot({ skill, seed = 1 }: Habits): Bot<PartyWorld> {
  const dice: Dice = { seed: seed * 49979687 % 2147483647 };
  let seen = -1;
  let lag = 0;
  return ({ party: p, player }) => {
    const next = p.dances[p.dances.length - 1]!.find((t) => t.done === null);
    if (!next) return STILL;
    if (next.at !== seen) { seen = next.at; lag = Math.round(roll(dice) * (1 - skill) * 45 + 6); }
    if (lag > 0) { lag--; return STILL; }
    return onTile(player, next.tile) && distance(player, middleOfTile(next.tile)) < PARTY.tile * 0.3 ? STILL : towards(player, middleOfTile(next.tile));
  };
}

/** Reads the sign over his hat and answers it, or misses it. In between it walks up and hits. */
export function duelBot({ skill, seed = 1, ghosts = true }: Habits): Bot<DuelWorld> {
  const dice: Dice = { seed: seed * 15485863 };
  let seen = 0;
  let awake = true;
  let tap = 0;
  let hold = 0;
  return (world) => {
    const { duel: d, player: p } = world;
    const { boss } = d;
    const side = boss.x >= p.x ? 1 : -1;
    const near = Math.abs(boss.x - p.x) < DUEL.hits[0].reach - 0.1;
    if (hold > 0) { hold--; return go(0, 0, hold > 0); }
    if (isWarning(d)) { if (seen++ === 0) awake = roll(dice) < 0.35 + skill * 0.62; } else if (!['punch', 'coin', 'leap'].includes(boss.doing)) seen = 0;
    const late = Math.round(24 - skill * 16);
    if (awake && seen > late) {
      const coin = d.coins.find((c) => (p.x - c.x) * c.way > 0 && Math.abs(c.x - p.x) < 2.6);
      if (coin) return go(0, d.onGround && !d.wasUp ? -1 : 0);
      if (boss.doing === 'punch') return go(-side, 0);
      if (boss.doing === 'leap') return Math.abs(p.x) > 5 ? go(-Math.sign(p.x), 0) : go(boss.y > 0.5 ? side : -side, 0);
      if (boss.doing === 'coin') return go(0, 0);
    }
    if (ghosts && world.ghosts.length > d.sent.length && !isOpen(boss) && boss.y < 1 && roll(dice) < 0.004 + skill * 0.012) { hold = DUEL.hold + 1; return go(0, 0, false); }
    // Somebody new taps in bursts, and forgets to walk up again.
    if (near) { tap++; return go(0, 0, tap % Math.round(16 - skill * 6) === 0 && roll(dice) < 0.55 + skill * 0.4); }
    return roll(dice) < 0.45 + skill * 0.5 ? go(side, 0) : go(0, 0);
  };
}

/** Walks at him and taps, whatever he does. It must not win. */
export const masher: Bot<DuelWorld> = ({ duel, player, tick }) => go(Math.sign(duel.boss.x - player.x), 0, tick % 6 === 0);
