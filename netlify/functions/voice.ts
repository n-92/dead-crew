import { getStore } from '@netlify/blobs';
import voices from '../../art/voices/online.json' with { type: 'json' };
import { withinDay, type Counts } from '../../server/daily.ts';
import { createSpeaker, type Lines } from '../../server/online-voice.ts';

/** The voices of live lines. Needs DEEPINFRA_API_KEY in the site's settings. Without it, live lines are text only. */
const speak = createSpeaker({
  store: getStore('ai-lines') as unknown as Lines,
  key: process.env.DEEPINFRA_API_KEY ?? '',
  voices,
  // About 40 letters a line, so this is at most about $1.45 a day.
  allow: () => withinDay(getStore('ai-voices') as unknown as Counts, Number(process.env.VOICES_PER_DAY) || 1_800, new Date(), 10),
  log: (m) => console.log(`[voice] ${m}`),
});

export default (request: Request): Response | Promise<Response> =>
  request.method === 'GET' ? speak(new URL(request.url).pathname.split('/').pop() ?? '') : new Response(null, { status: 405 });

export const config = {
  path: '/api/voice/:name',
  // Six lines are written at a time, a few times a minute.
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
