import { TICKS_PER_SECOND, type CharacterId } from '../sim/config';
import type { Input, World } from '../sim/types';

/** After starting a room over this many times, it can be skipped. */
const SKIP_AFTER = 3;

/** One visit to an indoor level: a few rooms in a row, each of which can be tried again on its own. */
export abstract class RoomRun<W extends World = World> {
  phase: 'title' | 'playing' | 'won' = 'title';
  world: W | null = null;
  /** Which room this is, counting from 0. */
  room = 0;
  tries = 0;
  skipped = 0;
  protected ticks = 0;
  protected character: CharacterId = 'juno';

  abstract readonly rooms: readonly { name: string; tip: string }[];
  /** Ghosts still in your pocket. */
  abstract get ghostsLeft(): number;
  /** How many more times you can be caught, and out of how many. Null where nobody chases you. */
  get chances(): { left: number; of: number } | null { return null; }
  protected abstract open(): W;
  protected abstract step(world: W, input: Input): void;

  get seconds(): number { return this.ticks / TICKS_PER_SECOND; }
  get canSkip(): boolean { return this.tries >= SKIP_AFTER; }

  start(character: CharacterId, room = 0): void {
    this.character = character;
    this.room = room;
    this.skipped = this.ticks = 0;
    this.phase = 'playing';
    this.enter();
  }

  tick(input: Input): void {
    if (this.phase !== 'playing' || this.world?.status !== 'running') return;
    this.ticks++;
    this.step(this.world, input);
  }

  /** Call once the room is won. */
  nextRoom(): void {
    this.room++;
    if (this.room < this.rooms.length) this.enter();
    else this.phase = 'won';
  }

  /** Clears the ghosts and tries the room again. */
  restart(): void { this.tries++; this.world = this.open(); }

  skip(): void {
    if (!this.canSkip) return;
    this.skipped++;
    this.nextRoom();
  }

  quit(): void { this.phase = 'title'; this.world = null; }

  private enter(): void { this.tries = 0; this.world = this.open(); }
}
