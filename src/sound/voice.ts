import { lineKey, type Voiced } from '../ai/lines';
import { playUnder } from './backing';
import recorded from './recorded.json';

const FILES = new Set<string>(recorded);
/** The Landlord is a walking vault: he is played a little slower and deeper, with a metal echo. */
const PITCH: Record<Voiced, number> = { juno: 1, mika: 1, boss: 0.9 };

const PATIENCE = 2500;

/** Recordings were made equally loud beforehand. Live lines come as they are, and are usually quieter. */
const LOUD = 0.122;
export function boost(samples: Float32Array): number {
  let sum = 0;
  let peak = 0;
  for (const x of samples) { sum += x * x; peak = Math.max(peak, Math.abs(x)); }
  return peak ? Math.min(3, LOUD / Math.sqrt(sum / samples.length), 0.9 / peak) : 1;
}

/** Speaks the crew's lines. Written ones are recordings, and live ones come from the server that wrote them. */
export class Voice {
  private clips = new Map<string, Promise<AudioBuffer | null>>();
  private playing: AudioBufferSourceNode | null = null;
  /** Goes up whenever somebody starts or is cut off, so a line that arrives late stays silent. */
  private turn = 0;
  until = 0;
  /** The Landlord's own music, while he talks. */
  private under: GainNode | null = null;
  /** False where the player has to hear the beat: then only ticking and coins play under him. */
  tuneful = true;
  get isBoss(): boolean { return this.under !== null && this.until > this.ctx.currentTime; }

  constructor(private ctx: AudioContext, private out: AudioNode) {}

  /** Returns how many seconds it will take, or 0 if the line can't be heard. */
  async say(speaker: Voiced, line: string, live: boolean): Promise<number> {
    this.hush();
    const turn = this.turn;
    const asked = performance.now();
    const key = lineKey(speaker, line);
    const clip = await this.load(key, live);
    // Words that come long after their bubble only confuse.
    if (!clip || turn !== this.turn || performance.now() - asked > PATIENCE) return 0;
    const source = this.ctx.createBufferSource();
    source.buffer = clip;
    source.playbackRate.value = PITCH[speaker];
    const gain = this.ctx.createGain();
    gain.gain.value = 2.1 * (FILES.has(key) ? 1 : boost(clip.getChannelData(0)));
    source.connect(gain).connect(this.out);
    if (speaker === 'boss') {
      const echo = this.ctx.createDelay(0.1);
      echo.delayTime.value = 0.031;
      const back = this.ctx.createGain();
      back.gain.value = 0.38;
      const wet = this.ctx.createGain();
      wet.gain.value = 0.5;
      gain.connect(echo).connect(back).connect(echo);
      echo.connect(wet).connect(this.out);
    }
    source.start();
    this.playing = source;
    const length = clip.duration / PITCH[speaker];
    this.until = this.ctx.currentTime + length;
    // The same line always gets the same tune.
    if (speaker === 'boss') this.under = playUnder(this.ctx, this.out, this.ctx.currentTime, length, key.charCodeAt(key.length - 1), this.tuneful);
    return length;
  }

  /** Fetches a live line ahead of time. */
  ready(speaker: Voiced, line: string): void { void this.load(lineKey(speaker, line), true); }

  hush(): void {
    this.turn++;
    this.until = 0;
    try { this.playing?.stop(); } catch { /* It had already finished. */ }
    this.playing = null;
    this.under?.disconnect();
    this.under = null;
  }

  private load(key: string, live: boolean): Promise<AudioBuffer | null> {
    const url = FILES.has(key) ? `voices/${key}.mp3` : live ? `api/voice/${key}` : null;
    if (!url) return Promise.resolve(null);
    let clip = this.clips.get(key);
    if (!clip) {
      clip = fetch(url, { signal: AbortSignal.timeout(6000) }).then(async (r) => (r.status === 200 ? this.ctx.decodeAudioData(await r.arrayBuffer()) : null)).catch(() => null);
      this.clips.set(key, clip);
      // A clip that failed may work next time.
      void clip.then((c) => { if (!c) this.clips.delete(key); });
    }
    return clip;
  }
}
