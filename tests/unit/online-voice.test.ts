import { describe, expect, it } from 'vitest';
import { createSpeaker, keepLines, type Lines } from '../../server/online-voice';
import { lineKey, type Spoken } from '../../src/ai/lines';
import { boost } from '../../src/sound/voice';

const TAUNT: Spoken = { speaker: 'boss', line: 'I want my RENT!', mood: 'gloat' };
function setUp(reply: () => Response = () => new Response(new Uint8Array(5_000)), left = 99, key = 'test') {
  const kept = new Map<string, Spoken>();
  const store: Lines = { get: async (k) => kept.get(k) ?? null, setJSON: async (k, v) => { kept.set(k, v); } };
  const sent: Record<string, unknown>[] = [];
  const speak = createSpeaker({ store, key, voices: { 'boss-gloat': 'v1' }, allow: async () => left-- > 0,
    fetch: async (_url, init) => { sent.push(JSON.parse(String(init?.body))); return reply(); } });
  return { store, sent, speak };
}

describe('voices online', () => {
  it('speaks a line the AI wrote, in the right voice', async () => {
    const { store, sent, speak } = setUp();
    await keepLines(store, [TAUNT]);
    const answer = await speak(lineKey('boss', TAUNT.line));
    expect([answer.status, answer.headers.get('content-type')]).toEqual([200, 'audio/mpeg']);
    expect(sent).toMatchObject([{ voice: 'v1', input: 'I want my rent!' }]);
  });
  it('never speaks words the AI did not write', async () => {
    const { store, sent, speak } = setUp();
    await keepLines(store, [TAUNT]);
    for (const name of [lineKey('boss', 'Something rude'), '', '../secrets', 'boss-']) expect((await speak(name)).status).toBe(204);
    expect(sent).toEqual([]);
  });
  it('stays silent, and spends nothing, past the daily limit or without a key', async () => {
    for (const { store, sent, speak } of [setUp(undefined, 0), setUp(undefined, 99, '')]) {
      await keepLines(store, [TAUNT]);
      expect((await speak(lineKey('boss', TAUNT.line))).status).toBe(204);
      expect(sent).toEqual([]);
    }
  });
  it('stays silent, and is not remembered, when the host fails', async () => {
    for (const reply of [() => new Response('', { status: 500 }), () => new Response(new Uint8Array(3)), () => { throw new Error('offline'); }]) {
      const { store, speak } = setUp(reply);
      await keepLines(store, [TAUNT]);
      const answer = await speak(lineKey('boss', TAUNT.line));
      expect([answer.status, answer.headers.get('cache-control')]).toEqual([204, 'no-store']);
    }
  });
});

it('makes quiet live lines as loud as the recordings, without crackling', () => {
  expect(boost(new Float32Array([0.06, -0.06]))).toBeCloseTo(2.03, 1);
  expect(boost(new Float32Array([0.6, ...Array<number>(99).fill(0)]))).toBeCloseTo(1.5);
  expect(boost(new Float32Array(9))).toBe(1);
});
