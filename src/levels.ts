import type { RoomPlan } from './ai/plans';
import { watchChase, watchDuel, watchLaundry, watchNight, watchOffice, watchParty, watchRoofs, watchStreet, watchTide, type RoomWatch } from './ai/room-watch';
import { ChaseRun } from './game/chase-run';
import { DuelRun } from './game/duel-run';
import { LaundryRun } from './game/laundry-run';
import { NightRun } from './game/night-run';
import { OfficeRun } from './game/office-run';
import { PartyRun } from './game/party-run';
import { RoofsRun } from './game/roofs-run';
import type { RoomRun } from './game/room-run';
import { StreetRun } from './game/street-run';
import { TideRun } from './game/tide-run';
import { CHASE, CHASE_PLANS, LANDLORD, type ChasePlan, landlordOf, ramTime } from './sim/chase/chase';
import { DUEL_PLANS, isOpen, isWarning, type DuelPlan } from './sim/duel/duel';
import { distance } from './sim/geometry';
import { LAUNDRY, LAUNDRY_PLANS, sheetsReady, type LaundryPlan } from './sim/laundry/laundry';
import { isBusy, isHidden, isWaking, NIGHT, NIGHT_PLANS, type NightPlan } from './sim/night/night';
import { willBeSeen } from './sim/night/sight';
import { isOn, OFFICE } from './sim/office/office';
import { SHAPES } from './sim/office/room';
import { PARTY, PARTY_PLANS, partOf, type PartyPlan } from './sim/party/party';
import { PARTS } from './sim/party/songs';
import { ROOFS_PLANS, type RoofsPlan } from './sim/roofs/roofs';
import { ghostTime, laneAt, STREET, STREET_PLANS, type StreetPlan } from './sim/street/street';
import { boardAt, isHeld, TIDE, TIDE_PLANS, type TidePlan } from './sim/tide/tide';
import type { Mood } from './sound/music';

/** What a level made of rooms adds to the shared way of playing one: its rules, its mood and its hints. */
export interface RoomLevel {
  id: 'office' | 'night' | 'chase' | 'street' | 'roofs' | 'laundry' | 'tide' | 'party' | 'duel';
  run: RoomRun;
  music: Mood;
  /** The one-word instruction on the first banner. */
  opening: string;
  /** What one of its rooms is called. */
  part: string;
  time: 'day' | 'night';
  /** Seconds to celebrate at the very end. */
  party: number;
  /** Notes how each room is played, for the AI. */
  watch: RoomWatch;
  /** Has the Landlord try something in the next room opened, and says what in a few words. Null where he has no plans. */
  usePlan: ((plan: RoomPlan) => string) | null;
  /** What goes in the save, and whether it beats the old one. */
  score(): number;
  beats(score: number, best: number): boolean;
  hint(touch: boolean): string | null;
  /** True while a hint can wait for somebody to finish talking. Leave it out where hints always come first. */
  calm?(): boolean;
  /** What to head for, so an arrow can point there when it is off the screen. Null when there is no missing it. */
  goal(): { x: number; z: number; name: string } | null;
  /** Said when the last chance goes, before the room starts again. */
  lost?(): string;
  /** Said while celebrating the end of a room. */
  won?(): string | null;
}

const hold = (touch: boolean) => (touch ? 'Hold the ghost button' : 'Hold Space');
const more = (score: number, best: number) => score > best;
const chances = (left: number) => (left === 1 ? 'One more chance' : `${left} more chances`);
const faster = (score: number, best: number) => score < best;
const isHolding = (leaving: number, needed: number) => leaving > 6 && leaving < needed;

