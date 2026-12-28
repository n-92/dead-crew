import { plansFor, type RoomPlan } from './plans';
import type { ChaseReport, NightReport, OfficeReport, RoomDirection, RoomReport, Spoken, TownReport } from './schema';

/**
 * Written lines and simple rules for the levels made of rooms, used whenever the live AI isn't available.
 * They hold no exact numbers, because every one of them is recorded. After changing a line, run `npm run voices`.
 */
const TAUNTS: Record<Exclude<RoomPlan, 'standard'>, string> = {
  brisk: 'Guards! Pick up the pace! I pay you by the hour!',
  doubters: 'Those ghosts are fakes, you fools! Stop staring!',
  tired: 'What do you mean, my guards want a break? No breaks!',
  barrels: 'Comfortable in that lane? Have some barrels!',
  swans: 'Release the swans! All of them!',
  ropes: 'Not much of a jumper, are you? Mind the ropes!',
  rams: 'Like it close? I’ll ram you twice!',
  rush: 'Faster, carts! Flatten those cardboard boxes!',
  impatient: 'No loitering, ghosts! Honk them off my road!',
  sunday: 'Why are my carts crawling? Who hired Sunday drivers?',
  patrols: 'More robots to the roof! Mind the gutters!',
  gusts: 'Switch on the fans! Blow them back to the beach!',
  quiet: 'Robots, why are you napping? Sunbathe on your own time!',
  hurry: 'More laundry! Faster! My socks need pressing!',
  socks: 'Odd socks for you! I have never owned a pair!',
  gentle: 'Who set my machines to delicate? Outrageous!',
  swells: 'Bigger waves! I’ve paid for the premium ocean!',
  rotten: 'I never did fix those boards. You’re welcome!',
  calm: 'The sea is calm? I want a refund on this storm!',
  remix: 'Stop the music! Fine, then dance to THIS!',
  blackout: 'I own the lights too! Click!',
  fists: 'You want a hand? Have both of mine!',
  coins: 'Heads I win! Tails you jump!',
  leaps: 'I shall sit on you! With interest!',
  puffed: 'Phew! Nobody told me evictions were cardio!',
  slow: 'Slower! My poor ears! Play something for napping!',
};

const say = (speaker: Spoken['speaker'], line: string): Spoken => ({ speaker, line });

export function scriptedRoom(r: RoomReport): RoomDirection {
  const me = r.playedAs;
  const friend = me === 'juno' ? 'mika' : 'juno';
  const plan = choose(r);
  const { taunt, banter, trouble } = r.level === 'office' ? office(r) : r.level === 'night' ? night(r) : r.level === 'chase' ? chase(r) : town(r);
  return { plan, taunt: plan === 'standard' ? taunt : TAUNTS[plan], banter: [say(friend, banter[0]), say(me, banter[1])], trouble: say(friend, trouble) };
}

/** Counters what the player did, from the plans on offer. */
export function choose(r: RoomReport): RoomPlan {
  const wishes: RoomPlan[] = [];
  if (r.level === 'night') wishes.push(r.guardsFooled >= 2 ? 'doubters' : 'brisk');
  if (r.level === 'chase') {
    if (r.timeCloseToBoss !== null && r.timeCloseToBoss > 0.5) wishes.push('rams');
    if (r.jumps < 5) wishes.push('ropes');
    if (r.timeStandingStill > 0.4) wishes.push('barrels');
    if (r.landingsOnBoats < 2) wishes.push('swans');
  }
  // Lean on whatever they did well.
  if (r.level === 'street') wishes.push(r.boxesDelivered > 0 && r.timeStandingStill > 0.3 ? 'rush' : 'impatient');
  if (r.level === 'roofs') wishes.push(r.robotsSquashed >= 2 ? 'gusts' : 'patrols');
  if (r.level === 'laundry') wishes.push(r.ghostSheetsUsed >= 3 ? 'socks' : 'hurry');
  if (r.level === 'tide') wishes.push(r.timeStandingStill > 0.2 ? 'rotten' : 'swells');
  if (r.level === 'party') wishes.push(r.dashes >= 4 ? 'blackout' : 'remix');
  if (r.level === 'duel') wishes.push(r.timeStandingStill > 0.35 ? 'leaps' : r.punchesBlocked >= 3 ? 'coins' : 'fists');
  const offered = plansFor(r);
  return wishes.find((w) => offered.includes(w)) ?? offered[0]!;
}

