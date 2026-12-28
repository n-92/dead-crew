import { BOATS, carryOver, CHASE, createChase, landlordOf, stepChase, type ChasePlan, type ChaseWorld } from '../sim/chase/chase';
import { LEGS } from '../sim/chase/course';
import type { CharacterId } from '../sim/config';
import type { Input } from '../sim/types';
import { RoomRun } from './room-run';

const NOTHING = { skis: 0, early: 0 };

/** One Getaway: three legs of a chase, with the Landlord's boat at the end of the last. */
export class ChaseRun extends RoomRun<ChaseWorld> {
  readonly rooms = LEGS;
  /** Coins from the legs already finished, and how many of all of them were bonuses. */
  private banked = 0;
  bonus = { ...NOTHING };
  /** What the Landlord tries in the next leg opened. */
  plan: ChasePlan = 'standard';
  /** The leg just won. Its ghosts ride on into the next one. */
  private before: ChaseWorld | null = null;

  /** Every ski you lose rides on as a ghost, so this counts the ones still to come. */
  get ghostsLeft(): number { return Math.max(0, (this.world?.chase.lives ?? 1) - 1); }
  override get chances(): { left: number; of: number } { return { left: this.world?.player.hp ?? 0, of: CHASE.hull }; }
  get coins(): number { return this.banked + (this.world?.chase.coins ?? 0); }
  /** How far along this leg you are, from 0 to 1. */
  get progress(): number { return this.world ? Math.min(1, this.world.chase.gone / this.world.chase.leg.length) : 0; }
  get bossLeft(): number | null {
    if (this.world?.status === 'won' && this.world.chase.leg.fight !== null) return 0;
    const boss = this.world && landlordOf(this.world);
    return boss ? Math.max(0, boss.hp / BOATS.landlord.hp) : null;
  }

  override start(character: CharacterId, room = 0): void {
    this.banked = 0;
    this.bonus = { ...NOTHING };
    this.before = null;
    this.plan = 'standard';
    super.start(character, room);
  }
  override nextRoom(): void {
    const { world } = this;
    this.before = world?.status === 'won' ? world : null;
    if (this.before) {
      const { chase } = this.before;
      this.banked += chase.coins;
      this.bonus.skis += chase.bonus.skis;
      this.bonus.early += chase.bonus.early;
      // The last world stays for the party, so its coins must not count twice.
      chase.coins = 0;
    }
    super.nextRoom();
  }
  /** Trying a leg again always starts with every ski. */
  override restart(): void { this.before = null; super.restart(); }
  protected open(): ChaseWorld {
    const world = createChase(this.character, LEGS[this.room]!, this.plan);
    if (this.before) carryOver(this.before, world);
    return world;
  }
  protected step(world: ChaseWorld, input: Input): void { stepChase(world, input); }
}
