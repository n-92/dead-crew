import type { CharacterId } from '../sim/config';
import { createParty, PARTY, stepParty, type PartyPlan, type PartyWorld } from '../sim/party/party';
import { SONGS } from '../sim/party/songs';
import type { Input } from '../sim/types';
import { RoomRun } from './room-run';

/** One Block Party: three songs, each built up from three parts. */
export class PartyRun extends RoomRun<PartyWorld> {
  readonly rooms = SONGS;
  /** What the Landlord does to the next song opened. */
  plan: PartyPlan = 'standard';
  /** Points from the songs already finished. */
  private banked = 0;

  /** Parts of the song still to dance after this one. Each one done is a ghost on the floor. */
  get ghostsLeft(): number { return Math.max(0, 2 - (this.world?.party.part ?? 0)); }
  override get chances(): { left: number; of: number } { return { left: this.world?.party.chances ?? 0, of: PARTY.chances }; }
  get points(): number { return this.banked + (this.phase === 'won' ? 0 : this.world?.party.score ?? 0); }

  override start(character: CharacterId, room = 0): void { this.banked = 0; this.plan = 'standard'; super.start(character, room); }
  override nextRoom(): void {
    if (this.world?.status === 'won') this.banked += this.world.party.score;
    super.nextRoom();
  }
  protected open(): PartyWorld { return createParty(this.character, SONGS[this.room]!, this.plan); }
  protected step(world: PartyWorld, input: Input): void { stepParty(world, input); }
}
