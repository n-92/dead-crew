import { describe, expect, it } from 'vitest';
import { ChaseRun } from '../../src/game/chase-run';
import { BOATS, CHASE, createChase, LANDLORD, landlordOf, ramTime, stepChase, type ChaseWorld, type ThingKind } from '../../src/sim/chase/chase';
import { LANES, LEGS, legFrom } from '../../src/sim/chase/course';
import { CHARACTER_IDS, type CharacterId } from '../../src/sim/config';
import type { Input } from '../../src/sim/types';
import { makeRider } from './chase-bot';

const still: Input = { moveX: 0, moveZ: 0, dash: false, aim: null };
const jump: Input = { ...still, dash: true };
const calm = legFrom({ name: 'Test', tip: '' }, Array.from({ length: 12 }, () => 'calm' as const));
const quiet = (who: CharacterId = 'mika') => { const w = createChase(who, calm); w.player.safeTicks = 0; return w; };
const put = (w: ChaseWorld, kind: ThingKind, ahead = 0) => {
  const { x, z } = w.player;
  w.chase.things.push({ id: w.nextId++, kind, x, z: z - ahead, prevX: x, prevZ: z - ahead, facing: 0, hp: kind === 'barrel' ? 4 : Infinity, speed: CHASE.scroll, vx: 0 });
};
const boat = (w: ChaseWorld, kind: 'skiff' | 'gunboat' | 'landlord', x: number, z: number, hp = BOATS[kind].hp) => {
  w.chase.boats.push({ id: w.nextId++, kind, x, z, prevX: x, prevZ: z, facing: 0, hp, age: 0, hitAt: -99, homeX: x, targetX: x, plan: 'standard' });
  return w.chase.boats.at(-1)!;
};
const run = (w: ChaseWorld, ticks: number, input: Input = still) => { const seen: string[] = []; for (let i = 0; i < ticks; i++) { stepChase(w, input); seen.push(...w.events.map((e) => e.type)); } return seen; };
/** Loses a ski, as three knocks would. */
const wipe = (w: ChaseWorld) => { w.player.hp = 1; w.player.safeTicks = 0; put(w, 'rock'); run(w, 1); w.chase.things = []; };

describe('riding', () => {
  it('stays on the water however hard you push', () => {
    const w = quiet();
    run(w, 200, { ...still, moveX: 1, moveZ: -1 });
    expect(w.player.x).toBe(CHASE.water.x);
    expect(w.player.z).toBe(CHASE.water.front);
  });
  it('gives the same result for the same inputs', () => {
    const play = () => { const w = createChase('juno', LEGS[1]!); const ride = makeRider(0.5, 3); while (w.status === 'running') stepChase(w, ride(w)); return JSON.stringify(w); };
    expect(play()).toBe(play());
  });
  it('is hurt by a rock, but sails over it in a jump', () => {
    const w = quiet();
    put(w, 'rock');
    expect(run(w, 1)).toContain('hurt');
    expect(w.player.hp).toBe(CHASE.hull - 1);
    const high = quiet();
    run(high, 1, jump);
    put(high, 'rock');
    expect(run(high, 20)).not.toContain('hurt');
  });
  it('lands on boats and sinks them, then can bounce on', () => {
    const w = quiet();
    run(w, 28, jump);
    boat(w, 'gunboat', w.player.x, w.player.z);
    const seen = run(w, 2);
    expect(seen).toContain('stomp');
    expect(seen).toContain('sunk');
    expect(w.chase.air).toBeGreaterThan(20);
    expect(w.player.hp).toBe(CHASE.hull);
  });
  it('picks up coins, even in the air', () => {
    const w = quiet();
    run(w, 5, jump);
    put(w, 'coin');
    run(w, 1);
    expect(w.chase.coins).toBe(1);
  });
});