interface Lines { taunt: string; banter: [string, string]; trouble: string }

/** The game works the next step out, so this is always true. */
export function hintFor({ nextStep }: OfficeReport): string {
  if (nextStep.do === 'startOver') return 'We’re locked in. Start this room over.';
  if (nextStep.do === 'grabKey') return 'The way is open. Go and grab that key!';
  return nextStep.button ? `Try leaving a ghost on the ${nextStep.side ? `${nextStep.side} ` : ''}${nextStep.button} button.` : 'Leave a ghost anywhere. It calls the first one back.';
}

function office(r: OfficeReport): Lines {
  const trouble = 'Take a breath. The doors aren’t going anywhere.';
  if (r.moment === 'retry' || r.moment === 'help') return { taunt: 'Need the manual? That’s a paid extra!', banter: [hintFor(r), 'On it.'], trouble };
  if (r.moment === 'finished') return { taunt: 'My keys! My beautiful keys!', banter: ['Every lock in town, and they’re all ours.', 'I’m making a very loud keyring.'], trouble };
  const neat = r.ghostsLeft <= r.fewestGhosts && r.failedTries === 0;
  return {
    taunt: neat ? 'Neatly done. I’ll be charging you for the elegance.' : 'You wore out my carpet working that one out!',
    banter: [neat ? 'Not one ghost wasted!' : 'We got there. Eventually.', 'Next door, please.'], trouble,
  };
}

function night(r: NightReport): Lines {
  const trouble = 'Shh! Breathe. Leave a ghost in the light first.';
  if (r.moment === 'finished') return {
    taunt: 'They stole my deeds! Somebody stop them!',
    banter: [r.timesCaught === 0 ? 'They never even knew we were here.' : 'Not very subtle. But it worked!', 'The town belongs to itself again.'], trouble,
  };
  if (r.moment === 'retry') return {
    taunt: 'Back already? Visiting hours are over!',
    banter: [r.caughtBy === 'bumped' ? 'You hugged a guard. Give them more room.' : 'That torch loves you. Let a ghost have it.', 'Again. Quieter.'], trouble,
  };
  return {
    taunt: 'Is somebody creeping about up there?',
    banter: [r.timesCaught === 0 ? 'Smooth! Not a peep!' : 'Bit loud, but we got it.', 'One floor down.'], trouble,
  };
}

const OUCH: Record<ChaseReport['lastHitBy'], string> = {
  rock: 'That rock was there first, you know.', buoy: 'Buoys! You can jump those!', barrel: 'Barrelled. By an actual barrel.',
  swan: 'You got pecked by a pedal boat.', tug: 'That tug has terrible manners.', shot: 'Dodge the pink ones!', ram: 'He parked his whole boat on you.', none: 'Not a scratch! Show-off.',
};

function chase(r: ChaseReport): Lines {
  const trouble = 'New ski! Try to keep this one.';
  if (r.moment === 'finished') return {
    taunt: 'Glub. I’ll be sending… glub… an invoice!',
    banter: [r.landingsOnBoats >= 4 ? 'You used his boat as a trampoline!' : 'He floats! Shame.', 'Pockets full of coins. The town eats tonight.'], trouble,
  };
  if (r.moment === 'retry') return {
    taunt: 'Too slow! The rent sails with me!',
    banter: [r.lostTo === 'away' ? 'He got away! Land on his boat, it hurts him most.' : OUCH[r.lastHitBy], 'Again. I almost had him.'], trouble,
  };
  return { taunt: 'Still behind me? How tiresome!', banter: [OUCH[r.lastHitBy], 'Keep up!'], trouble };
}

