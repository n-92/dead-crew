import type { Move } from './duel';

export interface Round {
  name: string; tip: string;
  /** How much the Landlord can take. */
  hp: number;
  /** His moves this round. A move listed twice comes up twice as often. */
  moves: readonly Move[];
  /** Ticks between his moves, and how much shorter than usual his warnings are. */
  rest: number; pace: number;
  /** Coins in one throw. */
  coins: number;
  seed: number;
}

/** Three rounds, like three letters from a landlord. Each one adds a single new thing to look out for. */
export const ROUNDS: readonly Round[] = [
  { name: 'First Notice', tip: 'Watch the sign over his hat. It gives him away every time!', hp: 200, moves: ['punch', 'punch', 'coin'], rest: 66, pace: 1.15, coins: 1, seed: 11 },
  { name: 'Second Notice', tip: 'He jumps now. When he goes up, run.', hp: 300, moves: ['punch', 'coin', 'leap'], rest: 52, pace: 1, coins: 1, seed: 23 },
  { name: 'Final Notice', tip: 'Last round! His coins come in pairs now. Jump, jump, then get him!', hp: 380, moves: ['punch', 'coin', 'leap', 'punch', 'leap'], rest: 40, pace: 0.88, coins: 2, seed: 37 },
];
