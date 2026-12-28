import type { Report, RoomReport } from '../src/ai/schema.ts';

/**
 * Turns a report into a few plain sentences. Small open models misread bare numbers and make things up,
 * but they are good at reacting to something they have been told.
 */
export function factsOf(r: Report | RoomReport): string {
  const you = r.playedAs === 'juno' ? 'Juno' : 'Mika';
  const facts = 'level' in r ? [...roomFacts(r, you), r.failedTries > 1 ? `They have now failed this part ${r.failedTries} times.` : null] : fightFacts(r, you);
  return [`The player is playing as ${you}.`, ...facts.filter((f): f is string => !!f)].map((f) => `- ${f}`).join('\n');
}

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const some = (n: number, one: string, many = `${one}s`) => `${n === 0 ? 'no' : n} ${n === 1 ? one : many}`;
/** Only says it when it is worth saying. */
const when = (yes: unknown, fact: string) => (yes ? fact : null);

const MOMENT = {
  next: 'just finished one part and goes on to the next',
  retry: 'just failed this part and is starting it again',
  help: 'has been stuck here for a long time',
  finished: 'just won the whole level',
};

function fightFacts(r: Report, you: string): (string | null)[] {
  const by = { roller: 'a roller, a robot vacuum that rams people', popper: 'a popper, a robot letterbox that shoots', boss: 'the Landlord himself', none: '' }[r.knockedOutBy];
  const boss = r.bossHealthLeft;
  return [
    r.outcome === 'won' ? `${you} just beat the Landlord. He is evicted.` : `${you} was just knocked out by ${by}, after ${Math.round(r.secondsAlive)} seconds.`,
    when(r.outcome === 'attemptLost', 'That was the last life, so they lost this time.'),
    when(r.outcome === 'lifeLost', 'Time rewinds now, and they come back with their old self as a ghost beside them.'),
    when(r.outcome !== 'won', boss >= 1 ? 'The Landlord has not been hurt yet.' : boss < 0.2 ? 'The Landlord was almost beaten.' : boss < 0.55 ? 'The Landlord was down to about half.' : 'The Landlord was hurt a little.'),
    when(r.dashes === 0, `${you} never dashed.`), when(r.dashes > 14, `${you} dashed all over the place.`),
    when(r.timeStandingStill > 0.4, `${you} stood still a lot.`),
    when(r.timeBesideGhosts > 0.4, `${you} hid beside a ghost a lot.`),
    when(r.averageBossDistance !== null && r.averageBossDistance > 9, `${you} stayed far away from the Landlord.`),
    when(r.averageBossDistance !== null && r.averageBossDistance < 5, `${you} stayed very close to the Landlord.`),
    when(r.robotsBroken > 5, `${you} broke ${r.robotsBroken} robots.`),
  ];
}

