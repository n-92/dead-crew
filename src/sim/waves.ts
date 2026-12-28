import { ARENA, BOSS, seconds, TACTICS, type EnemyKind, type TacticId } from './config';

export interface Spawn { tick: number; kind: EnemyKind; x: number; z: number }

const W = ARENA.halfWidth - 0.8;
const D = ARENA.halfDepth - 0.8;

const at = (s: number, kind: EnemyKind, ...spots: [number, number][]): Spawn[] =>
  spots.map(([x, z]) => ({ tick: seconds(s), kind, x: x * W, z: z * D }));

/** Robots arrive at the same time and place every life, so players can plan around them.
 * The one exception is the bodyguards, and the player is told about those first. */
const OPENING: Spawn[] = [
  ...at(0.8, 'roller', [0, -1], [-0.55, -1], [0.55, -1]),
  ...at(3, 'roller', [-1, 0], [1, 0]),
  ...at(4.6, 'roller', [-0.4, -1], [0.4, -1]),
  ...at(6, 'roller', [-1, -1], [1, -1], [0, 1]),
  ...at(8.5, 'popper', [0, -1]),
  ...at(9.5, 'roller', [-1, 0], [1, 0]),
  ...at(11, 'roller', [-1, 1], [1, 1]),
  ...at(12.5, 'popper', [-1, -0.5], [1, -0.5]),
  { tick: BOSS.arrives, kind: 'boss', x: 0, z: -D * 0.75 },
];

/** Once the boss is out, small groups keep coming from alternating sides. */
const REINFORCE_EVERY = seconds(6);
const FIRST_REINFORCEMENT = BOSS.arrives + seconds(5);

const GUARDS = at(17, 'roller', [-0.4, -1], [0.4, -1], [-1, 0.2], [1, 0.2]);

export function spawnsAt(tick: number, tactic: TacticId): Spawn[] {
  const planned = TACTICS[tactic].bringsGuards ? [...OPENING, ...GUARDS] : OPENING;
  const opening = planned.filter((s) => s.tick === tick);
  const since = tick - FIRST_REINFORCEMENT;
  if (since < 0 || since % REINFORCE_EVERY !== 0) return opening;
  const wave = since / REINFORCE_EVERY;
  const side = wave % 2 === 0 ? 1 : -1;
  const extra: Spawn[] = [
    { tick, kind: 'roller', x: side * W, z: -D * 0.6 },
    { tick, kind: 'roller', x: side * W, z: D * 0.6 },
  ];
  if (wave % 2 === 1) extra.push({ tick, kind: 'popper', x: -side * W, z: 0 });
  return [...opening, ...extra];
}
