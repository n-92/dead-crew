import { CHARACTERS, PLAYER, TICKS_PER_SECOND, type CharacterId } from '../config';
import { heading } from '../crew';
import { pick, type Dice } from '../dice';
import { keepInArena } from '../geometry';
import { leaveGhost } from '../indoors';
import type { Input, World } from '../types';
import { createWorld } from '../world';
import { PARTS, type Part, type Song } from './songs';

export const PARTY = {
  across: 7, deep: 5, tile: 2.9,
  /** Beats to get ready before each part. */
  count: 4,
  /** How early or late you may be, in ticks. */
  loose: 9,
  chances: 4,
  points: 10, longest: 10,
} as const;

export type PartyPlan = 'standard' | 'remix' | 'blackout' | 'slow';
export const PARTY_PLANS: Record<PartyPlan, { notice: string }> = {
  standard: { notice: '' },
  remix: { notice: 'He messes with the rhythm: more quick steps' },
  blackout: { notice: 'He cuts the lights: no peeking at the next tile' },
  slow: { notice: 'The band slows down for you' },
};

/** A tile to be on, and the tick in its part when it counts. */
export interface Target { tile: number; at: number; done: 'hit' | 'missed' | null }
export interface PartyState {
  song: Song;
  plan: PartyPlan;
  beat: number;
  part: number;
  /** Ticks since this part began, with the count-in. */
  time: number;
  /** For each part so far, what has to be danced. Only the last is yours; ghosts dance the others again. */
  dances: Target[][];
  /** Exactly how you moved in this part, for your ghost to copy. */
  steps: { x: number; z: number; facing: number }[];
  /** What each ghost copies, and where it stood when it was left. */
  loops: { id: number; steps: PartyState['steps']; from: { x: number; z: number } }[];
  chances: number;
  score: number;
  streak: number; bestStreak: number;
  hits: number; misses: number;
  /** Whether your part can be heard: it drops out when you miss. */
  playing: boolean;
  dice: Dice;
  placed: number; leaving: number;
}
export type PartyWorld = World & { party: PartyState };

export const partOf = ({ part }: PartyState): Part => PARTS[Math.min(part, PARTS.length - 1)]!;
export const partTicks = ({ song, beat }: PartyState): number => (PARTY.count + song.beats) * beat;
export const middleOfTile = (i: number): { x: number; z: number } => ({ x: ((i % PARTY.across) - (PARTY.across - 1) / 2) * PARTY.tile, z: (Math.floor(i / PARTY.across) - (PARTY.deep - 1) / 2) * PARTY.tile });
export const onTile = (p: { x: number; z: number }, tile: number): boolean => { const m = middleOfTile(tile); return Math.max(Math.abs(p.x - m.x), Math.abs(p.z - m.z)) <= PARTY.tile / 2 + 0.2; };

export function createParty(character: CharacterId, song: Song, plan: PartyPlan = 'standard'): PartyWorld {
  const base = createWorld(character, []);
  const { player } = base;
  player.x = player.prevX = player.z = player.prevZ = 0;
  player.facing = 0;
  player.safeTicks = 0;
  const state: PartyState = {
    song, plan, beat: song.beat + (plan === 'slow' ? 8 : 0), part: 0, time: 0, dances: [], steps: [], loops: [], chances: PARTY.chances, score: 0, streak: 0, bestStreak: 0, hits: 0, misses: 0,
    playing: true, dice: { seed: song.seed }, placed: 0, leaving: 0,
  };
  state.dances.push(choreograph(state, 17));
  return { ...base, party: state };
}

/** A walk over the floor in steps short enough to make in time, clear of whichever tiles the ghosts need. */
function choreograph(p: PartyState, from: number): Target[] {
  const own = p.song.rhythm[partOf(p)];
  const rhythm = p.plan === 'remix' ? [2, 1, 1] : own;
  const targets: Target[] = [];
  const place = (tile: number) => [tile % PARTY.across, Math.floor(tile / PARTY.across)] as const;
  let last = from;
  let beat = 0;
  for (let i = 0; beat < p.song.beats; i++) {
    const at = (PARTY.count + beat) * p.beat;
    const step = i === 0 ? 2 : rhythm[(i - 1) % rhythm.length]!;
    const [lx, lz] = place(last);
    const options = Array.from({ length: PARTY.across * PARTY.deep }, (_, tile) => tile).filter((tile) => {
      const [x, z] = place(tile);
      const far = Math.hypot(x - lx, z - lz);
      const busy = p.dances.some((dance) => dance.some((t) => t.tile === tile && Math.abs(t.at - at) < p.beat * 2));
      return far > 0 && far <= (step === 1 ? 1 : p.song.reach) && !busy && tile !== targets[targets.length - 2]?.tile;
    });
    last = pick(p.dice, options.length > 0 ? options : [last]);
    targets.push({ tile: last, at, done: null });
    beat += rhythm[i % rhythm.length]!;
  }
  return targets;
}