/** For each level in town, and the Showdown: what is said on the way on, after losing and at the very end, and when something goes wrong. */
function town(r: TownReport): Lines {
  const clean = r.mishaps === 0;
  const say3 = (trouble: string, next: Omit<Lines, 'trouble'>, retry: Omit<Lines, 'trouble'>, finished: Omit<Lines, 'trouble'>): Lines => ({ trouble, ...(r.moment === 'finished' ? finished : r.moment === 'retry' ? retry : next) });
  switch (r.level) {
    case 'street': return say3('Ouch! Leave a ghost on the road first.',
      { taunt: 'Those boxes are still my property! Probably!', banter: [clean ? 'Not a scratch on you. Or the boxes!' : 'A few bumps, but it all arrived!', 'Next street.'] },
      { taunt: 'Leaving so soon? There’s a moving fee!', banter: [`${['No boxes in yet', 'One box in already', 'Two boxes in already'][Math.min(2, r.boxesDelivered)]}. Ghosts stop the carts!`, 'I am not paying for that box.'] },
      { taunt: 'My tenants! Come back! I’ll lower… no, I won’t!', banter: ['Everybody’s moved out of his place!', 'And into ours. Bit crowded.'] });
    case 'roofs': return say3(r.lastMishap === 'robot' ? 'Land on top of them! It’s more fun!' : 'Jump again in the air. Your ghost will catch you.',
      { taunt: 'Get off my roof! And that one! They’re all mine!', banter: [r.robotsSquashed > 0 ? r.robotsSquashed === 1 ? 'One robot flattened. Lovely sound.' : 'Flat robots everywhere. Lovely sound.' : 'Didn’t touch a single robot. Classy.', 'Higher and higher we go.'] },
      { taunt: 'Falling is extra! I’ll add it to the bill!', banter: [r.lastMishap === 'robot' ? 'Those robots are soft on top. Trust me.' : 'Two ghosts, two extra jumps. Use both!', 'Up we go again.'] },
      { taunt: 'Get down from my water tower this instant!', banter: ['I can see the whole town from here!', 'I can see him from here. He’s tiny.'] });
    case 'laundry': return say3('Too much washing! Throw a ghost in!',
      { taunt: 'Those shirts were filthy for a REASON!', banter: [r.biggestWash >= 9 ? r.biggestWash >= 20 ? 'Over twenty in one wash! Look at you go!' : 'That was one huge wash! Look at you go!' : 'Spotless! Mostly.', 'More laundry. Great.'] },
      { taunt: 'Ha! Buried in socks! My favourite!', banter: [r.ghostSheetsUsed === 0 ? 'Try a ghost! It washes every colour it touches.' : 'So close to clean. Watch the front row!', 'Again. I hate folding.'] },
      { taunt: 'My evidence! You washed it! All of it!', banter: ['Every last bundle, all clean!', 'I’m never wearing white again.'] });
    case 'tide': return say3('Stay near your ghost. Those boards never sink.',
      { taunt: 'That’s my driftwood you’re stealing!', banter: [clean ? 'Not even a wet sock!' : 'A bit soggy, but we got it all!', 'The next pier’s worse.'] },
      { taunt: 'Swimming in my sea? That’s a pool fee!', banter: [r.lastMishap === 'wave' ? 'Big wave? Stand beside your ghost!' : 'Keep your feet moving, or the boards will sink!', 'I have seaweed in my hair.'] },
      { taunt: 'Fine! Keep the lounger! It was wobbly anyway!', banter: [clean ? 'Not one splash! Are you part duck?' : 'We saved everything! Even the cooler!', 'Tell me there’s ice cream in it.'] });
    case 'duel': return say3(r.lastHitBy === 'coin' ? 'Jump the coins! They only roll!' : 'Watch the sign over his hat. He can’t hide it!',
      { taunt: 'That was a practice round! It doesn’t count!', banter: [clean ? 'He never even touched you!' : 'Down he went! Did you hear that clang?', 'He’s getting up. Rude.'] },
      { taunt: 'Ha! The house always wins! It’s MY house!', banter: [r.bossHealthLeft < 0.35 ? 'So close! He’s wobbling! Go again!' : 'Hit him when he’s puffed out! His lid pops open!', 'And now you have an extra ghost.'] },
      { taunt: 'My hat! My town! My lovely, lovely rent!', banter: ['WE DID IT! The whole town is ours!', 'No more rent. I might actually smile.'] });
    case 'party': return say3('Shake it off! Find the next tile!',
      { taunt: 'I have a notice to read! Quiet! QUIET!', banter: [r.longestStreak >= 12 ? r.longestStreak >= 20 ? 'Over twenty in a row! Who ARE you?' : 'Over a dozen in a row! Who ARE you?' : 'The street’s dancing! Keep going!', 'My ghost dances better than me.'] },
      { taunt: 'Finally! Silence! Now, as I was saying…', banter: ['He’s reading! Quick, start the music!', 'From the top.'] },
      { taunt: 'WHAT? I can’t hear myself evict you!', banter: ['Loudest street in town!', 'Fine. I danced. Tell nobody.'] });
  }
}
