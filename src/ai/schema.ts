import { z } from 'zod';
import type { RoomPlan } from './plans';

/**
 * The contract between the game and the AI director.
 * The browser only imports the types, so zod never ships to players.
 */
const count = z.number().int().min(0).max(100_000);
const share = z.number().min(0).max(1);
const crew = z.enum(['juno', 'mika']);
export const PLANS = ['charge', 'rings', 'fans', 'guards', 'hunter'] as const;
const plan = z.enum(PLANS);

/** Only numbers and fixed words, so nobody can slip their own instructions to the AI. */
export const ReportSchema = z.strictObject({
  outcome: z.enum(['lifeLost', 'attemptLost', 'won']),
  playedAs: crew,
  ghosts: z.array(crew).max(3),
  livesLeft: count,
  secondsAlive: z.number().min(0).max(3600),
  knockedOutBy: z.enum(['roller', 'popper', 'boss', 'none']),
  hitsTaken: z.strictObject({ roller: count, popper: count, boss: count }),
  dashes: count,
  robotsBroken: count,
  bossHealthLeft: share,
  averageBossDistance: z.number().min(0).max(40).nullable(),
  timeStandingStill: share,
  timeBesideGhosts: share,
  currentPlan: z.enum(['standard', ...PLANS]),
  attempts: count,
  wins: count,
  recentAttempts: z.array(z.strictObject({ won: z.boolean(), bossLeft: share })).max(5),
});

const line = z.string().min(2).max(110);
const spoken = z.object({ speaker: crew, line });
const banter = z.array(spoken).length(2);

export const DirectionSchema = z.object({
  plan: plan.describe("The Landlord's plan for the next life. Counter how the player actually played."),
  taunt: line.describe('One line said by the Landlord himself, as "I", that makes his plan clear.'),
  banter: banter.describe('Two lines, one by juno and one by mika, reacting to what just happened. Each is {speaker, line}.'),
  bossArrives: spoken.describe('One {speaker, line} shouted by juno or mika later, when the Landlord shows up.'),
  lowHealth: spoken.describe('One {speaker, line} by juno or mika for later, when the player can take only one more hit.'),
  bossAngry: spoken.describe('One {speaker, line} by juno or mika for later, when the Landlord is nearly beaten and gets angry.'),
});

/** The levels made of rooms. `next`: a room is done. `retry`: it starts again. `help`: a long time without progress. `finished`: the last room is done. */
const moment = z.enum(['next', 'retry', 'help', 'finished']);
const common = { moment, playedAs: crew, failedTries: count, seconds: z.number().min(0).max(100_000) };
const shape = z.enum(['circle', 'triangle', 'square']);

