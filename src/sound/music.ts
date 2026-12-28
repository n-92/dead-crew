import { TICKS_PER_SECOND } from '../sim/config';
import { PARTY, type PartyState } from '../sim/party/party';

/**
 * The soundtrack, written as patterns and played by small synths. No audio files, nothing licensed.
 * It takes any audio context, so tools can also render it to a file and measure it.
 */
export type Mood = 'menu' | 'fight' | 'boss' | 'night' | 'chase' | keyof typeof STYLES | 'party';
export const TEMPO = 124;
const STEP = 60 / TEMPO / 4;
const COUNT_IN = PARTY.count;
const BARS = 8;
const STEPS = BARS * 16;

/** One chord per bar: a sunny minor loop that turns home at the end. Numbers are MIDI notes. */
const CHORDS = [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]];
const ROOTS = [33, 29, 36, 31, 33, 29, 38, 28];
/** Rows are bars; each character is a sixteenth. */
const BASS = 'x..x..x...x.x...';
const STAB = '..x...x...x...x.';
const KICK = 'x.....x...x.....';
const KICK_BOSS = 'x...x...x...x.x.';
const SNARE = '....x.......x...';
const HAT = 'x.xxx.x.x.xxx.x.';
/** The tune: [step, note, length in steps]. */
const TUNE: [number, number, number][] = [
  [0, 76, 3], [3, 74, 3], [6, 72, 2], [8, 69, 6], [16, 72, 3], [19, 74, 3], [22, 72, 2], [24, 69, 4], [28, 67, 4],
  [32, 67, 3], [35, 72, 3], [38, 76, 2], [40, 79, 6], [46, 76, 2], [48, 74, 6], [54, 71, 2], [56, 74, 6],
  [64, 76, 3], [67, 74, 3], [70, 72, 2], [72, 69, 6], [80, 72, 3], [83, 74, 3], [86, 76, 2], [88, 81, 6],
  [96, 77, 3], [99, 76, 3], [102, 74, 2], [104, 72, 4], [108, 74, 4], [112, 71, 6], [118, 68, 2], [120, 71, 4], [124, 74, 4],
];
/** The Landlord's own riff: low, stubborn and a little pompous. */
const RIFF: [number, number][] = [[0, 45], [3, 45], [6, 48], [8, 47], [10, 45], [12, 44], [14, 45]];

/** Night Shift: tiptoe bass in a minor key, with a tune that keeps stopping to listen. */
const SNEAK_BASS: [number, number][] = [[0, 45], [4, 48], [6, 49], [8, 50], [12, 49], [14, 48]];
const SNEAK_SHIFT = [0, 0, 5, 0, 0, 0, 7, -1];
const SNEAK_TUNE: [number, number, number][] = [
  [2, 69, 1], [4, 72, 1], [6, 75, 3], [18, 69, 1], [20, 72, 1], [22, 74, 3], [34, 74, 1], [36, 77, 1], [38, 80, 3], [50, 76, 1], [52, 75, 1], [54, 72, 4],
  [66, 69, 1], [68, 72, 1], [70, 75, 3], [82, 76, 1], [84, 75, 1], [86, 69, 3], [100, 71, 1], [102, 74, 1], [104, 76, 2], [116, 68, 1], [118, 71, 1], [120, 69, 5],
];

