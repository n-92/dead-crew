import { describe, expect, it } from 'vitest';
import { LaundryRun } from '../../src/game/laundry-run';
import { TICKS_PER_SECOND, type CharacterId } from '../../src/sim/config';
import { createLaundry, groups, LAUNDRY, LAUNDRY_PLANS, sheetsReady, stepLaundry, type Bundle } from '../../src/sim/laundry/laundry';
import { LOADS } from '../../src/sim/laundry/loads';
import { createParty, middleOfTile, PARTY, PARTY_PLANS, partTicks, stepParty } from '../../src/sim/party/party';
import { SONGS } from '../../src/sim/party/songs';
import { createRoofs, ROOFS, ROOFS_PLANS, stepRoofs } from '../../src/sim/roofs/roofs';
import { BLOCKS } from '../../src/sim/roofs/roofs-map';
import { createStreet, isConvoy, stepStreet, STREET, STREET_PLANS } from '../../src/sim/street/street';
import { STREETS } from '../../src/sim/street/streets';
import { PIERS } from '../../src/sim/tide/piers';
import { boardAt, createTide, stepTide, TIDE, TIDE_PLANS } from '../../src/sim/tide/tide';
import type { Input, World } from '../../src/sim/types';
import { laundryBot, partyBot, roofsBot, STILL, streetBot, tideBot, type Habits } from './level-bots';

const CREW: CharacterId[] = ['juno', 'mika'];
const press: Input = { ...STILL, dash: true };
function play<W extends World>(world: W, step: (w: W, i: Input) => void, bot: (w: W) => Input, limit = 150): W {
  while (world.status === 'running' && world.tick < limit * TICKS_PER_SECOND) step(world, bot(world));
  return world;
}
const wins = (attempt: (seed: number) => World) => Array.from({ length: 10 }, (_, i) => attempt(i + 1)).filter((w) => w.status === 'won').length;
const keys = <T extends object>(plans: T) => Object.keys(plans) as (keyof T)[];

/** One line per level: how to open a room and let a bot, or nobody, play it. */
const LEVELS = {
  street: { plans: keys(STREET_PLANS), run: (who: CharacterId, room: number, plan: string, habits: Habits | null) => play(createStreet(who, STREETS[room]!, plan as never), stepStreet, habits ? streetBot(habits) : () => STILL) },
  roofs: { plans: keys(ROOFS_PLANS), run: (who: CharacterId, room: number, plan: string, habits: Habits | null) => play(createRoofs(who, BLOCKS[room]!, plan as never), stepRoofs, habits ? roofsBot(habits) : () => STILL) },
  laundry: { plans: keys(LAUNDRY_PLANS), run: (who: CharacterId, room: number, plan: string, habits: Habits | null) => play(createLaundry(who, LOADS[room]!, plan as never), stepLaundry, habits ? laundryBot(habits) : () => STILL) },
  tide: { plans: keys(TIDE_PLANS), run: (who: CharacterId, room: number, plan: string, habits: Habits | null) => play(createTide(who, PIERS[room]!, plan as never), stepTide, habits ? tideBot(habits) : () => STILL) },
  party: { plans: keys(PARTY_PLANS), run: (who: CharacterId, room: number, plan: string, habits: Habits | null) => play(createParty(who, SONGS[room]!, plan as never), stepParty, habits ? partyBot(habits) : () => STILL) },
} as const;

describe.each(Object.entries(LEVELS))('%s', (_, level) => {
  it.each([0, 1, 2])('room %i can be won by both characters under every plan', (room) => {
    for (const plan of level.plans) for (const who of CREW) expect(wins((seed) => level.run(who, room, plan, { skill: 0.8, seed })), `${plan} as ${who}`).toBeGreaterThanOrEqual(2);
  });
  it('is never won by doing nothing', () => { for (const room of [0, 1, 2]) expect(level.run('juno', room, 'standard', null).status).not.toBe('won'); });
  it('plays out the same way every time', () => {
    const once = () => JSON.stringify(level.run('mika', 1, 'standard', { skill: 0.7, seed: 3 }));
    expect(once()).toBe(once());
  });
});

