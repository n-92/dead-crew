import { describe, expect, it } from 'vitest';
import { cleanRoom } from '../../src/ai/director';
import { plansFor, TOWN_PLANS } from '../../src/ai/plans';
import { scriptedRoom } from '../../src/ai/room-script';
import { watchDuel, watchLaundry, watchParty, watchRoofs, watchStreet, watchTide, type RoomWatch } from '../../src/ai/room-watch';
import { RoomReportSchema, type TownReport } from '../../src/ai/schema';
import { DuelRun } from '../../src/game/duel-run';
import { LaundryRun } from '../../src/game/laundry-run';
import { PartyRun } from '../../src/game/party-run';
import { RoofsRun } from '../../src/game/roofs-run';
import type { RoomRun } from '../../src/game/room-run';
import { StreetRun } from '../../src/game/street-run';
import { TideRun } from '../../src/game/tide-run';
import type { Input, World } from '../../src/sim/types';
import { duelBot, laundryBot, partyBot, roofsBot, STILL, streetBot, tideBot, type Habits } from './level-bots';

type Player = (habits: Habits) => (world: never) => Input;
const pair = <R extends RoomRun>(run: R, watch: (run: R) => RoomWatch) => ({ run: run as RoomRun, watch: watch(run) });
const LEVELS: Record<TownReport['level'], { open: () => { run: RoomRun; watch: RoomWatch }; bot: Player }> = {
  street: { open: () => pair(new StreetRun(), watchStreet), bot: streetBot }, roofs: { open: () => pair(new RoofsRun(), watchRoofs), bot: roofsBot },
  laundry: { open: () => pair(new LaundryRun(), watchLaundry), bot: laundryBot }, tide: { open: () => pair(new TideRun(), watchTide), bot: tideBot },
  party: { open: () => pair(new PartyRun(), watchParty), bot: partyBot }, duel: { open: () => pair(new DuelRun(), watchDuel), bot: duelBot },
};

/** Plays one stage and notes when the game would ask the AI early. */
function playStage(id: TownReport['level'], play: (world: World) => Input) {
  const { run, watch } = LEVELS[id].open();
  run.start('mika');
  watch.begin();
  let asked: number | null = null;
  let wavered = false;
  while (run.world!.status === 'running' && run.world!.tick < 60 * 150) {
    run.tick(play(run.world!));
    watch.watch();
    if (run.world!.status !== 'running') break;
    if (watch.nearlyDone()) asked ??= run.world!.tick;
    else if (asked !== null) wavered = true;
  }
  return { run, watch, asked, wavered };
}

describe.each(Object.keys(LEVELS) as TownReport['level'][])('%s and the AI', (id) => {
  const won = playStage(id, LEVELS[id].bot({ skill: 0.95, seed: 5 }) as (world: World) => Input);
  const next = won.watch.report('next') as TownReport;

  it('reports from real play are accepted by the server', () => {
    expect(won.run.world!.status).toBe('won');
    expect(RoomReportSchema.safeParse(next).error).toBeUndefined();
    expect(next).toMatchObject({ level: id, stage: 1, playedAs: 'mika', currentPlan: 'standard' });
  });
  it('asks once, a little before the end', () => {
    expect(won.asked).not.toBeNull();
    expect(won.wavered).toBe(false);
    expect(won.asked!).toBeLessThan(won.run.world!.tick);
  });
  it('gets easier for somebody who is struggling, and harder only for somebody who is not', () => {
    const { easy, hard } = TOWN_PLANS[id];
    // Everybody gets hit a little in a fight, so the Showdown forgives two more.
    const fine = id === 'duel' ? 2 : 0;
    expect(plansFor({ ...next, mishaps: 0, failedTries: 0 })).toEqual(hard);
    expect(plansFor({ ...next, mishaps: fine + 1, failedTries: 0 })).toContain('standard');
    for (const change of [{ mishaps: fine + 2 }, { failedTries: 1 }, { moment: 'retry' as const }]) expect(plansFor({ ...next, ...change })).toEqual([easy]);
    expect(plansFor({ ...next, moment: 'finished' })).toEqual(['standard']);
  });
  it('has a valid written answer for every moment', () => {
    for (const moment of ['next', 'retry', 'finished'] as const) for (const mishaps of [0, 1, 3]) {
      const r = { ...next, moment, mishaps } as TownReport;
      expect(cleanRoom(scriptedRoom(r), r)).toEqual(scriptedRoom(r));
    }
  });
  it('notices when something goes wrong', () => {
    const { run, watch } = playStage(id, () => STILL);
    const report = watch.report('retry') as TownReport;
    expect(RoomReportSchema.safeParse(report).error).toBeUndefined();
    // Nothing happens to somebody who stays on the kerb or the first roof.
    if (id !== 'street' && id !== 'roofs') { expect(run.world!.status).toBe('dead'); expect(report.mishaps).toBeGreaterThan(0); }
  });
});
