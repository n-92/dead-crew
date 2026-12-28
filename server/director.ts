import { z } from 'zod';
import { tidy, type Mood, type Spoken } from '../src/ai/lines.ts';
import { factsOf } from './facts.ts';
import { plansFor } from '../src/ai/plans.ts';
import { DirectionSchema, PLANS, ReportSchema, roomDirection, RoomReportSchema, type Direction, type Report, type RoomDirection, type RoomReport } from '../src/ai/schema.ts';

const MAX_BODY = 4_000;
const TIMEOUT_MS = 4_500;

const CAST = `You write the live dialogue for Dead Crew, a short, funny arcade game set in a sunny beach town.

The story: two friends are evicting their villain landlord. Whenever they lose a life, or leave themselves behind, a ghost stays to help.

Cast:
- juno: loud, warm, overconfident. Loves explosions and snacks. Carries a huge short-range cannon.
- mika: dry, quick, deadpan. Pretends not to care, obviously does. Fast, with a long rifle.
- The Landlord: a walking bank vault with a top hat, monocle and moustache. Pompous, petty, obsessed with rent, deposits and fees.`;

const STYLE = `How to write:
- Each line is said aloud in a fast game: 3 to 12 words, simple everyday English, one joke or one feeling.
- React to one of the facts you are given. Never invent events, numbers or excuses.
- Juno and Mika are best friends talking to each other, and are always proud of the player. They call the Landlord "he".
- The Landlord speaks as "I" and is a sore loser. He never praises or helps anyone.
- Each person says something different, and no line starts with "Don't worry". Tease the choices, never the person, and never say boy, girl, man, woman, king or queen.
- For ages 10 and up: no insults, no swearing, nothing about killing or dying. No emoji or stage directions.

An example of an answer, from another part of the game, to show the shape and the tone. Never reuse its words:
{"plan":"standard","taunt":"Scratching my door costs extra!","banter":[{"speaker":"juno","line":"You got posted. By a letterbox."},{"speaker":"mika","line":"It was a very large letterbox."}]}`;

const FIGHT = `${CAST}

This level is a shoot-out on a beach deck. You are told what happened in the life that just ended.

The Landlord then picks a plan to counter how the player fought:
- charge: he charges twice as often. Good against players who stay far away.
- rings: more bullet rings. Good against players who stay close.
- fans: keeps spraying shots. Good against players who dash a lot.
- guards: brings bodyguards. Good against players who stand still.
- hunter: ignores ghosts and hunts the player. Good against players who hide beside ghosts.
His taunt must make the plan clear.

${STYLE}`;

const REACT = `You are told how the player just did. If they failed or are stuck, the crew cheer them up. If they won, the crew celebrate and the Landlord sulks.
The plan must be one of plansOnOffer. When it is standard, the taunt only reacts and announces nothing.`;