it('the hardest rooms need ghosts', () => {
  const alone: Habits = { skill: 1, ghosts: false };
  for (const who of CREW) {
    for (const room of [0, 1, 2]) expect(wins((seed) => LEVELS.roofs.run(who, room, 'standard', { ...alone, seed }))).toBe(0);
    for (const room of [1, 2]) expect(wins((seed) => LEVELS.tide.run(who, room, 'standard', { ...alone, seed }))).toBe(0);
  }
});

describe('Moving Day', () => {
  it('carts stop behind a ghost, on both sides of a white line, and never touch', () => {
    const world = createStreet('juno', STREETS[1]!);
    world.player.x = 0; world.player.z = 2;
    for (let i = 0; i <= STREET.hold; i++) stepStreet(world, press);
    expect(world.ghosts).toHaveLength(1);
    for (let i = 0; i < 180; i++) stepStreet(world, STILL);
    const lanes = world.street.lanes.filter((l) => l.z === 1 || l.z === 3);
    expect(lanes.every((l) => l.carts.some((c) => c.waiting))).toBe(true);
    for (const lane of world.street.lanes) lane.carts.forEach((c, i) => { const next = lane.carts[i + 1]; if (next) expect((c.x - next.x) * lane.way).toBeGreaterThan(STREET.behindCart - 0.05); });
  });
  it('between groups of carts there is always time to step in and leave a ghost, and the next group stops for it', () => {
    for (const street of STREETS) for (const plan of keys(STREET_PLANS)) for (const lane of street.lanes.filter(isConvoy)) {
      const world = createStreet('juno', street, plan);
      const state = world.street.lanes.find((l) => l.z === lane.z)!;
      const { player } = world;
      const near = () => state.carts.some((c) => Math.abs(c.x - player.x) < STREET.hit.x + 0.1);
      player.x = 0; player.z = lane.z + STREET.lane / 2;
      // Waits for a group to pass, and takes a third of a second to notice.
      while (!near()) stepStreet(world, STILL);
      for (let clear = 0; clear < 20;) { stepStreet(world, STILL); clear = near() ? 0 : clear + 1; }
      while (player.z > lane.z + 0.1) stepStreet(world, { ...STILL, moveZ: -1 });
      for (let i = 0; i <= STREET.hold; i++) stepStreet(world, press);
      expect(world.ghosts, `${street.name}, ${plan}`).toHaveLength(1);
      expect(world.street.chances, `${street.name}, ${plan}`).toBe(STREET.chances);
      for (let i = 0; i < 90; i++) stepStreet(world, STILL);
      expect(world.street.chances, `${street.name}, ${plan}`).toBe(STREET.chances);
      expect(state.carts.some((c) => c.waiting)).toBe(true);
    }
  });
  it('groups of carts stay closed and keep their gaps, however long they run', () => {
    const world = createStreet('juno', STREETS[2]!);
    for (let i = 0; i < 40 * TICKS_PER_SECOND; i++) stepStreet(world, STILL);
    for (const lane of world.street.lanes.filter(isConvoy)) {
      const between = lane.carts.slice(1).map((c, i) => Math.abs(lane.carts[i]!.x - c.x));
      expect(between.filter((gap) => gap < STREET.hit.x * 2).length).toBeGreaterThan(3);
      expect(between.some((gap) => gap > 7)).toBe(true);
      for (const gap of between) expect(lane.gaps.some((g) => Math.abs(g - gap) < 0.1)).toBe(true);
    }
  });
  it('after a queue the gaps come back', () => {
    for (const street of STREETS) for (const lane of street.lanes) {
      const world = createStreet('juno', street);
      const state = world.street.lanes.find((l) => l.z === lane.z)!;
      world.player.x = 0; world.player.z = lane.z + STREET.lane / 2;
      for (let i = 0; i <= STREET.hold; i++) stepStreet(world, press);
      while (world.ghosts.length > 0) stepStreet(world, STILL);
      // Stand still beside the road and watch how long the lane stays shut.
      let shut = 0;
      let longest = 0;
      for (let i = 0; i < 25 * TICKS_PER_SECOND; i++) {
        stepStreet(world, STILL);
        shut = state.carts.some((c) => Math.abs(c.x) < STREET.hit.x) ? shut + 1 : 0;
        longest = Math.max(longest, shut);
      }
      expect(longest / TICKS_PER_SECOND, `${street.name}, lane ${lane.z}`).toBeLessThan(isConvoy(lane) ? 8 : 3);
    }
  });
  it('being hit costs a chance, leaves a ghost, and nobody goes back', () => {
    const world = createStreet('juno', STREETS[0]!);
    world.player.x = 0; world.player.z = 0;
    while (!world.events.some((e) => e.type === 'bump')) stepStreet(world, STILL);
    expect(world.street.chances).toBe(STREET.chances - 1);
    expect([world.player.x, world.player.z]).toEqual([0, 0]);
    expect(world.ghosts).toHaveLength(1);
  });
});

