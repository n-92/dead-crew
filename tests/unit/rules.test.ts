import { describe, expect, it } from 'vitest';
import { Session } from '../../src/game/session';
import { ARENA, BOSS, CHARACTERS, ENEMIES, PLAYER, seconds, TACTIC_IDS, TACTICS } from '../../src/sim/config';
import type { Enemy, Input, World } from '../../src/sim/types';
import { bossIsWindingUp } from '../../src/sim/robots';
import { bossOf, createWorld, step } from '../../src/sim/world';
import { makeBot, playAttempt } from './bot';

const STILL: Input = { moveX: 0, moveZ: 0, dash: false, aim: null };
const RIGHT: Input = { ...STILL, moveX: 1 };
const run = (w: World, ticks: number, input: Input = STILL) => { for (let i = 0; i < ticks; i++) step(w, input); };
const robot = (x: number, z: number, extra: Partial<Enemy> = {}): Enemy => ({
  id: 999, kind: 'roller', x, z, prevX: x, prevZ: z, facing: 0, hp: ENEMIES.roller.hp, age: 0, hitAt: -1, ...extra,
});
const robotShot = (x: number, z: number) => ({
  id: 998, x, z, prevX: x, prevZ: z, facing: 0, friendly: false, from: 'popper' as const, vx: 0, vz: 0, life: 10, damage: 1,
});

describe('player', () => {
  it('stays inside the arena', () => {
    const w = createWorld('mika', []);
    w.player.hp = 99;
    run(w, 240, RIGHT);
    expect(w.player.x).toBeCloseTo(ARENA.halfWidth - PLAYER.radius);
  });

  it('is not faster diagonally', () => {
    const a = createWorld('mika', []);
    const b = createWorld('mika', []);
    run(a, 20, RIGHT);
    run(b, 20, { ...STILL, moveX: 1, moveZ: 1 });
    expect(Math.hypot(b.player.x, b.player.z - 3)).toBeCloseTo(a.player.x);
  });

  it('dashes, then has to wait before dashing again', () => {
    const w = createWorld('juno', []);
    let dashes = 0;
    for (let i = 0; i < PLAYER.dashCooldown + 1; i++) {
      step(w, { ...RIGHT, dash: true });
      dashes += w.events.filter((e) => e.type === 'dash').length;
    }
    expect(dashes).toBe(2);
  });

  it('takes one hit, then is safe for a moment', () => {
    const w = createWorld('juno', []);
    w.player.safeTicks = 0;
    w.enemies.push(robot(0, 3, { hp: 999 }));
    run(w, 10);
    expect(w.player.hp).toBe(CHARACTERS.juno.hp - 1);
  });

  it('cannot be hurt while dashing', () => {
    const w = createWorld('juno', []);
    w.player.safeTicks = 0;
    w.player.dashTicks = 5;
    w.bullets.push(robotShot(0, 3));
    step(w, STILL);
    expect(w.player.hp).toBe(CHARACTERS.juno.hp);
  });
});

describe('shooting', () => {
  it('automatically aims at the nearest robot in range', () => {
    const w = createWorld('mika', []);
    w.enemies.push(robot(5, 3), robot(-8, 3));
    step(w, STILL);
    expect(w.bullets[0]!.vx).toBeGreaterThan(0);
  });

  it('holds fire when nothing is in range', () => {
    const w = createWorld('juno', []);
    w.enemies.push(robot(12, 3));
    step(w, STILL);
    expect(w.bullets).toHaveLength(0);
  });

  it('follows the player when they aim by hand', () => {
    const w = createWorld('mika', []);
    w.enemies.push(robot(5, 3));
    step(w, { ...STILL, aim: -Math.PI / 2 });
    expect(w.bullets[0]!.vx).toBeLessThan(0);
  });
});

describe('ghosts', () => {
  it('repeat the old movement exactly, even when the new life is different', () => {
    const first = createWorld('mika', []);
    const bot = makeBot(0.8, 3);
    for (let i = 0; i < 400 && first.status === 'running'; i++) step(first, bot(first));
    const second = createWorld('juno', [first.recording]);
    second.player.hp = 99;
    for (const frame of first.recording.frames) {
      step(second, RIGHT);
      expect(second.ghosts[0]).toMatchObject({ x: frame.x, z: frame.z });
    }
  });

  it('leave when their recording ends', () => {
    const w = createWorld('juno', [{ character: 'mika', frames: [{ x: 0, z: 0, facing: 0, aim: null, dashing: false }] }]);
    step(w, STILL);
    expect(w.ghosts).toHaveLength(1);
    step(w, STILL);
    expect(w.ghosts).toHaveLength(0);
    expect(w.events).toContainEqual(expect.objectContaining({ type: 'ghostGone' }));
  });

  it('shoot robots, distract them and block shots', () => {
    const frames = Array.from({ length: 60 }, () => ({ x: -8, z: 3, facing: 0, aim: null, dashing: false }));
    const w = createWorld('juno', [{ character: 'mika', frames }]);
    w.enemies.push(robot(-5, 3, { hp: 999 }));
    w.bullets.push(robotShot(-8, 3));
    step(w, STILL);
    expect(w.events.some((e) => e.type === 'shot' && e.ghost)).toBe(true);
    expect(w.events.some((e) => e.type === 'blocked')).toBe(true);
    expect(w.enemies[0]!.x).toBeLessThan(-5);
  });
});

