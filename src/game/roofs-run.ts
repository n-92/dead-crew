import { GHOSTS_OUT } from '../sim/indoors';
import { createRoofs, ROOFS, stepRoofs, type RoofsPlan, type RoofsWorld } from '../sim/roofs/roofs';
import { BLOCKS } from '../sim/roofs/roofs-map';
import type { Input } from '../sim/types';
import { RoomRun } from './room-run';

/** One run over the Rooftops: three blocks, with the water tower at the end of the last. */
export class RoofsRun extends RoomRun<RoofsWorld> {
  readonly rooms = BLOCKS;
  /** What the Landlord has set up on the next block opened. */
  plan: RoofsPlan = 'standard';

  /** Boosts left before you have to touch a roof again. */
  get ghostsLeft(): number { return GHOSTS_OUT - (this.world?.roofs.boosts ?? 0); }
  override get chances(): { left: number; of: number } { return { left: this.world?.roofs.chances ?? 0, of: ROOFS.chances }; }
  override start(...args: Parameters<RoomRun['start']>): void { this.plan = 'standard'; super.start(...args); }
  protected open(): RoofsWorld { return createRoofs(this.character, BLOCKS[this.room]!, this.plan); }
  protected step(world: RoofsWorld, input: Input): void { stepRoofs(world, input); }
}
