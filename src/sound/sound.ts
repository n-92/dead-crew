import type { PartyState } from '../sim/party/party';
import type { GameEvent } from '../sim/types';
import type { Voiced } from '../ai/lines';
import { Music, type Mood } from './music';
import { Voice } from './voice';

/** Short sounds and music made in code, and the crew's voices. */
export class Sound {
  private silent = false;
  private music: Music | null = null;
  private voice: Voice | null = null;
  private band: GainNode | null = null;
  private mood: Mood = 'title';
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private lastSpark = 0;

  /** Browsers only allow sound after the player does something. */
  unlock(): void {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
        this.out = this.ctx.createGain();
        this.out.gain.value = this.silent ? 0 : 0.55;
        // Keeps a busy boss fight from crackling.
        const limit = this.ctx.createDynamicsCompressor();
        limit.threshold.value = -10;
        limit.ratio.value = 8;
        limit.attack.value = 0.003;
        limit.release.value = 0.16;
        this.out.connect(limit).connect(this.ctx.destination);
        this.band = this.ctx.createGain();
        this.band.gain.value = 2.4;
        this.band.connect(this.out);
        this.music = new Music(this.ctx, this.band);
        this.music.mood = this.mood;
        this.voice = new Voice(this.ctx, this.out);
      } catch { return; }
    }
    if (this.ctx.state !== 'running') void this.ctx.resume();
  }

  /** Whether the browser lets us be heard yet. */
  get running(): boolean { return this.ctx?.state === 'running'; }

  get muted(): boolean { return this.silent; }
  set muted(on: boolean) {
    this.silent = on;
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(on ? 0 : 0.55, this.ctx.currentTime, 0.02);
  }

  /** Says a line and returns how long it takes, or 0 if it stays silent. */
  async say(speaker: Voiced, line: string, live = false): Promise<number> {
    return this.voice && !this.silent ? this.voice.say(speaker, line, live) : 0;
  }
  /** Gets the voice of a live line ready before it is needed. */
  ready(speaker: Voiced, line: string): void { if (!this.silent) this.voice?.ready(speaker, line); }
  hush(): void { this.voice?.hush(); }

  play(mood: Mood): void {
    this.mood = mood;
    this.music?.play(mood);
  }

  /** Call every frame. The music goes down while the game is paused (`quiet`) and while somebody talks. */
  tick(quiet: boolean): void {
    if (!this.ctx || !this.band || this.ctx.state !== 'running') return;
    const party = this.mood === 'party';
    this.voice!.tuneful = !party;
    // The Landlord brings his own tune, so the band nearly stops for him. At the party it is the beat to dance to.
    const level = quiet ? 0.7 : this.voice!.until <= this.ctx.currentTime ? 2.4 : this.voice!.isBoss && !party ? 0.35 : 1.15;
    this.band.gain.setTargetAtTime(level, this.ctx.currentTime, 0.12);
    if (!this.silent) this.music!.schedule(this.ctx.currentTime + 0.18);
  }

  /** At the Block Party the music follows the rules' own clock. `free`: the song is won, so the band plays on. */
  dance(party: PartyState | null, blend: number, free: boolean): void {
    if (party && this.ctx?.state === 'running' && !this.silent) this.music!.dance(party, blend, free);
  }

  react(events: readonly GameEvent[]): void {
    let washed = 0;
    for (const e of events) {
      switch (e.type) {
        case 'shot': {
          const volume = e.ghost ? 0.05 : 0.13;
          if (e.character === 'juno') { this.noise(0.13, 900, volume * 1.5); this.tone(150, 60, 0.12, 'triangle', volume); }
          else this.tone(720, 260, 0.08, 'square', volume * 0.45);
          break;
        }
        case 'spark': this.spark(); break;
        case 'broken':
          this.noise(e.kind === 'boss' ? 1 : 0.18, e.kind === 'boss' ? 500 : 1500, e.kind === 'boss' ? 0.5 : 0.14);
          this.tone(300, 70, e.kind === 'boss' ? 0.9 : 0.16, 'sawtooth', 0.09);
          break;
        case 'hurt': this.tone(260, 90, 0.28, 'sawtooth', 0.2); this.noise(0.14, 1200, 0.25); break;
        case 'dash': this.noise(0.16, 2600, 0.1); break;
        case 'ghostGone': this.tone(880, 330, 0.4, 'sine', 0.12); break;
        case 'bossArrives': this.tone(900, 120, 0.5, 'sine', 0.12); this.tone(90, 38, 0.7, 'triangle', 0.5, 0.5); this.noise(0.6, 700, 0.5, 0.5); break;
        case 'bossWindup': this.tone(110, 330, 0.6, 'sawtooth', 0.1); break;
        case 'plateDown': this.tone(180, 120, 0.09, 'triangle', 0.3); this.noise(0.04, 1800, 0.12); break;
        case 'plateUp': this.tone(130, 190, 0.08, 'triangle', 0.16); break;
        case 'doorOpen': this.tone(420, 840, 0.2, 'triangle', 0.16, 0.05); this.noise(0.22, 700, 0.14, 0.03); break;
        case 'doorShut': this.noise(0.12, 500, 0.3); this.tone(150, 60, 0.14, 'triangle', 0.25); break;
        case 'ghostLeft': this.tone(330, 990, 0.45, 'sine', 0.16); break;
        case 'spotted': this.tone(520, 780, 0.12, 'square', 0.07); this.tone(780, 1170, 0.16, 'square', 0.07, 0.09); break;
        case 'caught': this.tone(1400, 1400, 0.3, 'square', 0.05); this.tone(300, 80, 0.5, 'sawtooth', 0.16, 0.05); this.noise(0.18, 1400, 0.2); break;
        case 'lured': this.tone(420, 640, 0.14, 'triangle', 0.14); this.tone(640, 960, 0.16, 'triangle', 0.12, 0.13); break;
        case 'shrug': this.tone(300, 210, 0.22, 'triangle', 0.12); break;
        case 'gotDeed': [660, 880, 1320].forEach((n, i) => this.tone(n, n, 0.18, 'triangle', 0.15, i * 0.07)); this.noise(0.12, 5000, 0.06); break;
        case 'jump': this.tone(260, 620, 0.2, 'triangle', 0.16); this.noise(0.22, 3200, 0.12); break;
        case 'splash': this.noise(0.34, 1900, 0.24); this.tone(190, 70, 0.14, 'triangle', 0.14); break;
        case 'coin': this.coin(); break;
        case 'burst': this.noise(0.2, 1300, 0.2); this.tone(220, 90, 0.14, 'triangle', 0.16); break;
        case 'stomp': this.tone(170, 520, 0.18, 'square', 0.07); this.noise(0.12, 900, 0.26); break;
        case 'sunk':
          this.noise(e.kind === 'landlord' ? 1.3 : 0.3, e.kind === 'landlord' ? 600 : 1400, e.kind === 'landlord' ? 0.5 : 0.2);
          this.tone(320, 60, e.kind === 'landlord' ? 1.1 : 0.22, 'sawtooth', 0.09);
          break;
        case 'wipeout': this.noise(0.6, 1500, 0.4); this.tone(300, 70, 0.4, 'sawtooth', 0.14); this.tone(330, 990, 0.5, 'sine', 0.16, 0.25); break;
        case 'bump': this.noise(0.2, 900, 0.4); this.tone(240, 70, 0.3, 'sawtooth', 0.18); this.tone(330, 990, 0.45, 'sine', 0.14, 0.2); break;
        case 'honk': for (const at of [0, 0.16]) { this.tone(392, 388, 0.12, 'square', 0.07, at); this.tone(494, 490, 0.12, 'square', 0.06, at); } break;
        case 'boxUp': this.tone(240, 420, 0.12, 'triangle', 0.2); this.noise(0.06, 1200, 0.14); break;
        case 'boxIn': this.noise(0.12, 600, 0.34); [523, 659, 880].forEach((n, i) => this.tone(n, n, 0.16, 'triangle', 0.15, 0.04 + i * 0.07)); break;
        case 'hop': this.tone(300, 640, 0.14, 'triangle', 0.15); break;
        case 'boing': this.tone(180, 820, 0.32, 'triangle', 0.22); this.tone(360, 1300, 0.26, 'sine', 0.07, 0.03); break;
        case 'thud': this.noise(0.06, 500, 0.2); break;
        case 'squashed': this.noise(0.14, 1600, 0.3); this.tone(420, 110, 0.18, 'square', 0.08); break;
        case 'bonk': this.tone(260, 90, 0.26, 'sawtooth', 0.2); this.noise(0.12, 1200, 0.25); break;
        case 'fellOff': this.tone(900, 200, 0.4, 'sine', 0.13); this.tone(330, 990, 0.45, 'sine', 0.15, 0.25); break;
        case 'landed': [523, 659, 784, 1047].forEach((n, i) => this.tone(n, n, 0.14, 'triangle', 0.14, i * 0.06)); break;
        case 'toss': this.tone(280, 520, 0.09, 'triangle', 0.14); this.noise(0.07, 2600, 0.07); break;
        case 'land': this.noise(0.06, 700, 0.2); break;
        case 'refused': this.tone(170, 140, 0.12, 'square', 0.07); break;
        case 'newRow': this.noise(0.18, 420, 0.22); this.tone(110, 150, 0.16, 'triangle', 0.14); break;
        // A big wash runs up the scale, and every chain starts higher.
        case 'washed': if (washed++ < 9) { const n = 523 * 2 ** (([0, 2, 4, 7, 9, 12, 14, 16, 19][washed - 1]! + Math.min(3, e.chain - 1) * 5) / 12); this.tone(n, n, 0.12, 'triangle', 0.11, (washed - 1) * 0.035); } if (washed === 1) this.noise(0.2, 5200, 0.08); break;
        case 'overflow': this.noise(0.5, 900, 0.4); this.tone(300, 80, 0.45, 'sawtooth', 0.15); break;
        case 'creak': this.tone(150 + Math.random() * 40, 115, 0.11, 'sawtooth', 0.03); break;
        case 'boardGone': this.noise(0.16, 1500, 0.13); break;
        case 'fellIn': this.noise(0.5, 1700, 0.4); this.tone(260, 70, 0.3, 'triangle', 0.22); this.tone(330, 990, 0.45, 'sine', 0.14, 0.3); break;
        case 'waveComing': this.noise(1.4, 340, 0.4); for (const at of [0, 0.32]) this.tone(294, 294, 0.24, 'triangle', 0.17, at); break;
        case 'waveHits': this.noise(1.1, 1300, 0.5); this.tone(90, 40, 0.7, 'triangle', 0.35); break;
        case 'saved': [660, 990].forEach((n, i) => this.tone(n, n, 0.15, 'triangle', 0.16, i * 0.07)); break;
        case 'onBeat': if (!e.ghost) { const n = 659 * 2 ** (Math.min(12, e.streak - 1) / 12); this.tone(n, n, 0.09, 'triangle', 0.08); this.tone(n * 2, n * 2, 0.12, 'sine', 0.05); } break;
        case 'offBeat': this.tone(190, 120, 0.24, 'sawtooth', 0.13); this.noise(0.1, 1800, 0.12); break;
        case 'partDone': this.noise(0.5, 6000, 0.08); this.tone(330, 990, 0.45, 'sine', 0.13); break;
        case 'swing': this.noise(0.09, e.step === 2 ? 1800 : 3400, 0.09); break;
        // A shut vault clangs. An open one rings like a till.
        case 'whack':
          this.noise(e.heavy ? 0.2 : 0.09, e.heavy ? 900 : 1600, e.heavy ? 0.42 : 0.24);
          this.tone(e.counter ? 210 : 330, e.counter ? 70 : 250, e.heavy ? 0.24 : 0.12, e.counter ? 'triangle' : 'square', e.counter ? 0.34 : 0.05);
          if (e.counter) this.coin();
          break;
        case 'ouch': this.tone(260, 80, 0.3, 'sawtooth', 0.22); this.noise(0.18, 1100, 0.34); break;
        case 'windup': { const n = { punch: 220, coin: 330, leap: 165 }[e.move]; this.tone(n, n * 1.5, 0.16, 'square', 0.055); this.tone(n * 1.5, n * 2, 0.2, 'square', 0.05, 0.13); break; }
        case 'swoosh': this.noise(0.2, 1500, 0.3); this.tone(200, 90, 0.2, 'triangle', 0.2); break;
        case 'coinOut': this.tone(1250, 1180, 0.5, 'sine', 0.1); this.tone(1900, 1820, 0.35, 'sine', 0.06); this.noise(0.14, 700, 0.3); break;
        case 'leapUp': this.tone(120, 420, 0.4, 'triangle', 0.3); break;
        case 'leapDown': this.tone(110, 36, 0.6, 'triangle', 0.6); this.noise(0.45, 600, 0.5); break;
        case 'guarded': this.tone(740, 520, 0.16, 'triangle', 0.24); this.noise(0.08, 2600, 0.24); break;
        case 'cleared': [660, 990].forEach((n, i) => this.tone(n, n, 0.12, 'triangle', 0.13, i * 0.06)); break;
        case 'ghostGo': this.tone(330, 1320, 0.32, 'sine', 0.18); this.noise(0.24, 3000, 0.1); break;
        case 'ghostHit': this.tone(990, 220, 0.35, 'sine', 0.2); this.noise(0.25, 1000, 0.4); break;
        case 'toppled': this.tone(150, 34, 1.1, 'triangle', 0.6, 0.1); this.noise(1, 700, 0.5, 0.1); for (let i = 0; i < 7; i++) { const n = 1047 * 2 ** ([0, 4, 7, 12, 7, 4, 12][i]! / 12); this.tone(n, n, 0.1, 'triangle', 0.09, 0.25 + i * 0.07); } break;
        case 'blocked': this.tone(1200, 900, 0.07, 'sine', 0.08); break;
      }
    }
  }

  jingle(kind: 'start' | 'nextLife' | 'won' | 'lost'): void {
    const notes = { start: [392, 523, 659], nextLife: [523, 440, 523], won: [523, 659, 784, 1047, 1319], lost: [440, 392, 330] }[kind];
    notes.forEach((n, i) => this.tone(n, n, 0.2, 'triangle', 0.18, i * 0.11));
  }

  private lastCoin = -9;
  private streak = 0;
  /** A run of coins climbs a scale. */
  private coin(): void {
    const now = this.ctx?.currentTime ?? 0;
    this.streak = now - this.lastCoin < 0.7 ? Math.min(this.streak + 1, 11) : 0;
    this.lastCoin = now;
    const note = 784 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 24][this.streak]! / 12);
    this.tone(note, note, 0.07, 'triangle', 0.1);
    this.tone(note * 1.335, note * 1.335, 0.16, 'triangle', 0.1, 0.05);
  }

  private spark(): void {
    const now = this.ctx?.currentTime ?? 0;
    if (now - this.lastSpark < 0.05) return;
    this.lastSpark = now;
    this.tone(1500, 900, 0.03, 'square', 0.025);
  }

  private envelope(volume: number, length: number, delay: number): { gain: GainNode; start: number } | null {
    if (this.muted || !this.ctx || !this.out || this.ctx.state !== 'running') return null;
    const start = this.ctx.currentTime + delay;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    gain.connect(this.out);
    return { gain, start };
  }

  private tone(from: number, to: number, length: number, type: OscillatorType, volume: number, delay = 0): void {
    const env = this.envelope(volume, length, delay);
    if (!env) return;
    const osc = this.ctx!.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, env.start);
    osc.frequency.exponentialRampToValueAtTime(to, env.start + length);
    osc.connect(env.gain);
    osc.start(env.start);
    osc.stop(env.start + length);
  }

  private noise(length: number, cutoff: number, volume: number, delay = 0): void {
    const env = this.envelope(volume, length, delay);
    if (!env) return;
    const ctx = this.ctx!;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    source.connect(filter).connect(env.gain);
    source.start(env.start);
  }
}
