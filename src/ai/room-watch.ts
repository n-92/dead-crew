import type { ChaseRun } from '../game/chase-run';
import type { DuelRun } from '../game/duel-run';
import type { NightRun } from '../game/night-run';
import type { LaundryRun } from '../game/laundry-run';
import type { OfficeRun } from '../game/office-run';
import type { PartyRun } from '../game/party-run';
import type { RoofsRun } from '../game/roofs-run';
import type { RoomRun } from '../game/room-run';
import type { StreetRun } from '../game/street-run';
import type { TideRun } from '../game/tide-run';
import { TICKS_PER_SECOND } from '../sim/config';
import { BOATS, landlordOf, type Hazard } from '../sim/chase/chase';
import { distance } from '../sim/geometry';
import { SHAPES, type Room } from '../sim/office/room';
import { partOf } from '../sim/party/party';
import type { GameEvent, World } from '../sim/types';
import type { ChaseReport, Moment, NightReport, OfficeReport, RoomReport, TownReport } from './schema';

/** Quietly notes how one try at a room goes, so the crew and the Landlord can react to it. */
export interface RoomWatch {
  /** Call whenever a room opens, for the first time or again. */
  begin(): void;
  /** Call after every tick. */
  watch(): void;
  /** The end is close and sure enough that it is worth asking the AI already, so the answer is ready in time. */
  nearlyDone(): boolean;
  /** Nothing has moved forward for a long time. */
  needsHelp(): boolean;
  report(moment: Moment): RoomReport;
}

const share = (part: number, whole: number) => Math.round((part / Math.max(1, whole)) * 100) / 100;
const isStill = ({ player: p }: World) => Math.hypot(p.x - p.prevX, p.z - p.prevZ) < 0.01;
const seconds = (ticks: number) => Math.round(ticks / TICKS_PER_SECOND);
const count = (world: World, type: World['events'][number]['type']) => world.events.filter((e) => e.type === type).length;

const ANYWHERE = { button: null, side: null };
/** A button in words: its shape, and which one if there are two like it. */
function describe({ plates }: Room, index: number) {
  const plate = plates[index]!;
  const twin = plates.find((p, i) => i !== index && p.colour === plate.colour);
  return { button: SHAPES[plate.colour], side: twin ? (plate.x < twin.x ? 'left' as const : 'right' as const) : null };
}

/** This long without leaving a ghost or opening a door, and a friend speaks up. */
const PATIENCE = 40 * TICKS_PER_SECOND;

export function watchOffice(run: OfficeRun): RoomWatch {
  let calledBack = 0;
  let quiet = 0;
  return {
    begin() { calledBack = quiet = 0; },
    watch() {
      const world = run.world!;
      calledBack += count(world, 'ghostGone');
      quiet = world.events.some((e) => e.type === 'ghostLeft' || e.type === 'doorOpen') ? 0 : quiet + 1;
    },
    nearlyDone: () => false,
    // The first room teaches with its own hints, and "locked in" already says what to do.
    needsHelp() {
      if (run.room === 0 || run.stuck || quiet < PATIENCE) return false;
      quiet = 0;
      return true;
    },
    report(moment): OfficeReport {
      const { office, player, tick } = run.world!;
      const next = run.nextStep(moment === 'retry');
      return {
        level: 'office', moment, playedAs: player.character, room: run.room + 1, failedTries: run.tries, seconds: seconds(tick),
        ghostsLeft: office.placed, ghostsCalledBack: calledBack, fewestGhosts: office.room.ghosts, lockedIn: run.stuck,
        nextStep: next === null ? { do: 'startOver', ...ANYWHERE } : next.do === 'grabKey' ? { do: 'grabKey', ...ANYWHERE }
          : { do: 'leaveGhost', ...(next.plate === null ? ANYWHERE : describe(office.room, next.plate)) },
      };
    },
  };
}