/** The Getaway: surf music. A galloping bass, an up-and-down chord chop and a twangy tune that never sits still. */
const SURF_ROOTS = [40, 40, 43, 38, 40, 36, 38, 40];
const SURF_CHORDS = [[64, 67, 71], [64, 67, 71], [62, 67, 71], [62, 66, 69], [64, 67, 71], [60, 64, 67], [62, 66, 69], [64, 67, 71]];
const SURF_BASS = 'x.xxx.xxx.xxx.xx';
const SURF_SNARE = '....x.x.....x...';
const SURF_TUNE: [number, number, number][] = [
  [0, 76, 2], [2, 76, 1], [3, 76, 1], [4, 79, 2], [6, 78, 2], [8, 76, 2], [10, 74, 2], [12, 71, 4], [16, 76, 2], [18, 76, 1], [19, 76, 1], [20, 79, 2], [22, 81, 2], [24, 83, 6],
  [32, 83, 2], [34, 81, 2], [36, 79, 2], [38, 78, 2], [40, 79, 4], [44, 74, 4], [48, 78, 2], [50, 76, 2], [52, 74, 2], [54, 73, 2], [56, 74, 6],
  [64, 76, 2], [66, 76, 1], [67, 76, 1], [68, 79, 2], [70, 78, 2], [72, 76, 2], [74, 74, 2], [76, 71, 4], [80, 72, 2], [82, 74, 2], [84, 76, 2], [86, 79, 2], [88, 84, 6],
  [96, 81, 2], [98, 78, 2], [100, 74, 2], [102, 78, 2], [104, 81, 4], [108, 78, 4], [112, 76, 6], [120, 71, 1], [121, 74, 1], [122, 76, 4],
];

/** A style for each level in town. The tune is written in chord tones, so it always fits the chord of its bar. */
interface Style { roots: number[]; chords: number[][]; kick: string; snare: string; hat: string; bass: string; stab: string; stabLength: number;
  /** Four bars, played twice: [step, chord tone, length]. Tones 3 to 5 are an octave up. */
  tune: [number, number, number][][]; shift: number;
  /** The last four bars, where they are not the first four again. */
  answer?: [number, number, number][][] }
