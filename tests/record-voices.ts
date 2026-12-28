/** `npm run voices`: records every written line that has no recording yet, and removes the ones nobody says any more. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import directions from '../art/voices/directions.json';
import { Actor, type Take } from '../server/voice';
import { lineKey, type Mood, type Spoken } from '../src/ai/lines';
import { everyLine } from './voice-lines';

const TAKES = 4;
const folder = 'public/voices';
mkdirSync(folder, { recursive: true });
const moods = new Map(Object.entries(directions).flatMap(([mood, lines]) => lines.map((line) => [line, mood as Mood] as const)));
const lines = everyLine().map((said): Spoken => {
  const mood = moods.get(said.line);
  if (!mood) throw new Error(`Say how this should be acted in art/voices/directions.json: ${said.line}`);
  return { ...said, mood };
});
const keys = lines.map(({ speaker, line }) => lineKey(speaker, line));
if (new Set(keys).size !== keys.length) throw new Error('Two lines share a name');
if (process.argv.includes('--all')) for (const file of readdirSync(folder)) if (file.endsWith('.mp3')) rmSync(`${folder}/${file}`);

const todo = lines.filter(({ speaker, line }) => !existsSync(`${folder}/${lineKey(speaker, line)}.mp3`));
const temporary = mkdtempSync(join(tmpdir(), 'dead-crew-'));
const report: (Spoken & Take)[] = [];
// Two at once: each needs about 8 GB of memory.
await Promise.all(Array.from({ length: Math.min(2, todo.length) }, async () => {
  const actor = new Actor();
  for (let next = todo.pop(); next; next = todo.pop()) {
    const key = lineKey(next.speaker, next.line);
    const wav = join(temporary, `${key}.wav`);
    const take = await actor.say(next, wav, TAKES);
    if (!take.ok) throw new Error(`${next.line}: ${take.error}`);
    report.push({ ...next, ...take });
    // Trims the silence and makes everybody equally loud.
    const trim = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03';
    execFileSync('ffmpeg', ['-v', 'error', '-i', wav, '-af', `${trim},areverse,${trim.replace('0.03', '0.12')},areverse,loudnorm=I=-17:TP=-1.5:LRA=11`, '-ar', '24000', '-ac', '1', '-b:a', '48k', '-map_metadata', '-1', '-y', `${folder}/${key}.mp3`]);
  }
  actor.stop();
}));
rmSync(temporary, { recursive: true });
for (const file of readdirSync(folder)) if (file.endsWith('.mp3') && !keys.includes(file.slice(0, -4))) rmSync(`${folder}/${file}`);
writeFileSync('src/sound/recorded.json', `${JSON.stringify(keys.sort(), null, 0).replaceAll('","', '",\n"')}\n`);
if (process.env.VOICE_REPORT) writeFileSync(process.env.VOICE_REPORT, JSON.stringify(report));
console.log(`${lines.length} lines, ${report.length} newly recorded.`);
for (const r of report.filter((x) => (x.wrong ?? 0) > 0)) console.log(`Listen to this one. ${r.speaker}: "${r.line}" sounded like "${r.heard}"`);
