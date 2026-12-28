import { describe, expect, it } from 'vitest';
import { DuelRun } from '../../src/game/duel-run';
import { duelIsOpen, levelsBeaten, type Save } from '../../src/game/save';
import { TICKS_PER_SECOND, type CharacterId } from '../../src/sim/config';
import { createDuel, DUEL, DUEL_PLANS, isOpen, stepDuel, warnOf, type DuelPlan, type DuelWorld, type Move } from '../../src/sim/duel/duel';
import { ROUNDS } from '../../src/sim/duel/rounds';
import type { Input } from '../../src/sim/types';
import { duelBot, masher, STILL } from './level-bots';

const tap: Input = { ...STILL, dash: true };
const back: Input = { ...STILL, moveX: -1 };
const up: Input = { ...STILL, moveZ: -1 };
function play(world: DuelWorld, bot: (w: DuelWorld) => Input): DuelWorld {
  while (world.status === 'running' && world.tick < 150 * TICKS_PER_SECOND) stepDuel(world, bot(world));
  return world;
}
/** The Landlord starts one move, this far away. */
function facing(move: Move, away: number, round = ROUNDS[0]!): DuelWorld {
  const world = createDuel('mika', round, 'standard', 1);
  Object.assign(world.duel.boss, { doing: move, t: 0, x: 0, prevX: 0 });
  world.player.x = -away;
  return world;
}
const run = (world: DuelWorld, ticks: number, input: (w: DuelWorld) => Input) => { const seen: string[] = []; for (let i = 0; i < ticks; i++) { stepDuel(world, input(world)); seen.push(...world.events.map((e) => e.type)); } return seen; };

describe('every move has one answer', () => {
  it('a punch hurts, unless you step back', () => {
    const open = facing('punch', 2.6);
    run(open, 60, () => STILL);
    expect(open.duel.hp).toBe(DUEL.hp - DUEL.boss.punch.damage);
    const blocked = facing('punch', 2.6);
    const warn = warnOf(blocked.duel.round, 'standard', 'punch');
    const seen = run(blocked, 60, (w) => (w.duel.boss.t > warn - 6 ? back : STILL));
    expect(seen).toContain('guarded');
    expect(blocked.duel.hp).toBeGreaterThan(DUEL.hp - 4);
  });
  it('a coin is jumped', () => {
    const hit = facing('coin', 5);
    run(hit, 130, () => STILL);
    expect(hit.duel.hp).toBeLessThan(DUEL.hp);
    const jumped = facing('coin', 5);
    const seen = run(jumped, 130, (w) => (w.duel.coins.some((c) => Math.abs(c.x - w.player.x) < 2.2) ? up : STILL));
    expect(seen).toContain('cleared');
    expect(jumped.duel.hp).toBe(DUEL.hp);
  });
  it('a leap is run from', () => {
    const flat = facing('leap', 4);
    run(flat, 110, () => STILL);
    expect(flat.duel.hp).toBeLessThan(DUEL.hp);
    const away = facing('leap', 4);
    run(away, 110, (w) => (w.duel.boss.y > 0 ? { ...STILL, moveX: 1 } : STILL));
    expect(away.duel.hp).toBe(DUEL.hp);
  });
});

describe('hitting back', () => {
  const hurt = (doing: 'rest' | 'tired') => {
    const world = createDuel('mika', ROUNDS[0]!);
    Object.assign(world.duel.boss, { doing, t: 0, wait: 200, x: 0, prevX: 0 });
    world.player.x = -2.5;
    const before = world.duel.boss.hp;
    run(world, 8, (w) => (w.tick === 0 ? tap : STILL));
    return before - world.duel.boss.hp;
  };
  it('hurts him far more while his lid is open', () => { expect(hurt('rest')).toBeGreaterThan(0); expect(hurt('tired')).toBeGreaterThan(hurt('rest') * 3); });
  it('holding the button sends a ghost, who stops whatever he was doing', () => {
    const world = facing('punch', 5);
    const seen = run(world, 40, () => tap);
    expect(seen).toContain('ghostGo');
    expect(seen).toContain('ghostHit');
    expect(isOpen(world.duel.boss)).toBe(true);
    expect(world.duel.hp).toBe(DUEL.hp);
    expect(world.ghosts).toHaveLength(0);
  });
  it('a full meter calls another ghost, never more than two', () => {
    const world = createDuel('juno', ROUNDS[0]!, 'standard', 1);
    let most = 0;
    const bot = duelBot({ skill: 0.95, seed: 2, ghosts: false });
    play(world, (w) => { most = Math.max(most, w.ghosts.length); return bot(w); });
    expect(most).toBe(2);
  });
});

describe('the rounds', () => {
  const wins = (round: number, plan: DuelPlan, who: CharacterId, bot: (seed: number) => (w: DuelWorld) => Input) => Array.from({ length: 10 }, (_, i) => play(createDuel(who, ROUNDS[round]!, plan), bot(i + 1))).filter((w) => w.status === 'won').length;
  it.each([0, 1, 2])('round %i can be won by both characters under every plan', (round) => {
    for (const plan of Object.keys(DUEL_PLANS) as DuelPlan[]) for (const who of ['juno', 'mika'] as const) expect(wins(round, plan, who, (seed) => duelBot({ skill: 0.9, seed })), `${plan} as ${who}`).toBeGreaterThanOrEqual(5);
  });
  it('tapping without looking does not win the later rounds', () => { for (const round of [1, 2]) expect(wins(round, 'standard', 'juno', () => masher)).toBe(0); });
  it('standing still always loses', () => { for (const round of ROUNDS) expect(play(createDuel('juno', round), () => STILL).status).toBe('dead'); });
  it('plays out the same way every time', () => {
    const once = () => JSON.stringify(play(createDuel('mika', ROUNDS[2]!), duelBot({ skill: 0.7, seed: 3 })));
    expect(once()).toBe(once());
  });
  it('losing a round starts it again with your fallen self beside you', () => {
    const duel = new DuelRun();
    duel.start('mika');
    expect(duel.world!.ghosts).toHaveLength(1);
    while (duel.world!.status === 'running') duel.tick(STILL);
    duel.restart();
    expect(duel.room).toBe(0);
    expect(duel.world!.ghosts).toHaveLength(2);
  });
});

describe('the lock', () => {
  const all = { best: { lives: 1, seconds: 60 }, office: 60, night: 60, chase: 60, street: 60, roofs: 60, laundry: 60, tide: 60, party: 60, duel: null } as unknown as Save;
  it('opens only when all nine other levels are beaten', () => {
    expect(duelIsOpen(all)).toBe(true);
    for (const key of ['best', 'office', 'night', 'chase', 'street', 'roofs', 'laundry', 'tide', 'party'] as const) {
      const save = { ...all, [key]: null };
      expect(levelsBeaten(save), key).toBe(8);
      expect(duelIsOpen(save), key).toBe(false);
    }
  });
});
