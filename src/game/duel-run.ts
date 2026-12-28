import type { CharacterId } from '../sim/config';
import { createDuel, DUEL, stepDuel, type DuelPlan, type DuelWorld } from '../sim/duel/duel';
import { ROUNDS } from '../sim/duel/rounds';
import type { Input } from '../sim/types';
import { RoomRun } from './room-run';

/** One Showdown: three rounds, face to face with the Landlord. */
export class DuelRun extends RoomRun<DuelWorld> {
  readonly rooms = ROUNDS;
  /** How he fights the next round opened. */
  plan: DuelPlan = 'standard';

  get ghostsLeft(): number { return this.world?.ghosts.length ?? 0; }
  /** What is left of each of you, from 0 to 1. */
  get health(): { mine: number; his: number; spirit: number } {
    const d = this.world?.duel;
    return d ? { mine: d.hp / DUEL.hp, his: d.boss.hp / d.round.hp, spirit: d.spirit / DUEL.spirit.full } : { mine: 1, his: 1, spirit: 0 };
  }

  override start(character: CharacterId, room = 0): void { this.plan = 'standard'; super.start(character, room); }
  /** Whoever fell last time stands with you this time. */
  protected open(): DuelWorld { return createDuel(this.character, ROUNDS[this.room]!, this.plan, 1 + this.tries); }
  protected step(world: DuelWorld, input: Input): void { stepDuel(world, input); }
}
