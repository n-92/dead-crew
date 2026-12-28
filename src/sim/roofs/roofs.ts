import { CHARACTERS, seconds, TICKS_PER_SECOND, type CharacterId } from '../config';
import { clamp } from '../geometry';
import { GHOSTS_OUT, leaveGhost, type Leaving } from '../indoors';
import type { Input, World } from '../types';
import { createWorld } from '../world';
import type { Block, Patrol } from './roofs-map';

const DT = 1 / TICKS_PER_SECOND;
export const ROOFS = {
  gravity: 32,
  /** One jump reaches 2.6 m, and so does the boost from a ghost. An awning throws you about 6.4 m. */
  jump: 12.9, awning: 20.2, stomp: 11,
  fastest: 19,
  half: 0.36,
  /** Miss a ledge by this little and you scramble up. */
  ledge: 0.45,
  /** Jumping this late off an edge, or pressing this early before landing, still counts. */
  late: seconds(0.11), early: seconds(0.13),
  ghost: 0.85,
  chances: 3,
  safe: seconds(1.4),
  /** How far below the roof you left you have to drop. */
  fall: 5.5,
  /** Your ghost flies you back to the edge you left in this time. */
  lift: seconds(0.55),
  roller: { half: 0.5, tall: 1.1 },
  gust: { every: seconds(4), blows: seconds(1.5), push: 2.4 },
} as const;

export type RoofsPlan = 'standard' | 'patrols' | 'gusts' | 'quiet';
export const ROOFS_PLANS: Record<RoofsPlan, { notice: string }> = {
  standard: { notice: '' },
  patrols: { notice: 'He sends more robots up' },
  gusts: { notice: 'His giant fans blow you back' },
  quiet: { notice: 'His robots take it slowly' },
};

export interface Roller extends Patrol { id: number; x: number; prevX: number; way: 1 | -1; flat: boolean }
export interface RoofsState extends Leaving {
  block: Block;
  plan: RoofsPlan;
  /** Height of the player's feet, and how fast they are rising. */
  y: number; prevY: number; vy: number;
  onGround: boolean;
  /** How high each ghost's head is. That is where you can stand. */
  heads: Record<number, number>;
  /** Boosts used since you last stood on a roof. */
  boosts: number;
  chances: number;
  rollers: Roller[];
  sinceGround: number; sincePress: number; pressed: boolean;
  /** Where to put you back, and the ride there. */
  safe: { x: number; y: number };
  lift: { ticks: number; x: number; y: number } | null;
  hurtBy: 'fall' | 'robot' | null;
}
export type RoofsWorld = World & { roofs: RoofsState };

export function createRoofs(character: CharacterId, block: Block, plan: RoofsPlan = 'standard'): RoofsWorld {
  const base = createWorld(character, []);
  const { player } = base;
  player.x = player.prevX = player.z = player.prevZ = 0;
  player.facing = Math.PI / 2;
  player.safeTicks = 0;
  const slow = plan === 'quiet' ? 0.55 : 1;
  const rollers = [...block.patrols, ...(plan === 'patrols' ? block.extra : [])]
    .map((p): Roller => ({ ...p, speed: p.speed * slow, id: base.nextId++, x: p.to, prevX: p.to, way: -1, flat: false }));
  return { ...base, roofs: {
    block, plan, y: 0, prevY: 0, vy: 0, onGround: true, heads: {}, boosts: 0, chances: ROOFS.chances, rollers,
    sinceGround: 0, sincePress: 99, pressed: false, safe: { x: 0, y: 0 }, lift: null, hurtBy: null, leaving: 0, placed: 0,
  } };
}

/** How hard the fans blow just now, from 0 to 1. */
export function gust({ roofs, tick }: RoofsWorld): number {
  const t = tick % ROOFS.gust.every;
  const since = t - (ROOFS.gust.every - ROOFS.gust.blows);
  return roofs.plan === 'gusts' && since > 0 ? Math.min(1, since / 20) : 0;
}

