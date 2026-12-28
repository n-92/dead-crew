import { GHOSTS_OUT } from '../sim/indoors';
import { PIERS } from '../sim/tide/piers';
import { createTide, stepTide, TIDE, type TidePlan, type TideWorld } from '../sim/tide/tide';
import type { Input } from '../sim/types';
import { RoomRun } from './room-run';

/** One High Tide: three piers, each with rougher water and more to save. */
export class TideRun extends RoomRun<TideWorld> {
  readonly rooms = PIERS;
  /** What the sea does at the next pier opened. */
  plan: TidePlan = 'standard';

  get ghostsLeft(): number { return GHOSTS_OUT - (this.world?.ghosts.length ?? 0); }
  override get chances(): { left: number; of: number } { return { left: this.world?.tide.chances ?? 0, of: TIDE.chances }; }
  override start(...args: Parameters<RoomRun['start']>): void { this.plan = 'standard'; super.start(...args); }
  protected open(): TideWorld { return createTide(this.character, PIERS[this.room]!, this.plan); }
  protected step(world: TideWorld, input: Input): void { stepTide(world, input); }
}
