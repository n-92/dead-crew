import { OFFICE } from './office';
import { COLUMNS, doorAt, ROWS, zonesOf, type Colour, type Room } from './room';

/** Where the player is, and which button each ghost stands on, oldest first. -1 is a ghost on no button. */
export interface Position { zone: number; ghosts: readonly number[] }

/** `plate` is null when the ghost can stand anywhere, only to call the oldest one back. */
export type NextStep = { do: 'grabKey' } | { do: 'leaveGhost'; plate: number | null };

/**
 * The room boiled down to its choices: which area you are in, and where your ghosts stand.
 * That is small enough to try every possibility.
 */
export class Solver {
  private readonly zones: number[][];
  /** The areas on the two sides of each door. */
  private readonly sides = new Map<Colour, Set<number>>();
  private readonly plateZones: number[];
  private readonly goal: number;
  readonly start: Position;

  constructor(private readonly room: Room) {
    this.zones = zonesOf(room);
    room.rows.forEach((line, row) => [...line].forEach((square, column) => {
      const colour = doorAt(square);
      if (!colour) return;
      const sides = this.sides.get(colour) ?? new Set();
      for (const [y, x] of [[row + 1, column], [row - 1, column], [row, column + 1], [row, column - 1]] as const) {
        const zone = this.zones[y]?.[x] ?? -1;
        if (zone >= 0) sides.add(zone);
      }
      this.sides.set(colour, sides);
    }));
    this.plateZones = room.plates.map((plate) => this.zoneAt(plate));
    this.goal = this.zoneAt(room.key);
    this.start = { zone: this.zoneAt(room.start), ghosts: [] };
  }

  /** The area around a point, or -1 in a doorway. */
  zoneAt(p: { x: number; z: number }): number {
    return this.zones[Math.floor(p.z + ROWS / 2)]?.[Math.floor(p.x + COLUMNS / 2)] ?? -1;
  }

  /** The fewest more ghosts needed to reach the key, or null if it can't be done from here. */
  ghostsNeeded(from: Position): number | null {
    const name = (p: Position) => `${p.zone}:${p.ghosts.join()}`;
    const seen = new Set<string>();
    let layer = [from];
    for (let used = 0; layer.length > 0; used++) {
      // First everywhere you can walk without leaving another ghost, then every way to leave one.
      const reached: Position[] = [];
      for (const at of layer) {
        if (seen.has(name(at))) continue;
        seen.add(name(at));
        if (at.zone === this.goal) return used;
        reached.push(at);
        layer.push(...this.walks(at));
      }
      layer = reached.flatMap((at) => this.drops(at));
    }
    return null;
  }

  /** The first thing to do on the shortest way to the key: walk to it, or leave a ghost somewhere. Null if it can't be done from here. */
  nextStep(from: Position): NextStep | null {
    const all = [...this.drops(from), ...this.reach(from).flatMap((at) => this.drops(at))];
    if (this.ghostsNeeded(from) === 0) return { do: 'grabKey' };
    const best = all.map((to) => ({ to, needed: this.ghostsNeeded(to) })).filter((o) => o.needed !== null).sort((a, b) => a.needed! - b.needed!)[0];
    if (!best) return null;
    const plate = best.to.ghosts[best.to.ghosts.length - 1]!;
    return { do: 'leaveGhost', plate: plate < 0 ? null : plate };
  }

  /** Everywhere you can walk without leaving another ghost. */
  private reach(from: Position): Position[] {
    const found = [from];
    for (const at of found) for (const to of this.walks(at)) if (!found.some((f) => f.zone === to.zone)) found.push(to);
    return found;
  }

  private walks({ zone, ghosts }: Position): Position[] {
    return [...this.sides].flatMap(([colour, sides]) => {
      const open = this.room.plates.every((plate, i) => plate.colour !== colour || ghosts.includes(i));
      return open && sides.has(zone) ? [...sides].map((to) => ({ zone: to, ghosts })) : [];
    });
  }

  private drops({ zone, ghosts }: Position): Position[] {
    const spots = [-1, ...this.plateZones.flatMap((z, i) => (z === zone ? [i] : []))];
    return spots.map((spot) => ({ zone, ghosts: [...ghosts, spot].slice(-OFFICE.ghosts) }));
  }
}
