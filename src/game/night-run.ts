import { GHOSTS_OUT } from '../sim/indoors';
import { FLOORS } from '../sim/night/floors';
import { createNight, NIGHT, stepNight, type NightPlan, type NightWorld } from '../sim/night/night';
import type { Input } from '../sim/types';
import { RoomRun } from './room-run';

/** One Night Shift: three floors, a deed on each, and guards with torches. */
export class NightRun extends RoomRun<NightWorld> {
  readonly rooms = FLOORS;
  /** How many times you were caught over the whole night. */
  caught = 0;
  /** The guards' orders for the next floor opened. */
  plan: NightPlan = 'standard';

  get ghostsLeft(): number { return GHOSTS_OUT - (this.world?.ghosts.length ?? 0); }
  override get chances(): { left: number; of: number } { return { left: this.world?.night.chances ?? 0, of: NIGHT.chances }; }

  override start(...args: Parameters<RoomRun['start']>): void { this.caught = 0; this.plan = 'standard'; super.start(...args); }
  protected open(): NightWorld { return createNight(this.character, FLOORS[this.room]!, this.plan); }
  protected step(world: NightWorld, input: Input): void {
    stepNight(world, input);
    if (world.events.some((e) => e.type === 'caught')) this.caught++;
  }
}
