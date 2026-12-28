/** All tuning lives here, so balance changes never touch the rules. */
export const TICKS_PER_SECOND = 60;
export const seconds = (s: number): number => Math.round(s * TICKS_PER_SECOND);

export const ARENA = { halfWidth: 13, halfDepth: 8 } as const;
export const LIVES = 3;

export type CharacterId = 'juno' | 'mika';

export interface Weapon {
  cooldown: number;
  pellets: number;
  spread: number;
  damage: number;
  range: number;
  speed: number;
}

export interface Character {
  id: CharacterId;
  name: string;
  pitch: string;
  color: number;
  hp: number;
  speed: number;
  weapon: Weapon;
}

export const CHARACTERS: Record<CharacterId, Character> = {
  juno: {
    id: 'juno', name: 'Juno', pitch: 'Big blast, short range', color: 0xffa62b,
    hp: 5, speed: 6.3,
    weapon: { cooldown: seconds(0.65), pellets: 6, spread: 0.55, damage: 1.6, range: 5.5, speed: 19 },
  },
  mika: {
    id: 'mika', name: 'Mika', pitch: 'Fast feet, long shots', color: 0x2ec4b6,
    hp: 4, speed: 7.2,
    weapon: { cooldown: seconds(0.27), pellets: 1, spread: 0, damage: 3.2, range: 13, speed: 24 },
  },
};
export const CHARACTER_IDS = Object.keys(CHARACTERS) as CharacterId[];

export const PLAYER = {
  radius: 0.45,
  dashTicks: seconds(0.18),
  dashSpeed: 21,
  dashCooldown: seconds(0.9),
  safeAfterHit: seconds(1),
} as const;

export type EnemyKind = 'roller' | 'popper' | 'boss';

export interface EnemyType { hp: number; radius: number; speed: number }

export const ENEMIES: Record<EnemyKind, EnemyType> = {
  roller: { hp: 6, radius: 0.5, speed: 3.5 },
  popper: { hp: 8, radius: 0.55, speed: 2.4 },
  boss: { hp: 480, radius: 1.5, speed: 1.5 },
};

export const POPPER = { keepAway: 6, reload: seconds(2.2), shotSpeed: 5.5 } as const;

export const BOSS = {
  arrives: seconds(16),
  cycle: seconds(5),
  windup: seconds(0.7),
  charge: seconds(0.6),
  chargeSpeed: 13,
  shotSpeed: 5.5,
  angryBelow: 0.4,
} as const;

export type BossMove = 'fan' | 'ring' | 'charge';
export type TacticId = 'standard' | 'charge' | 'rings' | 'fans' | 'guards' | 'hunter';

export interface Tactic {
  /** Shown to the player before the life starts, so a change is never a surprise. */
  notice: string;
  /** What the boss does in each cycle, and when (in seconds). */
  moves: readonly (readonly [number, BossMove])[];
  bringsGuards?: boolean;
  ignoresGhosts?: boolean;
}

const USUAL: Tactic['moves'] = [[1, 'fan'], [2.3, 'ring'], [3.4, 'charge']];

/** The AI may only choose from this list. Every tactic is checked to be beatable. */
export const TACTICS: Record<TacticId, Tactic> = {
  standard: { notice: '', moves: USUAL },
  charge: { notice: 'He charges twice as often', moves: [[0.8, 'fan'], [1.6, 'charge'], [3.4, 'charge']] },
  rings: { notice: 'He fires more bullet rings', moves: [[1, 'ring'], [2.3, 'ring'], [3.4, 'charge']] },
  fans: { notice: 'He keeps spraying shots at you', moves: [[1, 'fan'], [2.2, 'fan'], [3.4, 'charge']] },
  guards: { notice: 'He brings bodyguards', moves: USUAL, bringsGuards: true },
  hunter: { notice: 'He ignores your ghosts and hunts you', moves: [[1, 'fan'], [3.4, 'charge']], ignoresGhosts: true },
};
export const TACTIC_IDS = Object.keys(TACTICS) as TacticId[];