const STYLES = {
  /** The main screen: a sunny calypso with a tune to hum. */
  title: { roots: [36, 36, 29, 31, 33, 29, 31, 36], chords: [[60, 64, 67], [60, 64, 67], [60, 65, 69], [59, 62, 67], [60, 64, 69], [60, 65, 69], [59, 62, 67], [60, 64, 67]],
    kick: 'x...x...x...x...', snare: '...x..x....x..x.', hat: 'x.xxx.xxx.xxx.xx', bass: 'x..x..x.x..x..x.', stab: '..x..x....x..x..', stabLength: 0.13, shift: 12,
    tune: [[[0, 2, 2], [3, 2, 2], [6, 3, 2], [8, 4, 4], [14, 3, 2]], [[0, 2, 3], [3, 1, 3], [6, 2, 6]], [[0, 2, 2], [3, 2, 2], [6, 3, 2], [8, 4, 4], [14, 3, 2]], [[0, 2, 3], [3, 3, 3], [6, 2, 7]]],
    answer: [[[0, 5, 3], [3, 4, 3], [6, 3, 4], [12, 2, 2], [14, 3, 2]], [[0, 5, 3], [3, 4, 3], [6, 3, 6]], [[0, 2, 2], [2, 3, 2], [4, 4, 2], [6, 5, 4], [10, 4, 2], [12, 3, 3]], [[0, 3, 3], [3, 2, 3], [6, 3, 8]]] },
  /** Moving Day: ska. Chords on every off-beat, and a tune that whistles while it works. */
  street: { roots: [36, 33, 29, 31, 36, 33, 38, 31], chords: [[60, 64, 67], [57, 60, 64], [57, 60, 65], [59, 62, 67], [60, 64, 67], [57, 60, 64], [57, 62, 65], [59, 62, 67]],
    kick: 'x.......x.......', snare: '....x.......x..x', hat: 'x.x.x.x.x.x.x.x.', bass: 'x...x...x..x..x.', stab: '..x...x...x...x.', stabLength: 0.1, shift: 12,
    tune: [[[0, 2, 2], [2, 3, 2], [4, 4, 4], [10, 3, 2], [12, 2, 3]], [[0, 1, 2], [2, 2, 2], [4, 3, 6]], [[0, 4, 2], [2, 3, 2], [4, 2, 2], [6, 3, 2], [8, 1, 5]], [[0, 2, 3], [4, 3, 3], [8, 4, 2], [10, 5, 2], [12, 4, 3]]] },
  /** The Rooftops: light and always running, like feet on tiles. */
  roofs: { roots: [38, 38, 31, 33, 35, 35, 31, 33], chords: [[62, 66, 69], [62, 66, 69], [62, 67, 71], [61, 64, 69], [62, 66, 71], [62, 66, 71], [62, 67, 71], [61, 64, 69]],
    kick: 'x..x..x.x..x..x.', snare: '....x.......x...', hat: 'xxx.xxx.xxx.xxx.', bass: 'x.x.x.x.x.x.x.x.', stab: 'x..x..x..x..x.x.', stabLength: 0.12, shift: 12,
    tune: [[[0, 0, 2], [2, 1, 2], [4, 2, 2], [6, 3, 2], [8, 4, 6]], [[2, 4, 2], [4, 3, 2], [6, 2, 2], [8, 3, 6]], [[0, 5, 3], [3, 4, 3], [6, 3, 2], [8, 4, 6]], [[0, 3, 2], [2, 2, 2], [4, 1, 2], [6, 2, 2], [8, 3, 3], [12, 1, 3]]] },
  /** The Laundromat: a waiting-room bossa that takes itself quite seriously. */
  laundry: { roots: [29, 38, 31, 36, 33, 38, 31, 36], chords: [[65, 69, 76], [65, 69, 72], [65, 70, 74], [64, 70, 74], [64, 67, 72], [66, 69, 72], [65, 70, 74], [64, 70, 74]],
    kick: 'x.....x.x.....x.', snare: '...x..x...x..x..', hat: 'x.x.x.x.x.x.x.x.', bass: 'x.....x.x.....x.', stab: 'x..x..x...x..x..', stabLength: 0.18, shift: 0,
    tune: [[[4, 5, 4], [8, 4, 2], [10, 3, 5]], [[0, 4, 3], [6, 3, 2], [8, 2, 6]], [[4, 3, 2], [6, 4, 2], [8, 5, 4], [12, 4, 3]], [[0, 3, 6], [10, 2, 2], [12, 3, 3]]] },
  /** High Tide: a sea shanty in a minor key, with a drum like waves on the hull. */
  tide: { roots: [31, 31, 27, 29, 31, 34, 27, 26], chords: [[62, 67, 70], [62, 67, 70], [63, 67, 70], [60, 65, 69], [62, 67, 70], [62, 65, 70], [63, 67, 70], [62, 66, 69]],
    kick: 'x..x..x...x..x..', snare: '....x..x....x...', hat: '..x...x...x...x.', bass: 'x..x..x.x..x..x.', stab: '......x.......x.', stabLength: 0.14, shift: 0,
    tune: [[[0, 2, 3], [3, 3, 3], [6, 4, 4], [10, 3, 2], [12, 2, 4]], [[0, 3, 3], [3, 2, 3], [6, 1, 8]], [[0, 4, 3], [3, 5, 3], [6, 4, 4], [10, 3, 2], [12, 4, 4]], [[0, 3, 3], [3, 2, 3], [6, 0, 8]]] },
  /** The Showdown: a tango at a march. Heavy feet, sharp chords and a tune that stares you down. */
  duel: { roots: [33, 33, 38, 40, 33, 29, 38, 40], chords: [[60, 64, 69], [60, 64, 69], [62, 65, 69], [59, 64, 68], [60, 64, 69], [60, 65, 69], [62, 65, 69], [62, 64, 68]],
    kick: 'x...x..xx...x.x.', snare: '....x..x....x..x', hat: 'x.xxx.xxx.xxx.xx', bass: 'x..x..x.x..x..x.', stab: 'x.....x...x.....', stabLength: 0.16, shift: 12,
    tune: [[[0, 2, 3], [3, 1, 1], [4, 2, 2], [6, 3, 6]], [[0, 4, 2], [2, 3, 2], [4, 2, 2], [6, 1, 2], [8, 2, 6]], [[0, 3, 3], [3, 2, 1], [4, 3, 2], [6, 4, 6]], [[0, 5, 2], [2, 4, 2], [4, 3, 3], [8, 2, 2], [10, 1, 2], [12, 2, 4]]] },
} satisfies Record<string, Style>;