export function watchNight(run: NightRun): RoomWatch {
  let caught = 0, fooled = 0, spotted = 0, still = 0;
  let by: NightReport['caughtBy'] = 'none';
  return {
    begin() { caught = fooled = spotted = still = 0; by = 'none'; },
    watch() {
      const world = run.world!;
      if (count(world, 'caught')) { caught++; by = world.night.bumped ? 'bumped' : 'light'; }
      fooled += count(world, 'lured');
      spotted += count(world, 'spotted');
      if (isStill(world)) still++;
    },
    /** With the deed in hand only the way out is left. */
    nearlyDone: () => run.world!.night.hasDeed,
    needsHelp: () => false,
    report(moment): NightReport {
      const { night, player, tick } = run.world!;
      return {
        level: 'night', moment, playedAs: player.character, floor: run.room + 1, failedTries: run.tries, seconds: seconds(tick),
        timesCaught: caught, caughtBy: by, ghostsLeft: night.placed, guardsFooled: fooled, closeCalls: Math.max(0, spotted - caught),
        timeStandingStill: share(still, tick), currentPlan: run.plan,
      };
    },
  };
}

export function watchChase(run: ChaseRun): RoomWatch {
  const none = (): Record<Hazard, number> => ({ rock: 0, buoy: 0, barrel: 0, swan: 0, tug: 0, shot: 0, ram: 0 });
  let hits = none();
  let skis = 0, jumps = 0, landings = 0, sunk = 0, still = 0, close = 0, fight = 0;
  let lowest: number | null = null;
  return {
    begin() { hits = none(); skis = jumps = landings = sunk = still = close = fight = 0; lowest = null; },
    watch() {
      const world = run.world!;
      const lost = count(world, 'wipeout');
      if (world.chase.hurtBy && (lost || count(world, 'hurt'))) hits[world.chase.hurtBy]++;
      const landed = count(world, 'stomp');
      skis += lost;
      landings += landed;
      // Landing on a boat bounces you straight into another jump, which nobody chose.
      jumps += Math.max(0, count(world, 'jump') - landed);
      sunk += count(world, 'sunk');
      if (Math.abs(world.player.x - world.player.prevX) < 0.01) still++;
      const boss = landlordOf(world);
      if (boss) { fight++; if (distance(boss, world.player) < 7) close++; lowest = Math.max(0, boss.hp / BOATS.landlord.hp); }
      if (world.status === 'won' && fight > 0) lowest = 0;
    },
    /** Nothing new arrives in the last stretch before a gate. */
    nearlyDone() { const { leg, gone } = run.world!.chase; return leg.fight === null && gone > leg.length - 40; },
    needsHelp: () => false,
    report(moment): ChaseReport {
      const { chase, player, tick } = run.world!;
      return {
        level: 'chase', moment, playedAs: player.character, part: run.room + 1, failedTries: run.tries, seconds: seconds(tick),
        lostTo: chase.lost ?? 'none', hitBy: { ...hits }, lastHitBy: chase.hurtBy ?? 'none', skisLost: skis,
        jumps, landingsOnBoats: landings, boatsSunk: sunk, coins: run.coins, timeStandingStill: share(still, tick),
        timeCloseToBoss: fight ? share(close, fight) : null, bossHealthLeft: lowest === null ? null : Math.round(lowest * 100) / 100,
        currentPlan: run.plan,
      };
    },
  };
}

type Kind = GameEvent['type'];
/** Counts events by name over one try. The levels in town only differ in which ones they report. */
function watchTown(run: RoomRun, mishaps: readonly Kind[], nearlyDone: () => boolean, report: (seen: (...kinds: Kind[]) => number, still: number) => Omit<TownReport, 'moment' | 'playedAs' | 'failedTries' | 'seconds' | 'stage' | 'mishaps'>, also: { begin?(): void; watch?(world: World): void } = {}): RoomWatch {
  let tally: Partial<Record<Kind, number>> = {};
  let still = 0;
  const seen = (...kinds: Kind[]) => kinds.reduce((sum, kind) => sum + (tally[kind] ?? 0), 0);
  return {
    begin() { tally = {}; still = 0; also.begin?.(); },
    watch() {
      const world = run.world!;
      for (const { type } of world.events) tally[type] = (tally[type] ?? 0) + 1;
      if (isStill(world)) still++;
      also.watch?.(world);
    },
    nearlyDone,
    needsHelp: () => false,
    report(moment) {
      const { player, tick } = run.world!;
      return { moment, playedAs: player.character, failedTries: run.tries, seconds: seconds(tick), stage: run.room + 1, mishaps: seen(...mishaps), ...report(seen, share(still, tick)) } as TownReport;
    },
  };
}

