import { TICKS_PER_SECOND } from './config';
import { heading } from './crew';
import { keepOutOfWalls } from './office/room';
import type { Input, World } from './types';

/** How many ghosts can stand around at once. Leaving one more calls the oldest back. */
export const GHOSTS_OUT = 2;

/** Moves the player on foot, with no dash and no shooting, and slides them along anything that blocks. */
export function walk(world: World, input: Input, speed: number, rows: readonly string[], blocks: (square: string) => boolean): void {
  const p = world.player;
  p.prevX = p.x;
  p.prevZ = p.z;
  const go = heading(input);
  if (go) {
    p.x += (go.x * speed) / TICKS_PER_SECOND;
    p.z += (go.z * speed) / TICKS_PER_SECOND;
    p.facing = Math.atan2(go.x, go.z);
  }
  keepOutOfWalls(p, rows, blocks);
}

export interface Leaving {
  /** Ticks the button has been held. The ghost is left at `hold`, and the next needs a fresh press. */
  leaving: number;
  /** Ghosts left so far, counting the ones called back. */
  placed: number;
}

/** Holding the button leaves a ghost exactly where the player stands, and the player walks on from there. */
export function holdForGhost(world: World, state: Leaving, input: Input, hold: number): void {
  state.leaving = input.dash ? state.leaving + 1 : 0;
  if (state.leaving === hold) leaveGhost(world, state);
}

export function leaveGhost(world: World, state: Leaving): void {
  const { player, ghosts } = world;
  if (ghosts.length === GHOSTS_OUT) {
    const oldest = ghosts.shift()!;
    world.events.push({ type: 'ghostGone', x: oldest.x, z: oldest.z, character: oldest.character });
  }
  const { character, x, z } = player;
  ghosts.push({ ...player, id: world.nextId++, prevX: x, prevZ: z, recording: { character, frames: [] } });
  state.placed++;
  world.events.push({ type: 'ghostLeft', x, z });
}

/** Calls one ghost back to your pocket. */
export function callBack(world: World, id: number): void {
  const ghost = world.ghosts.find((g) => g.id === id);
  if (!ghost) return;
  world.ghosts = world.ghosts.filter((g) => g !== ghost);
  world.events.push({ type: 'ghostGone', x: ghost.x, z: ghost.z, character: ghost.character });
}

/** Moves the player freely around the open deck. */
export function stroll(world: World, input: Input, speed: number): void {
  const p = world.player;
  p.prevX = p.x;
  p.prevZ = p.z;
  if (p.safeTicks > 0) p.safeTicks--;
  const go = heading(input);
  if (!go) return;
  p.x += (go.x * speed) / TICKS_PER_SECOND;
  p.z += (go.z * speed) / TICKS_PER_SECOND;
  p.facing = Math.atan2(go.x, go.z);
}
