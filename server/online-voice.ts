import { lineKey, spokenForm, type Spoken } from '../src/ai/lines.ts';

/** The little of a file store that this needs. Netlify Blobs fits it. */
export interface Lines {
  get(key: string, options: { type: 'json'; consistency: 'strong' }): Promise<unknown>;
  setJSON(key: string, value: Spoken): Promise<unknown>;
}
const KEY = /^(juno|mika|boss)-[a-z0-9]{4,20}$/;
const TIMEOUT_MS = 6_000;

/** Remembers what the AI wrote, so that its lines and nothing else can be spoken. */
export const keepLines = async (store: Lines, lines: readonly Spoken[]): Promise<void> => {
  await Promise.all(lines.map((l) => store.setJSON(lineKey(l.speaker, l.line), l)));
};

export interface SpeakerOptions {
  store: Lines;
  key: string;
  /** The host's name for each of our own performances, such as "boss-gloat". */
  voices: Record<string, string>;
  /** Counts one line and says whether it is still within the limits. */
  allow: () => Promise<boolean>;
  fetch?: typeof fetch;
  log?: (message: string) => void;
}

/** Speaks live lines on DeepInfra, with the same open voice model that made the recordings. Silence is always a fine answer. */
export function createSpeaker({ store, key, voices, allow, fetch: send = fetch, log = () => {} }: SpeakerOptions): (name: string) => Promise<Response> {
  const silent = () => new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  return async (name) => {
    if (!key || !KEY.test(name)) return silent();
    try {
      const spoken = await store.get(name, { type: 'json', consistency: 'strong' }) as Spoken | null;
      const voice = spoken && voices[`${spoken.speaker}-${spoken.mood}`];
      if (!voice) return silent();
      if (!await allow()) { log('No voice: over the limit, or could not count.'); return silent(); }
      const answer = await send('https://api.deepinfra.com/v1/openai/audio/speech', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        body: JSON.stringify({ model: 'Qwen/Qwen3-TTS', input: spokenForm(spoken.line), voice, response_format: 'mp3', extra_body: { language: 'English' } }),
      });
      if (!answer.ok) { log(`Voice host error ${answer.status}.`); return silent(); }
      const clip = await answer.arrayBuffer();
      if (clip.byteLength < 1_000) { log('The voice came back empty.'); return silent(); }
      // The same name always means the same words, so nobody has to pay for them twice.
      return new Response(clip, { headers: {
        'content-type': 'audio/mpeg', 'cache-control': 'public, max-age=86400, immutable', 'netlify-cdn-cache-control': 'public, durable, max-age=86400, immutable', 'netlify-vary': 'query=v',
      } });
    } catch (error) {
      log(`Could not speak a line: ${error instanceof Error ? error.message : String(error)}`);
      return silent();
    }
  };
}