export function keyOffice(): RoomLevel & { run: OfficeRun } {
  const run = new OfficeRun();
  return {
    id: 'office', run, music: 'menu', opening: 'Open!', part: 'Room', time: 'day', party: 2.4, score: () => run.seconds, beats: faster,
    watch: watchOffice(run), usePlan: null,
    goal: () => ({ ...run.world!.office.room.key, name: 'Key' }),
    /** The first room teaches by doing: each hint waits for the step before it. */
    hint(touch) {
      const world = run.world!;
      const { leaving, open, room, pressed } = world.office;
      if (isHolding(leaving, OFFICE.hold)) return 'Keep holding…';
      if (run.stuck) return touch ? 'Locked in! Tap Start over' : 'Locked in! Press R to start over';
      // A door with several buttons says how many are still missing, or one button looks broken.
      const on = room.plates.find((plate) => isOn(world.player, plate));
      const partners = room.plates.flatMap((plate, i) => (plate.colour === on?.colour ? [pressed[i]] : []));
      const held = partners.filter(Boolean).length;
      if (on && held < partners.length) return `${held} of ${partners.length} ${SHAPES[on.colour]} buttons held`;
      if (run.room !== 0) return null;
      if (world.ghosts.length > 0) return open.a ? 'Your ghost holds the door. Grab the key!' : null;
      if (on) return `${hold(touch)} to leave a ghost here`;
      return world.tick < 30 ? null : 'Stand on the button';
    },
  };
}

export function nightShift(): RoomLevel & { run: NightRun } {
  const run = new NightRun();
  return {
    id: 'night', run, music: 'night', opening: 'Sneak!', part: 'Floor', time: 'night', party: 2.4, score: () => run.seconds, beats: faster,
    watch: watchNight(run), usePlan: (plan) => NIGHT_PLANS[run.plan = plan as NightPlan].notice,
    // Back on the mat with nobody looking, there is time to listen.
    calm: () => { const w = run.world!; return w.night.gasp === 0 && isHidden(w); },
    goal: () => { const { night } = run.world!; return night.hasDeed ? { ...night.floor.exit, name: 'Exit' } : { ...night.deed, name: 'Deed' }; },
    hint(touch) {
      const { night, ghosts, player } = run.world!;
      const { floor, guards } = night;
      if (night.gasp > 0) {
        const why = night.bumped ? 'Too close!' : 'Seen!';
        return night.chances === 0 ? `${why} This floor starts over` : `${why} ${night.chances === 1 ? 'One more chance' : `${night.chances} more chances`}`;
      }
      if (guards.some((g) => g.alert > 0)) return 'Get out of the light!';
      if (isHolding(night.leaving, NIGHT.hold)) return 'Keep holding…';
      if (night.hasDeed) return run.room === 0 ? 'Got it! Now get to the exit' : 'Now get to the exit';
      if (distance(night.deed, floor.deed) > 0.1) return 'You dropped the deed. Go back for it';
      const busy = guards.some(isBusy);
      if (ghosts.length > 0 && !busy && !ghosts.some((g) => willBeSeen(floor, g))) return 'No guard will see that ghost. Leave one closer to the light';
      if (run.room !== 0) return null;
      // Once you are past the corner the ghost has done its job, so the hints only go forwards.
      const past = player.x > guards[0]!.x || player.x > -3;
      if (past && !guards.some((g) => g.mood === 'lured' && g.x < player.x)) return 'Grab the deed!';
      if (guards.some(isWaking)) return 'Quick! The guard is about to look up';
      if (busy) return 'Now! Walk past while the light is blue';
      if (ghosts.length > 0) return 'Good. Step back and wait for the guard to see it';
      return floor.spot && distance(player, floor.spot) < 0.8 ? `${hold(touch)} to leave a ghost here` : 'Walk to the glowing spot';
    },
  };
}

