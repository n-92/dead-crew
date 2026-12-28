import type { CharacterId } from '../sim/config';

/**
 * What the guide before the first stage of each level acts out. Every scene is a small box, 180 wide and 120 high,
 * and loops over three seconds. The keys light up at the moments given here, so press and result always match.
 */
const PICTURES = ['me', 'meUp', 'meMop', 'ghost', 'ghostMop', 'rider', 'boss', 'bossOpen', 'roller', 'popper', 'guard', 'swan', 'buoy', 'rockA',
  'cart', 'carton', 'van', 'shirt', 'dress', 'ball'] as const;
export type Picture = (typeof PICTURES)[number];
/** Pictures drawn with CSS, for things that only exist as part of a level. */
export type Drawing = 'pink' | 'shot' | 'pow' | 'plate' | 'plateOn' | 'door' | 'key' | 'deed' | 'light' | 'lightBlue' | 'road' | 'roofL' | 'roofR' | 'line' | 'sheet' | 'wave'
  | 'board' | 'tile' | 'tileOn' | 'ring' | 'coin' | 'shield' | 'signUp' | 'signShield' | 'dash' | 'glow' | 'block' | 'fist';
/** When, where the middle is, and optionally how big, how solid and how far turned. */
export type Pose = [at: number, x: number, y: number, size?: number, solid?: number, turn?: number];
export interface Actor { is: Picture | Drawing; wide: number; path: Pose[]; spring?: boolean }

type Key = 'W' | 'A' | 'S' | 'D' | 'Space';
export interface Step {
  text: string;
  /** Which keys, and when each goes down and up. Nothing here means it happens by itself. */
  press: { key: Key; from: number; to: number }[];
  /** How the same thing is done with a finger: dragged this way, or on the big button. */
  touch: { drag: [x: number, y: number] } | { button: string } | null;
  scene: Actor[];
}

const walk = (key: Key, from = 0.1, to = 0.55): Step['press'] => [{ key, from, to }];
const tap = (at = 0.34): Step['press'] => [{ key: 'Space', from: at, to: at + 0.1 }];
const hold: Step['press'] = [{ key: 'Space', from: 0.16, to: 0.56 }];
const still = (is: Actor['is'], wide: number, x: number, y: number): Actor => ({ is, wide, path: [[0, x, y]] });
const pop = (x: number, y: number, at: number, wide = 54): Actor => ({ is: 'pow', wide, path: [[0, x, y, 0, 0], [at, x, y, 0, 0], [at + 0.05, x, y, 1, 1], [at + 0.2, x, y, 1.25, 0], [1, x, y, 1.25, 0]] });
/** Three shots in a row, from one place to another. */
const shots = (x: number, y: number, tx: number, ty: number): Actor[] => [0.1, 0.35, 0.6].map((at) => ({ is: 'shot', wide: 18, path: [[0, x, y, 1, 0], [at, x, y, 1, 0], [at + 0.01, x, y, 1, 1], [at + 0.17, tx, ty, 1, 1], [at + 0.18, tx, ty, 1, 0], [1, tx, ty, 1, 0]] }));
/** Left behind at this moment. */
const left = (is: 'ghost' | 'ghostMop', x: number, y: number, at = 0.56, wide = 46): Actor => ({ is, wide, path: [[0, x, y, 0.6, 0], [at, x, y, 0.6, 0], [at + 0.06, x, y, 1.15, 1], [at + 0.1, x, y, 1, 1], [1, x, y, 1, 1]] });

