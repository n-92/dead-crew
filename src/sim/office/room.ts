import { ARENA, PLAYER } from '../config';
import { clamp } from '../geometry';

export const COLOURS = ['a', 'b', 'c'] as const;
export type Colour = (typeof COLOURS)[number];

/** The shape painted on each colour of button. */
export const SHAPES = { a: 'circle', b: 'triangle', c: 'square' } as const satisfies Record<Colour, string>;

interface Point { x: number; z: number }
export interface Plate extends Point { colour: Colour }
/** x and z are the middle of the door; width runs along x and depth along z. */
export interface Door extends Point { colour: Colour; width: number; depth: number }

export interface Room {
  name: string;
  /** The fewest ghosts you have to leave to finish it. */
  ghosts: number;
  /** What the crew say when you walk in. */
  tip: string;
  rows: readonly string[];
  start: Point;
  key: Point;
  plates: readonly Plate[];
  doors: readonly Door[];
}

export const COLUMNS = ARENA.halfWidth * 2;
export const ROWS = ARENA.halfDepth * 2;
/** The middle of a square, in world units. */
export const middleOf = (column: number, row: number): Point => ({ x: column + 0.5 - ARENA.halfWidth, z: row + 0.5 - ARENA.halfDepth });

const isColour = (c: string): c is Colour => (COLOURS as readonly string[]).includes(c);
/** Which door stands on a square, if any. */
export const doorAt = (square: string): Colour | null => {
  const lower = square.toLowerCase();
  return square !== lower && isColour(lower) ? lower : null;
};
/** Walls and furniture. Doors are handled separately, because they open. */
export const isSolid = (square: string): boolean => '#dfp'.includes(square);

export function roomFrom(about: Pick<Room, 'name' | 'ghosts' | 'tip'>, picture: string): Room {
  const rows = picture.trim().split('\n').map((line) => line.trim());
  if (rows.length !== ROWS || rows.some((r) => r.length !== COLUMNS)) throw new Error(`${about.name}: the picture must be ${COLUMNS} by ${ROWS}`);
  const plates: Plate[] = [];
  const squares = new Map<Colour, Point[]>();
  let start: Point | null = null;
  let key: Point | null = null;
  rows.forEach((line, row) => [...line].forEach((square, column) => {
    const at = middleOf(column, row);
    if (square === 'S') start = at;
    if (square === 'K') key = at;
    if (isColour(square)) plates.push({ colour: square, ...at });
    const door = doorAt(square);
    if (door) squares.set(door, [...(squares.get(door) ?? []), at]);
  }));
  if (!start || !key) throw new Error(`${about.name}: needs a start and a key`);
  const doors = [...squares].map(([colour, parts]) => {
    const [x0, x1] = [Math.min(...parts.map((p) => p.x)), Math.max(...parts.map((p) => p.x))];
    const [z0, z1] = [Math.min(...parts.map((p) => p.z)), Math.max(...parts.map((p) => p.z))];
    return { colour, x: (x0 + x1) / 2, z: (z0 + z1) / 2, width: x1 - x0 + 1, depth: z1 - z0 + 1 };
  });
  return { ...about, rows, start, key, plates, doors };
}

/** Pushes a round body out of every blocked square it touches, so it slides along walls. */
export function keepOutOfWalls(p: Point, rows: readonly string[], blocks: (square: string) => boolean): void {
  const r = PLAYER.radius;
  // Twice, because leaving one square can push into its neighbour in a corner.
  for (let pass = 0; pass < 2; pass++) {
    const column = Math.floor(p.x + ARENA.halfWidth);
    const row = Math.floor(p.z + ARENA.halfDepth);
    for (let j = row - 1; j <= row + 1; j++) {
      for (let i = column - 1; i <= column + 1; i++) {
        if (!blocks(rows[j]?.[i] ?? '#')) continue;
        const square = middleOf(i, j);
        const dx = p.x - clamp(p.x, square.x - 0.5, square.x + 0.5);
        const dz = p.z - clamp(p.z, square.z - 0.5, square.z + 0.5);
        const gap = Math.hypot(dx, dz);
        if (gap >= r || gap === 0) continue;
        p.x += (dx / gap) * (r - gap);
        p.z += (dz / gap) * (r - gap);
      }
    }
  }
}

/** Numbers every area that walls and shut doors cut off from the rest. Squares nobody can stand on are -1. */
export function zonesOf(room: Pick<Room, 'rows'>): number[][] {
  const zones = Array.from({ length: ROWS }, () => Array<number>(COLUMNS).fill(-1));
  const isFloor = (row: number, column: number) => {
    const square = room.rows[row]?.[column];
    return square !== undefined && !isSolid(square) && !doorAt(square);
  };
  let count = 0;
  for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
    if (!isFloor(row, column) || zones[row]![column] !== -1) continue;
    const queue: [number, number][] = [[row, column]];
    zones[row]![column] = count;
    for (const [r, c] of queue) for (const [y, x] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]] as const) {
      if (!isFloor(y, x) || zones[y]![x] !== -1) continue;
      zones[y]![x] = count;
      queue.push([y, x]);
    }
    count++;
  }
  return zones;
}
