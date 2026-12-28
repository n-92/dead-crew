import { seconds, TICKS_PER_SECOND, type CharacterId } from '../config';
import { angleTo, distance } from '../geometry';
import { holdForGhost, leaveGhost, walk, type Leaving } from '../indoors';
import type { Body, Input, World } from '../types';
import { createWorld } from '../world';
import { blocks, type Floor, type Point } from './floor';
import { isLit, route, turnBetween } from './sight';

export const NIGHT = {
  /** Everyone goes on tiptoe, so a guard is something to plan around and not to outrun. */
  speed: { juno: 4.3, mika: 4.7 } satisfies Record<CharacterId, number>,
  hold: seconds(0.4),
  /** How long you can stand in the light before the guard is sure. */
  spotted: seconds(0.5),
  /** This close, even a guard looking the other way notices. */
  touch: 1.1,
  patrol: 2.2,
  hurry: 3.4,
  turn: 3.4,
  /** How long a guard stares at a ghost before giving up. The ghost then comes back to you. */
  stare: seconds(4.5),
  stareFrom: 1.35,
  surprise: seconds(0.35),
  /** After a stare the guard shakes their head before they can see again, so nobody is caught mid-step. */
  dazed: seconds(0.8),
  /** Their torch flickers this long before it is dangerous again. */
  warning: seconds(1.6),
  chances: 3,
  /** Everything holds still this long when you are caught. */
  gasp: seconds(1.1),
  /** Nobody can see you this close to the middle of the mat you start on. */
  mat: 0.9,
  deedReach: 1.0,
  exitReach: 1.7,
} as const;

/** The Landlord's orders to his guards. Each is only a pace and a patience, and the tests walk every floor under all of them. */
export type NightPlan = 'standard' | 'brisk' | 'doubters' | 'tired';
export const NIGHT_PLANS: Record<NightPlan, { notice: string; pace: number; stare: number }> = {
  standard: { notice: '', pace: NIGHT.patrol, stare: NIGHT.stare },
  brisk: { notice: 'The guards walk faster', pace: 2.7, stare: NIGHT.stare },
  doubters: { notice: 'Ghosts fool the guards for less time', pace: NIGHT.patrol, stare: seconds(3.5) },
  tired: { notice: 'The guards are slow and sleepy', pace: 1.8, stare: seconds(6) },
};

/**
 * patrol: on their round. lured: walking to a ghost. staring: busy with it. back: returning to the round.
 * Only a guard who is lured or staring is harmless, and their torch shows it.
 */
export type Mood = 'patrol' | 'lured' | 'staring' | 'back';
export interface Guard extends Body {
  prevFacing: number;
  mood: Mood;
  /** Which step of the round they are on, and how long they have waited there. */
  step: number;
  waited: number;
  /** Ticks left before they are themselves again after a stare. */
  dazed: number;
  /** Ticks the player has been in the light. */
  alert: number;
  /** How fast they walk their round, and how long a ghost fools them. */
  pace: number;
  stare: number;
  /** The ghost they went to look at. */
  ghost: number | null;
  path: Point[];
}

export interface NightState extends Leaving {
  floor: Floor;
  guards: Guard[];
  hasDeed: boolean;
  /** Where the deed lies when nobody carries it. You drop it where you are caught, so that is never a quick way home. */
  deed: Point;
  /** How many more times you can be caught, counting this one. */
  chances: number;
  /** Ticks left of the moment you are caught. */
  gasp: number;
  /** You were last caught by coming too close, not by the light. */
  bumped: boolean;
  /** A guard has fallen for a ghost on this floor. */
  fooled: boolean;
}
export type NightWorld = World & { night: NightState };

/** On the mat you start on, nobody can see you. So being caught never leads straight to being caught again. */
export const isHidden = ({ player, night }: NightWorld): boolean => distance(player, night.floor.start) < NIGHT.mat;

