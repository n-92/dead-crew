import { describe, expect, it } from 'vitest';
import { NightRun } from '../../src/game/night-run';
import { floorFrom, type Floor } from '../../src/sim/night/floor';
import { FLOORS } from '../../src/sim/night/floors';
import { createNight, isBusy, isHidden, NIGHT, stepNight, type NightWorld } from '../../src/sim/night/night';
import { isLit, rayLength, TORCH, willBeSeen } from '../../src/sim/night/sight';
import type { Input } from '../../src/sim/types';
import { canSneakAlone, findPlan, followPlan } from './night-walk';

const STILL: Input = { moveX: 0, moveZ: 0, dash: false, aim: null };
const HOLD: Input = { ...STILL, dash: true };
const EAST = Math.PI / 2;

/** One long hall with a wall across part of it and a guard who stands still, looking east. */
const HALL = floorFrom({ name: 'Hall', tip: '' }, [[[8, 7, 'e', 1000]]], `
  #####################EE###
  #........................#
  #........................#
  #........................#
  #........................#
  #...........#............#
  #...........#............#
  #........................#
  #........................#
  #........................#
  #........................#
  #........................#
  #........................#
  #.S...................D..#
  #........................#
  ##########################
`);

const steps = (world: NightWorld, count: number, input = STILL) => {
  const seen: string[] = [];
  for (let i = 0; i < count; i++) { stepNight(world, input); seen.push(...world.events.map((e) => e.type)); }
  return seen;
};
const put = (world: NightWorld, x: number, z: number) => { Object.assign(world.player, { x, z, prevX: x, prevZ: z }); };
const hall = () => {
  const world = createNight('juno', HALL);
  return { world, guard: world.night.guards[0]! };
};
/** Leaves a ghost in the light, then steps out of it, as a player would. */
const leaveDecoy = (world: NightWorld) => {
  const { x, z } = world.night.guards[0]!;
  put(world, x + 4, z);
  steps(world, NIGHT.hold, HOLD);
  put(world, HALL.start.x, HALL.start.z);
  return world.ghosts[0]!;
};

describe('torches', () => {
  it('light a cone as far as the torch reaches, and no further', () => {
    const { world: { night: { floor } }, guard } = hall();
    const at = (far: number, angle: number) => ({ x: guard.x + Math.sin(angle) * far, z: guard.z + Math.cos(angle) * far });
    expect(isLit(floor, guard, at(TORCH.reach - 0.1, EAST - 0.3))).toBe(true);
    expect(isLit(floor, guard, at(TORCH.reach + 0.1, EAST - 0.3))).toBe(false);
    expect(isLit(floor, guard, at(3, EAST + TORCH.half - 0.02))).toBe(true);
    expect(isLit(floor, guard, at(3, EAST + TORCH.half + 0.02))).toBe(false);
    expect(isLit(floor, guard, at(3, -EAST))).toBe(false);
  });

  it('stop at walls', () => {
    const { world: { night: { floor } }, guard } = hall();
    const from = { x: guard.x, z: guard.z - 1.5 };
    expect(rayLength(floor, from, EAST, TORCH.reach)).toBeLessThan(5);
    expect(isLit(floor, { ...from, facing: EAST }, { x: from.x + 5.5, z: from.z })).toBe(false);
  });
});

describe('being seen', () => {
  it('needs half a second in the light, and stepping out in time gets you off', () => {
    const { world, guard } = hall();
    put(world, guard.x + 4, guard.z);
    expect(steps(world, NIGHT.spotted - 2)).toEqual(['spotted']);
    put(world, guard.x - 4, guard.z);
    expect(steps(world, 120)).toEqual([]);
    expect(guard.alert).toBe(0);
    expect(world.night.chances).toBe(NIGHT.chances);
  });

  it('is instant when you bump into a guard, even from behind, and they turn to face you', () => {
    const { world, guard } = hall();
    put(world, guard.x - NIGHT.touch + 0.1, guard.z);
    expect(steps(world, 1)).toContain('caught');
    expect(world.night.bumped).toBe(true);
    steps(world, NIGHT.gasp - 1);
    expect(Math.abs(guard.facing % (Math.PI * 2))).toBeCloseTo(EAST);
    expect(Math.sin(guard.facing)).toBeCloseTo(-1);
  });

  it('never happens on the mat you start on', () => {
    const { world, guard } = hall();
    const { start } = world.night.floor;
    Object.assign(guard, { x: start.x + 3, z: start.z, facing: -EAST });
    expect(isHidden(world)).toBe(true);
    expect(steps(world, 300)).not.toContain('spotted');
  });

  it('costs a chance, drops the deed where you stood, and leaves a ghost that keeps the guard busy', () => {
    const { world, guard } = hall();
    world.night.hasDeed = true;
    put(world, guard.x + 4, guard.z);
    steps(world, NIGHT.spotted + NIGHT.gasp + 1);
    const { night, player, ghosts } = world;
    expect(night.chances).toBe(NIGHT.chances - 1);
    expect(night.hasDeed).toBe(false);
    expect(night.deed).toEqual({ x: guard.x + 4, z: guard.z });
    expect({ x: player.x, z: player.z }).toEqual({ x: night.floor.start.x, z: night.floor.start.z });
    expect(ghosts).toHaveLength(1);
    expect(isBusy(guard)).toBe(true);
  });

  it('ends the floor the third time', () => {
    const { world, guard } = hall();
    for (let i = 0; i < NIGHT.chances; i++) {
      expect(world.status).toBe('running');
      Object.assign(guard, { mood: 'patrol', alert: 0 });
      put(world, guard.x, guard.z);
      steps(world, NIGHT.gasp + 2);
    }
    expect(world.status).toBe('dead');
  });
});

