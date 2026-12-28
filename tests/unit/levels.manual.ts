/** Prints how bots of different skill do in the town levels and the Showdown. Run it with: npm run balance:levels */
import { TICKS_PER_SECOND, type CharacterId } from '../../src/sim/config';
import type { Input, World } from '../../src/sim/types';
import { createDuel, DUEL_PLANS, stepDuel } from '../../src/sim/duel/duel';
import { ROUNDS } from '../../src/sim/duel/rounds';
import { createLaundry, LAUNDRY_PLANS, stepLaundry } from '../../src/sim/laundry/laundry';
import { LOADS } from '../../src/sim/laundry/loads';
import { createParty, PARTY_PLANS, stepParty } from '../../src/sim/party/party';
import { SONGS } from '../../src/sim/party/songs';
import { createRoofs, ROOFS_PLANS, stepRoofs } from '../../src/sim/roofs/roofs';
import { BLOCKS } from '../../src/sim/roofs/roofs-map';
import { createStreet, stepStreet, STREET_PLANS } from '../../src/sim/street/street';
import { STREETS } from '../../src/sim/street/streets';
import { PIERS } from '../../src/sim/tide/piers';
import { createTide, stepTide, TIDE_PLANS } from '../../src/sim/tide/tide';
import { duelBot, laundryBot, masher, partyBot, roofsBot, streetBot, tideBot, type Habits } from './level-bots';

type Play = (who: CharacterId, room: number, plan: string, habits: Habits) => World;
const LIMIT = 150 * TICKS_PER_SECOND;
function play<W extends World>(world: W, step: (w: W, i: Input) => void, bot: (w: W) => Input): W {
  while (world.status === 'running' && world.tick < LIMIT) step(world, bot(world));
  return world;
}
const levels: Record<string, { plans: string[]; play: Play }> = {
  street: { plans: Object.keys(STREET_PLANS), play: (w, r, p, h) => play(createStreet(w, STREETS[r]!, p as never), stepStreet, streetBot(h)) },
  roofs: { plans: Object.keys(ROOFS_PLANS), play: (w, r, p, h) => play(createRoofs(w, BLOCKS[r]!, p as never), stepRoofs, roofsBot(h)) },
  laundry: { plans: Object.keys(LAUNDRY_PLANS), play: (w, r, p, h) => play(createLaundry(w, LOADS[r]!, p as never), stepLaundry, laundryBot(h)) },
  tide: { plans: Object.keys(TIDE_PLANS), play: (w, r, p, h) => play(createTide(w, PIERS[r]!, p as never), stepTide, tideBot(h)) },
  party: { plans: Object.keys(PARTY_PLANS), play: (w, r, p, h) => play(createParty(w, SONGS[r]!, p as never), stepParty, partyBot(h)) },
  duel: { plans: Object.keys(DUEL_PLANS), play: (w, r, p, h) => {
    const world = createDuel(w, ROUNDS[r]!, p as never);
    world.duel.dice.seed += (h.seed ?? 1) * 101;
    return play(world, stepDuel, h.skill < 0 ? masher : duelBot(h));
  } },
};
const only = process.argv[2];
for (const [name, level] of Object.entries(levels)) {
  if (only && only !== name) continue;
  console.log(`\n${name}: wins out of 40 (middle time in seconds), rooms 1 to 3`);
  for (const plan of level.plans) for (const [label, habits] of Object.entries({ expert: { skill: 1 }, good: { skill: 0.8 }, weak: { skill: 0.5 }, poor: { skill: 0.25 }, 'no ghosts': { skill: 1, ghosts: false }, ...(name === 'duel' ? { 'only taps': { skill: -1 } } : {}) })) {
    if (plan !== 'standard' && !['good', 'weak'].includes(label)) continue;
    const cells = [0, 1, 2].map((room) => {
      const times: number[] = [];
      let stuck = 0;
      for (let seed = 1; seed <= 20; seed++) for (const who of ['juno', 'mika'] as const) {
        const world = level.play(who, room, plan, { ...habits, seed });
        if (world.status === 'won') times.push(world.tick / TICKS_PER_SECOND);
        if (world.status === 'running') stuck++;
      }
      times.sort((a, b) => a - b);
      return `${String(times.length).padStart(2)} (${(times[times.length >> 1] ?? 0).toFixed(0)}s)${stuck ? ` ${stuck} stuck` : ''}`;
    });
    console.log(`  ${plan.padEnd(10)} ${label.padEnd(10)} ${cells.join('   ')}`);
  }
}