describe('losing a ski', () => {
  it('leaves a ghost in that lane, and you ride on from the same spot', () => {
    const w = quiet();
    run(w, 40, { ...still, moveX: 1 });
    w.chase.vx = 0;
    const { x, z } = w.player;
    const { gone } = w.chase;
    wipe(w);
    expect(w.status).toBe('running');
    expect([w.player.x, w.player.z]).toEqual([x, z]);
    expect(w.chase.gone).toBeGreaterThan(gone);
    expect(w.player.hp).toBe(CHASE.hull);
    expect(w.chase.lives).toBe(CHASE.lives - 1);
    run(w, 120, { ...still, moveX: -1 });
    expect(w.ghosts.map((g) => [g.x, g.z])).toEqual([[x, z]]);
  });
  it('gives you a ghost that shoots, blocks shots and shoulders boats aside', () => {
    const w = quiet();
    wipe(w);
    run(w, 60, { ...still, moveX: -1 });
    const ghost = w.ghosts[0]!;
    const target = boat(w, 'gunboat', ghost.x + 4, ghost.z - 9);
    run(w, 60, { ...still, moveX: -1 });
    expect(target.hp).toBeLessThan(BOATS.gunboat.hp);
    w.bullets = [{ id: 999, x: ghost.x, z: ghost.z - 1, prevX: 0, prevZ: 0, facing: 0, friendly: false, from: 'popper', damage: 1, vx: 0, vz: 0.1, life: 50 }];
    expect(run(w, 5)).toContain('blocked');
    w.chase.boats = [];
    boat(w, 'skiff', ghost.x, ghost.z - 1);
    expect(run(w, 10)).toContain('sunk');
  });
  it('knocks coins loose, which can be caught again', () => {
    const w = quiet();
    w.chase.coins = 10;
    put(w, 'rock');
    run(w, 1);
    expect(w.chase.coins).toBe(10 - CHASE.spill);
    expect(w.chase.things.filter((t) => t.kind === 'coin')).toHaveLength(CHASE.spill);
  });
  it('takes the ghosts, and three fresh skis, into the next leg', () => {
    const chase = new ChaseRun();
    chase.start('mika');
    wipe(chase.world!);
    chase.world!.status = 'won';
    chase.nextRoom();
    expect(chase.world!.ghosts).toHaveLength(1);
    expect(chase.world!.chase.lives).toBe(CHASE.lives);
    chase.restart();
    expect(chase.world!.ghosts).toHaveLength(0);
  });
  it('ends the leg only with the third ski', () => {
    const w = quiet();
    wipe(w); wipe(w);
    expect(w.status).toBe('running');
    expect(w.ghosts).toHaveLength(2);
    wipe(w);
    expect(w.status).toBe('dead');
    expect(w.chase.lost).toBe('sunk');
  });
});

