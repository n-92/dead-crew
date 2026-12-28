import { ARENA, CHARACTERS, PLAYER, seconds, TICKS_PER_SECOND, type CharacterId } from '../config';
import { distance, keepInArena } from '../geometry';
import { callBack, holdForGhost, leaveGhost, stroll, type Leaving } from '../indoors';
import type { Input, World } from '../types';
import { createWorld } from '../world';
import type { Lane, Street } from './streets';

export const STREET = {
  lane: 2,
  /** A cart hits you this close, along the road and across it. The white lines between lanes are always safe. */
  hit: { x: 1.35, z: 0.74 },
  /** Carts stop for a ghost within this much of the middle of their lane, so one on a line stops both. */
  brake: 1.12,
  /** Where carts stop, measured from middle to middle. */
  behindGhost: 2,
  behindCart: 2.5,
  /** After a queue, carts pull away this much slower until they have their old gaps back. */
  pullAway: 0.3,
  /** Carts come and go out of sight. */
  edge: 19,
  hold: seconds(0.35),
  /** How long carts wait before they honk a ghost out of the way, and how long they honk. */
  patience: seconds(7),
  honk: seconds(1.6),
  chances: 3,
  safe: seconds(1.6),
  carrying: 0.86,
  reach: 1.5,
} as const;

export type StreetPlan = 'standard' | 'rush' | 'impatient' | 'sunday';
export const STREET_PLANS: Record<StreetPlan, { notice: string; speed: number; patience: number }> = {
  standard: { notice: '', speed: 1, patience: STREET.patience },
  rush: { notice: 'The carts drive faster', speed: 1.22, patience: STREET.patience },
  impatient: { notice: 'Carts honk your ghosts away sooner', speed: 1, patience: seconds(4.6) },
  sunday: { notice: 'The carts slow right down', speed: 0.7, patience: seconds(10) },
};

export interface Cart { id: number; x: number; prevX: number; v: number; waiting: boolean; /** How far it likes to stay behind the one in front. */ gap: number }
export interface LaneState extends Lane { carts: Cart[]; /** The gap that comes next. */ gap: number }
export interface StreetState extends Leaving {
  street: Street;
  lanes: LaneState[];
  carrying: boolean;
  delivered: number;
  chances: number;
  patience: number;
  /** When each ghost was left. */
  since: Record<number, number>;
}
export type StreetWorld = World & { street: StreetState };

/** Whether carts come in closed groups here. */
export const isConvoy = (lane: Lane): boolean => lane.gaps.some((gap) => gap < STREET.hit.x * 2);
export const laneAt = ({ street }: StreetWorld, z: number): LaneState | undefined => street.lanes.find((l) => Math.abs(l.z - z) <= STREET.lane / 2);
export const stops = (lane: Lane, ghost: { z: number }): boolean => Math.abs(ghost.z - lane.z) <= STREET.brake;

export function createStreet(character: CharacterId, street: Street, plan: StreetPlan = 'standard'): StreetWorld {
  const { speed, patience } = STREET_PLANS[plan];
  const base = createWorld(character, []);
  const { player } = base;
  player.x = player.prevX = street.pile.x + Math.sign(-street.pile.x) * 3;
  player.z = player.prevZ = street.pile.z;
  player.safeTicks = 0;
  const lanes = street.lanes.map((lane): LaneState => {
    const state: LaneState = { ...lane, speed: lane.speed * speed, carts: [], gap: 0 };
    // The road is already busy when you arrive.
    let gap = 0;
    for (let at = STREET.edge; at > -STREET.edge; at -= gap = lane.gaps[state.gap++ % lane.gaps.length]!) state.carts.push({ id: base.nextId++, x: at * lane.way, prevX: at * lane.way, v: state.speed, waiting: false, gap });
    return state;
  });
  return { ...base, street: { street, lanes, carrying: false, delivered: 0, chances: STREET.chances, patience, since: {}, leaving: 0, placed: 0 } };
}

/** Advances the road by one tick. The same inputs always give the same result. */
export function stepStreet(world: StreetWorld, input: Input): void {
  world.events = [];
  if (world.status !== 'running') return;
  world.tick++;
  const { street: s, player } = world;
  stroll(world, input, CHARACTERS[player.character].speed * (s.carrying ? STREET.carrying : 1));
  keepInArena(player, PLAYER.radius);
  holdForGhost(world, s, input, STREET.hold);
  for (const ghost of world.ghosts) s.since[ghost.id] ??= world.tick;
  tireGhosts(world);
  for (const lane of s.lanes) drive(world, lane);
  if (player.safeTicks === 0 && s.lanes.some((lane) => runsOver(lane, player))) bump(world);
  carry(world);
}

