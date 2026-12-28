import { createOffice, isOn, OFFICE, stepOffice, type OfficeWorld } from '../sim/office/office';
import type { Room } from '../sim/office/room';
import { ROOMS } from '../sim/office/rooms';
import { Solver, type NextStep } from '../sim/office/solve';
import type { Input } from '../sim/types';
import { RoomRun } from './room-run';

/** One visit to the Key Office: four rooms, with two ghosts to leave in each. */
export class OfficeRun extends RoomRun<OfficeWorld> {
  readonly rooms = ROOMS;
  /** True when no move can reach the key any more, so the only way on is to start over. */
  stuck = false;
  private solver: { room: Room; solver: Solver } | null = null;

  get ghostsLeft(): number { return OFFICE.ghosts - (this.world?.ghosts.length ?? 0); }

  protected open(): OfficeWorld {
    this.stuck = false;
    return createOffice(this.character, ROOMS[this.room]!);
  }

  protected step(world: OfficeWorld, input: Input): void {
    stepOffice(world, input);
    if (world.events.some((e) => e.type === 'ghostLeft' || e.type === 'doorShut')) this.checkStuck(world);
  }

  /** What a clever player would do next, from the very start of the room or from here. */
  nextStep(fromStart: boolean): NextStep | null {
    const { player, ghosts, office } = this.world!;
    const solver = this.solverFor(office.room);
    return solver.nextStep(fromStart ? solver.start : { zone: solver.zoneAt(player), ghosts: ghosts.map((g) => office.room.plates.findIndex((plate) => isOn(g, plate))) });
  }

  private solverFor(room: Room): Solver {
    if (this.solver?.room !== room) this.solver = { room, solver: new Solver(room) };
    return this.solver.solver;
  }

  private checkStuck({ player, ghosts, office }: OfficeWorld): void {
    const solver = this.solverFor(office.room);
    const zone = solver.zoneAt(player);
    // In a doorway you can still step either way, so wait until you have.
    if (zone < 0) return;
    this.stuck = solver.ghostsNeeded({ zone, ghosts: ghosts.map((g) => office.room.plates.findIndex((plate) => isOn(g, plate))) }) === null;
  }
}
