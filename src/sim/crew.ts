import { CHARACTERS, ENEMIES, PLAYER, TICKS_PER_SECOND, type EnemyKind } from './config';
import { angleTo, distance, keepInArena, nearest } from './geometry';
import type { Actor, Frame, Ghost, Input, World } from './types';

const DT = 1 / TICKS_PER_SECOND;

/** The direction being pushed, never faster than full speed on a diagonal. Null when standing still. */
export function heading(input: Input): { x: number; z: number } | null {
  const length = Math.hypot(input.moveX, input.moveZ);
  if (length <= 0.05) return null;
  const scale = length > 1 ? 1 / length : 1;
  return { x: input.moveX * scale, z: input.moveZ * scale };
}

export function movePlayer(world: World, input: Input): void {
  const p = world.player;
  p.prevX = p.x;
  p.prevZ = p.z;
  if (p.dashCooldown > 0) p.dashCooldown--;
  if (p.safeTicks > 0) p.safeTicks--;

  const go = heading(input);

  if (input.dash && p.dashCooldown === 0) {
    const angle = go ? Math.atan2(go.x, go.z) : p.facing;
    p.dashX = Math.sin(angle);
    p.dashZ = Math.cos(angle);
    p.dashTicks = PLAYER.dashTicks;
    p.dashCooldown = PLAYER.dashCooldown;
    world.events.push({ type: 'dash', x: p.x, z: p.z });
  }

  if (p.dashTicks > 0) {
    p.dashTicks--;
    p.x += p.dashX * PLAYER.dashSpeed * DT;
    p.z += p.dashZ * PLAYER.dashSpeed * DT;
  } else if (go) {
    const speed = CHARACTERS[p.character].speed;
    p.x += go.x * speed * DT;
    p.z += go.z * speed * DT;
    p.facing = Math.atan2(go.x, go.z);
  }
  keepInArena(p, PLAYER.radius);
  shoot(world, p, input.aim, false);

  world.recording.frames.push({
    x: p.x, z: p.z, facing: p.facing, aim: input.aim, dashing: p.dashTicks > 0,
  });
}

/**
 * Ghosts repeat their old movement exactly. Shots the player aimed by hand are
 * repeated too, but automatic shots pick a fresh target, because the robots
 * may be somewhere else this time.
 */
export function moveGhosts(world: World): void {
  const index = world.tick - 1;
  world.ghosts = world.ghosts.filter((g) => {
    const frame = g.recording.frames[index];
    if (!frame) {
      world.events.push({ type: 'ghostGone', x: g.x, z: g.z, character: g.character });
      return false;
    }
    replay(world, g, frame);
    return true;
  });
}

function replay(world: World, g: Ghost, frame: Frame): void {
  follow(g, frame);
  g.dashTicks = frame.dashing ? 1 : 0;
  shoot(world, g, frame.aim, true);
}

/** Puts a ghost where its old life was at this moment. */
function follow(g: Ghost, frame: Frame): void {
  g.prevX = g.x;
  g.prevZ = g.z;
  g.x = frame.x;
  g.z = frame.z;
  g.facing = frame.facing;
}

function shoot(world: World, actor: Actor, aim: number | null, ghost: boolean): void {
  if (actor.gunCooldown > 0) actor.gunCooldown--;
  const { weapon } = CHARACTERS[actor.character];

  let angle = aim;
  if (angle === null) {
    const inRange = world.enemies.filter(
      (e) => distance(actor, e) - ENEMIES[e.kind].radius <= weapon.range,
    );
    const target = nearest(actor, inRange);
    if (!target) return;
    angle = angleTo(actor, target);
  }
  actor.facing = angle;
  if (actor.gunCooldown > 0) return;

  actor.gunCooldown = weapon.cooldown;
  for (let i = 0; i < weapon.pellets; i++) {
    const offset = weapon.pellets === 1 ? 0 : (i / (weapon.pellets - 1) - 0.5) * weapon.spread;
    fire(world, actor.x, actor.z, angle + offset, weapon.speed, weapon.range, weapon.damage, null);
  }
  world.events.push({ type: 'shot', x: actor.x, z: actor.z, character: actor.character, ghost });
}

export function fire(
  world: World, x: number, z: number, angle: number,
  speed: number, range: number, damage: number, from: EnemyKind | null,
): void {
  world.bullets.push({
    id: world.nextId++, x, z, prevX: x, prevZ: z, facing: angle, friendly: from === null, from, damage,
    vx: Math.sin(angle) * speed * DT,
    vz: Math.cos(angle) * speed * DT,
    life: Math.ceil((range / speed) * TICKS_PER_SECOND),
  });
}