describe('The Rooftops', () => {
  it('a second press in the air leaves a ghost underfoot, twice at most', () => {
    const world = createRoofs('juno', BLOCKS[0]!);
    const tap = () => { stepRoofs(world, press); stepRoofs(world, STILL); for (let i = 0; i < 14; i++) stepRoofs(world, STILL); };
    tap();
    expect(world.ghosts).toHaveLength(0);
    tap(); tap(); tap();
    expect(world.roofs.placed).toBe(2);
    expect(world.roofs.y).toBeGreaterThan(4);
  });
  it('a ghost can be stood on', () => {
    const world = createRoofs('juno', BLOCKS[0]!);
    stepRoofs(world, press);
    for (let i = 0; i < 20; i++) stepRoofs(world, STILL);
    stepRoofs(world, press);
    for (let i = 0; i < 90; i++) stepRoofs(world, STILL);
    expect(world.roofs.onGround).toBe(true);
    expect(world.roofs.y).toBeCloseTo(world.roofs.heads[world.ghosts[0]!.id]!);
    expect(world.roofs.y).toBeGreaterThan(1);
  });
  it('falling leaves a step in the gap and puts you back at the edge you left', () => {
    const world = createRoofs('juno', BLOCKS[0]!);
    while (!world.events.some((e) => e.type === 'fellOff')) stepRoofs(world, { ...STILL, moveX: 1 });
    expect(world.roofs.chances).toBe(ROOFS.chances - 1);
    const [ghost] = world.ghosts;
    expect(ghost!.x).toBeGreaterThan(8);
    expect(ghost!.x).toBeLessThan(11);
    for (let i = 0; i <= ROOFS.lift; i++) stepRoofs(world, STILL);
    expect(world.player.x).toBeCloseTo(7.2, 1);
    expect(world.status).toBe('running');
  });
});

describe('The Laundromat', () => {
  const belts = (...rows: string[]): Bundle[][] => { let id = 1; const kinds = { r: 'red', b: 'blue', s: 'sheet', o: 'sock' } as const; return rows.map((row) => [...row].map((c) => ({ id: id++, kind: kinds[c as keyof typeof kinds] }))); };
  it('groups of three touching are found, corners do not count, and a sheet joins any colour', () => {
    expect(groups(belts('rr', 'r')).size).toBe(3);
    expect(groups(belts('rb', 'br', 'rb')).size).toBe(0);
    expect(groups(belts('rs', 'r')).size).toBe(3);
    expect(groups(belts('oo', 'o')).size).toBe(0);
  });
  it('a sheet takes a whole colour with it, then has to dry', () => {
    const world = createLaundry('juno', LOADS[0]!);
    world.laundry.belts = belts('r', 'r', 'b', 'b', 'r', 'b', '', 'b', '');
    world.player.x = 0; // The middle belt, which ends in red.
    world.laundry.belts[3] = belts('r')[0]!;
    world.laundry.belts[3]![0]!.id = 77;
    for (let i = 0; i < LAUNDRY.hold; i++) stepLaundry(world, press);
    expect(sheetsReady(world)).toBe(1);
    for (let i = 0; i < LAUNDRY.fly; i++) stepLaundry(world, STILL);
    // Four reds, two of them far from the sheet.
    expect(world.events.filter((e) => e.type === 'washed' && e.look === 'red')).toHaveLength(4);
    expect(world.ghosts).toHaveLength(0);
    expect(sheetsReady(world)).toBe(1);
  });
  it('overflowing sweeps the front rows away and plays on', () => {
    const world = createLaundry('juno', LOADS[0]!);
    while (!world.events.some((e) => e.type === 'overflow')) stepLaundry(world, STILL);
    expect(world.laundry.chances).toBe(LAUNDRY.chances - 1);
    expect(Math.max(...world.laundry.belts.map((b) => b.length))).toBeLessThanOrEqual(LAUNDRY.kept);
  });
  it('new rows never arrive with a match already in them', () => {
    for (const load of LOADS) for (const plan of keys(LAUNDRY_PLANS)) expect(groups(createLaundry('juno', load, plan).laundry.belts).size).toBe(0);
  });
  it('the ghosts shown are the ones that are dry', () => {
    const run = new LaundryRun();
    run.start('juno');
    for (let i = 0; i < LAUNDRY.hold; i++) run.tick(press);
    expect(run.ghostsLeft).toBe(1);
  });
});

