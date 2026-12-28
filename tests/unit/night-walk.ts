import { TICKS_PER_SECOND, type CharacterId } from '../../src/sim/config';
import { COLUMNS, middleOf, ROWS } from '../../src/sim/office/room';
import { blocks, type Floor } from '../../src/sim/night/floor';
import { createNight, NIGHT, stepNight, type NightPlan, type NightWorld } from '../../src/sim/night/night';
import { isLit } from '../../src/sim/night/sight';
import type { Input } from '../../src/sim/types';

const STILL: Input = { moveX: 0, moveZ: 0, dash: false, aim: null };

/**
 * Tries every possible walk through a floor without leaving a ghost, for up to `limit` seconds.
 * It errs on the generous side: diagonal steps cost no extra time, a guard never stops to stare back,
 * and a moment in the light is forgiven. So when this says no, it really can't be done.
 */
export function canSneakAlone(floor: Floor, limit = 90, orders: NightPlan = 'standard'): boolean {
  const pace = Math.floor(TICKS_PER_SECOND / Math.max(...Object.values(NIGHT.speed)));
  const forgiven = Math.floor(NIGHT.spotted / pace);
  const near = (cell: number, to: { x: number; z: number }, reach: number) => { const p = spot(cell); return Math.hypot(p.x - to.x, p.z - to.z) < reach + 0.5; };
  const spot = (cell: number) => middleOf(cell % COLUMNS, Math.floor(cell / COLUMNS));
  const open = Array.from({ length: COLUMNS * ROWS }, (_, c) => !blocks(floor.rows[Math.floor(c / COLUMNS)]![c % COLUMNS]!));
  const start = open.findIndex((_, c) => near(c, floor.start, 0));
  // The guards alone, with the player tucked away where nobody looks.
  const world = createNight('mika', floor, orders);
  world.player.x = world.player.z = 999;
  // Each state is a square, whether we hold the deed, and how long we have been in the light.
  let states = new Set<string>([`${start},0,0`]);
  for (let tick = 0; tick < limit * TICKS_PER_SECOND; tick += pace) {
    // Where each guard is at quarter points of the step, so nobody slips through one between two looks.
    const seenAt: { x: number; z: number }[][] = [world.night.guards.map(({ x, z }) => ({ x, z }))];
    for (let i = 1; i <= pace; i++) {
      world.player.x = world.player.z = 999;
      stepNight(world, STILL);
      if (i % (pace / 4) < 1) seenAt.push(world.night.guards.map(({ x, z }) => ({ x, z })));
    }
    const lit = open.map((ok, c) => ok && world.night.guards.some((g) => isLit(floor, g, spot(c))));
    const bumps = (from: number, to: number) => {
      const [a, b] = [spot(from), spot(to)];
      return seenAt.some((guards, i) => { const t = i / (seenAt.length - 1); return guards.some((g) => Math.hypot(g.x - a.x - (b.x - a.x) * t, g.z - a.z - (b.z - a.z) * t) < NIGHT.touch - 0.05); });
    };
    const next = new Set<string>();
    for (const state of states) {
      const [cell, deed, seen] = state.split(',').map(Number) as [number, number, number];
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const to = cell + dx + dz * COLUMNS;
        if (!open[to] || !open[cell + dx] || !open[cell + dz * COLUMNS] || bumps(cell, to)) continue;
        const now = lit[to] && to !== start ? seen + 1 : 0;
        if (now > forgiven) continue;
        const has = deed || near(to, floor.deed, NIGHT.deedReach) ? 1 : 0;
        if (has && near(to, floor.exit, NIGHT.exitReach)) return true;
        next.add(`${to},${has},${now}`);
      }
    }
    states = next;
  }
  return false;
}

/** What to hold down, and for how many ticks. */
export type Plan = readonly { input: Input; ticks: number }[];

const STRIDE = 12;
const D = Math.SQRT1_2;
const CHOICES: Plan = [
  ...([[1, 0], [-1, 0], [0, 1], [0, -1], [D, D], [D, -D], [-D, D], [-D, -D], [0, 0]] as const).map(([moveX, moveZ]) => ({ input: { ...STILL, moveX, moveZ }, ticks: STRIDE })),
  { input: { ...STILL, dash: true }, ticks: NIGHT.hold + 1 },
];

