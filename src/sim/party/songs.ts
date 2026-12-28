export const PARTS = ['drums', 'bass', 'melody'] as const;
export type Part = (typeof PARTS)[number];

/** `beat` is in ticks, so the music and the rules can never drift apart. It divides by four to give the sixteenths. */
export interface Song { name: string; tip: string; beat: 28 | 32 | 36; /** Beats in each part, after the count-in. */ beats: number;
  /** Beats between one tile and the next, over and over, for each part. */ rhythm: Record<Part, readonly number[]>; seed: number; /** Furthest step, in tiles. */ reach: number;
  /** Beats a beginner may miss for free before the first one they hit. */ grace: number }

export const SONGS: readonly Song[] = [
  { name: 'Sound Check', tip: 'Be on the glowing tile when the ring closes!', beat: 36, beats: 16, seed: 17, reach: 2, grace: 4,
    rhythm: { drums: [2], bass: [2], melody: [2] } },
  { name: 'Warm Up', tip: 'Your ghosts dance exactly what you danced.', beat: 32, beats: 16, seed: 5, reach: 2, grace: 0,
    rhythm: { drums: [2], bass: [2], melody: [2, 2, 1, 1, 2] } },
  { name: 'Full Volume', tip: 'Last song! So loud he’ll never read out his notice.', beat: 28, beats: 24, seed: 90, reach: 2, grace: 0,
    rhythm: { drums: [2], bass: [2, 2, 1, 1, 2], melody: [2, 1, 1] } },
];
