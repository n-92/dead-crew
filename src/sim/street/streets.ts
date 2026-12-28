export interface Point { x: number; z: number }
export interface Lane {
  /** The middle of the lane. Each is `STREET.lane` deep. */
  z: number;
  /** Which way the carts drive along x. */
  way: 1 | -1;
  speed: number;
  /** Metres from one cart to the next, over and over. Short gaps make a group nobody can walk through. */
  gaps: readonly number[];
}
export interface Street { name: string; tip: string; lanes: readonly Lane[]; boxes: number; pile: Point; van: Point }

/** Carts bumper to bumper, then a gap long enough to step in and leave a ghost. Without one, you wait for each group to pass. */
const convoy = (carts: number, gap: number): number[] => [...Array<number>(carts - 1).fill(2.6), gap];

export const STREETS: readonly Street[] = [
  {
    name: 'Quiet Lane', tip: 'Boxes go in the van. Carts always stop for a ghost.',
    boxes: 2, pile: { x: -7, z: 6 }, van: { x: 6, z: -5.6 },
    lanes: [
      { z: 2, way: 1, speed: 3.4, gaps: [8, 10, 7] },
      { z: 0, way: -1, speed: 3.2, gaps: convoy(4, 7.6) },
      { z: -2, way: 1, speed: 3.8, gaps: [9, 7.5] },
    ],
  },
  {
    name: 'Beach Road', tip: 'A ghost standing on a white line stops both lanes.',
    boxes: 3, pile: { x: 8, z: 6.4 }, van: { x: -8, z: -6.4 },
    lanes: [
      { z: 3, way: -1, speed: 4.4, gaps: [8, 7, 10] },
      { z: 1, way: 1, speed: 3.4, gaps: convoy(5, 7.8) },
      { z: -1, way: -1, speed: 5, gaps: [9, 8, 11] },
      { z: -3, way: 1, speed: 3.8, gaps: [7, 9, 6.5] },
    ],
  },
  {
    name: 'Rush Hour', tip: 'Two lanes that never stop. You have two ghosts. Off you go!',
    boxes: 3, pile: { x: -9, z: 6.8 }, van: { x: 9, z: -6.8 },
    lanes: [
      { z: 4, way: 1, speed: 4.8, gaps: [9, 7, 8] },
      { z: 2, way: -1, speed: 3.6, gaps: convoy(5, 7.8) },
      { z: 0, way: 1, speed: 5.4, gaps: [10, 8.5, 12] },
      { z: -2, way: -1, speed: 4.2, gaps: convoy(6, 8.6) },
      { z: -4, way: 1, speed: 4.6, gaps: [8, 10, 7] },
    ],
  },
];