export function getaway(): RoomLevel & { run: ChaseRun } {
  const run = new ChaseRun();
  let steered = false;
  return {
    id: 'chase', run, music: 'chase', opening: 'Chase!', part: 'Part', time: 'day', party: 3.8,
    score: () => run.coins, beats: more,
    watch: watchChase(run), usePlan: (plan) => CHASE_PLANS[run.plan = plan as ChasePlan].notice,
    goal: () => null,
    lost: () => (run.world!.chase.lost === 'away' ? 'He reached the harbour! Again!' : 'All three skis sunk. Again!'),
    won: () => {
      const { bonus } = run.world!.chase;
      return [bonus.skis && `Skis saved: +${bonus.skis}`, bonus.early && `Caught him early: +${bonus.early}`].filter(Boolean).join('   ') || null;
    },
    /** Danger comes first. Lessons and news wait for calm water. */
    hint(touch) {
      const world = run.world!;
      const { chase, player, ghosts, tick } = world;
      const boss = landlordOf(world);
      const ram = boss && ramTime(boss);
      if (ram !== null && ram < LANDLORD.ram.warn && boss!.age < 1000) return 'He’s coming through! Get out of the red';
      // A full wall of buoys can only be jumped.
      const wall = chase.things.filter((t) => t.kind === 'buoy' && t.z < player.z && t.z > player.z - 27);
      const full = wall.some((t) => wall.filter((o) => Math.abs(o.z - t.z) < 0.1).length >= 9);
      if (full && (run.room === 0 || boss)) return touch ? 'Tap Jump at the white line' : 'Press Space at the white line to jump';
      if (tick === 1) steered = false;
      if (Math.abs(player.x) > 2) steered = true;
      if (run.room === 0 && !steered && ghosts.length === 0) return touch ? 'Drag anywhere to steer' : 'Steer with WASD or the arrow keys';
      if (ghosts.length > 0 && player.hp === CHASE.hull && player.safeTicks > 20 && chase.lives < CHASE.lives) return chase.lives > 1 ? 'New ski! Your ghost rides with you now' : 'Last ski! Your ghosts have your back';
      if (run.room > 0 && tick < 230 && ghosts.length > 0) return ghosts.length === 1 ? 'Fresh skis! And your ghost came too' : 'Fresh skis! And your ghosts came too';
      if (boss && boss.age > 100 && boss.age < 330) return 'Jump onto his boat! That hurts most';
      if (run.room !== 0) return null;
      const swans = chase.boats.filter((b) => b.kind === 'skiff' && b.z < player.z);
      if (swans.length >= 3) return 'Jump and land on boats to sink them';
      if (swans.length > 0 && tick < 1200) return 'You shoot by yourself';
      return null;
    },
  };
}

export function movingDay(): RoomLevel & { run: StreetRun } {
  const run = new StreetRun();
  const isHonking = () => { const w = run.world!; return w.ghosts.some((g) => ghostTime(w, g.id) < STREET.honk); };
  return {
    id: 'street', run, music: 'street', opening: 'Cross!', part: 'Street', time: 'day', party: 2.4, score: () => run.seconds, beats: faster,
    watch: watchStreet(run), usePlan: (plan) => STREET_PLANS[run.plan = plan as StreetPlan].notice,
    calm: () => { const w = run.world!; return run.room > 0 && w.player.safeTicks === 0 && !isHonking(); },
    goal: () => { const { street: s } = run.world!; return s.carrying ? { ...s.street.van, name: 'Van' } : { ...s.street.pile, name: 'Box' }; },
    lost: () => 'Too many bumps. Same street, fresh boxes!',
    hint(touch) {
      const world = run.world!;
      const { street: s, ghosts, player } = world;
      if (player.safeTicks > 0) return `Bumped! Your ghost stops the carts. ${chances(s.chances)}`;
      if (isHolding(s.leaving, STREET.hold)) return 'Keep holding…';
      if (isHonking()) return 'They’re honking your ghost away!';
      if (run.room !== 0 || s.delivered > 1) return null;
      if (!s.carrying) return s.delivered === 0 ? 'Grab a box' : 'One in! Go back for the next box';
      if (ghosts.length > 0) return 'The carts wait for your ghost. Go!';
      if (s.placed > 0) return null;
      return laneAt(world, player.z) || Math.abs(player.z - s.street.pile.z) > 1.2 ? `${hold(touch)} to leave a ghost. Carts stop for it` : 'Take the box across to the van';
    },
  };
}

