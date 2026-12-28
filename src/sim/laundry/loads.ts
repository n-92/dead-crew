export const COLOURS = ['red', 'blue', 'yellow', 'green'] as const;
export type Colour = (typeof COLOURS)[number];
export interface Load { name: string; tip: string; colours: number; /** Bundles to wash. */ bundles: number; rows: number; /** Seconds between new rows. */ every: number; seed: number }

export const LOADS: readonly Load[] = [
  { name: 'Light Wash', tip: 'Three of a colour touching get washed. Bigger groups count too!', colours: 3, bundles: 55, rows: 3, every: 5.5, seed: 5 },
  { name: 'Mixed Colours', tip: 'Your ghost is a white sheet. It washes every colour it touches!', colours: 4, bundles: 85, rows: 3, every: 4.2, seed: 23 },
  { name: 'Full Spin', tip: 'The belts are getting faster. Save a sheet for trouble.', colours: 4, bundles: 120, rows: 4, every: 3.5, seed: 71 },
];
