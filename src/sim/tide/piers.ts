export interface Pier { name: string; tip: string; /** Things to save before the pier goes under. */ things: number; seed: number;
  /** Seconds to the first wave, and from one to the next. */ firstWave: number; waves: number }

export const PIERS: readonly Pier[] = [
  { name: 'Creaky Boards', tip: 'Keep moving! Boards sink once you’ve stood on them.', things: 12, seed: 11, firstWave: 7.5, waves: 8.5 },
  { name: 'Rising Water', tip: 'Boards around a ghost never sink, even under a wave.', things: 14, seed: 29, firstWave: 7, waves: 8.5 },
  { name: 'High Tide', tip: 'Big waves, one after another. Keep a ghost ready.', things: 16, seed: 47, firstWave: 6, waves: 8 },
];
