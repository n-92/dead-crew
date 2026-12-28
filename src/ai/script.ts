import type { Direction, Plan, Report, Spoken } from './schema';

/** Written lines and simple rules, used whenever the live AI isn't available. After changing a line, run `npm run voices`. */
const TAUNTS: Record<Plan, string[]> = {
  charge: ['Keeping your distance? I’ll bring the eviction to you!', 'Running away is not a payment plan!'],
  rings: ['Cosy up to me, will you? Personal space costs extra!', 'Too close! Rings for everyone!'],
  fans: ['Late fees! Late fees! LATE FEES!', 'I have a bill with your name on it. Several, in fact.'],
  guards: ['Standing on my deck, rent-free? Boys, sort them out!', 'I’ve hired help. It’s coming out of your deposit.'],
  hunter: ['No more hiding behind dead tenants. I see YOU.', 'Ghosts don’t pay rent. You do!'],
};

const say = (speaker: Spoken['speaker'], line: string): Spoken => ({ speaker, line });
const other = (who: Spoken['speaker']) => (who === 'juno' ? 'mika' : 'juno');

export const FIRST_LINES: Pick<Direction, 'bossArrives' | 'lowHealth' | 'bossAngry'> = {
  bossArrives: say('juno', 'Big hat, bigger ego. Let’s crack him open!'),
  lowHealth: say('mika', 'One more hit and you’re a ghost. Dash!'),
  bossAngry: say('mika', 'He’s steaming. Nearly there!'),
};

export function choosePlan(r: Report): Plan {
  const wishes: Plan[] = [];
  if (r.timeBesideGhosts > 0.35) wishes.push('hunter');
  if (r.averageBossDistance !== null && r.averageBossDistance > 7.5) wishes.push('charge');
  if (r.averageBossDistance !== null && r.averageBossDistance < 5) wishes.push('rings');
  if (r.timeStandingStill > 0.3) wishes.push('guards');
  wishes.push('fans', 'guards', 'charge');
  return wishes.find((p) => p !== r.currentPlan)!;
}

export function scripted(r: Report): Direction {
  const plan = choosePlan(r);
  const me = r.playedAs;
  const friend = other(me);
  const pick = <T>(list: T[]): T => list[(r.attempts + r.livesLeft + r.dashes) % list.length]!;
  return {
    plan,
    taunt: pick(TAUNTS[plan]),
    banter: r.outcome === 'won'
      ? [say(friend, 'Did we just evict our landlord?'), say(me, 'I’m keeping the hat.')]
      : [reaction(r, friend), say(me, r.bossHealthLeft >= 1 ? 'Fine. Next time I’ll last until he shows up.' : r.bossHealthLeft <= 0.2 ? 'He was one good shot away. Again!' : r.bossHealthLeft <= 0.5 ? 'He’s under half. I’m not finished with him.' : 'I put a dent in him. I’m not finished yet.')],
    ...FIRST_LINES,
    bossArrives: r.ghosts.length > 0 ? say(friend, 'There he is! Everyone, all at once!') : FIRST_LINES.bossArrives,
  };
}

function reaction(r: Report, who: Spoken['speaker']): Spoken {
  if (r.dashes === 0) return say(who, 'You know you can dash, right? Zoom? Whoosh?');
  if (r.knockedOutBy === 'roller') return say(who, 'Flattened by a bowling ball with eyebrows. Classic.');
  if (r.knockedOutBy === 'popper') return say(who, 'You got posted. By a letterbox.');
  if (r.knockedOutBy === 'boss') return say(who, 'He hit you with his whole mortgage.');
  return say(who, 'Well, that happened.');
}