export function rooftops(): RoomLevel & { run: RoofsRun } {
  const run = new RoofsRun();
  let boosted = false;
  return {
    id: 'roofs', run, music: 'roofs', opening: 'Jump!', part: 'Block', time: 'day', party: 2.4, score: () => run.seconds, beats: faster,
    watch: watchRoofs(run), usePlan: (plan) => ROOFS_PLANS[run.plan = plan as RoofsPlan].notice,
    calm: () => run.room > 0 && run.world!.player.safeTicks === 0,
    goal: () => null,
    lost: () => 'That’s three tumbles. Up you get!',
    hint(touch) {
      const { roofs: r, player, tick } = run.world!;
      if (tick === 1) boosted = false;
      if (r.boosts > 0) boosted = true;
      if (player.safeTicks > 0) return `${r.hurtBy === 'robot' ? 'Land on top of the robots!' : 'Your ghost carried you back up.'} ${chances(r.chances)}`;
      if (run.room !== 0) return null;
      const press = touch ? 'Tap Jump' : 'Press Space';
      if (player.x < 5) return touch ? 'Drag right to run' : 'Run right with D or the arrow key';
      if (player.x < 22 && !boosted) return r.onGround ? `${press} to jump` : `${press} again for a ghost boost!`;
      return null;
    },
  };
}

export function laundromat(): RoomLevel & { run: LaundryRun } {
  const run = new LaundryRun();
  let thrown = 0;
  let warned = 0;
  return {
    id: 'laundry', run, music: 'laundry', opening: 'Match!', part: 'Load', time: 'day', party: 2.4, score: () => run.seconds, beats: faster,
    watch: watchLaundry(run), usePlan: (plan) => LAUNDRY_PLANS[run.plan = plan as LaundryPlan].notice,
    calm: () => run.room > 0 && run.world!.tick > warned,
    goal: () => null,
    lost: () => 'Buried in washing! Start the load again!',
    hint(touch) {
      const world = run.world!;
      const { laundry: s, tick, events } = world;
      if (tick <= 1) thrown = warned = 0;
      if (events.some((e) => e.type === 'toss')) thrown++;
      if (events.some((e) => e.type === 'overflow')) warned = tick + 100;
      if (tick < warned) return `Too full! Your ghosts cleared the front. ${chances(s.chances)}`;
      if (s.leaving > 6 && s.leaving < LAUNDRY.hold && sheetsReady(world) > 0) return 'Keep holding…';
      const full = s.belts.some((belt) => belt.length >= LAUNDRY.full);
      if (full) return sheetsReady(world) > 0 ? `Nearly full! ${touch ? 'Hold Throw' : hold(touch)} to throw a ghost` : 'Nearly full! Clear the front row';
      if (run.room !== 0) return null;
      if (thrown < 2) return touch ? 'Tap Throw. Three of a colour get washed' : 'Press Space to throw. Three of a colour get washed';
      if (thrown >= 5 && s.placed === 0) return `${touch ? 'Hold Throw' : hold(touch)} to throw a ghost. It washes every colour it touches`;
      return null;
    },
  };
}

export function highTide(): RoomLevel & { run: TideRun } {
  const run = new TideRun();
  const waveNear = () => { const { wave } = run.world!.tide; return wave <= TIDE.warn && wave > -TIDE.roll; };
  return {
    id: 'tide', run, music: 'tide', opening: 'Keep moving!', part: 'Pier', time: 'day', party: 2.4, score: () => run.seconds, beats: faster,
    watch: watchTide(run), usePlan: (plan) => TIDE_PLANS[run.plan = plan as TidePlan].notice,
    calm: () => run.room > 0 && run.world!.player.safeTicks === 0 && !waveNear(),
    goal: () => {
      const { tide, player } = run.world!;
      const near = [...tide.things].sort((a, b) => distance(a, player) - distance(b, player))[0];
      return near ? { x: near.x, z: near.z, name: 'Grab' } : null;
    },
    lost: () => 'Soaked three times. Dry off and go again!',
    hint(touch) {
      const world = run.world!;
      const { tide, player } = world;
      const dry = isHeld(world, boardAt(player));
      if (waveNear()) return dry ? 'Big wave! You’re safe beside your ghost' : isHolding(tide.leaving, TIDE.hold) ? 'Keep holding…' : `Big wave! ${hold(touch)} and stay by your ghost`;
      if (player.safeTicks > 0) return `Splash! ${chances(tide.chances)}`;
      if (isHolding(tide.leaving, TIDE.hold)) return 'Keep holding…';
      if (run.room !== 0) return null;
      if (tide.saved === 0) return 'Keep moving and grab the glowing things';
      return null;
    },
  };
}

