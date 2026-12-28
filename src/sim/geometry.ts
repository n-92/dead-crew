import { ARENA } from './config';

interface Point { x: number; z: number }

export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Angle 0 points towards +z; it matches a three.js rotation around y. */
export const angleTo = (from: Point, to: Point): number => Math.atan2(to.x - from.x, to.z - from.z);

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function keepInArena(p: Point, radius: number): void {
  p.x = clamp(p.x, -ARENA.halfWidth + radius, ARENA.halfWidth - radius);
  p.z = clamp(p.z, -ARENA.halfDepth + radius, ARENA.halfDepth - radius);
}

export function nearest<T extends Point>(from: Point, options: readonly T[]): T | null {
  let best: T | null = null;
  let bestDistance = Infinity;
  for (const option of options) {
    const d = distance(from, option);
    if (d < bestDistance) { best = option; bestDistance = d; }
  }
  return best;
}
