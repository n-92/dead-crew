import { describe, expect, it } from 'vitest';
import { withinDay, type Counts } from '../../server/daily';
import { garbled } from '../../server/director';
import { fakeModel, says } from './fake-model';

/** Behaves like the real store: a save made from an old reading is refused. */
function store() {
  const kept = new Map<string, { data: number; etag: string }>();
  let version = 0;
  const counts: Counts = {
    getWithMetadata: async (key) => { await Promise.resolve(); return kept.get(key) ?? null; },
    setJSON: async (key, data, o) => {
      const now = kept.get(key);
      if ('onlyIfNew' in o ? now : now?.etag !== o.onlyIfMatch) return { modified: false };
      kept.set(key, { data, etag: String(++version) });
      return { modified: true };
    },
  };
  return { kept, counts };
}
const day = new Date('2027-01-05T12:00:00Z');

describe('the daily limit online', () => {
  it('stops at the limit and starts again the next day', async () => {
    const { counts } = store();
    const answers = [];
    for (let i = 0; i < 4; i++) answers.push(await withinDay(counts, 3, day));
    expect(answers).toEqual([true, true, true, false]);
    expect(await withinDay(counts, 3, new Date('2027-01-06T00:00:01Z'))).toBe(true);
  });
  it('never lets more through when players ask at the same moment', async () => {
    const { kept, counts } = store();
    const said = await Promise.all(Array.from({ length: 12 }, () => withinDay(counts, 3, day)));
    const yes = said.filter(Boolean).length;
    expect(yes).toBeGreaterThan(0);
    expect(yes).toBeLessThanOrEqual(3);
    expect(kept.get('2027-01-05')!.data).toBe(yes);
  });
  it('says no when the count is broken or out of reach, so nothing is spent', async () => {
    const { counts, kept } = store();
    kept.set('2027-01-05', { data: Number.NaN, etag: 'x' });
    expect(await withinDay(counts, 3, day)).toBe(false);
    expect(await withinDay({ ...counts, getWithMetadata: async () => { throw new Error('down'); } }, 3, day)).toBe(false);
  });
  it('spends nothing on hello, or once the limit says no', async () => {
    const { sent, direct } = fakeModel(() => says('{}'), { sleeps: false, allow: () => false });
    expect((await direct(new Request('http://game.test/api/director'))).status).toBe(202);
    const night = { level: 'night', moment: 'next', playedAs: 'mika', floor: 1, failedTries: 0, seconds: 30, timesCaught: 0, caughtBy: 'none', ghostsLeft: 2, guardsFooled: 2, closeCalls: 1, timeStandingStill: 0.4, currentPlan: 'standard' };
    expect((await direct(new Request('http://game.test/api/director', { method: 'POST', body: JSON.stringify(night) }))).status).toBe(429);
    expect(sent).toHaveLength(0);
  });
});

describe('garbled answers', () => {
  it('throws away lines with scraps of code in them', () => {
    for (const bad of ['I will run you out of rent!\',\'banter_extra', 'I shall charge you extra!","banter":[{"speaker', 'Pay up! {', 'Rent is due"', 'Hello\\n there', 'I will charge through your deposit! reward!', 'I will run circles around you! survived!/charge']) expect(garbled(bad), bad).toBe(true);
  });
  it('keeps everything a person would say', () => {
    for (const good of ["You can't run from my late fees!", 'Forty-six seconds. That is a new record!', 'He called it "a small deposit".', 'Fees: 50% more, darling...', 'Ha! Who\'s "best", then?', 'Snacks & explosions — perfect.', 'Well... fine, I suppose.']) expect(garbled(good), good).toBe(false);
  });
  it('gives the game nothing, so the written lines are used', async () => {
    const answer = { plan: 'brisk', taunt: 'Rent!","banter":[{', banter: [{ speaker: 'juno', line: 'Ha!' }, { speaker: 'mika', line: 'Quite.' }], trouble: { speaker: 'juno', line: 'Oops!' } };
    const { direct } = fakeModel(() => says(JSON.stringify(answer)));
    const night = { level: 'night', moment: 'next', playedAs: 'mika', floor: 1, failedTries: 0, seconds: 30, timesCaught: 0, caughtBy: 'none', ghostsLeft: 2, guardsFooled: 2, closeCalls: 1, timeStandingStill: 0.4, currentPlan: 'standard' };
    expect((await direct(new Request('http://game.test/api/director', { method: 'POST', body: JSON.stringify(night) }))).status).toBe(502);
  });
});

it('counts many requests at once, and still stops at the limit', async () => {
  const kept = new Map<string, { data: number; etag: string }>();
  const pause = () => new Promise((ok) => setTimeout(ok, 1));
  const counts: Counts = {
    getWithMetadata: async (key) => { await pause(); return kept.get(key) ?? null; },
    setJSON: async (key, value, o) => {
      await pause();
      if (kept.get(key)?.etag !== ('onlyIfMatch' in o ? o.onlyIfMatch : undefined)) return { modified: false };
      kept.set(key, { data: value, etag: String(value) });
      return { modified: true };
    },
  };
  const now = new Date();
  for (let i = 0; i < 20; i++) expect(await Promise.all(Array.from({ length: 6 }, () => withinDay(counts, 1_000, now, 10)))).toEqual(Array(6).fill(true));
  kept.clear();
  let yes = 0;
  for (let i = 0; i < 400; i++) if (await withinDay(counts, 50, now, 10)) yes++;
  expect(yes).toBe(50);
});
