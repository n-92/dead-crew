import { ARENA, CHARACTERS, PLAYER, seconds, type CharacterId } from '../config';
import { pick, type Dice } from '../dice';
import { distance, keepInArena } from '../geometry';
import { callBack, holdForGhost, leaveGhost, stroll, type Leaving } from '../indoors';
import type { Input, World } from '../types';
import { createWorld } from '../world';
import type { Pier } from './piers';

export const TIDE = {
  /** Boards are squares this wide: 13 across and 8 deep. */
  board: 2, across: 13, deep: 8,
  /** How long a board holds after you step on it, and how long it stays under. */
  crack: seconds(1.2),
  under: seconds(7),
  /** Boards hold until you first move, or for this long, so nobody falls in while they read. */
  ready: seconds(5),
  /** After a wave the whole pier bobs back up quickly. */
  washed: seconds(1.7),
  warn: seconds(3.4),
  /** How long a wave takes to roll over the pier, from the back to the front. */
  roll: seconds(1.3),
  hold: seconds(0.35),
  reach: 1.25,
  chances: 3,
  safe: seconds(1.5),
  /** Things on the pier at once. */
  shown: 2,
} as const;

export type TidePlan = 'standard' | 'swells' | 'rotten' | 'calm';
export const TIDE_PLANS: Record<TidePlan, { notice: string; crack: number; waves: number }> = {
  standard: { notice: '', crack: TIDE.crack, waves: 1 },
  swells: { notice: 'Big waves come more often', crack: TIDE.crack, waves: 0.74 },
  rotten: { notice: 'The boards sink sooner', crack: seconds(0.9), waves: 1 },
  calm: { notice: 'The sea calms down a little', crack: seconds(1.7), waves: 1.4 },
};

export const LOOT = ['ball', 'cooler', 'lounger', 'crate', 'star', 'barrel'] as const;
export interface Thing { id: number; x: number; z: number; kind: (typeof LOOT)[number] }
/** `at` counts up to `crack` while it creaks, or down to 0 while it is under water. */
export interface Board { state: 'solid' | 'creaking' | 'under'; at: number }
export interface TideState extends Leaving {
  pier: Pier;
  boards: Board[];
  things: Thing[];
  saved: number;
  chances: number;
  crack: number;
  moved: boolean;
  gapBetweenWaves: number;
  /** Ticks until the next wave reaches the back edge. Below zero it is rolling over the pier. */
  wave: number;
  waves: number;
  /** How you last fell in. */
  fellTo: 'hole' | 'wave' | null;
  dice: Dice;
}
export type TideWorld = World & { tide: TideState };

const column = (x: number) => Math.min(TIDE.across - 1, Math.max(0, Math.floor((x + ARENA.halfWidth) / TIDE.board)));
const row = (z: number) => Math.min(TIDE.deep - 1, Math.max(0, Math.floor((z + ARENA.halfDepth) / TIDE.board)));
export const boardAt = (p: { x: number; z: number }): number => row(p.z) * TIDE.across + column(p.x);
export const middleOfBoard = (i: number): { x: number; z: number } => ({ x: ((i % TIDE.across) + 0.5) * TIDE.board - ARENA.halfWidth, z: (Math.floor(i / TIDE.across) + 0.5) * TIDE.board - ARENA.halfDepth });

/** A ghost holds up its own board and the eight around it. */
export function isHeld({ ghosts }: World, i: number): boolean {
  return ghosts.some((g) => Math.abs(column(g.x) - (i % TIDE.across)) <= 1 && Math.abs(row(g.z) - Math.floor(i / TIDE.across)) <= 1);
}
/** Where the front of the wave is, or null when there is none on the pier. */
export const waveFront = ({ wave }: TideState): number | null => (wave > 0 ? null : -ARENA.halfDepth - 1 + (-wave / TIDE.roll) * (ARENA.halfDepth * 2 + 2));

export function createTide(character: CharacterId, pier: Pier, plan: TidePlan = 'standard'): TideWorld {
  const { crack, waves } = TIDE_PLANS[plan];
  const base = createWorld(character, []);
  const { player } = base;
  player.x = player.prevX = 0;
  player.z = player.prevZ = 3;
  player.safeTicks = 0;
  const world: TideWorld = { ...base, tide: {
    pier, boards: Array.from({ length: TIDE.across * TIDE.deep }, () => ({ state: 'solid', at: 0 })), things: [], saved: 0, chances: TIDE.chances, crack, moved: false,
    gapBetweenWaves: seconds(pier.waves * waves), wave: seconds(pier.firstWave * waves), waves: 0, fellTo: null, dice: { seed: pier.seed }, leaving: 0, placed: 0,
  } };
  while (world.tide.things.length < TIDE.shown) washUp(world);
  return world;
}

