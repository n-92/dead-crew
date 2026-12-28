import { GHOSTS_OUT } from '../sim/indoors';
import { createStreet, stepStreet, STREET, type StreetPlan, type StreetWorld } from '../sim/street/street';
import { STREETS } from '../sim/street/streets';
import type { Input } from '../sim/types';
import { RoomRun } from './room-run';

/** One Moving Day: three streets, a pile of boxes on one side and the van on the other. */
export class StreetRun extends RoomRun<StreetWorld> {
  readonly rooms = STREETS;
  /** How the carts drive in the next street opened. */
  plan: StreetPlan = 'standard';

  get ghostsLeft(): number { return GHOSTS_OUT - (this.world?.ghosts.length ?? 0); }
  override get chances(): { left: number; of: number } { return { left: this.world?.street.chances ?? 0, of: STREET.chances }; }
  override start(...args: Parameters<RoomRun['start']>): void { this.plan = 'standard'; super.start(...args); }
  protected open(): StreetWorld { return createStreet(this.character, STREETS[this.room]!, this.plan); }
  protected step(world: StreetWorld, input: Input): void { stepStreet(world, input); }
}