/** Block Party: three parts that only sound right together. One bar is four beats of the rules. */
const PARTY_ROOTS = [33, 29, 36, 31];
const PARTY_CHORDS = [[57, 60, 64], [57, 60, 65], [55, 60, 64], [55, 59, 62]];
const PARTY_BASS: [number, number][] = [[0, 0], [3, 12], [4, 0], [6, 12], [8, 0], [10, 7], [11, 12], [14, 10]];
const PARTY_TUNE: [number, number, number][][] = [
  [[0, 76, 2], [2, 79, 2], [4, 81, 3], [8, 79, 2], [10, 76, 2], [12, 74, 3]], [[0, 72, 2], [2, 74, 2], [4, 77, 3], [8, 76, 2], [10, 74, 2], [12, 72, 3]],
  [[0, 76, 2], [2, 79, 2], [4, 84, 3], [8, 83, 2], [10, 79, 2], [12, 76, 3]], [[0, 79, 2], [2, 78, 1], [3, 79, 1], [4, 83, 3], [8, 81, 2], [10, 79, 2], [12, 74, 3]],
];

const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

export class Music {
  private step = 0;
  private next = 0;
  private hiss: AudioBuffer;
  private echo: DelayNode;
  /** How many times the tune has gone round. */
  private round = 0;
  mood: Mood = 'menu';

  constructor(private ctx: BaseAudioContext, private out: AudioNode) {
    this.hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.echo = ctx.createDelay(1);
    this.echo.delayTime.value = STEP * 3;
    const back = ctx.createGain();
    back.gain.value = 0.32;
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 2400;
    this.echo.connect(soft).connect(back).connect(this.echo);
    soft.connect(out);
  }

  /** Changes mood on the next beat. The boss always enters on his own riff. */
  play(mood: Mood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    if (mood !== 'menu') this.step = this.round = 0;
  }

  /** Writes every note that starts before `until`. Call it often with a time slightly ahead. */
  schedule(until: number): void {
    if (this.mood === 'party') return;
    if (this.next < this.ctx.currentTime - 0.2) this.next = this.ctx.currentTime + 0.05;
    while (this.next < until) {
      this.write(this.step, this.next);
      this.step = (this.step + 1) % STEPS;
      if (this.step === 0) this.round++;
      this.next += STEP;
    }
  }

  private write(step: number, at: number): void {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    if (this.mood === 'night') { this.sneak(step, at + (s % 2 ? STEP * 0.3 : 0)); return; }
    if (this.mood === 'chase') { this.surf(step, bar, s, at); return; }
    if (this.mood in STYLES) { this.styled(STYLES[this.mood as keyof typeof STYLES], bar, s, at); return; }
    const boss = this.mood === 'boss';
    const fight = this.mood !== 'menu';
    const swing = s % 2 ? STEP * 0.12 : 0;
    const t = at + swing;
    if (fight) {
      if ((boss ? KICK_BOSS : KICK)[s] === 'x') this.kick(t);
      if (SNARE[s] === 'x' || (bar === 7 && s > 12)) this.snare(t);
      if (HAT[s] === 'x') this.hat(t, s % 4 === 2 ? 0.05 : 0.026, s % 4 === 2 ? 0.09 : 0.03);
    } else if (s % 4 === 2) this.hat(t, 0.018, 0.05);
    if (BASS[s] === 'x') this.bass(t, ROOTS[bar]! + (s === 10 ? 12 : 0), boss);
    if (STAB[s] === 'x') for (const note of CHORDS[bar]!) this.pluck(t, note + 12, 0.16, fight ? 0.030 : 0.046);
    if (boss) { for (const [when, note] of RIFF) if (when === s && bar % 2 === 0) this.brass(t, note + (bar === 6 ? 5 : 0)); }
    if (!boss || bar >= 4) for (const [when, note, length] of TUNE) if (when === step) this.lead(t, note, length * STEP, fight ? 0.052 : 0.066);
  }