/** Advances the party by one tick. The same inputs always give the same result. */
export function stepParty(world: PartyWorld, input: Input): void {
  world.events = [];
  if (world.status !== 'running') return;
  world.tick++;
  const { party: p, player } = world;
  p.time++;
  dance(world, input);
  p.steps.push({ x: player.x, z: player.z, facing: player.facing });
  for (const loop of p.loops) copy(world, loop);
  if (p.time % p.beat === 0) world.events.push({ type: 'beat', x: player.x, z: player.z });
  p.dances.forEach((targets, i) => judge(world, targets, i));
  if (world.status === 'running' && p.time >= partTicks(p)) endPart(world);
}

function dance(world: PartyWorld, input: Input): void {
  const { player: a } = world;
  a.prevX = a.x;
  a.prevZ = a.z;
  if (a.dashCooldown > 0) a.dashCooldown--;
  const go = heading(input);
  if (input.dash && a.dashCooldown === 0) {
    const angle = go ? Math.atan2(go.x, go.z) : a.facing;
    a.dashX = Math.sin(angle);
    a.dashZ = Math.cos(angle);
    a.dashTicks = PLAYER.dashTicks;
    a.dashCooldown = PLAYER.dashCooldown;
    world.events.push({ type: 'dash', x: a.x, z: a.z });
  }
  if (a.dashTicks > 0) {
    a.dashTicks--;
    a.x += (a.dashX * PLAYER.dashSpeed * 0.8) / TICKS_PER_SECOND;
    a.z += (a.dashZ * PLAYER.dashSpeed * 0.8) / TICKS_PER_SECOND;
  } else if (go) {
    const { speed } = CHARACTERS[a.character];
    a.x += (go.x * speed) / TICKS_PER_SECOND;
    a.z += (go.z * speed) / TICKS_PER_SECOND;
    a.facing = Math.atan2(go.x, go.z);
  }
  keepInArena(a, PLAYER.radius);
}

/** Ghosts drift to where your dance began during the count-in, then repeat it step for step. */
function copy({ party: p, ghosts }: PartyWorld, { id, steps, from }: PartyState['loops'][number]): void {
  const ghost = ghosts.find((g) => g.id === id);
  const step = steps[Math.min(p.time, steps.length) - 1];
  if (!ghost || !step) return;
  const t = Math.min(1, p.time / (PARTY.count * p.beat * 0.6));
  ghost.prevX = ghost.x;
  ghost.prevZ = ghost.z;
  ghost.x = from.x + (step.x - from.x) * t;
  ghost.z = from.z + (step.z - from.z) * t;
  ghost.facing = step.facing;
}

function judge(world: PartyWorld, targets: Target[], part: number): void {
  const { party: p } = world;
  const mine = part === p.dances.length - 1;
  const dancer = mine ? world.player : world.ghosts.find((g) => g.id === p.loops[part]?.id);
  // Only the first one still open counts, so a tile can never take two beats at once.
  const next = targets.find((t) => t.done === null);
  if (!next || !dancer || p.time < next.at - PARTY.loose) return;
  const on = onTile(dancer, next.tile);
  // Early is as good as on time, but the sound and the light wait for the beat.
  if (on && p.time >= next.at) {
    next.done = 'hit';
    const { x, z } = middleOfTile(next.tile);
    if (mine) { p.hits++; p.streak++; p.bestStreak = Math.max(p.bestStreak, p.streak); p.playing = true; }
    p.score += PARTY.points + (mine ? Math.min(p.streak - 1, PARTY.longest) : 0);
    world.events.push({ type: 'onBeat', x, z, ghost: !mine, streak: mine ? p.streak : 0 });
  } else if (p.time >= next.at + PARTY.loose) {
    next.done = 'missed';
    if (!mine) return;
    p.misses++;
    p.streak = 0;
    p.playing = false;
    if (p.hits > 0 || p.misses > p.song.grace) p.chances--;
    world.events.push({ type: 'offBeat', x: world.player.x, z: world.player.z });
    if (p.chances === 0) world.status = 'dead';
  }
}

/** Your ghost keeps this part going while you walk on to the next. */
function endPart(world: PartyWorld): void {
  const { party: p, player } = world;
  p.part++;
  world.events.push({ type: 'partDone', x: player.x, z: player.z });
  if (p.part === PARTS.length) { world.status = 'won'; return; }
  p.chances = Math.min(PARTY.chances, p.chances + 1);
  leaveGhost(world, p);
  p.loops.push({ id: world.ghosts[world.ghosts.length - 1]!.id, steps: p.steps, from: { x: player.x, z: player.z } });
  p.steps = [];
  p.time = 0;
  p.playing = true;
  const last = p.dances[p.dances.length - 1]!;
  for (const dance of p.dances) for (const t of dance) t.done = null;
  p.dances.push(choreograph(p, last[last.length - 1]!.tile));
}