describe('robots', () => {
  it('arrive at the same times and places every life', () => {
    const arrivals = () => {
      const w = createWorld('juno', []);
      const seen: string[] = [];
      for (let i = 0; i < seconds(40); i++) {
        w.player.hp = 99;
        const before = new Set(w.enemies.map((e) => e.id));
        step(w, i % 90 < 45 ? RIGHT : STILL);
        for (const e of w.enemies) if (!before.has(e.id)) seen.push(`${w.tick} ${e.kind}`);
      }
      return seen;
    };
    expect(arrivals()).toEqual(arrivals());
    expect(arrivals()).toContain(`${BOSS.arrives} boss`);
  });
});

describe('boss plans', () => {
  it.each(TACTIC_IDS)('%s: every charge comes with a full warning', (tactic) => {
    const w = createWorld('mika', [], tactic);
    let warned = 0;
    let warnings = 0;
    for (let i = 0; i < BOSS.arrives + BOSS.cycle; i++) {
      w.player.hp = 99;
      const before = bossOf(w);
      const winding = before !== undefined && before !== null && bossIsWindingUp(w, before);
      step(w, STILL);
      const boss = bossOf(w);
      if (!boss) continue;
      const jump = Math.hypot(boss.x - boss.prevX, boss.z - boss.prevZ) * 60;
      if (jump > BOSS.chargeSpeed * 0.9) expect(warned).toBeGreaterThanOrEqual(BOSS.windup);
      else if (winding) { if (warned === 0) warnings++; warned++; }
      else warned = 0;
    }
    expect(warnings).toBe(TACTICS[tactic].moves.filter(([, move]) => move === 'charge').length);
  });

  it('hunter ignores ghosts, and guards arrive with the boss', () => {
    const past = createWorld('juno', []);
    past.player.hp = 9999;
    run(past, BOSS.arrives + 60);
    const count = (tactic: 'standard' | 'guards') => {
      const w = createWorld('mika', [], tactic);
      w.player.hp = 9999;
      let rollers = 0;
      for (let i = 0; i < seconds(17.2); i++) { step(w, STILL); rollers = Math.max(rollers, w.enemies.filter((e) => e.kind === 'roller' && e.age < 30).length); }
      return rollers;
    };
    expect(count('guards')).toBeGreaterThan(count('standard'));
    const w = createWorld('mika', [past.recording], 'hunter');
    w.player.hp = 9999;
    run(w, BOSS.arrives + 20, RIGHT);
    const boss = bossOf(w)!;
    expect(Math.sin(boss.facing)).toBeCloseTo((w.player.x - boss.x) / Math.hypot(w.player.x - boss.x, w.player.z - boss.z), 1);
  });

  it.each(TACTIC_IDS)('%s is beatable but not free', (tactic) => {
    const rate = (skill: number) => Array.from({ length: 40 }, (_, i) => playAttempt(skill, i + 1, ['mika', 'juno'], tactic)).filter((r) => r.won).length / 40;
    expect(rate(0.6)).toBeGreaterThan(0.3);
    expect(rate(0.3)).toBeLessThan(0.5);
  });
});

describe('a full attempt', () => {
  it('is exactly repeatable', () => {
    expect(playAttempt(0.6, 5, ['mika', 'juno'])).toEqual(playAttempt(0.6, 5, ['mika', 'juno']));
  });

  it('gives three lives, keeps each one as a ghost, then starts fresh', () => {
    const s = new Session();
    for (let life = 1; life <= 3; life++) {
      expect(s.life).toBe(life);
      s.start('juno');
      expect(s.world!.ghosts).toHaveLength(life - 1);
      s.tick(STILL);
      s.world!.player.hp = 0;
      s.tick(STILL);
    }
    expect(s.phase).toBe('lost');
    s.start('mika');
    expect(s.livesLeft).toBe(3);
    expect(s.world!.ghosts).toHaveLength(0);
  });

  it('is won when the boss breaks, even if the player falls on the same tick', () => {
    const s = new Session();
    s.start('juno');
    s.world!.tick = BOSS.arrives - 1;
    s.tick(STILL);
    bossOf(s.world!)!.hp = 0;
    s.world!.player.hp = 0;
    s.tick(STILL);
    expect(s.phase).toBe('won');
  });
});

describe('balance, using bots as stand-in players', () => {
  const winRate = (skill: number, picks: ('juno' | 'mika')[]) => {
    const results = Array.from({ length: 40 }, (_, i) => playAttempt(skill, i + 1, picks));
    expect(results.every((r) => !r.stuck)).toBe(true);
    return results.filter((r) => r.won).length / results.length;
  };
  it('rewards skill without being impossible for beginners or trivial for experts', () => {
    const mix: ('juno' | 'mika')[] = ['mika', 'juno'];
    expect(winRate(0.3, mix)).toBeGreaterThan(0.05);
    expect(winRate(1, mix)).toBeGreaterThan(winRate(0.3, mix));
  });
  it('needs the ghosts: one life is rarely enough', () => {
    const results = Array.from({ length: 40 }, (_, i) => playAttempt(0.85, i + 1, ['mika']));
    expect(results.filter((r) => r.won && r.lives === 1).length).toBeLessThan(10);
  });
});