export const GUIDES: Record<string, Step[]> = {
  fight: [
    { text: 'Move to dodge', press: walk('D', 0.12, 0.42), touch: { drag: [1, 0] }, scene: [
      { is: 'pink', wide: 26, path: [[0, 52, -20], [0.2, 52, -20], [0.75, 52, 145], [1, 52, 145]] },
      { is: 'me', wide: 50, path: [[0, 52, 78], [0.12, 52, 78], [0.42, 126, 78], [1, 126, 78]] }] },
    { text: 'Dash through danger', press: tap(), touch: { button: 'Dash' }, scene: [
      ...[24, 60, 96].map((y): Actor => ({ is: 'pink', wide: 24, path: [[0, 112, y], [0.5, 84, y], [1, 56, y]] })),
      { is: 'dash', wide: 80, path: [[0, 90, 66, 1, 0], [0.36, 60, 66, 1, 0], [0.42, 90, 66, 1, 1], [0.55, 120, 66, 1, 0], [1, 120, 66, 1, 0]] },
      { is: 'me', wide: 50, path: [[0, 28, 66], [0.36, 28, 66], [0.5, 150, 66], [1, 150, 66]] }] },
    { text: 'You shoot by yourself', press: [], touch: null, scene: [
      still('me', 50, 34, 68), ...shots(60, 66, 124, 62),
      { is: 'roller', wide: 46, path: [[0, 142, 66], [0.27, 142, 66], [0.31, 150, 66], [0.4, 142, 66], [0.52, 142, 66], [0.56, 150, 66], [0.65, 142, 66], [0.77, 142, 66, 1, 1], [0.8, 142, 66, 0, 0], [0.97, 142, 66, 0, 0], [1, 142, 66, 1, 1]] }, pop(142, 64, 0.77, 64)] },
  ],
  office: [
    { text: 'Stand on the button', press: walk('D'), touch: { drag: [1, 0] }, scene: [
      still('plate', 58, 124, 98), { is: 'plateOn', wide: 58, path: [[0, 124, 98, 1, 0], [0.54, 124, 98, 1, 0], [0.58, 124, 98, 1, 1], [1, 124, 98, 1, 1]] },
      { is: 'me', wide: 52, path: [[0, 34, 70], [0.1, 34, 70], [0.55, 124, 70], [1, 124, 70]] }] },
    { text: 'Hold to leave a ghost', press: hold, touch: { button: 'Hold: ghost' }, scene: [
      still('plateOn', 58, 60, 98), left('ghost', 60, 70, 0.56, 52), { is: 'me', wide: 52, path: [[0, 60, 70], [0.6, 60, 70], [0.85, 136, 70], [1, 136, 70]] }] },
    { text: 'It holds the door. Grab the key!', press: walk('D', 0.1, 0.6), touch: { drag: [1, 0] }, scene: [
      still('plateOn', 46, 26, 100), still('ghost', 44, 26, 76), still('door', 26, 98, 60),
      { is: 'key', wide: 36, path: [[0, 154, 66], [0.55, 154, 66], [0.65, 150, 26, 1.2], [1, 150, 26, 1.2]] },
      { is: 'me', wide: 48, path: [[0, 64, 72], [0.1, 64, 72], [0.6, 150, 72], [1, 150, 72]] }] },
  ],
  night: [
    { text: 'Hold to leave a ghost by the light', press: hold, touch: { button: 'Hold: ghost' }, scene: [
      { is: 'light', wide: 84, path: [[0, 94, 52], [0.68, 94, 52, 1, 1], [0.72, 94, 52, 1, 0], [1, 94, 52, 1, 0]] }, { is: 'lightBlue', wide: 84, path: [[0, 94, 52, 1, 0], [0.68, 94, 52, 1, 0], [0.72, 94, 52, 1, 1], [1, 94, 52, 1, 1]] },
      still('guard', 50, 150, 48), left('ghost', 40, 60, 0.56, 48), { is: 'me', wide: 48, path: [[0, 40, 60], [0.58, 40, 60], [0.72, 22, 88], [1, 22, 88]] }] },
    { text: 'Sneak past while he stares', press: walk('D', 0.1, 0.7), touch: { drag: [1, 0] }, scene: [
      still('lightBlue', 74, 92, 38), still('guard', 46, 142, 34), still('ghost', 42, 40, 40),
      { is: 'deed', wide: 26, path: [[0, 162, 88], [0.68, 162, 88], [0.76, 156, 54, 1.2], [1, 156, 54, 1.2]] },
      { is: 'me', wide: 46, path: [[0, 24, 84], [0.1, 24, 84], [0.7, 156, 84], [1, 156, 84]] }] },
    { text: 'Then run for the exit', press: walk('W', 0.12, 0.6), touch: { drag: [0, -1] }, scene: [
      still('door', 40, 110, 28), { is: 'deed', wide: 24, path: [[0, 88, 70], [0.12, 88, 70], [0.6, 88, 22], [0.68, 88, 14, 1, 0], [1, 88, 14, 1, 0]] },
      { is: 'meUp', wide: 48, path: [[0, 110, 92], [0.12, 110, 92], [0.6, 110, 42], [0.68, 110, 32, 0.8, 0], [1, 110, 32, 0.8, 0]] }] },
  ],
  chase: [
    { text: 'Steer around the rocks', press: walk('D', 0.12, 0.45), touch: { drag: [1, 0] }, scene: [
      { is: 'rockA', wide: 60, path: [[0, 58, -40], [0.85, 58, 160], [1, 58, 160]] },
      { is: 'rider', wide: 34, path: [[0, 58, 82], [0.12, 58, 82, 1, 1, 0], [0.25, 88, 82, 1, 1, 10], [0.45, 130, 82], [1, 130, 82]] }] },
    { text: 'Jump over things, or onto boats', press: tap(0.38), touch: { button: 'Jump' }, scene: [
      ...[34, 90, 146].map((x): Actor => ({ is: 'buoy', wide: 36, path: [[0, x, -30], [0.9, x, 150], [1, x, 150]] })),
      { is: 'rider', wide: 34, spring: true, path: [[0, 90, 84], [0.4, 90, 84], [0.55, 90, 50, 1.3], [0.72, 90, 84], [1, 90, 84]] }] },
    { text: 'You shoot by yourself', press: [], touch: null, scene: [
      ...shots(100, 60, 122, 40).map((s) => ({ ...s, wide: 14 })), { is: 'swan', wide: 50, path: [[0, 134, 32], [0.76, 134, 32, 1, 1], [0.8, 134, 32, 0, 0], [0.97, 134, 32, 0, 0], [1, 134, 32]] }, pop(134, 32, 0.77, 60), still('rider', 34, 84, 76)] },
  ],
  street: [
    { text: 'Walk into a box to pick it up', press: walk('D', 0.1, 0.5), touch: { drag: [1, 0] }, scene: [
      { is: 'me', wide: 54, path: [[0, 34, 76], [0.1, 34, 76], [0.5, 122, 76], [1, 122, 76]] },
      { is: 'carton', wide: 38, path: [[0, 138, 92], [0.48, 138, 92], [0.58, 122, 34], [1, 122, 34]] }] },
    { text: 'Hold to leave a ghost. Carts stop', press: hold, touch: { button: 'Hold: ghost' }, scene: [
      still('road', 180, 90, 60), left('ghost', 78, 54, 0.56, 48), { is: 'me', wide: 48, path: [[0, 78, 54], [0.6, 78, 54], [0.8, 78, 18], [1, 78, 18]] },
      { is: 'cart', wide: 56, path: [[0, 220, 62], [0.5, 200, 62], [0.75, 134, 62], [0.79, 138, 62], [1, 138, 62]] }] },
    { text: 'Carry the box to the van', press: walk('W', 0.12, 0.6), touch: { drag: [0, -1] }, scene: [
      still('van', 78, 90, 34), { is: 'meUp', wide: 46, path: [[0, 90, 96], [0.12, 90, 96], [0.6, 90, 70], [1, 90, 70]] },
      { is: 'carton', wide: 30, path: [[0, 90, 66], [0.12, 90, 66], [0.6, 90, 40], [0.7, 90, 30, 0.6, 0], [1, 90, 30, 0.6, 0]] }, pop(90, 34, 0.68)] },
  ],
  roofs: [
    { text: 'Run', press: walk('D', 0.08, 0.7), touch: { drag: [1, 0] }, scene: [
      { is: 'line', wide: 400, path: [[0, 90, 104]] }, { is: 'me', wide: 54, path: [[0, 26, 74], [0.08, 26, 74], [0.7, 152, 74], [1, 152, 74]] }] },
    { text: 'Jump the gaps', press: tap(0.32), touch: { button: 'Jump' }, scene: [
      still('roofL', 62, 28, 104), still('roofR', 62, 152, 104),
      { is: 'me', wide: 48, spring: true, path: [[0, 20, 66], [0.34, 44, 66], [0.5, 92, 26], [0.68, 142, 66], [1, 158, 66]] }] },
    { text: 'Jump again in the air: a ghost throws you up', press: [...tap(0.18), ...tap(0.44)], touch: { button: 'Jump' }, scene: [
      still('roofL', 50, 18, 112), still('block', 54, 154, 88), left('ghost', 74, 62, 0.46, 40),
      { is: 'me', wide: 42, spring: true, path: [[0, 16, 78], [0.2, 26, 78], [0.34, 52, 46], [0.46, 74, 54], [0.62, 112, 12], [0.78, 152, 38], [1, 152, 38]] }] },
  ],
  laundry: [
    { text: 'Pick a belt', press: [{ key: 'D', from: 0.1, to: 0.4 }, { key: 'A', from: 0.6, to: 0.85 }], touch: { drag: [1, 0] }, scene: [
      still('dress', 32, 40, 24), still('shirt', 32, 90, 24), still('dress', 32, 140, 24),
      { is: 'meUp', wide: 48, path: [[0, 40, 88], [0.1, 40, 88], [0.4, 140, 88], [0.6, 140, 88], [0.85, 90, 88], [1, 90, 88]] }] },
    { text: 'Throw. Three of a colour get washed', press: tap(0.3), touch: { button: 'Throw' }, scene: [
      ...[62, 90].map((x): Actor => ({ is: 'shirt', wide: 32, path: [[0, x, 24], [0.56, x, 24, 1, 1], [0.64, x, 24, 1.3, 0], [0.97, x, 24, 0.5, 0], [1, x, 24]] })), still('dress', 32, 146, 24),
      { is: 'shirt', wide: 32, path: [[0, 118, 60], [0.32, 118, 60], [0.48, 118, 24], [0.56, 118, 24, 1, 1], [0.64, 118, 24, 1.3, 0], [0.97, 118, 60, 0.5, 0], [1, 118, 60]] }, pop(90, 26, 0.56, 76), still('meUp', 46, 118, 92)] },
    { text: 'Hold to throw a ghost. It washes any colour', press: hold, touch: { button: 'Hold: Throw' }, scene: [
      ...([['dress', 56], ['shirt', 124]] as const).map(([is, x]): Actor => ({ is, wide: 32, path: [[0, x, 24], [0.76, x, 24, 1, 1], [0.84, x, 24, 1.3, 0], [0.97, x, 24, 0.5, 0], [1, x, 24]] })),
      { is: 'sheet', wide: 36, path: [[0, 90, 62, 0.6, 0], [0.54, 90, 62, 0.6, 0], [0.58, 90, 56, 1, 1], [0.72, 90, 24, 1, 1], [0.76, 90, 24, 1, 1], [0.84, 90, 24, 1.3, 0], [1, 90, 24, 1.3, 0]] }, pop(90, 26, 0.76, 84), still('meUp', 46, 90, 92)] },
  ],
  tide: [
    { text: 'Keep moving! Boards sink behind you', press: walk('D', 0.08, 0.7), touch: { drag: [1, 0] }, scene: [
      ...[24, 57, 90, 123, 156].map((x, i): Actor => ({ is: 'board', wide: 32, path: i > 3 ? [[0, x, 98]] : [[0, x, 98], [0.2 + i * 0.16, x, 98, 1, 1], [0.36 + i * 0.16, x, 112, 0.7, 0], [0.98, x, 112, 0.7, 0], [1, x, 98]] })),
      { is: 'ball', wide: 32, path: [[0, 152, 78], [0.64, 152, 78, 1, 1], [0.72, 152, 40, 1.2, 0], [1, 152, 40, 1.2, 0]] },
      { is: 'me', wide: 48, path: [[0, 24, 68], [0.08, 24, 68], [0.7, 154, 68], [1, 154, 68]] }] },
    { text: 'Big wave? Hold for a ghost and stay close', press: hold, touch: { button: 'Hold: ghost' }, scene: [
      { is: 'glow', wide: 116, path: [[0, 92, 78, 0.5, 0], [0.56, 92, 78, 0.5, 0], [0.62, 92, 78, 1, 1], [1, 92, 78, 1, 1]] }, still('board', 32, 74, 100), still('board', 32, 108, 100), left('ghost', 72, 70, 0.56, 48), still('me', 48, 108, 70),
      { is: 'wave', wide: 60, path: [[0, -40, 78], [0.6, -40, 78, 1, 1], [0.95, 220, 78, 1, 0.9], [1, 220, 78, 1, 0]] }] },
  ],
  party: [
    { text: 'Be on the bright tile when the ring closes', press: walk('D', 0.12, 0.45), touch: { drag: [1, 0] }, scene: [
      still('tile', 52, 34, 98), still('tile', 52, 90, 98), still('tileOn', 52, 146, 98),
      { is: 'ring', wide: 100, path: [[0, 146, 98, 1.5, 0], [0.1, 146, 98, 1.4, 1], [0.62, 146, 98, 0.56, 1], [0.7, 146, 98, 0.5, 0], [1, 146, 98, 0.5, 0]] },
      { is: 'me', wide: 48, path: [[0, 34, 70], [0.12, 34, 70], [0.45, 146, 70], [1, 146, 70]] }, pop(146, 90, 0.62, 74)] },
    { text: 'Then your ghost dances it while you do the next part', press: walk('A', 0.12, 0.45), touch: { drag: [-1, 0] }, scene: [
      still('tileOn', 52, 34, 98), still('tile', 52, 90, 98), still('tileOn', 52, 146, 98),
      { is: 'ghost', wide: 48, path: [[0, 146, 70], [0.12, 146, 58, 1, 1, -8], [0.25, 146, 70], [0.37, 146, 58, 1, 1, 8], [0.5, 146, 70], [0.62, 146, 58, 1, 1, -8], [0.75, 146, 70], [0.87, 146, 58, 1, 1, 8], [1, 146, 70]] },
      { is: 'me', wide: 48, path: [[0, 118, 70], [0.12, 118, 70], [0.45, 34, 70], [1, 34, 70]] }, pop(34, 90, 0.62, 74)] },
  ],
  duel: [
    { text: 'Shield sign: step back to block', press: walk('A', 0.24, 0.6), touch: { drag: [-1, 0] }, scene: [
      { is: 'signShield', wide: 34, path: [[0, 142, 14, 0.5, 0], [0.08, 142, 14, 1.15, 1], [0.14, 142, 14], [0.5, 142, 14, 1, 1], [0.56, 142, 14, 1, 0], [1, 142, 14, 1, 0]] },
      { is: 'boss', wide: 78, path: [[0, 142, 74], [0.44, 146, 74, 1, 1, 5], [0.54, 134, 74, 1, 1, -5], [0.7, 142, 74], [1, 142, 74]] }, { is: 'fist', wide: 26, path: [[0, 112, 72, 1, 0], [0.44, 112, 72, 1, 0], [0.5, 80, 72, 1.2, 1], [0.62, 80, 72, 1.2, 1], [0.7, 112, 72, 1, 0], [1, 112, 72, 1, 0]] },
      { is: 'meMop', wide: 56, path: [[0, 62, 76], [0.24, 62, 76], [0.4, 38, 76], [1, 38, 76]] }, { is: 'shield', wide: 24, path: [[0, 64, 74, 1, 0], [0.36, 64, 74, 1, 0], [0.42, 64, 74, 1, 1], [0.5, 64, 74, 1.25, 1], [0.64, 64, 74, 1, 1], [0.7, 64, 74, 1, 0], [1, 64, 74, 1, 0]] }] },
    { text: 'Arrow sign: jump the coin', press: [{ key: 'W', from: 0.4, to: 0.52 }], touch: { drag: [0, -1] }, scene: [
      { is: 'signUp', wide: 34, path: [[0, 142, 14, 0.5, 0], [0.08, 142, 14, 1.15, 1], [0.14, 142, 14], [0.44, 142, 14, 1, 1], [0.5, 142, 14, 1, 0], [1, 142, 14, 1, 0]] }, still('boss', 74, 144, 76),
      { is: 'coin', wide: 34, path: [[0, 122, 96, 1, 0, 0], [0.24, 116, 96, 1, 1, 0], [0.85, -26, 96, 1, 1, -560], [1, -26, 96, 1, 0, -560]] },
      { is: 'meMop', wide: 54, spring: true, path: [[0, 44, 78], [0.42, 44, 78], [0.56, 44, 34], [0.74, 44, 78], [1, 44, 78]] }] },
    { text: 'Lid open? Keep hitting!', press: [...tap(0.2), ...tap(0.44), ...tap(0.68)], touch: { button: 'Hit' }, scene: [
      { is: 'bossOpen', wide: 80, path: [[0, 130, 70], [0.24, 130, 70], [0.28, 138, 70, 1, 1, 5], [0.38, 130, 70], [0.48, 130, 70], [0.52, 138, 70, 1, 1, 5], [0.62, 130, 70], [0.72, 130, 70], [0.76, 142, 70, 1, 1, 8], [0.9, 130, 70], [1, 130, 70]] },
      { is: 'meMop', wide: 56, path: [[0, 56, 78], [0.2, 56, 78, 1, 1, -8], [0.26, 66, 78, 1, 1, 22], [0.4, 56, 78], [0.44, 56, 78, 1, 1, -8], [0.5, 66, 78, 1, 1, 22], [0.64, 56, 78], [0.68, 56, 78, 1, 1, -12], [0.74, 70, 78, 1, 1, 28], [0.9, 56, 78], [1, 56, 78]] }, pop(100, 66, 0.25, 46), pop(102, 58, 0.49, 46), pop(104, 66, 0.73, 66)] },
    { text: 'Hold to send a ghost at him', press: hold, touch: { button: 'Hold: Hit' }, scene: [
      { is: 'boss', wide: 76, path: [[0, 142, 74], [0.76, 142, 74], [0.82, 152, 74, 1, 1, 12], [0.94, 142, 74], [1, 142, 74]] }, still('meMop', 54, 34, 78),
      { is: 'ghostMop', wide: 52, path: [[0, 50, 72, 0.6, 0], [0.56, 50, 72, 0.6, 0], [0.62, 60, 72, 1, 1, 12], [0.76, 112, 72, 1, 1, 24], [0.84, 118, 72, 1, 0, 24], [1, 118, 72, 1, 0, 24]] }, pop(118, 70, 0.75, 70)] },
  ],
};

/** The models that have to be photographed for these steps. */
export const picturesFor = (steps: Step[]): Picture[] => PICTURES.filter((name) => steps.some((s) => s.scene.some((a) => a.is === name)));
export type Pictures = Partial<Record<Picture, string>>;
export type Draw = (who: CharacterId, names: Picture[]) => Pictures;