function roomFacts(r: RoomReport, you: string): (string | null)[] {
  const now = `${you} ${MOMENT[r.moment]}.`;
  switch (r.level) {
    case 'office': {
      const { do: step, button, side } = r.nextStep;
      const hint = step === 'grabKey' ? 'The way is open. Walk to the key and grab it.' : step === 'startOver' ? 'They are locked in. Start this room again.'
        : button ? `Leave a ghost on the ${side ? `${side} ` : ''}${button} button.` : 'Leave a ghost anywhere, to call the oldest one back.';
      return [now, when(r.lockedIn, `${you} is locked in.`), `They left ${some(r.ghostsLeft, 'ghost')}.`,
        when(r.moment === 'finished' || r.moment === 'next', r.ghostsLeft <= r.fewestGhosts ? 'Nobody could do it with fewer ghosts.' : 'They used more ghosts than needed.'),
        when(r.moment === 'retry' || r.moment === 'help', `HINT the first line must give, in these words or simpler: ${hint}`)];
    }
    case 'night': return [now, r.timesCaught ? `They were caught ${times(r.timesCaught)}, last ${r.caughtBy === 'light' ? 'by standing in a torch beam' : 'by walking into a guard'}.` : 'They were never caught.',
      when(r.guardsFooled, `Ghosts fooled ${some(r.guardsFooled, 'guard')}.`), when(r.closeCalls > 1, `They were nearly seen ${times(r.closeCalls)}.`), when(r.timeStandingStill > 0.5, 'They waited around a lot.')];
    case 'chase': {
      const thing = { rock: 'a rock', buoy: 'a buoy', barrel: 'a barrel', swan: 'a swan boat', tug: 'a tug boat', shot: 'the Landlord’s cannon', ram: 'the Landlord’s own boat', none: '' }[r.lastHitBy];
      return [now, when(r.lostTo === 'away', 'The Landlord got away to the harbour.'), when(r.lostTo === 'sunk', 'Their last jet ski sank.'), when(thing, `The last thing to hit them was ${thing}.`),
        when(r.boatsSunk, `They sank ${some(r.boatsSunk, 'boat')} by jumping on them.`), when(r.jumps < 2, 'They hardly ever jumped.'), when(r.coins > 15, 'They picked up a lot of coins.'),
        when(r.bossHealthLeft !== null && r.bossHealthLeft < 0.4 && r.bossHealthLeft > 0, 'The Landlord’s boat was nearly beaten.')];
    }
    case 'street': return [now, r.mishaps ? `A delivery cart hit them ${times(r.mishaps)}.` : 'No cart ever hit them.', `They got ${some(r.boxesDelivered, 'box', 'boxes')} into the van.`,
      when(r.ghostsLeft, `They left ${some(r.ghostsLeft, 'ghost')} on the road to stop the carts.`), when(r.ghostsHonkedAway, `Carts honked away ${some(r.ghostsHonkedAway, 'ghost')}.`), when(r.timeStandingStill > 0.5, 'They waited at the kerb a lot.')];
    case 'roofs': return [now, r.mishaps ? `They went down ${times(r.mishaps)}, last by ${r.lastMishap === 'robot' ? 'bumping into a robot' : 'falling off a roof'}.` : 'They never fell.',
      when(r.ghostBoosts, `They jumped off a ghost’s head ${times(r.ghostBoosts)}.`), when(r.robotsSquashed, `They squashed ${some(r.robotsSquashed, 'robot')}.`), when(r.awningBounces > 2, 'They bounced on lots of awnings.')];
    case 'laundry': return [now, r.mishaps ? `The laundry piled up and spilled over ${times(r.mishaps)}.` : 'The laundry never spilled over.', when(r.bundlesWashed, `They washed ${some(r.bundlesWashed, 'bundle')} of dirty clothes.`),
      when(r.biggestWash > 7, `Their biggest wash was ${r.biggestWash} at once.`), when(r.ghostSheetsUsed, `They threw in ${some(r.ghostSheetsUsed, 'ghost')} as a white sheet.`)];
    case 'tide': return [now, r.mishaps ? `They fell in the sea ${times(r.mishaps)}, last because ${r.lastMishap === 'wave' ? 'a big wave got them' : 'a board sank under them'}.` : 'They never fell in the sea.', `They saved ${some(r.thingsSaved, 'thing')} from the pier.`,
      when(r.ghostsLeft, `Their ghosts held the boards up ${times(r.ghostsLeft)}.`)];
    case 'duel': return [now, when(r.moment === 'finished', 'The Landlord is beaten for good. The whole town is free of him.'), r.mishaps ? `The Landlord hit them ${times(r.mishaps)}${r.lastHitBy === 'none' ? '' : `, last with ${{ punch: 'his big fist', coin: 'a giant rolling coin', leap: 'a flying belly flop' }[r.lastHitBy]}`}.` : 'The Landlord never once hit them.',
      when(r.moment === 'retry', r.bossHealthLeft < 0.3 ? 'The Landlord was nearly beaten.' : r.bossHealthLeft > 0.7 ? 'The Landlord was hardly hurt.' : 'The Landlord was about half beaten.'), when(r.moment === 'retry', 'Their fallen self now helps them as a ghost.'),
      when(r.punchesBlocked, `They blocked ${some(r.punchesBlocked, 'punch', 'punches')}.`), when(r.ghostsSent, `They sent ${some(r.ghostsSent, 'ghost')} crashing into him.`), when(r.timeStandingStill > 0.4, 'They stood still a lot.')];
    case 'party': return [now, r.mishaps ? `They missed the beat ${times(r.mishaps)}.` : 'They never missed a beat.', when(r.longestStreak > 5, `They hit ${r.longestStreak} beats in a row.`), `The last part they played was the ${r.lastPart}.`, when(r.dashes > 10, 'They dashed a lot.')];
  }
}