  private styled({ roots, chords, kick, snare, hat, bass, stab, stabLength, shift, tune, answer }: Style, bar: number, s: number, at: number): void {
    // Every third time round the main screen's band takes a breath, so it never wears thin.
    const breath = this.mood === 'title' && this.round % 3 === 2;
    if (!breath && kick[s] === 'x') this.kick(at);
    if (!breath && snare[s] === 'x') { if (s % 4 === 0) this.snare(at); else this.hat(at, 0.03, 0.06); }
    if (hat[s] === 'x') this.hat(at, s % 4 === 2 ? 0.04 : 0.016, s % 4 === 2 ? 0.07 : 0.025);
    if (bass[s] === 'x') this.bass(at, roots[bar]! + (s > 9 && bar % 2 ? 7 : 0), false);
    const chord = chords[bar]!;
    if (stab[s] === 'x') for (const note of chord) this.pluck(at, note, stabLength, 0.028);
    for (const [when, tone, length] of (bar > 3 && answer ? answer : tune)[bar % 4]!) if (when === s) this.lead(at, chord[tone % 3]! + Math.floor(tone / 3) * 12 + shift - (breath ? 12 : 0), length * STEP, breath ? 0.06 : 0.046);
  }

  /** Where the song's own clock sits on the audio clock, and the next sixteenth to write. */
  private offset = 0;
  private sixteenth = 0;
  private playedPart = -1;

  /** Writes the Block Party a moment ahead of the rules, so what you hear is always what you are judged by. */
  dance({ beat, time, part, playing, song }: PartyState, blend: number, free: boolean): void {
    const now = this.ctx.currentTime;
    const at = (time + blend) / TICKS_PER_SECOND;
    const length = beat / 4 / TICKS_PER_SECOND;
    if (!free) {
      const drift = now - at - this.offset;
      const fresh = part !== this.playedPart || at + 0.01 < this.lastAt;
      // Small wobbles between frames are smoothed away. A real jump is followed at once.
      this.offset += fresh || Math.abs(drift) > 0.05 ? drift : drift * 0.04;
      if (fresh) { this.playedPart = part; this.sixteenth = Math.ceil(at / length - 0.05); }
      this.lastAt = at;
    } else this.sixteenth = Math.max(this.sixteenth, Math.ceil((now - this.offset) / length));
    const last = free ? Infinity : (COUNT_IN + song.beats) * 4;
    for (; this.sixteenth < last && this.offset + this.sixteenth * length < now + 0.17; this.sixteenth++) {
      const n = this.sixteenth;
      this.groove(n, Math.max(now, this.offset + n * length), length, (p) => free || p < part || (p === part && playing && n >= COUNT_IN * 4));
    }
  }
  private lastAt = 0;

  private groove(n: number, at: number, length: number, on: (part: number) => boolean): void {
    const s = n % 16;
    const bar = Math.floor(n / 16) % 4;
    // Something always marks the beat, however quiet the band is.
    if (s % 4 === 0) this.pluck(at, n < COUNT_IN * 4 ? (s === 12 ? 88 : 81) : 93, 0.05, n < COUNT_IN * 4 ? 0.06 : 0.018);
    if (s % 4 === 2) this.hat(at, 0.02, 0.05);
    if (on(0)) {
      if (s % 4 === 0 || s === 14) this.kick(at);
      if (s === 4 || s === 12) this.snare(at);
      if (s % 2 === 0) this.hat(at, s % 4 === 2 ? 0.05 : 0.022, s % 4 === 2 ? 0.09 : 0.03);
    }
    if (on(1)) for (const [when, up] of PARTY_BASS) if (when === s) this.bass(at, PARTY_ROOTS[bar]! + up, true);
    if (on(2)) {
      if (s % 8 === 2 || s % 8 === 6) for (const note of PARTY_CHORDS[bar]!) this.pluck(at, note + 12, 0.12, 0.026);
      for (const [when, note, long] of PARTY_TUNE[bar]!) if (when === s) this.lead(at, note, long * length, 0.055);
    }
  }

  private surf(step: number, bar: number, s: number, at: number): void {
    if (s % 4 === 0) this.kick(at);
    if (SURF_SNARE[s] === 'x' || (bar % 4 === 3 && s > 11)) this.snare(at);
    this.hat(at, s % 4 === 2 ? 0.045 : 0.016, s % 4 === 2 ? 0.07 : 0.025);
    if (SURF_BASS[s] === 'x') this.bass(at, SURF_ROOTS[bar]! + (s === 14 ? 7 : 0), false);
    if (s % 4 === 2) for (const note of SURF_CHORDS[bar]!) this.pluck(at, note, 0.1, 0.030);
    for (const [when, note, length] of SURF_TUNE) if (when === step) this.lead(at, note, length * STEP, 0.05);
  }