const runsOver = (lane: LaneState, p: { x: number; z: number }) =>
  Math.abs(p.z - lane.z) < STREET.hit.z && lane.carts.some((c) => Math.abs(c.x - p.x) < STREET.hit.x);

/** Nobody goes back to the kerb: a ghost stays there to stop the traffic, and you walk on. */
function bump(world: StreetWorld): void {
  const { street: s, player } = world;
  s.chances--;
  world.events.push({ type: 'bump', x: player.x, z: player.z });
  if (s.chances === 0) { world.status = 'dead'; return; }
  player.safeTicks = STREET.safe;
  leaveGhost(world, s);
}

/** Only waiting carts wear a ghost's welcome out. */
function tireGhosts(world: StreetWorld): void {
  for (const ghost of [...world.ghosts]) {
    const left = ghostTime(world, ghost.id);
    if (left === STREET.honk) world.events.push({ type: 'honk', x: ghost.x, z: ghost.z });
    if (left <= 0) callBack(world, ghost.id);
  }
}
/** Ticks before the carts honk this ghost away. */
export const ghostTime = ({ street: s, tick }: StreetWorld, id: number): number => (s.since[id] ?? tick) + s.patience - tick;

function drive(world: StreetWorld, lane: LaneState): void {
  const { way } = lane;
  const blocks = world.ghosts.filter((g) => stops(lane, g)).map((g) => g.x * way);
  // Carts are kept in order, the furthest along first.
  let ahead = Infinity;
  let moving = false;
  for (const cart of lane.carts) {
    const at = cart.x * way;
    cart.prevX = cart.x;
    let room = ahead - STREET.behindCart - at;
    // One that is already alongside the ghost just carries on.
    for (const ghost of blocks) if (ghost - STREET.behindGhost >= at - 0.01) room = Math.min(room, ghost - STREET.behindGhost - at);
    // Behind a queue that has started to move, each one waits for its gap to open up again.
    const top = moving && ahead - at < cart.gap - 0.05 ? lane.speed * STREET.pullAway : lane.speed;
    cart.v = Math.min(top, cart.v + lane.speed / seconds(0.35));
    const step = Math.max(0, Math.min(cart.v / TICKS_PER_SECOND, room));
    cart.waiting = step < 0.001;
    if (cart.waiting) cart.v = 0;
    cart.x += step * way;
    ahead = cart.x * way;
    moving = !cart.waiting;
  }
  while (lane.carts.length > 0 && lane.carts[0]!.x * way > STREET.edge) lane.carts.shift();
  const last = lane.carts[lane.carts.length - 1];
  const gap = lane.gaps[lane.gap % lane.gaps.length]!;
  if (last && last.x * way < gap - STREET.edge) return;
  lane.gap++;
  // Starts exactly one gap behind, so a line of carts never drifts apart.
  const x = (last ? Math.min(last.x * way - gap, 0) : -STREET.edge) * way;
  lane.carts.push({ id: world.nextId++, x, prevX: x, v: lane.speed, waiting: false, gap });
}

function carry(world: StreetWorld): void {
  const { street: s, player } = world;
  const left = s.street.boxes - s.delivered;
  if (!s.carrying && left > 0 && distance(player, s.street.pile) < STREET.reach) {
    s.carrying = true;
    world.events.push({ type: 'boxUp', ...s.street.pile });
  }
  if (!s.carrying || distance(player, s.street.van) >= STREET.reach + 0.6) return;
  s.carrying = false;
  s.delivered++;
  world.events.push({ type: 'boxIn', ...s.street.van });
  if (s.delivered === s.street.boxes) world.status = 'won';
}

/** True if somebody at x could step over the danger in this lane before a cart comes, going straight. */
export function isClear(lane: LaneState, x: number, ticks: number): boolean {
  const reach = STREET.hit.x + 0.15;
  return lane.carts.every((c) => {
    const from = c.x * lane.way;
    const to = from + (c.waiting ? 0 : (lane.speed * ticks) / TICKS_PER_SECOND);
    return to < x * lane.way - reach || from > x * lane.way + reach;
  });
}
export const ROAD_EDGE = ARENA.halfWidth;
