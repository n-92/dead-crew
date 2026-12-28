import { COLUMNS, middleOf, ROWS } from '../office/room';
import { blocks, isBlocked, type Floor, type Point } from './floor';

/** A guard's torch: how far it reaches, and half its angle. */
export const TORCH = { reach: 6.5, half: 0.42 } as const;

/** How far a straight ray gets before something stops it. It walks the grid square by square, so it is exact. */
export function rayLength(floor: Floor, from: Point, angle: number, reach: number): number {
  const dx = Math.sin(angle);
  const dz = Math.cos(angle);
  let column = Math.floor(from.x + COLUMNS / 2);
  let row = Math.floor(from.z + ROWS / 2);
  const stepX = dx > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;
  const edge = (at: number, half: number, cell: number, step: number, d: number) =>
    (Math.abs(d) < 1e-9 ? Infinity : ((cell + (step > 0 ? 1 : 0)) - (at + half)) / d);
  let nextX = edge(from.x, COLUMNS / 2, column, stepX, dx);
  let nextZ = edge(from.z, ROWS / 2, row, stepZ, dz);
  for (;;) {
    const at = Math.min(nextX, nextZ);
    if (at >= reach) return reach;
    if (nextX < nextZ) { column += stepX; nextX += Math.abs(1 / dx); } else { row += stepZ; nextZ += Math.abs(1 / dz); }
    if (blocks(floor.rows[row]?.[column] ?? '#')) return Math.max(0, at);
  }
}

export const turnBetween = (from: number, to: number): number => {
  const d = (to - from) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};

/** True when the point stands in the light. The view draws exactly the same shape. */
export function isLit(floor: Floor, guard: Point & { facing: number }, p: Point): boolean {
  const away = Math.hypot(p.x - guard.x, p.z - guard.z);
  if (away > TORCH.reach) return false;
  const angle = Math.atan2(p.x - guard.x, p.z - guard.z);
  return Math.abs(turnBetween(guard.facing, angle)) <= TORCH.half && rayLength(floor, guard, angle, away) >= away;
}

/** True when some guard's round will light this point sooner or later. */
export function willBeSeen(floor: Floor, p: Point): boolean {
  return floor.guards.some((steps) => steps.some((step, i) => {
    if (step.look !== null && isLit(floor, { ...step, facing: step.look }, p)) return true;
    const next = steps[(i + 1) % steps.length]!;
    const facing = Math.atan2(next.x - step.x, next.z - step.z);
    const far = Math.hypot(next.x - step.x, next.z - step.z);
    for (let at = 0; at < far; at += 0.25) {
      if (isLit(floor, { x: step.x + Math.sin(facing) * at, z: step.z + Math.cos(facing) * at, facing }, p)) return true;
    }
    return false;
  }));
}

/** The shortest way around the walls, as a list of points with the needless ones left out. */
export function route(floor: Floor, from: Point, to: Point): Point[] {
  const cell = (p: Point) => Math.floor(p.z + ROWS / 2) * COLUMNS + Math.floor(p.x + COLUMNS / 2);
  const at = (c: number) => middleOf(c % COLUMNS, Math.floor(c / COLUMNS));
  const [start, goal] = [cell(from), cell(to)];
  const back = new Map<number, number>([[start, start]]);
  const queue = [start];
  for (const c of queue) {
    if (c === goal) break;
    for (const next of [c + 1, c - 1, c + COLUMNS, c - COLUMNS]) {
      const p = at(next);
      if (back.has(next) || isBlocked(floor, p.x, p.z)) continue;
      back.set(next, c);
      queue.push(next);
    }
  }
  if (!back.has(goal)) return [];
  const path: Point[] = [{ x: to.x, z: to.z }];
  for (let c = back.get(goal)!; c !== start; c = back.get(c)!) path.unshift(at(c));
  // Cut corners wherever a body fits through in a straight line.
  const short: Point[] = [];
  let here = from;
  for (let i = 0; i < path.length;) {
    let far = i;
    for (let j = path.length - 1; j > i; j--) if (canWalk(floor, here, path[j]!)) { far = j; break; }
    here = path[far]!;
    short.push(here);
    i = far + 1;
  }
  return short;
}

const BODY = 0.42;
function canWalk(floor: Floor, a: Point, b: Point): boolean {
  const away = Math.hypot(b.x - a.x, b.z - a.z);
  if (away < 1e-6) return true;
  const angle = Math.atan2(b.x - a.x, b.z - a.z);
  return [-BODY, 0, BODY].every((side) => {
    const from = { x: a.x + Math.cos(angle) * side, z: a.z - Math.sin(angle) * side };
    return !isBlocked(floor, from.x, from.z) && rayLength(floor, from, angle, away) >= away;
  });
}