/** Advances the rooftops by one tick. The same inputs always give the same result. */
export function stepRoofs(world: RoofsWorld, input: Input): void {
  world.events = [];
  if (world.status !== 'running') return;
  world.tick++;
  const { roofs: r, player } = world;
  player.prevX = player.x;
  r.prevY = r.y;
  if (player.safeTicks > 0) player.safeTicks--;
  for (const roller of r.rollers) patrol(roller);
  // Holding the button is one press, not many.
  r.sincePress = input.dash && !r.pressed ? 0 : r.sincePress + 1;
  r.pressed = input.dash;
  if (r.lift) { ride(world); return; }

  const push = Math.abs(input.moveX) > 0.15 ? clamp(input.moveX * 1.15, -1, 1) : 0;
  if (push) player.facing = push > 0 ? Math.PI / 2 : -Math.PI / 2;
  player.x += (push * CHARACTERS[player.character].speed - gust(world) * ROOFS.gust.push) * DT;
  hitWalls(world);
  jump(world);
  fall(world);
  meetRollers(world);
  if (r.y < r.safe.y - ROOFS.fall) lose(world, 'fall');
  else if (r.onGround && player.x > r.block.goal) { world.status = 'won'; world.events.push({ type: 'landed', x: player.x, z: 0 }); }
}

function patrol(roller: Roller): void {
  roller.prevX = roller.x;
  if (roller.flat) return;
  roller.x += roller.way * roller.speed * DT;
  if (roller.x >= roller.to) roller.way = -1;
  if (roller.x <= roller.from) roller.way = 1;
}

/** Walls stop you, unless you only just missed the edge. */
function hitWalls({ roofs: r, player }: RoofsWorld): void {
  player.x = Math.max(player.x, r.block.roofs[0]!.from + 1);
  for (const roof of r.block.roofs) {
    if (r.y >= roof.y - 0.01 || player.x < roof.from - ROOFS.half || player.x > roof.to + ROOFS.half) continue;
    if (roof.y - r.y < ROOFS.ledge && r.vy <= 3) { r.y = roof.y; r.vy = 0; continue; }
    player.x = player.x < (roof.from + roof.to) / 2 ? roof.from - ROOFS.half : roof.to + ROOFS.half;
  }
}

/** On your feet the button jumps. In the air, a ghost appears under them and throws you up. */
function jump(world: RoofsWorld): void {
  const { roofs: r, player } = world;
  if (r.sincePress > ROOFS.early) return;
  if (r.onGround || r.sinceGround <= ROOFS.late) {
    r.vy = ROOFS.jump;
    r.onGround = false;
    r.sinceGround = 99;
    r.sincePress = 99;
    world.events.push({ type: 'hop', x: player.x, z: 0 });
  } else if (r.sincePress === 0 && r.boosts < GHOSTS_OUT && !aboutToLand(world)) {
    r.boosts++;
    r.sincePress = 99;
    r.vy = ROOFS.jump;
    leaveGhost(world, r);
    r.heads[world.ghosts[world.ghosts.length - 1]!.id] = r.y;
  }
}

/** Pressed a hair before landing: that is meant as an ordinary jump, so it never wastes a ghost. */
function aboutToLand({ roofs: r, player }: RoofsWorld): boolean {
  if (r.vy > -2) return false;
  const soon = r.y + r.vy * DT * 5 - 0.5 * ROOFS.gravity * (DT * 5) ** 2;
  return r.block.roofs.some((roof) => over(roof, player.x) && r.y >= roof.y && soon <= roof.y);
}

const over = (s: { from: number; to: number }, x: number) => x > s.from - ROOFS.half && x < s.to + ROOFS.half;