export function watchStreet(run: StreetRun): RoomWatch {
  return watchTown(run, ['bump'], () => { const s = run.world!.street; return s.carrying && s.delivered === s.street.boxes - 1; }, (seen, still) => {
    const { street } = run.world!;
    return { level: 'street', boxesDelivered: street.delivered, boxesLeft: street.street.boxes - street.delivered, ghostsLeft: street.placed, ghostsHonkedAway: seen('honk'), timeStandingStill: still, currentPlan: run.plan };
  });
}

export function watchRoofs(run: RoofsRun): RoomWatch {
  let furthest = 0;
  let boosts = 0, before = 0;
  return watchTown(run, ['bonk', 'fellOff'], () => furthest > run.world!.roofs.block.goal - 14, (seen) => {
    const { roofs } = run.world!;
    return { level: 'roofs', lastMishap: roofs.hurtBy ?? 'none', jumps: seen('hop'), ghostBoosts: boosts, robotsSquashed: seen('squashed'), awningBounces: seen('boing'), shareOfTheWay: Math.min(1, share(Math.max(0, furthest), roofs.block.goal)), currentPlan: run.plan };
  }, {
    begin() { furthest = boosts = before = 0; },
    watch({ player, roofs }) { furthest = Math.max(furthest, player.x); if (roofs!.boosts > before) boosts++; before = roofs!.boosts; },
  });
}

export function watchLaundry(run: LaundryRun): RoomWatch {
  let biggest = 0;
  return watchTown(run, ['overflow'], () => { const { washed, load } = run.world!.laundry; return washed > load.bundles * 0.85; }, () => {
    const { laundry: s } = run.world!;
    return { level: 'laundry', bundlesWashed: s.washed, bundlesLeft: Math.max(0, s.load.bundles - s.washed), ghostSheetsUsed: s.placed, biggestWash: biggest, longestChain: s.bestChain, currentPlan: run.plan };
  }, { begin() { biggest = 0; }, watch(world) { biggest = Math.max(biggest, count(world, 'washed')); } });
}

export function watchTide(run: TideRun): RoomWatch {
  return watchTown(run, ['fellIn'], () => { const { saved, pier } = run.world!.tide; return saved >= pier.things - 2; }, (_seen, still) => {
    const { tide } = run.world!;
    return { level: 'tide', lastMishap: tide.fellTo ?? 'none', thingsSaved: tide.saved, thingsLeft: tide.pier.things - tide.saved, ghostsLeft: tide.placed, bigWaves: tide.waves, timeStandingStill: still, currentPlan: run.plan };
  });
}

export function watchParty(run: PartyRun): RoomWatch {
  return watchTown(run, ['offBeat'], () => { const { part, dances } = run.world!.party; return part === 2 && dances[2]!.filter((t) => t.done === null).length <= 4; }, (seen) => {
    const { party } = run.world!;
    return { level: 'party', lastPart: partOf(party), tilesHit: party.hits, longestStreak: party.bestStreak, dashes: seen('dash'), points: party.score, currentPlan: run.plan };
  });
}

export function watchDuel(run: DuelRun): RoomWatch {
  return watchTown(run, ['ouch'], () => run.health.his < 0.22, (_seen, still) => {
    const { duel: d } = run.world!;
    return { level: 'duel', lastHitBy: d.lastHurtBy ?? 'none', hitsLanded: d.landed, punchesBlocked: d.blocks, movesDodged: d.dodges, ghostsSent: d.ghostsSent,
      bossHealthLeft: Math.round(run.health.his * 100) / 100, timeStandingStill: still, currentPlan: run.plan };
  });
}