describe('the Landlord’s boat', () => {
  const fight = () => { const w = createChase('mika', LEGS[2]!); w.chase.gone = LEGS[2]!.fight!; w.chase.nextRow = 999; stepChase(w, still); return w; };
  it('is hurt far more by a landing than by a shot, and throws you back', () => {
    const w = fight();
    const boss = landlordOf(w)!;
    Object.assign(boss, { x: 0, z: -7.2, age: LANDLORD.arrives });
    Object.assign(w.player, { x: 0, z: -5.4, safeTicks: 0 });
    Object.assign(w.chase, { air: 10, jump: CHASE.jump, thrown: 0 });
    stepChase(w, still);
    expect(boss.hp).toBe(BOATS.landlord.hp - CHASE.stomp);
    const { z } = w.player;
    run(w, 15);
    expect(w.player.z).toBeGreaterThan(z + 2);
  });
  it('only shoves you when you brush it, unless he is ramming', () => {
    const w = fight();
    Object.assign(landlordOf(w)!, { x: 0, z: -7.2, age: LANDLORD.arrives });
    Object.assign(w.player, { x: 0, z: -5.4, safeTicks: 0 });
    stepChase(w, still);
    expect(w.player.hp).toBe(CHASE.hull);
    expect(w.chase.thrown).toBeGreaterThan(0);
  });
  it('comes down one lane that is fixed early enough to leave', () => {
    const w = fight();
    w.player.z = 5;
    let warned = 0;
    let lane: number | null = null;
    for (let i = 0; i < 900 && w.status === 'running'; i++) {
      w.player.hp = 3;
      stepChase(w, still);
      const boss = landlordOf(w)!;
      const t = ramTime(boss);
      if (t !== null && t < LANDLORD.ram.warn) { warned++; lane ??= boss.targetX; expect(boss.targetX).toBe(lane); expect(boss.z).toBeLessThan(w.player.z - 6); }
      if (t === null && lane !== null) break;
    }
    expect(warned).toBeGreaterThan(50);
  });
  it('wins the leg when it sinks, and pays more the sooner that is', () => {
    const early = fight();
    landlordOf(early)!.hp = 0;
    stepChase(early, still);
    const late = fight();
    late.chase.gone += 300;
    landlordOf(late)!.hp = 0;
    stepChase(late, still);
    expect([early.status, late.status]).toEqual(['won', 'won']);
    expect(early.chase.bonus.early).toBeGreaterThan(late.chase.bonus.early + 25);
  });
  it('is lost if he reaches the harbour', () => {
    const w = fight();
    w.chase.gone = w.chase.leg.length;
    stepChase(w, still);
    expect([w.status, w.chase.lost]).toEqual(['dead', 'away']);
  });
});

describe('the course', () => {
  it('never closes the water except where it can be jumped', () => {
    for (const leg of LEGS) for (const row of leg.rows) {
      const rocks = row.filter((t) => t.mark === 'rock').length;
      expect(rocks).toBeLessThan(LANES - 2);
      if (row.filter((t) => t.mark === 'rock' || t.mark === 'buoy').length === LANES) expect(rocks).toBe(0);
    }
  });
  // Whole first tries, from doing nothing to riding well. Trying again only repeats the leg you lost.
  const tries = (who: CharacterId, skill: number | null) => Array.from({ length: skill === null ? 1 : 30 }, (_, i) => {
    const chase = new ChaseRun();
    chase.start(who);
    const ride = makeRider(skill ?? 0, i + 1);
    while (chase.phase === 'playing' && chase.world!.status !== 'dead') {
      chase.tick(skill === null ? still : ride(chase.world!));
      if (chase.world!.status === 'won') chase.nextRoom();
    }
    return chase;
  });
  const wins = (runs: ChaseRun[]) => runs.filter((r) => r.phase === 'won');
  it.each(CHARACTER_IDS)('can’t be won by %s without touching the controls', (who) => {
    const [idle] = tries(who, null);
    expect(idle!.phase).toBe('playing');
    expect(idle!.room).toBe(2);
  });
  it.each(CHARACTER_IDS)('lets a clumsy %s win sometimes, and a good one nearly always and with more coins', (who) => {
    const [clumsy, good] = [tries(who, 0), tries(who, 0.9)];
    expect(clumsy.filter((r) => r.room >= 2).length / 30).toBeGreaterThan(0.9);
    expect(wins(clumsy).length / 30).toBeGreaterThan(0.2);
    expect(wins(good).length / 30).toBeGreaterThan(0.8);
    const coins = (runs: ChaseRun[]) => wins(runs).reduce((sum, r) => sum + r.coins, 0) / wins(runs).length;
    expect(coins(good)).toBeGreaterThan(coins(clumsy) + 20);
  });
});

it('adds up the coins of all three legs once', () => {
  const chase = new ChaseRun();
  chase.start('juno');
  for (const more of [5, 7, 9]) { chase.world!.chase.coins = more; chase.world!.status = 'won'; chase.nextRoom(); }
  expect(chase.phase).toBe('won');
  expect(chase.coins).toBe(21);
  chase.start('juno');
  chase.world!.chase.coins = 4;
  chase.restart();
  expect(chase.coins).toBe(0);
});
