import { ARENA, CHARACTERS, ENEMIES, PLAYER, seconds, type CharacterId, type EnemyKind, type TacticId } from './config';
import { moveGhosts, movePlayer } from './crew';
import { distance } from './geometry';
import { moveRobots } from './robots';
import type { Actor, Bullet, Enemy, Input, Recording, World } from './types';
import { spawnsAt } from './waves';

const FRIENDLY_SHOT_RADIUS = 0.2;
const ROBOT_SHOT_RADIUS = 0.24;
const START = { x: 0, z: 3 };

export function createWorld(character: CharacterId, past: readonly Recording[], tactic: TacticId = 'standard'): World {
  let nextId = 1;
  const actor = (who: CharacterId, x: number, z: number): Actor => ({
    id: nextId++, character: who, x, z, prevX: x, prevZ: z, facing: Math.PI,
    hp: CHARACTERS[who].hp, gunCooldown: 0, dashTicks: 0, dashCooldown: 0,
    dashX: 0, dashZ: 0, safeTicks: seconds(1),
  });
  const player = actor(character, START.x, START.z);
  const ghosts = past
    .filter((r) => r.frames.length > 0)
    .map((recording) => ({ ...actor(recording.character, START.x, START.z), recording }));
  return {
    tick: 0, status: 'running', tactic, player, ghosts, enemies: [], bullets: [],
    recording: { character, frames: [] }, events: [], nextId,
  };
}

/** Advances the game by one tick. The same inputs always give the same result. */
export function step(world: World, input: Input): void {
  world.events = [];
  if (world.status !== 'running') return;
  world.tick++;
  spawnRobots(world);
  movePlayer(world, input);
  moveGhosts(world);
  moveRobots(world);
  moveBullets(world);
  bumpPlayer(world);
  removeBroken(world);
  if (world.status === 'running' && world.player.hp <= 0) world.status = 'dead';
}

export function bossOf(world: World): Enemy | null {
  return world.enemies.find((e) => e.kind === 'boss') ?? null;
}

function spawnRobots(world: World): void {
  for (const { kind, x, z } of spawnsAt(world.tick, world.tactic)) {
    world.enemies.push({
      id: world.nextId++, kind, x, z, prevX: x, prevZ: z, facing: 0,
      hp: ENEMIES[kind].hp, age: 0, hitAt: -Infinity,
    });
    if (kind === 'boss') world.events.push({ type: 'bossArrives' });
  }
}

function moveBullets(world: World): void {
  world.bullets = world.bullets.filter((b) => {
    b.prevX = b.x;
    b.prevZ = b.z;
    b.x += b.vx;
    b.z += b.vz;
    b.life--;
    const outside = Math.abs(b.x) > ARENA.halfWidth + 1 || Math.abs(b.z) > ARENA.halfDepth + 1;
    if (b.life <= 0 || outside) return false;
    return b.friendly ? !hitRobot(world, b) : !hitCrew(world, b);
  });
}

function hitRobot(world: World, b: Bullet): boolean {
  const robot = world.enemies.find(
    (e) => e.hp > 0 && distance(e, b) < ENEMIES[e.kind].radius + FRIENDLY_SHOT_RADIUS,
  );
  if (!robot) return false;
  robot.hp -= b.damage;
  robot.hitAt = world.tick;
  world.events.push({ type: 'spark', x: b.x, z: b.z });
  return true;
}

/** Ghosts can't be hurt, so they also work as shields. */
function hitCrew(world: World, b: Bullet): boolean {
  const reach = PLAYER.radius + ROBOT_SHOT_RADIUS;
  if (world.ghosts.some((g) => distance(g, b) < reach)) {
    world.events.push({ type: 'blocked', x: b.x, z: b.z });
    return true;
  }
  if (distance(world.player, b) >= reach) return false;
  return hurtPlayer(world, b.damage, b.from ?? 'roller');
}

function bumpPlayer(world: World): void {
  const touching = world.enemies.find(
    (e) => e.hp > 0 && distance(e, world.player) < ENEMIES[e.kind].radius + PLAYER.radius,
  );
  if (touching) hurtPlayer(world, 1, touching.kind);
}

function hurtPlayer(world: World, damage: number, by: EnemyKind): boolean {
  const p = world.player;
  if (p.dashTicks > 0 || p.safeTicks > 0) return false;
  p.hp -= damage;
  p.safeTicks = PLAYER.safeAfterHit;
  world.events.push({ type: 'hurt', x: p.x, z: p.z, by });
  return true;
}

function removeBroken(world: World): void {
  world.enemies = world.enemies.filter((e) => {
    if (e.hp > 0) return true;
    world.events.push({ type: 'broken', x: e.x, z: e.z, kind: e.kind });
    if (e.kind === 'boss') world.status = 'won';
    return false;
  });
}