  private sneak(step: number, at: number): void {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    for (const [when, note] of SNEAK_BASS) if (when === s) this.bass(at, note + SNEAK_SHIFT[bar]! - 12, false);
    // A clock ticking and tocking, and soft brushes behind it.
    if (s % 8 === 0) this.pluck(at, s ? 91 : 96, 0.05, 0.02);
    if (s === 4 || s === 12) this.hat(at, 0.03, 0.09);
    if (s === 7 || s === 15) this.hat(at, 0.014, 0.03);
    for (const [when, note, length] of SNEAK_TUNE) if (when === step) this.lead(at, note, length * STEP, 0.05);
  }

  private voice(at: number, volume: number, length: number, attack = 0.004, to: AudioNode = this.out): GainNode {
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(volume, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    gain.connect(to);
    return gain;
  }

  private osc(type: OscillatorType, frequency: number, at: number, length: number, to: AudioNode, detune = 0): OscillatorNode {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = frequency;
    osc.detune.value = detune;
    osc.connect(to);
    osc.start(at);
    osc.stop(at + length + 0.02);
    return osc;
  }

  private filter(type: BiquadFilterType, frequency: number, to: AudioNode): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.connect(to);
    return f;
  }

  private kick(at: number): void {
    const osc = this.osc('sine', 130, at, 0.2, this.voice(at, 0.34, 0.2, 0.002));
    osc.frequency.setValueAtTime(130, at);
    osc.frequency.exponentialRampToValueAtTime(46, at + 0.09);
  }

  private burst(at: number, length: number, to: AudioNode): void {
    const source = this.ctx.createBufferSource();
    source.buffer = this.hiss;
    source.connect(to);
    source.start(at, Math.random() * 0.5, length);
  }

  private snare(at: number): void {
    this.burst(at, 0.16, this.filter('highpass', 1400, this.voice(at, 0.12, 0.16, 0.001)));
    this.osc('triangle', 190, at, 0.08, this.voice(at, 0.12, 0.08, 0.001));
  }

  private hat(at: number, volume: number, length: number): void { this.burst(at, length, this.filter('highpass', 7500, this.voice(at, volume, length, 0.001))); }

  private bass(at: number, note: number, heavy: boolean): void {
    const low = this.filter('lowpass', heavy ? 900 : 520, this.voice(at, 0.17, 0.26, 0.006));
    this.osc(heavy ? 'sawtooth' : 'triangle', hz(note), at, 0.26, low);
    this.osc('square', hz(note + 12), at, 0.26, this.filter('lowpass', 420, this.voice(at, 0.05, 0.2)));
  }

  /** A steel-drum-like pluck: a pure tone with a quick bright ping on top. */
  private pluck(at: number, note: number, length: number, volume: number): void {
    const v = this.voice(at, volume, length, 0.003);
    v.connect(this.echo);
    this.osc('triangle', hz(note), at, length, v);
    this.osc('sine', hz(note) * 3.01, at, 0.05, this.voice(at, volume * 0.5, 0.05, 0.002));
  }

  private lead(at: number, note: number, length: number, volume: number): void {
    const v = this.voice(at, volume, length + 0.12, 0.008);
    v.connect(this.echo);
    this.osc('triangle', hz(note), at, length + 0.12, v);
    this.osc('sine', hz(note) * 2, at, length, this.voice(at, volume * 0.45, length * 0.6, 0.003));
    this.osc('sine', hz(note) * 3.98, at, 0.07, this.voice(at, volume * 0.4, 0.07, 0.002));
  }

  private brass(at: number, note: number): void {
    const low = this.filter('lowpass', 1500, this.voice(at, 0.055, 0.24, 0.02));
    low.frequency.setValueAtTime(500, at);
    low.frequency.linearRampToValueAtTime(1700, at + 0.05);
    for (const detune of [-9, 9]) this.osc('sawtooth', hz(note), at, 0.24, low, detune);
  }
}
