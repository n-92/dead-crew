/** Everything is measured from the side: x along the street, y up. A roof reaches all the way down. */
export interface Roof { from: number; to: number; y: number }
/** Bouncy cloth over a shop door. You can pass up through it. */
export interface Awning { from: number; to: number; y: number }
export interface Patrol { from: number; to: number; y: number; speed: number }
export interface Block { name: string; tip: string; roofs: readonly Roof[]; awnings: readonly Awning[]; patrols: readonly Patrol[];
  /** Only out when the Landlord calls for more. */ extra: readonly Patrol[]; goal: number }

export const BLOCKS: readonly Block[] = [
  {
    name: 'Low Roofs', tip: 'Jump, then jump again in the air. Your ghost gives you a boost!',
    roofs: [
      { from: -9, to: 8, y: 0 }, { from: 11, to: 18, y: 0 }, { from: 21.4, to: 29, y: 1 },
      // Too high for one jump: this is where the second one is learnt.
      { from: 29, to: 38, y: 4.8 }, { from: 45, to: 53, y: 4 }, { from: 56.5, to: 63, y: 2.6 }, { from: 63, to: 74, y: 6.6 },
    ],
    awnings: [], patrols: [], extra: [{ from: 47, to: 52, y: 4, speed: 1.6 }], goal: 71,
  },
  {
    name: 'Washing Day', tip: 'Awnings are bouncy. So are his robots, if you land on top!',
    roofs: [
      { from: -9, to: 7, y: 0 }, { from: 10.5, to: 22, y: 0.6 }, { from: 29, to: 38, y: 5 }, { from: 45.5, to: 54, y: 4.4 },
      { from: 54, to: 60, y: 8.6 }, { from: 64, to: 75, y: 7.4 }, { from: 82.5, to: 94, y: 7 },
    ],
    awnings: [{ from: 23.6, to: 27, y: -0.2 }],
    patrols: [{ from: 13, to: 20.5, y: 0.6, speed: 1.8 }, { from: 66.5, to: 73.5, y: 7.4, speed: 2.2 }],
    extra: [{ from: 31.5, to: 37, y: 5, speed: 1.8 }, { from: 84.5, to: 89, y: 7, speed: 1.6 }], goal: 91,
  },
  {
    name: 'The Water Tower', tip: 'Two ghosts, two boosts. The tower needs both!',
    roofs: [
      { from: -9, to: 6, y: 0 }, { from: 13.4, to: 22, y: 1 }, { from: 28.6, to: 35, y: 6.4 }, { from: 44.6, to: 53, y: 5.4 },
      { from: 62.5, to: 73, y: 8 }, { from: 76.5, to: 84, y: 8 }, { from: 84, to: 95, y: 14.2 },
    ],
    awnings: [{ from: 23.4, to: 26.6, y: 0.4 }, { from: 55.6, to: 59.4, y: 3.6 }],
    patrols: [{ from: 15.5, to: 21, y: 1, speed: 2 }, { from: 46.5, to: 51.5, y: 5.4, speed: 2.2 }, { from: 65, to: 71.5, y: 8, speed: 2.6 }],
    extra: [{ from: 30.5, to: 34, y: 6.4, speed: 1.6 }, { from: 78.5, to: 82, y: 8, speed: 1.6 }], goal: 91,
  },
];
