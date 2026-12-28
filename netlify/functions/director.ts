import { getStore } from '@netlify/blobs';
import { withinDay, type Counts } from '../../server/daily.ts';
import { createDirector, type Model } from '../../server/director.ts';
import { keepLines, type Lines } from '../../server/online-voice.ts';

/** The live AI on Netlify, paid from the site's own credits. Netlify sets the address and key by itself. */
const env = process.env;
const model: Model = {
  url: (env.OPENROUTER_BASE_URL ?? '').replace(/\/$/, ''),
  name: 'google/gemma-4-26b-a4b-it',
  key: env.OPENROUTER_API_KEY ?? '',
  extra: {
    provider: {
      // Ten hosts were tried with the same questions. These two never garbled an answer they finished, and usually take under a second.
      // Naming them also keeps out Google, whose terms don't allow games that under-18s may play, and Cloudflare.
      only: ['nextbit', 'primeintellect'],
      order: ['nextbit', 'primeintellect'],
      require_parameters: true,
    },
  },
};
// Six lines each, so the voices in voice.ts last as long as the answers do.
const PER_DAY = Number(env.AI_PER_DAY) || 250;

const direct = createDirector({
  model,
  sleeps: false,
  allow: () => withinDay(getStore('ai-answers') as unknown as Counts, PER_DAY),
  onLines: (lines) => keepLines(getStore('ai-lines') as unknown as Lines, lines),
  log: (m) => console.log(`[director] ${m}`),
});

export default (request: Request): Response | Promise<Response> =>
  model.url ? direct(request) : Response.json({ error: 'AI is not set up' }, { status: 503 });

export const config = {
  path: '/api/director',
  // One player needs an answer every ten seconds at most.
  rateLimit: { windowLimit: 15, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
