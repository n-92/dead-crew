import { z } from 'zod';
import type { Voiced } from '../src/ai/lines';
import { scriptedRoom } from '../src/ai/room-script';
import { ReportSchema, RoomReportSchema, type Report, type RoomReport } from '../src/ai/schema';
import { scripted } from '../src/ai/script';
import { LEGS } from '../src/sim/chase/course';
import { ROUNDS } from '../src/sim/duel/rounds';
import { LOADS } from '../src/sim/laundry/loads';
import { FLOORS } from '../src/sim/night/floors';
import { ROOMS } from '../src/sim/office/rooms';
import { SONGS } from '../src/sim/party/songs';
import { BLOCKS } from '../src/sim/roofs/roofs-map';
import { STREETS } from '../src/sim/street/streets';
import { PIERS } from '../src/sim/tide/piers';

export interface Said { speaker: Voiced; line: string }

/** Any report the server would accept, chosen at random. */
function anything(schema: z.ZodType, dice: () => number): unknown {
  if (schema instanceof z.ZodObject) return Object.fromEntries(Object.entries(schema.shape).map(([k, s]) => [k, anything(s as z.ZodType, dice)]));
  if (schema instanceof z.ZodEnum) return schema.options[Math.floor(dice() * schema.options.length)];
  if (schema instanceof z.ZodLiteral) return schema.value;
  if (schema instanceof z.ZodBoolean) return dice() < 0.5;
  if (schema instanceof z.ZodNullable) return dice() < 0.3 ? null : anything(schema.unwrap() as z.ZodType, dice);
  if (schema instanceof z.ZodNumber) {
    const most = Math.min(schema.maxValue ?? 60, 60);
    const n = most <= 1 ? dice() : (schema.minValue ?? 0) + Math.floor(dice() ** 2 * (most - (schema.minValue ?? 0) + 1));
    return dice() < 0.25 ? schema.minValue ?? 0 : n;
  }
  if (schema instanceof z.ZodArray) return [];
  if (schema instanceof z.ZodRecord) return Object.fromEntries((schema.keyType as z.ZodEnum).options.map((k) => [k, anything(schema.valueType as z.ZodType, dice)]));
  throw new Error(`No example for ${schema.constructor.name}`);
}

/** Every line the game can say without the live AI. Found by trying thousands of reports, so new ones can't be forgotten. */
export function everyLine(tries = 4000): Said[] {
  let seed = 7;
  const dice = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const all = new Map<string, Said>();
  const add = ({ speaker, line }: Said) => { all.set(`${speaker}|${line}`, { speaker, line }); };
  for (let i = 0; i < tries; i++) {
    const d = scripted(anything(ReportSchema, dice) as Report);
    [...d.banter, { speaker: 'boss' as const, line: d.taunt }, d.bossArrives, d.lowHealth, d.bossAngry].forEach(add);
    for (const level of RoomReportSchema.options) {
      const r = scriptedRoom(anything(level, dice) as RoomReport);
      [...r.banter, { speaker: 'boss' as const, line: r.taunt }, r.trouble].forEach(add);
    }
  }
  for (const rooms of [ROOMS, FLOORS, LEGS, STREETS, BLOCKS, LOADS, PIERS, SONGS, ROUNDS]) rooms.forEach(({ tip }, i) => { if (tip) add({ speaker: i % 2 ? 'mika' : 'juno', line: tip }); });
  add({ speaker: 'juno', line: 'Tricky one. Skip it if you like.' });
  return [...all.values()].sort((a, b) => (a.speaker + a.line < b.speaker + b.line ? -1 : 1));
}