export const isBusy = (g: Guard): boolean => g.mood === 'lured' || g.mood === 'staring' || g.dazed > 0;
/** Still harmless, but not for long. */
export const isWaking = (g: Guard): boolean => g.dazed > 0 || (g.mood === 'staring' && g.stare + NIGHT.dazed - g.waited < NIGHT.warning);

export function createNight(character: CharacterId, floor: Floor, plan: NightPlan = 'standard'): NightWorld {
  const { pace, stare } = NIGHT_PLANS[plan];
  const world = createWorld(character, []);
  const guards = floor.guards.map((steps): Guard => {
    const { x, z, look } = steps[0]!;
    const facing = look ?? (steps[1] ? angleTo(steps[0]!, steps[1]) : 0);
    return { id: world.nextId++, x, z, prevX: x, prevZ: z, facing, prevFacing: facing, mood: 'patrol', step: 0, waited: 0, dazed: 0, alert: 0, pace, stare, ghost: null, path: [] };
  });
  const night = { ...world, night: { floor, guards, hasDeed: false, deed: { ...floor.deed }, chances: NIGHT.chances, gasp: 0, bumped: false, fooled: false, leaving: 0, placed: 0 } };
  goToStart(night);
  return night;
}

function goToStart({ player, night }: NightWorld): void {
  player.x = player.prevX = night.floor.start.x;
  player.z = player.prevZ = night.floor.start.z;
  player.safeTicks = 0;
}

/** Advances the night by one tick. The same inputs always give the same result. */
export function stepNight(world: NightWorld, input: Input): void {
  world.events = [];
  if (world.status !== 'running') return;
  world.tick++;
  const { night, player } = world;
  if (night.gasp > 0) { recover(world); return; }
  walk(world, input, NIGHT.speed[player.character], night.floor.rows, blocks);
  holdForGhost(world, night, input, NIGHT.hold);
  for (const guard of night.guards) moveGuard(world, guard);
  if (!night.hasDeed && distance(player, night.deed) < NIGHT.deedReach) {
    night.hasDeed = true;
    world.events.push({ type: 'gotDeed', ...night.deed });
  }
  if (night.hasDeed && night.gasp === 0 && distance(player, night.floor.exit) < NIGHT.exitReach) {
    world.status = 'won';
    world.events.push({ type: 'escaped', ...night.floor.exit });
  }
}

/** After the shock, a ghost stays behind to keep the guard busy and the player slips back to the start. */
function recover(world: NightWorld): void {
  const { night, player } = world;
  for (const body of [player, ...night.guards]) { body.prevX = body.x; body.prevZ = body.z; }
  for (const g of night.guards) {
    g.prevFacing = g.facing;
    // Whoever caught you turns to look at you.
    if (g.alert >= NIGHT.spotted) turnTo(g, angleTo(g, player));
  }
  if (--night.gasp > 0) return;
  if (night.chances === 0) { world.status = 'dead'; return; }
  if (night.hasDeed) { night.hasDeed = false; night.deed = { x: player.x, z: player.z }; }
  leaveGhost(world, night);
  const ghost = world.ghosts[world.ghosts.length - 1]!;
  for (const g of night.guards) if (g.alert >= NIGHT.spotted) follow(world, g, ghost.id);
  for (const g of night.guards) g.alert = 0;
  goToStart(world);
}

