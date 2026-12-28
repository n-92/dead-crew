/** A repeatable source of chance, so the same inputs always give the same level. Keep the seed in the world. */
export interface Dice { seed: number }
export function roll(dice: Dice): number {
  dice.seed = (dice.seed * 16807) % 2147483647;
  return dice.seed / 2147483647;
}
export const pick = <T>(dice: Dice, options: readonly T[]): T => options[Math.min(options.length - 1, Math.floor(roll(dice) * options.length))]!;