function fall(world: RoofsWorld): void {
  const { roofs: r, player } = world;
  const from = r.y;
  const before = r.vy;
  r.vy = Math.max(-ROOFS.fastest, r.vy - ROOFS.gravity * DT);
  r.y += ((before + r.vy) / 2) * DT;
  const crossed = (y: number) => r.vy <= 0 && from >= y - 0.02 && r.y <= y;
  const awning = r.block.awnings.find((a) => over(a, player.x) && crossed(a.y));
  if (awning) {
    r.y = awning.y;
    r.vy = ROOFS.awning;
    r.boosts = 0;
    r.onGround = false;
    r.sinceGround = 99;
    world.events.push({ type: 'boing', x: (awning.from + awning.to) / 2, z: 0 });
    return;
  }
  const roof = r.block.roofs.filter((s) => over(s, player.x) && crossed(s.y)).sort((a, b) => b.y - a.y)[0];
  const ghost = world.ghosts.find((g) => Math.abs(g.x - player.x) < ROOFS.ghost && crossed(r.heads[g.id]!));
  const floor = roof?.y ?? (ghost && r.heads[ghost.id]!);
  if (floor === undefined) { r.onGround = false; r.sinceGround++; return; }
  if (!r.onGround && before < -6) world.events.push({ type: 'thud', x: player.x, z: 0 });
  r.y = floor;
  r.vy = 0;
  r.onGround = true;
  r.sinceGround = 0;
  if (!roof) return;
  r.boosts = 0;
  // A step in from the edge, so nobody is put back on the very brink.
  r.safe = { x: clamp(player.x, roof.from + 0.8, roof.to - 0.8), y: roof.y };
}

function meetRollers(world: RoofsWorld): void {
  const { roofs: r, player } = world;
  for (const roller of r.rollers) {
    if (roller.flat || Math.abs(roller.x - player.x) > ROOFS.roller.half + ROOFS.half || r.y > roller.y + ROOFS.roller.tall || r.y < roller.y - 0.5) continue;
    // Coming down on top squashes it, however you got there.
    if (r.vy < 0 && r.prevY > roller.y + ROOFS.roller.tall * 0.45) {
      roller.flat = true;
      r.vy = ROOFS.stomp;
      r.boosts = 0;
      r.onGround = false;
      r.sinceGround = 99;
      world.events.push({ type: 'squashed', x: roller.x, z: 0 });
    } else if (player.safeTicks === 0) lose(world, 'robot');
  }
}

/** Nobody goes back to the start. A ghost stays as a step in the gap you fell into, and flies you back to the edge. */
function lose(world: RoofsWorld, to: 'fall' | 'robot'): void {
  const { roofs: r, player } = world;
  r.chances--;
  r.hurtBy = to;
  world.events.push({ type: to === 'fall' ? 'fellOff' : 'bonk', x: player.x, z: 0 });
  if (r.chances === 0) { world.status = 'dead'; return; }
  player.safeTicks = ROOFS.safe;
  if (to === 'robot') return;
  const gap = gapAt(r.block, player.x);
  if (gap) {
    const at = { x: player.x, y: r.y };
    player.x = clamp(player.x, gap.from + 0.9, gap.to - 0.9);
    leaveGhost(world, r);
    r.heads[world.ghosts[world.ghosts.length - 1]!.id] = Math.min(gap.left, gap.right);
    player.x = at.x;
  }
  r.lift = { ticks: 0, x: player.x, y: r.y };
}

/** The gap in the roofs at x, with the height on each side. */
export function gapAt({ roofs }: Block, x: number): { from: number; to: number; left: number; right: number } | null {
  for (let i = 0; i + 1 < roofs.length; i++) {
    const [a, b] = [roofs[i]!, roofs[i + 1]!];
    if (b.from - a.to > 1.8 && x > a.to - 0.5 && x < b.from + 0.5) return { from: a.to, to: b.from, left: a.y, right: b.y };
  }
  return null;
}

function ride(world: RoofsWorld): void {
  const { roofs: r, player } = world;
  const lift = r.lift!;
  const t = ++lift.ticks / ROOFS.lift;
  const smooth = t * t * (3 - 2 * t);
  player.x = lift.x + (r.safe.x - lift.x) * smooth;
  r.y = lift.y + (r.safe.y - lift.y) * smooth + Math.sin(t * Math.PI) * 1.4;
  if (t < 1) return;
  r.lift = null;
  r.y = r.safe.y;
  r.vy = 0;
  r.onGround = true;
  r.sinceGround = r.boosts = 0;
  r.sincePress = 99;
  player.safeTicks = ROOFS.safe;
}