const OfficeReport = z.strictObject({
  level: z.literal('office'), ...common,
  room: z.number().int().min(1).max(4),
  ghostsLeft: count, ghostsCalledBack: count, fewestGhosts: count,
  lockedIn: z.boolean(),
  /** Worked out by the game, so a hint is always true. */
  nextStep: z.strictObject({ do: z.enum(['grabKey', 'leaveGhost', 'startOver']), button: shape.nullable(),
    /** Which of two buttons with the same shape. The wrong one can lock you in. */
    side: z.enum(['left', 'right']).nullable() }),
});
const NightReport = z.strictObject({
  level: z.literal('night'), ...common,
  floor: z.number().int().min(1).max(3),
  timesCaught: count, caughtBy: z.enum(['light', 'bumped', 'none']),
  ghostsLeft: count, guardsFooled: count, closeCalls: count,
  timeStandingStill: share,
  currentPlan: z.enum(['standard', 'brisk', 'doubters', 'tired']),
});
const ChaseReport = z.strictObject({
  level: z.literal('chase'), ...common,
  part: z.number().int().min(1).max(3),
  lostTo: z.enum(['sunk', 'away', 'none']),
  hitBy: z.record(z.enum(['rock', 'buoy', 'barrel', 'swan', 'tug', 'shot', 'ram']), count),
  lastHitBy: z.enum(['rock', 'buoy', 'barrel', 'swan', 'tug', 'shot', 'ram', 'none']),
  skisLost: count, jumps: count, landingsOnBoats: count, boatsSunk: count, coins: count,
  timeStandingStill: share,
  timeCloseToBoss: share.nullable(), bossHealthLeft: share.nullable(),
  currentPlan: z.enum(['standard', 'barrels', 'swans', 'ropes', 'rams']),
});
/** The levels in town, and the Showdown. `mishaps` is how often something went wrong in this stage. */
const town = { ...common, stage: z.number().int().min(1).max(3), mishaps: count };
const StreetReport = z.strictObject({
  level: z.literal('street'), ...town,
  boxesDelivered: count, boxesLeft: count, ghostsLeft: count, ghostsHonkedAway: count,
  timeStandingStill: share, currentPlan: z.enum(['standard', 'rush', 'impatient', 'sunday']),
});
const RoofsReport = z.strictObject({
  level: z.literal('roofs'), ...town,
  lastMishap: z.enum(['fall', 'robot', 'none']),
  jumps: count, ghostBoosts: count, robotsSquashed: count, awningBounces: count, shareOfTheWay: share,
  currentPlan: z.enum(['standard', 'patrols', 'gusts', 'quiet']),
});
const LaundryReport = z.strictObject({
  level: z.literal('laundry'), ...town,
  bundlesWashed: count, bundlesLeft: count, ghostSheetsUsed: count, biggestWash: count, longestChain: count,
  currentPlan: z.enum(['standard', 'hurry', 'socks', 'gentle']),
});
const TideReport = z.strictObject({
  level: z.literal('tide'), ...town,
  lastMishap: z.enum(['hole', 'wave', 'none']),
  thingsSaved: count, thingsLeft: count, ghostsLeft: count, bigWaves: count,
  timeStandingStill: share, currentPlan: z.enum(['standard', 'swells', 'rotten', 'calm']),
});
const PartyReport = z.strictObject({
  level: z.literal('party'), ...town,
  lastPart: z.enum(['drums', 'bass', 'melody']),
  tilesHit: count, longestStreak: count, dashes: count, points: count,
  currentPlan: z.enum(['standard', 'remix', 'blackout', 'slow']),
});
const DuelReport = z.strictObject({
  level: z.literal('duel'), ...town,
  lastHitBy: z.enum(['punch', 'coin', 'leap', 'none']),
  hitsLanded: count, punchesBlocked: count, movesDodged: count, ghostsSent: count,
  bossHealthLeft: share, timeStandingStill: share,
  currentPlan: z.enum(['standard', 'fists', 'coins', 'leaps', 'puffed']),
});
export const RoomReportSchema = z.discriminatedUnion('level', [OfficeReport, NightReport, ChaseReport, StreetReport, RoofsReport, LaundryReport, TideReport, PartyReport, DuelReport]);

/** The same shape for every level. Only the plans on offer differ. */
export const roomDirection = (plans: readonly [string, ...string[]]) => z.object({
  plan: z.enum(plans).describe('What the Landlord does next.'),
  taunt: line.describe('One line said by the Landlord himself, as "I". If the plan is not standard, it makes the plan clear.'),
  banter: banter.describe('Two lines, one by juno and one by mika, reacting to what just happened. Each is {speaker, line}.'),
  trouble: spoken.describe('One {speaker, line} by juno or mika for later, the next time something goes wrong. It must fit without knowing what happened.'),
});

export type RoomReport = z.infer<typeof RoomReportSchema>;
export type OfficeReport = z.infer<typeof OfficeReport>;
export type NightReport = z.infer<typeof NightReport>;
export type ChaseReport = z.infer<typeof ChaseReport>;
export type TownReport = Exclude<RoomReport, OfficeReport | NightReport | ChaseReport>;
export type Moment = z.infer<typeof moment>;
export interface RoomDirection { plan: RoomPlan; taunt: string; banter: Spoken[]; trouble: Spoken }

export type Report = z.infer<typeof ReportSchema>;
export type Direction = z.infer<typeof DirectionSchema>;
export type Plan = z.infer<typeof plan>;
export type Spoken = z.infer<typeof spoken>;
