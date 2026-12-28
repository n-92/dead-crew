import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { lineKey, spokenForm, type Spoken } from '../src/ai/lines.ts';

/** Every line is acted out in one of these moods. The performances they copy are in `art/voices/takes`. */
const PYTHON = ['run', '-q', '--python', '3.12', '--with', 'mlx-audio==0.6.13', '--with', 'librosa', '--with', 'soundfile', 'art/voices/speak.py'];
export interface Take { ok: boolean; error?: string; heard?: string; wrong?: number; same?: number; swing?: number; pitch?: number }

/** The voice model, running in a process of its own. It answers in the order it was asked. */
export class Actor {
  private process: ChildProcessWithoutNullStreams;
  private waiting: ((take: Take) => void)[] = [];
  readonly gone: Promise<void>;
  constructor() {
    this.process = spawn('uv', PYTHON, { env: { ...process.env, HF_HUB_DISABLE_TELEMETRY: '1' } });
    this.process.stderr.resume();
    this.process.stdin.on('error', () => {});
    createInterface({ input: this.process.stdout }).on('line', (text) => { if (text.startsWith('{')) this.waiting.shift()?.(JSON.parse(text) as Take); });
    this.gone = new Promise((done) => {
      const end = () => { for (const tell of this.waiting.splice(0)) tell({ ok: false, error: 'The voice model is not running' }); done(); };
      this.process.on('error', end).on('exit', end);
    });
  }
  say({ speaker, line, mood }: Spoken, file: string, takes = 1): Promise<Take> {
    return new Promise((done) => {
      if (this.process.exitCode !== null || !this.process.pid) { done({ ok: false, error: 'The voice model is not running' }); return; }
      this.waiting.push(done);
      this.process.stdin.write(`${JSON.stringify({ speaker, line: spokenForm(line), mood, file, takes })}\n`);
    });
  }
  stop(): void { this.process.kill(); }
}

let actor: Actor | null = null;
let folder = '';
let made = 0;
/** Starts the voice model early, so the first live line doesn't wait for it. If it can't run here, live lines stay silent. */
export function wakeActor(): Actor {
  if (!actor) {
    folder = mkdtempSync(join(tmpdir(), 'dead-crew-'));
    const mine = actor = new Actor();
    process.once('exit', () => mine.stop());
    void mine.gone.then(() => { if (actor === mine) actor = null; });
  }
  return actor;
}
export function restActor(): void { actor?.stop(); actor = null; }
export async function speak(spoken: Spoken): Promise<Uint8Array<ArrayBuffer>> {
  const now = wakeActor();
  const file = join(folder, `${made++}.wav`);
  const take = await now.say(spoken, file);
  if (!take.ok) throw new Error(take.error);
  const clip = new Uint8Array(await readFile(file));
  void rm(file);
  return clip;
}

const KEPT = 80;

/** Speaks what the AI wrote. Players can only ask for lines this server has just written, never for words of their own. */
export class Booth {
  private clips = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();
  private last: Promise<unknown> = Promise.resolve();
  constructor(private say: typeof speak = speak, private log: (message: string) => void = () => {}) {}

  /** Starts on these lines at once, in the order they will be heard. */
  record(lines: readonly Spoken[]): void {
    for (const spoken of lines) {
      const key = lineKey(spoken.speaker, spoken.line);
      if (this.clips.has(key)) continue;
      const clip = this.last.then(() => this.say(spoken));
      this.last = clip.catch((error: unknown) => { this.clips.delete(key); this.log(`Could not speak a line: ${error instanceof Error ? error.message : String(error)}`); });
      this.clips.set(key, clip);
      if (this.clips.size > KEPT) this.clips.delete(this.clips.keys().next().value!);
    }
  }

  async answer(key: string): Promise<Response> {
    const clip = await this.clips.get(key)?.catch(() => null);
    return clip ? new Response(clip, { headers: { 'content-type': 'audio/wav' } }) : new Response(null, { status: 204 });
  }
}