function moveGuard(world: NightWorld, g: Guard): void {
  const { night, player } = world;
  g.prevX = g.x;
  g.prevZ = g.z;
  g.prevFacing = g.facing;
  if (night.gasp > 0) return;
  if (g.dazed > 0) { g.dazed--; return; }
  if (!isBusy(g)) {
    const near = distance(g, player) < NIGHT.touch;
    const seen = !isHidden(world) && (near || isLit(night.floor, g, player));
    if (seen) {
      if (g.alert === 0) world.events.push({ type: 'spotted', x: g.x, z: g.z });
      g.alert = near ? NIGHT.spotted : g.alert + 1;
      turnTo(g, angleTo(g, player));
      if (g.alert >= NIGHT.spotted) {
        night.chances--;
        night.bumped = near;
        night.gasp = NIGHT.gasp;
        world.events.push({ type: 'caught', x: player.x, z: player.z });
      }
      return;
    }
    // "Must have been nothing": they stay put until the doubt wears off.
    if (g.alert > 0) { g.alert = Math.max(0, g.alert - 0.6); return; }
    const ghost = world.ghosts.find((one) => isLit(night.floor, g, one));
    if (ghost) {
      follow(world, g, ghost.id);
      night.fooled = true;
      world.events.push({ type: 'lured', x: g.x, z: g.z });
    }
  }
  if (isBusy(g)) visitGhost(world, g);
  else if (g.mood === 'back') { if (goAlong(g, g.pace)) g.mood = 'patrol'; }
  else patrol(world, g);
}

function follow(world: NightWorld, g: Guard, ghost: number): void {
  g.mood = 'lured';
  g.dazed = 0;
  g.ghost = ghost;
  g.waited = 0;
  g.path = route(world.night.floor, g, world.ghosts.find((one) => one.id === ghost)!);
}

function visitGhost(world: NightWorld, g: Guard): void {
  const ghost = world.ghosts.find((one) => one.id === g.ghost);
  if (!ghost) { giveUp(world, g); return; }
  g.waited++;
  if (g.mood === 'lured') {
    if (g.waited < NIGHT.surprise) { turnTo(g, angleTo(g, ghost)); return; }
    if (distance(g, ghost) > NIGHT.stareFrom && !goAlong(g, NIGHT.hurry)) return;
    g.mood = 'staring';
    g.waited = 0;
  }
  turnTo(g, angleTo(g, ghost));
  if (g.waited < g.stare) return;
  // Everyone looking at the same ghost loses interest together.
  world.ghosts = world.ghosts.filter((one) => one !== ghost);
  world.events.push({ type: 'ghostGone', x: ghost.x, z: ghost.z, character: ghost.character });
  giveUp(world, g);
}

function giveUp(world: NightWorld, g: Guard): void {
  g.mood = 'back';
  g.dazed = NIGHT.dazed;
  g.ghost = null;
  g.waited = 0;
  g.path = route(world.night.floor, g, stepsOf(world, g)[g.step]!);
  world.events.push({ type: 'shrug', x: g.x, z: g.z });
}

const stepsOf = ({ night }: NightWorld, g: Guard) => night.floor.guards[night.guards.indexOf(g)]!;

function patrol(world: NightWorld, g: Guard): void {
  const steps = stepsOf(world, g);
  const step = steps[g.step]!;
  if (!goTo(g, step, g.pace)) return;
  if (step.look !== null && !turnTo(g, step.look)) return;
  if (++g.waited < step.wait * TICKS_PER_SECOND) return;
  g.waited = 0;
  g.step = (g.step + 1) % steps.length;
}

function goAlong(g: Guard, speed: number): boolean {
  if (g.path.length > 0 && goTo(g, g.path[0]!, speed)) g.path.shift();
  return g.path.length === 0;
}

/** Turns first and then walks. True once they stand on the spot. */
function goTo(g: Guard, to: Point, speed: number): boolean {
  const left = distance(g, to);
  if (left < 1e-6) return true;
  const angle = angleTo(g, to);
  if (!turnTo(g, angle)) return false;
  const step = Math.min(left, speed / TICKS_PER_SECOND);
  g.x += Math.sin(angle) * step;
  g.z += Math.cos(angle) * step;
  return left - step < 1e-6;
}

/** True once they face that way. */
function turnTo(g: Guard, angle: number): boolean {
  const left = turnBetween(g.facing, angle);
  const most = NIGHT.turn / TICKS_PER_SECOND;
  if (Math.abs(left) <= most) { g.facing = angle; return true; }
  g.facing += Math.sign(left) * most;
  return false;
}
