import type { ChasePlan } from '../sim/chase/chase';
import type { DuelPlan } from '../sim/duel/duel';
import type { NightPlan } from '../sim/night/night';
import type { LaundryPlan } from '../sim/laundry/laundry';
import type { PartyPlan } from '../sim/party/party';
import type { RoofsPlan } from '../sim/roofs/roofs';
import type { StreetPlan } from '../sim/street/street';
import type { TidePlan } from '../sim/tide/tide';
import type { RoomReport, TownReport } from './schema';

export type RoomPlan = ChasePlan | NightPlan | StreetPlan | RoofsPlan | LaundryPlan | TidePlan | PartyPlan | DuelPlan;

/** For each level in town: the plan that gives somebody a rest, and the two that make it harder. */
export const TOWN_PLANS = {
  street: { easy: 'sunday', hard: ['rush', 'impatient'] },
  roofs: { easy: 'quiet', hard: ['patrols', 'gusts'] },
  laundry: { easy: 'gentle', hard: ['hurry', 'socks'] },
  tide: { easy: 'calm', hard: ['swells', 'rotten'] },
  party: { easy: 'slow', hard: ['remix', 'blackout'] },
  duel: { easy: 'puffed', hard: ['fists', 'coins', 'leaps'] },
} as const satisfies Record<TownReport['level'], { easy: RoomPlan; hard: readonly RoomPlan[] }>;

/**
 * Which plans the Landlord may pick from. The rules choose the list and the AI only picks from it,
 * so it can never be hard on somebody who is already struggling.
 */
export function plansFor(r: RoomReport): readonly RoomPlan[] {
  if (r.moment === 'finished' || r.level === 'office') return ['standard'];
  if (r.level === 'night') return r.moment === 'retry' || r.timesCaught >= 2 || r.failedTries > 0 ? ['tired'] : r.timesCaught === 1 ? ['standard', 'doubters'] : ['brisk', 'doubters'];
  if (r.level !== 'chase') {
    const { easy, hard } = TOWN_PLANS[r.level];
    // Taking a few hits is part of any fight.
    const fine = r.level === 'duel' ? 2 : 0;
    if (r.moment === 'retry' || r.failedTries > 0 || r.mishaps >= fine + 2) return [easy];
    return r.mishaps === fine + 1 ? ['standard', ...hard] : hard;
  }
  // After losing: the plain chase, or a trick that is no harder. After losing twice, only the plain one.
  if (r.moment === 'retry') return r.failedTries >= 1 ? ['standard'] : r.part === 3 ? ['standard', 'swans', 'rams'] : ['standard', 'swans'];
  const fresh = (['barrels', 'swans', 'ropes', 'rams'] as const).filter((p) => p !== r.currentPlan);
  // Ramming twice only means something once he turns to fight.
  return r.part >= 2 ? fresh : fresh.filter((p) => p !== 'rams');
}