describe('High Tide', () => {
  it('a board sinks after you stand on it, but never near a ghost', () => {
    const world = createTide('juno', PIERS[0]!);
    world.tide.moved = true;
    const here = boardAt(world.player);
    for (let i = 0; i <= TIDE.hold; i++) stepTide(world, press);
    for (let i = 0; i < 200; i++) stepTide(world, STILL);
    expect(world.tide.boards[here]!.state).toBe('solid');
    world.ghosts = [];
    for (let i = 0; i < TIDE.crack + 2; i++) stepTide(world, STILL);
    expect(world.tide.boards[here]!.state).not.toBe('creaking');
    expect(world.tide.chances).toBe(TIDE.chances - 1);
  });
  it('a wave washes away everybody who is not beside a ghost, and then calls the ghosts back', () => {
    const ride = (withGhost: boolean) => {
      const world = createTide('juno', PIERS[1]!);
      world.tide.wave = 60;
      world.tide.crack = 9999;
      for (let i = 0; i < 130; i++) stepTide(world, withGhost && i <= TIDE.hold ? press : STILL);
      return world;
    };
    expect(ride(false).tide.fellTo).toBe('wave');
    const kept = ride(true);
    expect(kept.tide.chances).toBe(TIDE.chances);
    for (let i = 0; i < 200; i++) stepTide(kept, STILL);
    expect(kept.ghosts).toHaveLength(0);
  });
});

describe('High Tide, before you move', () => {
  it('no board sinks while somebody is still reading, but standing still forever is no way out', () => {
    const world = createTide('juno', PIERS[0]!);
    for (let i = 0; i < 280; i++) stepTide(world, STILL);
    expect(world.tide.chances).toBe(TIDE.chances);
    expect(world.tide.boards.every((b) => b.state === 'solid')).toBe(true);
    for (let i = 0; i < 200; i++) stepTide(world, STILL);
    expect(world.tide.chances).toBeLessThan(TIDE.chances);
  });
});

describe('Block Party', () => {
  it('steps are always short enough to make in time', () => {
    for (const song of SONGS) for (const plan of keys(PARTY_PLANS)) {
      const world = createParty('juno', song, plan);
      play(world, stepParty, partyBot({ skill: 1 }));
      for (const targets of world.party.dances) targets.slice(1).forEach((t, i) => {
        const [a, b] = [middleOfTile(targets[i]!.tile), middleOfTile(t.tile)];
        // From the edge of one tile to the edge of the next, at Juno's pace.
        const far = Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z)) - PARTY.tile;
        expect(far / 6.3).toBeLessThan((t.at - targets[i]!.at) / TICKS_PER_SECOND * 0.75);
      });
    }
  });
  it('a ghost repeats a dance step for step, and scores for it again', () => {
    const world = createParty('mika', SONGS[0]!);
    const bot = partyBot({ skill: 1 });
    while (world.party.part === 0) stepParty(world, bot(world));
    const { steps } = world.party.loops[0]!;
    let ghostHits = 0;
    while (world.party.part === 1) {
      stepParty(world, bot(world));
      if (world.party.part === 1 && world.party.time === partTicks(world.party) - 5) expect(world.ghosts[0]!.x).toBeCloseTo(steps[world.party.time - 1]!.x);
      ghostHits += world.events.filter((e) => e.type === 'onBeat' && e.ghost).length;
    }
    expect(ghostHits).toBe(world.party.dances[0]!.length);
  });
  it('four misses end the song, and each part done wins one chance back', () => {
    const world = play(createParty('juno', SONGS[0]!), stepParty, () => STILL);
    expect(world.status).toBe('dead');
    // A beginner's first few misses are free, but only in the first song.
    expect(world.party.misses).toBe(PARTY.chances + SONGS[0]!.grace);
    expect(play(createParty('juno', SONGS[1]!), stepParty, () => STILL).party.misses).toBe(PARTY.chances);
  });
});