export function blockParty(): RoomLevel & { run: PartyRun } {
  const run = new PartyRun();
  let missed = 0;
  return {
    id: 'party', run, music: 'party', opening: 'Dance!', part: 'Song', time: 'night', party: 3.4, score: () => run.points, beats: more,
    watch: watchParty(run), usePlan: (plan) => PARTY_PLANS[run.plan = plan as PartyPlan].notice,
    calm: () => run.room > 0 && run.world!.tick > missed,
    goal: () => null,
    lost: () => 'The music stopped! From the top!',
    won: () => { const { hits, misses, bestStreak } = run.world!.party; return misses === 0 ? `Perfect! ${hits} out of ${hits}` : `Best streak: ${bestStreak}`; },
    hint() {
      const { party: p, tick, events } = run.world!;
      if (tick <= 1) missed = 0;
      if (events.some((e) => e.type === 'offBeat')) missed = tick + 60;
      if (tick < missed) return p.hits === 0 ? 'Run to the bright tile!' : p.chances === 1 ? 'Missed! Last chance' : 'Missed! Find the next tile';
      if (p.time < PARTY.count * p.beat) return p.part === 0 ? `First, the ${PARTS[0]}…` : `Your ghost keeps the ${PARTS[p.part - 1]} going. Now the ${partOf(p)}!`;
      if (run.room === 0 && p.part === 0 && p.hits < 3) return 'Be on the bright tile when the ring closes';
      return null;
    },
  };
}

export function showdown(): RoomLevel & { run: DuelRun } {
  const run = new DuelRun();
  /** How often each answer has been given, over the whole Showdown. Once it is known, the hint goes. */
  const known = { punch: 0, coin: 0, leap: 0, ghosts: 0 };
  let last: 'punch' | 'coin' | 'leap' | null = null;
  return {
    id: 'duel', run, music: 'duel', opening: 'Hit him!', part: 'Round', time: 'day', party: 5.2, score: () => run.seconds, beats: faster,
    watch: watchDuel(run), usePlan: (plan) => DUEL_PLANS[run.plan = plan as DuelPlan].notice,
    calm: () => !isWarning(run.world!.duel),
    goal: () => null,
    lost: () => 'Down you go! But your old self gets up to help',
    won: () => (run.room === run.rooms.length - 1 ? 'He’s out! For good!' : 'Down he goes!'),
    hint(touch) {
      const { duel: d, ghosts, events, tick } = run.world!;
      if (tick <= 1 && run.room === 0 && run.tries === 0) Object.assign(known, { punch: 0, coin: 0, leap: 0, ghosts: 0 });
      for (const e of events) {
        if (e.type === 'windup') last = e.move;
        if (e.type === 'guarded') known.punch++;
        if (e.type === 'cleared') known.coin++;
        if (e.type === 'leapDown' && !events.some((o) => o.type === 'ouch')) known.leap++;
        if (e.type === 'ghostGo') known.ghosts++;
      }
      if (last && d.boss.doing === last && known[last] < 2) {
        if (last === 'punch') return touch ? 'Drag back to block!' : 'Step back to block!';
        if (last === 'coin') return touch ? 'Coin! Drag up to jump!' : 'Coin! Press W or up to jump!';
        return 'He’s jumping! Run!';
      }
      if (run.room !== 0) return null;
      if (isOpen(d.boss) && d.landed < 8) return touch ? 'Now! Tap Hit!' : 'Now! Press Space!';
      if (d.landed === 0) return touch ? 'Walk up to him and tap Hit' : 'Walk up to him and press Space';
      if (known.ghosts === 0 && ghosts.length > 0 && d.landed > 7) return `${touch ? 'Hold Hit' : hold(touch)} to send your ghost at him`;
      return null;
    },
  };
}