const ROOMS: Record<RoomReport['level'], string> = {
  office: `This level is a puzzle in the Landlord's Key Office. No fighting. A door stays open only while somebody stands on its button, so the player leaves ghosts on buttons (two at most, a third calls the oldest back) and walks on to grab a key. The buttons are a circle, a triangle and a square. The Landlord talks over the office loudspeaker.
If you are given a HINT, the first banter line must say it clearly and completely, with its shape and side. Otherwise give no puzzle advice.`,
  night: `This level is sneaking past guards with torches at night to steal back the town's deeds. A guard who sees a ghost goes to stare at it and is harmless for a while.
Plans, which are the Landlord's orders to his guards:
- brisk: guards walk faster. Good against players who are slow and careful.
- doubters: ghosts fool guards for less time. Good against players who rely on ghosts.
- tired: the guards are exhausted and slow, because he refuses to pay for a break. This makes it easier.`,
  chase: `This level is a jet-ski chase. The Landlord flees by speedboat with the rent. The player steers around rocks, jumps over buoys, and jumps onto boats to sink them. Swans are pedal boats steered by his robots. A sunk jet ski rides on as a ghost. In part 3 he turns to fight, and landing on his boat hurts it most.
Plans:
- barrels: he rolls more barrels at them. Good against players who sit still in one lane.
- swans: he sends more swans. Good against players who rarely land on boats.
- ropes: more ropes of buoys that must be jumped. Good against players who rarely jump.
- rams: he rams twice in a row. Good against players who stay close to his boat.`,
  street: `This level is moving day. The crew help tenants move out of the Landlord's buildings: the player carries boxes across a road full of robot delivery carts and puts them in a van. Carts always stop for a ghost, so the player leaves ghosts on the road, until the carts lose patience and honk them away. Some lanes never leave a gap, so only a ghost stops them.
Plans, the Landlord's orders to his carts:
- rush: carts drive faster. Good against players who wait for gaps.
- impatient: carts honk ghosts away sooner. Good against players who rely on ghosts.
- sunday: the carts crawl along, to his dismay. This makes it easier.`,
  roofs: `This level is a run over the rooftops to the water tower, jumping across gaps. In the air the player can leave a ghost under their own feet and jump off its head, twice before touching a roof again. Awnings are bouncy, and the Landlord's robots can be squashed by landing on them.
Plans:
- patrols: more robots on the roofs. Good against players who avoid robots.
- gusts: giant fans blow the player back. Good against players who jump early and far.
- quiet: his robots dawdle, to his dismay. This makes it easier.`,
  laundry: `This level is colour matching in the Landlord's laundromat, which hides the evidence of his crimes: dirty clothes. Bundles arrive on belts; the player throws bundles, and three or more of one colour touching get washed. A ghost can be thrown in as a white sheet, which washes every bundle of the colours it touches.
Plans:
- hurry: new washing arrives sooner. Good against players who take their time.
- socks: he mixes in odd socks that match nothing. Good against players who rely on ghosts.
- gentle: the belts slow down, to his dismay. This makes it easier.`,
  tide: `This level is saving the town's things from a pier at high tide. Loose boards sink soon after being stood on, and big waves roll over the pier. Boards around a ghost never sink, even under a wave.
Plans:
- swells: big waves come more often. Good against players who keep moving.
- rotten: boards sink sooner. Good against players who stand still.
- calm: the sea calms down, to his dismay. This makes it easier.`,
  party: `This level is a street party. The Landlord wants to read out an eviction notice, and the crew drown him out with music. The player dances from tile to tile on the beat; after each part (drums, bass, melody) their ghost keeps repeating their dance, so the band grows.
Plans:
- remix: he messes with the rhythm, so there are more quick steps. Good against players who dash a lot.
- blackout: he cuts the lights, so the next tile is not shown early. Good against players with long streaks.
- slow: the band slows down, which he claims is his doing. This makes it easier.`,
  duel: `This is the last level: the showdown, one against one, in front of the Landlord's own front door. The whole town is watching. Here Juno fights with a big mop and Mika with a straw broom, and nobody has a gun or cannon. He shows each move early: a punch, which is blocked by stepping back; a giant coin that rolls along the ground, which is jumped; and a leap that lands on people, which they run from. Afterwards he is out of breath, the lid under his hat pops open, and that is when hits hurt him. The player can send a ghost crashing into him. A round is won when he is knocked over, and he is only ever knocked over, never hurt badly.
Plans:
- fists: he punches more. Good against players who jump and dodge a lot.
- coins: he throws more coins. Good against players who block a lot.
- leaps: he keeps leaping. Good against players who stand still.
- puffed: he is out of breath and needs long rests, which he is annoyed about. This makes it easier.`,
};

/** Simple limits so a stranger can't run up the bill. Counts reset when the server restarts. */
class Budget {
  private recent: number[] = [];
  private day = '';
  private today = 0;
  constructor(private perMinute: number, private perDay: number) {}

  allow(now = Date.now()): boolean {
    const day = new Date(now).toISOString().slice(0, 10);
    if (day !== this.day) { this.day = day; this.today = 0; }
    this.recent = this.recent.filter((t) => now - t < 60_000);
    if (this.recent.length >= this.perMinute || this.today >= this.perDay) return false;
    this.recent.push(now);
    this.today++;
    return true;
  }
}

/** Any server that speaks the common chat format: Ollama or llama.cpp here, or a host that runs open models. */
export interface Model {
  url: string; name: string; key?: string;
  /** Extra settings some hosts understand, such as which computers may answer. */
  extra?: Record<string, unknown>;
}
export const modelFromSettings = (env: Record<string, string | undefined>): Model => ({
  url: (env.AI_URL || 'http://localhost:11434/v1').replace(/\/$/, ''), name: env.AI_MODEL || 'gemma4:26b', ...(env.AI_KEY ? { key: env.AI_KEY } : {}),
});