const copy = (w: NightWorld): NightWorld => ({
  ...w, player: { ...w.player }, ghosts: w.ghosts.map((g) => ({ ...g })), events: [],
  night: { ...w.night, deed: { ...w.night.deed }, guards: w.night.guards.map((g) => ({ ...g, path: [...g.path] })) },
});

/** How many squares each spot is from `to`, walking. */
function distances(floor: Floor, to: { x: number; z: number }): number[] {
  const far = Array<number>(COLUMNS * ROWS).fill(Infinity);
  const from = Math.min(ROWS - 1, Math.max(1, Math.floor(to.z + ROWS / 2))) * COLUMNS + Math.floor(to.x + COLUMNS / 2);
  const queue = [from];
  far[from] = 0;
  for (const c of queue) for (const n of [c + 1, c - 1, c + COLUMNS, c - COLUMNS]) {
    if (far[n] !== Infinity || blocks(floor.rows[Math.floor(n / COLUMNS)]?.[n % COLUMNS] ?? '#')) continue;
    far[n] = far[c]! + 1;
    queue.push(n);
  }
  return far;
}

/**
 * Finds a way through by playing the real rules over and over, always trying the most promising moment next.
 * It never gets caught. `wait` lets it stand still first, so a floor can be tried from many different moments.
 */
export function findPlan(character: CharacterId, floor: Floor, wait = 0, most = 400_000, orders: NightPlan = 'standard'): Plan | null {
  const [toDeed, toExit] = [distances(floor, floor.deed), distances(floor, floor.exit)];
  const cell = (p: { x: number; z: number }) => Math.floor(p.z + ROWS / 2) * COLUMNS + Math.floor(p.x + COLUMNS / 2);
  const left = (w: NightWorld) => (w.night.hasDeed ? toExit[cell(w.player)]! : toDeed[cell(w.player)]! + toExit[cell(floor.deed)]!) * 13;
  const name = ({ player, ghosts, night }: NightWorld) => [cell(player), Number(night.hasDeed), ...ghosts.map(cell),
    ...night.guards.flatMap((g) => [g.mood, g.step, Math.round(g.x), Math.round(g.z), Math.round(g.facing * 1.5), Number(g.alert > 0), Number(g.dazed > 0)])].join();
  interface Node { world: NightWorld; from: Node | null; by: Plan[number]; used: number }
  const start: Node = { world: createNight(character, floor, orders), from: null, by: { input: STILL, ticks: wait }, used: wait };
  for (let i = 0; i < wait; i++) stepNight(start.world, STILL);
  // Buckets by estimated total time make a simple, fast queue.
  const buckets: Node[][] = [];
  const push = (n: Node) => { const b = Math.floor((n.used + left(n.world) * 1.6) / 6); (buckets[b] ??= []).push(n); };
  const seen = new Set<string>();
  push(start);
  for (let b = 0, tried = 0; b < buckets.length && tried < most; b++) {
    for (let node = buckets[b]?.pop(); node; node = buckets[b]?.pop()) {
      const key = name(node.world);
      if (seen.has(key)) continue;
      seen.add(key);
      for (const by of CHOICES) {
        tried++;
        const world = copy(node.world);
        for (let i = 0; i < by.ticks && world.status === 'running'; i++) stepNight(world, { ...by.input, dash: by.input.dash && i < NIGHT.hold });
        if (world.night.chances < NIGHT.chances) continue;
        const next: Node = { world, from: node, by, used: node.used + by.ticks };
        if (world.status === 'won') {
          const plan: Plan[number][] = [];
          for (let n: Node | null = next; n; n = n.from) plan.unshift(n.by);
          return plan;
        }
        push(next);
      }
      // A better guess can land in an earlier bucket.
      b = Math.max(0, Math.min(b, buckets.findIndex((x) => x && x.length > 0)));
    }
  }
  return null;
}

/** Turns a plan back into one input for each tick. */
export function followPlan(plan: Plan): () => Input {
  let at = 0;
  let tick = 0;
  return () => {
    while (plan[at] && tick >= plan[at]!.ticks) { at++; tick = 0; }
    const now = plan[at];
    if (!now) return STILL;
    if (!now.input.dash) { tick++; return now.input; }
    return { ...now.input, dash: now.input.dash && tick++ < NIGHT.hold };
  };
}
