/**
 * What plays under the Landlord while he talks: a pompous little tuba, a ticking vault dial and falling coins.
 * Written here as patterns and played by simple synths, like the rest of the music. It takes any audio context,
 * so tools can also render it to a file and measure it.
 */
const BEAT = 0.29;
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** Half beats. Numbers are MIDI notes, 0 is a rest. All three keep to A minor, so they sit well on every tune in the game. */
const THEMES = [
  // Creeping up on tiptoe.
  { tuba: [45, 0, 0, 0, 48, 0, 0, 0, 50, 0, 51, 0, 52, 0, 0, 0], pluck: [0, 0, 69, 0, 0, 0, 72, 0, 0, 0, 75, 0, 76, 0, 0, 0] },
  // Strutting, with his chest out.
  { tuba: [45, 0, 0, 0, 40, 0, 0, 0, 45, 0, 0, 0, 40, 0, 43, 44], pluck: [0, 0, 64, 64, 0, 0, 64, 0, 0, 0, 64, 64, 0, 0, 68, 0] },
  // Counting it all, slowly.
  { tuba: [33, 0, 0, 0, 0, 0, 45, 0, 44, 0, 0, 0, 40, 0, 0, 0], pluck: [81, 0, 0, 76, 0, 0, 0, 0, 80, 0, 0, 76, 0, 0, 0, 0] },
];

/** Starts now and ends with the line. `pick` chooses the theme, and without `tune` only the ticking and the coins play. */
export function playUnder(ctx: BaseAudioContext, out: AudioNode, at: number, length: number, pick: number, tune: boolean): GainNode {
  const all = ctx.createGain();
  // On their own, the ticks and coins have to hold up against the band.
  all.gain.value = tune ? 1 : 3;
  all.connect(out);

  const voice = (when: number, volume: number, long: number, attack: number, to: AudioNode = all): GainNode => {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(volume, when + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + long);
    gain.connect(to);
    return gain;
  };
  const osc = (type: OscillatorType, from: number, to: number, when: number, long: number, into: AudioNode) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, when);
    o.frequency.exponentialRampToValueAtTime(to, when + long);
    o.connect(into);
    o.start(when);
    o.stop(when + long + 0.02);
  };
  /** Each note scoops up from just below, which is what makes a tuba sound pleased with itself. */
  const tuba = (when: number, note: number) => {
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.setValueAtTime(900, when);
    low.frequency.exponentialRampToValueAtTime(260, when + 0.3);
    low.connect(voice(when, 0.34, 0.34, 0.025));
    osc('sawtooth', hz(note) * 0.94, hz(note), when, 0.05, low);
    osc('sawtooth', hz(note), hz(note), when + 0.05, 0.3, low);
    osc('sine', hz(note), hz(note), when, 0.34, voice(when, 0.2, 0.34, 0.02));
  };
  const pluck = (when: number, note: number) => osc('triangle', hz(note), hz(note), when, 0.16, voice(when, 0.11, 0.16, 0.003));
  const tick = (when: number, loud: boolean) => osc('square', loud ? 1900 : 1450, 700, when, 0.02, voice(when, loud ? 0.08 : 0.05, 0.03, 0.001));
  const coin = (when: number, size: number) => {
    for (const [i, part] of [1, 2.76, 5.4].entries()) osc('sine', 1180 * size * part, 1180 * size * part, when, 0.3 / (i + 1), voice(when, 0.08 / (i + 1), 0.3 / (i + 1), 0.001));
  };

  const theme = THEMES[pick % THEMES.length]!;
  const step = BEAT / 2;
  // Nothing starts that could not finish: he always gets the last word.
  for (let i = 0; i * step < length - 0.3; i++) {
    const when = at + i * step;
    if (i % 2 === 0) tick(when, i % 8 === 0);
    if (i % 16 === 7) { coin(when, 1); coin(when + 0.09, 1.19); }
    if (!tune) continue;
    const [low, high] = [theme.tuba[i % 16]!, theme.pluck[i % 16]!];
    if (low) tuba(when, low);
    if (high) pluck(when, high);
  }
  return all;
}