/** Advances the pier by one tick. The same inputs always give the same result. */
export function stepTide(world: TideWorld, input: Input): void {
  world.events = [];
  if (world.status !== 'running') return;
  world.tick++;
  const { tide, player } = world;
  tide.moved ||= input.moveX !== 0 || input.moveZ !== 0 || world.tick > TIDE.ready;
  stroll(world, input, CHARACTERS[player.character].speed);
  keepInArena(player, PLAYER.radius);
  holdForGhost(world, tide, input, TIDE.hold);
  settle(world);
  if (player.safeTicks === 0 && tide.boards[boardAt(player)]!.state === 'under') fall(world, 'hole');
  if (world.status === 'running') roll(world);
  if (world.status === 'running') gather(world);
}

function settle(world: TideWorld): void {
  const { tide, player } = world;
  const under = boardAt(player);
  tide.boards.forEach((board, i) => {
    if (isHeld(world, i)) { board.state = 'solid'; board.at = 0; return; }
    if (board.state === 'under') { if (--board.at <= 0) board.state = 'solid'; return; }
    if (board.state === 'solid' && i === under && tide.moved) {
      board.state = 'creaking';
      board.at = 0;
      world.events.push({ type: 'creak', ...middleOfBoard(i) });
    }
    if (board.state === 'creaking' && ++board.at >= tide.crack) {
      board.state = 'under';
      board.at = TIDE.under;
      world.events.push({ type: 'boardGone', ...middleOfBoard(i) });
    }
  });
}

/** You bob straight back up where you fell in, on boards your new ghost is holding. */
function fall(world: TideWorld, to: 'hole' | 'wave'): void {
  const { tide, player } = world;
  tide.chances--;
  tide.fellTo = to;
  world.events.push({ type: 'fellIn', x: player.x, z: player.z });
  if (tide.chances === 0) { world.status = 'dead'; return; }
  player.safeTicks = TIDE.safe;
  leaveGhost(world, tide);
}

function roll(world: TideWorld): void {
  const { tide, player } = world;
  const before = waveFront(tide);
  tide.wave--;
  if (tide.wave === TIDE.warn) world.events.push({ type: 'waveComing', x: 0, z: -ARENA.halfDepth });
  const front = waveFront(tide);
  if (front === null) return;
  if (before === null) { tide.waves++; world.events.push({ type: 'waveHits', x: 0, z: -ARENA.halfDepth }); }
  tide.boards.forEach((board, i) => {
    const { z } = middleOfBoard(i);
    if (z <= (before ?? -99) || z > front || isHeld(world, i)) return;
    board.state = 'under';
    board.at = TIDE.washed;
  });
  if (player.z > (before ?? -99) && player.z <= front && !isHeld(world, boardAt(player)) && player.safeTicks === 0) fall(world, 'wave');
  if (-tide.wave < TIDE.roll + TIDE.washed) return;
  // The water drains, and the ghosts drift back to you.
  for (const ghost of [...world.ghosts]) callBack(world, ghost.id);
  tide.wave = Math.max(TIDE.warn + 1, tide.gapBetweenWaves - TIDE.roll - TIDE.washed);
}

function gather(world: TideWorld): void {
  const { tide, player } = world;
  const thing = tide.things.find((t) => distance(t, player) < TIDE.reach);
  if (!thing) return;
  tide.things = tide.things.filter((t) => t !== thing);
  tide.saved++;
  world.events.push({ type: 'saved', x: thing.x, z: thing.z });
  if (tide.saved === tide.pier.things) { world.status = 'won'; return; }
  if (tide.saved + tide.things.length < tide.pier.things) washUp(world);
}

/** Something else to save, on a dry board a short run away. */
function washUp(world: TideWorld): void {
  const { tide, player } = world;
  const spots = tide.boards.map((board, i) => ({ board, ...middleOfBoard(i) })).filter(({ board, x, z }) => board.state === 'solid'
    && Math.abs(x) < 11 && Math.abs(z) < 6 && distance({ x, z }, player) > 6 && tide.things.every((t) => distance(t, { x, z }) > 7));
  const { x, z } = pick(tide.dice, spots.length > 0 ? spots : [middleOfBoard(boardAt({ x: -player.x, z: -player.z }))]);
  tide.things.push({ id: world.nextId++, x, z, kind: pick(tide.dice, LOOT) });
}