export interface DirectorOptions {
  model?: Model;
  fetch?: typeof fetch;
  /** Told every answer, so the lines can be spoken. */
  onLines?: (lines: Spoken[]) => void | Promise<void>;
  /** Counts one answer and says whether it is still within the limits. Without it, counts are kept in memory. */
  allow?: () => boolean | Promise<boolean>;
  /** Our own model needs waking when the page opens. A host is always up, and saying hello to it costs money. */
  sleeps?: boolean;
  perMinute?: number;
  perDay?: number;
  log?: (message: string) => void;
}

/** Stops other websites from using this server's AI through their visitors' browsers. */
function sameSite(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try { return new URL(origin).host === request.headers.get('host'); } catch { return false; }
}

const fail = (status: number, error: string) => Response.json({ error }, { status });

/** Prompts are not promises, so rude answers are thrown away and the written lines are used. */
const UNKIND = /\b(idiots?|incompeten\w*|stupid|dumb|morons?|losers?|pathetic|ugly|fat|shut up|kill\w*|murder\w*|die|dies|died|dead|death|blood\w*|damn|hell|crap|sh[i1]t\w*|f[u*]ck\w*|ass|bitch\w*|bastard\w*|sexy?)\b/i;

/** Some hosts let scraps of the answer's own code leak into a line. Nobody says those marks aloud. */
export const garbled = (line: string): boolean => /[{}[\]\\/_<>|=`~^@#*]|[!?]\s*[a-z]|[^.]\.\s+[a-z]|"\s*:|"\s*,\s*"|'\s*,\s*'|\w{22,}/.test(line) || (line.match(/"/g)?.length ?? 0) % 2 === 1;

class ModelError extends Error { constructor(readonly status: number, readonly reason: string, note: string) { super(note); } }

/** Uses only web-standard Request and Response, so it can run on most hosts. */
export function createDirector(options: DirectorOptions = {}): (request: Request) => Promise<Response> {
  const budget = new Budget(options.perMinute ?? 40, options.perDay ?? 2_000);
  const allow = options.allow ?? (() => budget.allow());
  const log = options.log ?? (() => {});
  const chat = connect(options.model ?? modelFromSettings({}), options.fetch ?? fetch);
  let woken = 0;

  return async (request) => {
    if (!sameSite(request)) return fail(403, 'Wrong site');
    // The page says hello when it loads. An open model needs a few seconds to get up, which nobody should wait for later.
    if (request.method === 'GET') {
      if (options.sleeps !== false && Date.now() - woken > 120_000) { woken = Date.now(); chat('Say hi.', 'Hi!', z.object({ hi: z.string() }), 60_000).catch((e: unknown) => { woken = 0; log(String((e as Error).message)); }); }
      return Response.json({}, { status: 202 });
    }
    if (request.method !== 'POST') return fail(405, 'Use POST');

    const body = await request.text();
    if (body.length > MAX_BODY) return fail(413, 'Too long');
    let json: unknown;
    try { json = JSON.parse(body); } catch { return fail(400, 'Not JSON'); }
    const room = typeof json === 'object' && json !== null && 'level' in json;
    const report = (room ? RoomReportSchema : ReportSchema).safeParse(json);
    if (!report.success) return fail(400, 'Not a valid report');
    if (!await allow()) return fail(429, 'Too many requests');

    try {
      const direction = await ('level' in report.data ? writeRoom(chat, report.data) : chat(FIGHT, `${factsOf(report.data)}\n- His plan now: ${report.data.currentPlan}.`, newPlan(report.data.currentPlan)));
      const lines = linesOf(direction, report.data);
      if ([direction.taunt, ...direction.banter.map((b) => b.line), ...lines.map((l) => l.line)].some(garbled)) throw new ModelError(502, 'No usable answer', 'The answer was garbled.');
      if (lines.some(({ line }) => UNKIND.test(line))) throw new ModelError(502, 'No usable answer', 'The answer was unkind.');
      // Without their voices the lines are still worth showing.
      try { await options.onLines?.(lines); } catch (error) { log(`Could not keep the lines: ${String(error)}`); }
      return Response.json(direction);
    } catch (error) {
      const known = error instanceof ModelError ? error : new ModelError(502, 'No usable answer', error instanceof Error ? error.message : String(error));
      log(known.message);
      return fail(known.status, known.reason);
    }
  };
}

/** In the order they are heard, each with the mood that fits its moment. */
function linesOf(d: Direction | RoomDirection, r: Report | RoomReport): Spoken[] {
  const well = 'level' in r ? r.moment === 'next' || r.moment === 'finished' : r.outcome === 'won';
  const beaten = 'level' in r ? r.moment === 'finished' : r.outcome === 'won';
  const crew: Mood[] = well ? ['laugh', 'dry'] : ['warm', 'dry'];
  const said = ({ speaker, line }: { speaker: 'juno' | 'mika'; line: string }, mood: Mood): Spoken => ({ speaker, line: tidy(line), mood });
  const banter = d.banter.map((b) => said(b, crew[b.speaker === 'juno' ? 0 : 1]!));
  const taunt: Spoken = { speaker: 'boss', line: tidy(d.taunt), mood: d.plan === 'standard' ? 'pompous' : 'gloat' };
  // Lines nobody will hear are left out, because each one makes the next wait a second.
  if (beaten) return banter;
  if ('trouble' in d) return [...('moment' in r && r.moment !== 'next' ? banter.slice(0, 1) : []), taunt, said(d.trouble, 'warm')];
  return [...banter, taunt, said(d.bossArrives, 'warn'), said(d.lowHealth, 'warn'), said(d.bossAngry, 'cheer')];
}

type Chat = <T>(system: string, facts: string, schema: z.ZodType<T>, patience?: number) => Promise<T>;

/** The same shape without the plan he has just used, so a boss never repeats himself. */
const newPlan = (used: string): z.ZodType<Direction> => DirectionSchema.extend({ plan: DirectionSchema.shape.plan.exclude(PLANS.filter((p) => p === used)).describe('His plan for the next life.') }) as unknown as z.ZodType<Direction>;

function writeRoom(chat: Chat, report: RoomReport): Promise<RoomDirection> {
  const plansOnOffer = plansFor(report);
  const schema = roomDirection(plansOnOffer as [string, ...string[]]) as unknown as z.ZodType<RoomDirection>;
  return chat(`${CAST}\n\n${ROOMS[report.level]}\n\n${REACT}\n\n${STYLE}`, `${factsOf(report)}\n- plansOnOffer: ${plansOnOffer.join(', ')}.`, schema);
}

/** Many open models are held to the schema without ever being shown it, so it is also said in words. */
const shapeOf = (schema: z.ZodType): string => !(schema instanceof z.ZodObject) ? '' : `Answer only with JSON on one line, with these fields:
${Object.entries(schema.shape as Record<string, z.ZodType>).map(([key, field]) => `- ${key}: ${field.description ?? ''}`).join('\n')}`;

function connect(model: Model, send: typeof fetch): Chat {
  return async (system, facts, schema, patience = TIMEOUT_MS) => {
    let response: Response;
    try {
      response = await send(`${model.url}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(model.key ? { authorization: `Bearer ${model.key}` } : {}) },
        signal: AbortSignal.timeout(patience),
        body: JSON.stringify({
          ...model.extra, model: model.name, max_tokens: 400, temperature: 0.8,
          // These are one-liners. Thinking first would only make them late.
          reasoning_effort: 'none',
          messages: [{ role: 'system', content: `${system}\n\n${shapeOf(schema)}` }, { role: 'user', content: facts }],
          response_format: { type: 'json_schema', json_schema: { name: 'direction', strict: true, schema: z.toJSONSchema(schema) } },
        }),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') throw new ModelError(504, 'Too slow', `${model.name} did not answer in time.`);
      throw new ModelError(503, 'AI is not set up', `No model at ${model.url}. Using written lines.`);
    }
    if (response.status === 429) throw new ModelError(429, 'Busy', 'The model host is busy.');
    if ([401, 403, 404].includes(response.status)) throw new ModelError(503, 'AI is not set up', `${model.url} has no ${model.name}, or refused the key.`);
    if (!response.ok) throw new ModelError(502, 'AI error', `Model error ${response.status}.`);
    const { choices } = await response.json() as { choices?: { finish_reason?: string; message?: { content?: string } }[] };
    const answer = choices?.[0];
    if (answer?.finish_reason !== 'stop') throw new ModelError(502, 'No usable answer', 'The answer was cut off.');
    return schema.parse(JSON.parse(answer.message?.content ?? ''));
  };
}
