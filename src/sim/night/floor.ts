import { COLUMNS, isSolid, middleOf, ROWS } from '../office/room';

export interface Point { x: number; z: number }
export type Look = 'n' | 'e' | 's' | 'w';
/** Walk to a square, turn a certain way, and wait there some seconds. */
export interface Step extends Point { look: number | null; wait: number }

export interface Floor {
  name: string;
  /** What the crew say when you walk in, if anything. */
  tip: string;
  /** A good place for the first ghost, marked on the floor until one has worked. */
  spot: Point | null;
  rows: readonly string[];
  start: Point;
  deed: Point;
  /** The middle of the way out, in the back wall. */
  exit: Point;
  /** Each guard repeats their list of steps for ever. */
  guards: readonly (readonly Step[])[];
}

const ANGLES: Record<Look, number> = { n: Math.PI, e: Math.PI / 2, s: 0, w: -Math.PI / 2 };
type ShortStep = readonly [column: number, row: number, look?: Look, wait?: number];

export function floorFrom(about: { name: string; tip: string; spot?: readonly [column: number, row: number] }, guards: readonly (readonly ShortStep[])[], picture: string): Floor {
  const rows = picture.trim().split('\n').map((line) => line.trim());
  if (rows.length !== ROWS || rows.some((r) => r.length !== COLUMNS)) throw new Error(`${about.name}: the picture must be ${COLUMNS} by ${ROWS}`);
  const find = (letter: string): Point => {
    const all = rows.flatMap((line, row) => [...line].flatMap((square, column) => (square === letter ? [middleOf(column, row)] : [])));
    if (all.length === 0) throw new Error(`${about.name}: needs a ${letter}`);
    const sum = all.reduce((a, b) => ({ x: a.x + b.x, z: a.z + b.z }));
    return { x: sum.x / all.length, z: sum.z / all.length };
  };
  return {
    name: about.name, tip: about.tip, spot: about.spot ? middleOf(...about.spot) : null, rows, start: find('S'), deed: find('D'), exit: find('E'),
    guards: guards.map((steps) => steps.map(([column, row, look, wait = 0]) => ({ ...middleOf(column, row), look: look ? ANGLES[look] : null, wait }))),
  };
}

/** Walls, furniture and the way out. They stop feet and torch light alike, so what you see is what counts. */
export const blocks = (square: string): boolean => square === 'E' || isSolid(square);
export const isBlocked = (floor: Floor, x: number, z: number): boolean =>
  blocks(floor.rows[Math.floor(z + ROWS / 2)]?.[Math.floor(x + COLUMNS / 2)] ?? '#');
