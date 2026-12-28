import { BOSS, ENEMIES, POPPER, seconds, TACTICS, TICKS_PER_SECOND, type EnemyKind } from './config';
import { fire } from './crew';
import { angleTo, distance, keepInArena, nearest } from './geometry';
import type { Enemy, World } from './types';

const DT = 1 / TICKS_PER_SECOND;
const SHOT_RANGE = 30;

type Brain = (world: World, robot: Enemy) => void;

/** To add a robot: add its numbers to ENEMIES and its behaviour here. */
const BRAINS: Record<EnemyKind, Brain> = {
  roller(world, robot) {
    walk(robot, faceTarget(world, robot), ENEMIES.roller.speed);
  },

  popper(world, robot) {
    const target = findTarget(world, robot);
    const gap = distance(robot, target);
    robot.facing = angleTo(robot, target);
    if (gap > POPPER.keepAway + 0.5) walk(robot, robot.facing, ENEMIES.popper.speed);
    else if (gap < POPPER.keepAway - 0.5) walk(robot, robot.facing + Math.PI, ENEMIES.popper.speed);
    if (robot.age % POPPER.reload === POPPER.reload - 1) {
      fire(world, robot.x, robot.z, robot.facing, POPPER.shotSpeed, SHOT_RANGE, 1, 'popper');
    }
  },

  boss(world, robot) {
    const tactic = TACTICS[world.tactic];
    const target = tactic.ignoresGhosts ? world.player : findTarget(world, robot);
    const t = robot.age % BOSS.cycle;
    const angry = robot.hp < ENEMIES.boss.hp * BOSS.angryBelow;

    // The charge direction locks when the wind-up starts, so it can be dodged.
    const charge = chargeTime(world, robot);
    if (charge !== null) {
      if (charge === 0) {
        robot.facing = angleTo(robot, target);
        world.events.push({ type: 'bossWindup' });
      }
      if (charge >= BOSS.windup) walk(robot, robot.facing, BOSS.chargeSpeed);
      return;
    }
    robot.facing = angleTo(robot, target);
    walk(robot, robot.facing, ENEMIES.boss.speed);

    for (const [at, move] of tactic.moves) {
      if (t !== seconds(at)) continue;
      if (move === 'fan') {
        const shots = angry ? 7 : 5;
        for (let i = 0; i < shots; i++) bossShot(world, robot, robot.facing + (i - (shots - 1) / 2) * 0.24);
      } else if (move === 'ring') {
        const shots = angry ? 20 : 14;
        for (let i = 0; i < shots; i++) bossShot(world, robot, robot.facing + ((i + 0.5) / shots) * Math.PI * 2);
      }
    }
  },
};

/** Ticks since the current charge began (wind-up included), or null when not charging. */
function chargeTime(world: World, robot: Enemy): number | null {
  const t = robot.age % BOSS.cycle;
  for (const [at, move] of TACTICS[world.tactic].moves) {
    const since = t - seconds(at);
    if (move === 'charge' && since >= 0 && since < BOSS.windup + BOSS.charge) return since;
  }
  return null;
}

/** True while the boss is about to charge, so the view can show a warning. */
export function bossIsWindingUp(world: World, robot: Enemy): boolean {
  const time = robot.kind === 'boss' ? chargeTime(world, robot) : null;
  return time !== null && time < BOSS.windup;
}

export function moveRobots(world: World): void {
  for (const robot of world.enemies) {
    robot.prevX = robot.x;
    robot.prevZ = robot.z;
    BRAINS[robot.kind](world, robot);
    robot.age++;
  }
  spreadOut(world.enemies);
  for (const robot of world.enemies) keepInArena(robot, ENEMIES[robot.kind].radius);
}

/** Robots chase whoever is closest, ghosts included, so a past life can be a decoy. */
const findTarget = (world: World, robot: Enemy) =>
  nearest(robot, [world.player, ...world.ghosts]) ?? world.player;

function faceTarget(world: World, robot: Enemy): number {
  robot.facing = angleTo(robot, findTarget(world, robot));
  return robot.facing;
}

function walk(robot: Enemy, angle: number, speed: number): void {
  robot.x += Math.sin(angle) * speed * DT;
  robot.z += Math.cos(angle) * speed * DT;
}

function bossShot(world: World, robot: Enemy, angle: number): void {
  fire(world, robot.x, robot.z, angle, BOSS.shotSpeed, SHOT_RANGE, 1, 'boss');
}

function spreadOut(robots: Enemy[]): void {
  for (let i = 0; i < robots.length; i++) {
    for (let j = i + 1; j < robots.length; j++) {
      const a = robots[i]!;
      const b = robots[j]!;
      const overlap = ENEMIES[a.kind].radius + ENEMIES[b.kind].radius - distance(a, b);
      if (overlap <= 0) continue;
      const angle = angleTo(a, b);
      const aShare = a.kind === 'boss' ? 0 : b.kind === 'boss' ? 1 : 0.5;
      a.x -= Math.sin(angle) * overlap * aShare;
      a.z -= Math.cos(angle) * overlap * aShare;
      b.x += Math.sin(angle) * overlap * (1 - aShare);
      b.z += Math.cos(angle) * overlap * (1 - aShare);
    }
  }
}
