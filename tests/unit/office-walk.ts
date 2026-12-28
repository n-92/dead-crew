import type { CharacterId } from '../../src/sim/config';
import type { OfficeWorld } from '../../src/sim/office/office';
import { middleOf } from '../../src/sim/office/room';
import type { Input } from '../../src/sim/types';

/** One instruction for a scripted player: walk to a square, wait some seconds, or leave a ghost. */
export type Move = readonly [column: number, row: number] | number | 'ghost';

/** A worked answer for every room. */
export const ANSWERS: readonly (readonly Move[])[] = [
  [[5, 3], 'ghost', [9, 7.5], [19, 7.5]],
  [[12, 3], 'ghost', [16, 7.5], [20, 7.5], [21, 12], 'ghost', [20, 7.5], [9, 7.5], [3, 8]],
  [[12, 8], 'ghost', [10, 9.5], [6, 9.5], [4, 4], 'ghost', [6, 9.5], [10, 9.5], [15, 9.5], [19, 9.5], [21, 4], 'ghost', [19, 9.5], [15, 9.5], [12.5, 7], [12.5, 2.3]],
  [[4, 3], 'ghost', [4, 12], 'ghost', [8, 7.5], [12, 7.5], [14, 11], 'ghost', [16, 7.5], [21.5, 7.5]],
];
export const ANSWER_CHARACTERS: readonly CharacterId[] = ['juno', 'mika'];

/** Follows a list of moves. It stands still in front of a shut door until it opens. */
export function makeWalker(moves: readonly Move[]): (world: OfficeWorld) => Input {
  let at = 0;
  let waited = 0;
  let placed = -1;
  return (world) => {
    const still: Input = { moveX: 0, moveZ: 0, dash: false, aim: null };
    const move = moves[at];
    if (move === undefined) return still;
    if (move === 'ghost') {
      if (placed < 0) placed = world.office.placed;
      if (world.office.placed > placed) { placed = -1; at++; return still; }
      return { ...still, dash: true };
    }
    if (typeof move === 'number') {
      if (++waited >= move * 60) { waited = 0; at++; }
      return still;
    }
    const target = middleOf(move[0], move[1]);
    const dx = target.x - world.player.x;
    const dz = target.z - world.player.z;
    const left = Math.hypot(dx, dz);
    if (left < 0.15) { at++; return still; }
    const pace = Math.min(1, left * 4);
    return { ...still, moveX: (dx / left) * pace, moveZ: (dz / left) * pace };
  };
}
