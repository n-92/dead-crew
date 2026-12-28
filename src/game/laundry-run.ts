import { createLaundry, LAUNDRY, sheetsReady, stepLaundry, type LaundryPlan, type LaundryWorld } from '../sim/laundry/laundry';
import { LOADS } from '../sim/laundry/loads';
import type { Input } from '../sim/types';
import { RoomRun } from './room-run';

/** One shift at the Laundromat: three loads, each a little faster. */
export class LaundryRun extends RoomRun<LaundryWorld> {
  readonly rooms = LOADS;
  /** How the belts run in the next load opened. */
  plan: LaundryPlan = 'standard';

  get ghostsLeft(): number { return this.world ? sheetsReady(this.world) : 0; }
  override get chances(): { left: number; of: number } { return { left: this.world?.laundry.chances ?? 0, of: LAUNDRY.chances }; }
  override start(...args: Parameters<RoomRun['start']>): void { this.plan = 'standard'; super.start(...args); }
  protected open(): LaundryWorld { return createLaundry(this.character, LOADS[this.room]!, this.plan); }
  protected step(world: LaundryWorld, input: Input): void { stepLaundry(world, input); }
}