describe('ghosts', () => {
  it('stay where you leave them, and you walk on from the same spot', () => {
    const { world } = hall();
    put(world, 5, 5);
    steps(world, NIGHT.hold, HOLD);
    expect(world.ghosts).toHaveLength(1);
    expect(world.player).toMatchObject({ x: 5, z: 5 });
  });

  it('draw a guard over, hold them for a while, and then come back to you', () => {
    const { world, guard } = hall();
    const ghost = leaveDecoy(world);
    const events = steps(world, 60 * 3);
    expect(events).toContain('lured');
    expect(events).not.toContain('caught');
    expect(guard.mood).toBe('staring');
    expect(Math.hypot(guard.x - ghost.x, guard.z - ghost.z)).toBeLessThanOrEqual(NIGHT.stareFrom);
    expect(steps(world, NIGHT.stare)).toEqual(expect.arrayContaining(['ghostGone', 'shrug']));
    expect(world.ghosts).toHaveLength(0);
    steps(world, 60 * 6);
    expect(guard.mood).toBe('patrol');
    expect(guard).toMatchObject({ x: HALL.guards[0]![0]!.x, z: HALL.guards[0]![0]!.z });
  });

  it('make the guard harmless: you can stand right in the light', () => {
    const { world, guard } = hall();
    leaveDecoy(world);
    steps(world, 60 * 3);
    put(world, guard.x + 0.5, guard.z);
    expect(steps(world, 60)).toEqual([]);
  });

  it('leave time to get away: a guard who has just stopped staring cannot catch you yet', () => {
    const { world, guard } = hall();
    const ghost = leaveDecoy(world);
    while (world.ghosts.includes(ghost)) steps(world, 1);
    put(world, guard.x + 0.5, guard.z);
    expect(isBusy(guard)).toBe(true);
    expect(steps(world, NIGHT.dazed)).not.toContain('caught');
    expect(isBusy(guard)).toBe(false);
    expect(steps(world, 2)).toContain('caught');
  });

  it('call the oldest one back when you leave a third', () => {
    const { world } = hall();
    const ids: number[] = [];
    for (const x of [-10, -5, 0]) {
      put(world, x, 5);
      steps(world, NIGHT.hold, HOLD);
      ids.push(world.ghosts[world.ghosts.length - 1]!.id);
      steps(world, 5);
    }
    expect(world.ghosts.map((g) => g.id)).toEqual(ids.slice(1));
  });
});

describe.each(FLOORS.map((floor) => [floor.name, floor] as [string, Floor]))('%s', (_, floor) => {
  it('cannot be crossed without a ghost', () => { expect(canSneakAlone(floor)).toBe(false); }, 30_000);

  it.each(['juno', 'mika'] as const)('can be finished by %s without being caught', (who) => {
    for (const wait of [0, 200]) {
      const plan = findPlan(who, floor, wait);
      expect(plan, `after waiting ${wait}`).not.toBeNull();
      const world = createNight(who, floor);
      const next = followPlan(plan!);
      for (let i = 0; i < 60 * 60 && world.status === 'running'; i++) stepNight(world, next());
      expect(world.status).toBe('won');
      expect(world.night.chances).toBe(NIGHT.chances);
    }
  }, 30_000);

  it.each(['brisk', 'doubters', 'tired'] as const)('still needs a ghost, and can still be finished, when the guards are told to be %s', (orders) => {
    // Faster or slower rounds change the gaps. Shorter stares only matter once there is a ghost.
    if (orders !== 'doubters') expect(canSneakAlone(floor, 60, orders)).toBe(false);
    for (const who of ['juno', 'mika'] as const) {
      const world = createNight(who, floor, orders);
      const next = followPlan(findPlan(who, floor, 0, undefined, orders)!);
      for (let i = 0; i < 60 * 60 && world.status === 'running'; i++) stepNight(world, next());
      expect(world.status).toBe('won');
      expect(world.night.chances).toBe(NIGHT.chances);
    }
  }, 60_000);

  it('never catches somebody who stays on the mat', () => {
    const world = createNight('juno', floor);
    expect(steps(world, 60 * 90)).not.toContain('caught');
  });
});

describe('the marked spot on the first floor', () => {
  const floor = FLOORS[0]!;
  it('is somewhere the guard will look, unlike the mat', () => {
    expect(willBeSeen(floor, floor.spot!)).toBe(true);
    expect(willBeSeen(floor, floor.start)).toBe(false);
  });

  it('works soon after a ghost is left there', () => {
    for (const wait of [0, 150, 300, 450]) {
      const world = createNight('juno', floor);
      steps(world, wait);
      world.ghosts.push({ id: 999, character: 'juno', ...floor.spot!, prevX: 0, prevZ: 0 } as never);
      expect(steps(world, 60 * 10)).toContain('lured');
    }
  });
});

describe('a night', () => {
  it('counts the times you were caught, offers a skip after three tries, and ends after the last floor', () => {
    const run = new NightRun();
    run.start('mika');
    for (let i = 0; i < 3; i++) {
      const world = run.world!;
      const guard = world.night.guards[0]!;
      put(world, guard.x, guard.z);
      run.tick(STILL);
      expect(run.chances.left).toBe(NIGHT.chances - 1);
      expect(run.canSkip).toBe(false);
      run.restart();
    }
    expect(run.caught).toBe(3);
    expect(run.chances.left).toBe(NIGHT.chances);
    for (let i = 1; i < FLOORS.length; i++) { run.tries = 3; run.skip(); expect(run.room).toBe(i); }
    run.nextRoom();
    expect(run.phase).toBe('won');
    run.start('juno');
    expect(run).toMatchObject({ caught: 0, room: 0, skipped: 0 });
  });
});
