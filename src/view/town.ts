import type { GameEvent, World } from '../sim/types';
import type { CrewActor } from './actors';
import type { CameraRig } from './camera';
import { Shape, type Effects } from './effects';
import { Interior } from './interior';
import { clamp01 } from './motion';

/** All a view may need to draw one frame. */
export interface Frame { crew: ReadonlyMap<number, CrewActor>; blend: number; dt: number; now: number; fx: Effects }
/** What to show around the arena: the whole beach, only what is clear of a road through it, or nothing. */
export type Around = 'beach' | 'road' | 'nothing';

/** The look of one of the five town levels. It only reads the rules' state. */
export abstract class TownView<W extends World = World> extends Interior {
  abstract readonly around: Around;
  protected world: W | null = null;
  /** Ticks to hold the button for a ghost, or 0 where there is no holding. */
  readonly hold: number = 0;

  show(world: W | null): void {
    this.group.visible = world !== null;
    if (world === this.world) return;
    this.world = world;
    if (world) this.open(world);
  }
  /** A new room, or another try at the same one. */
  protected abstract open(world: W): void;
  /** Bangs and sparkles. Returns how long the game should hold still. */
  abstract react(events: readonly GameEvent[], world: W, fx: Effects, rig: CameraRig): number;
  abstract update(world: W, frame: Frame): void;
  /** How high somebody's feet are. */
  floorOf(_id: number): number { return 0; }
}

/** A steady ring of light on the ground, r metres across from the middle. */
export function ring(fx: Effects, x: number, y: number, z: number, r: number, tint: number, strength = 0.8): void {
  const edge = 0.94 * (1 - strength ** 3);
  fx.stamp(Shape.Ring, x, y, z, r / edge, r / edge, 0, tint, true, strength);
}
/** A little fountain of light, for anything good. */
export function sparkle(fx: Effects, x: number, y: number, z: number, tint: number, count = 10): void {
  for (let i = 0; i < count; i++) fx.add({ shape: Shape.Glow, x: x + (Math.random() - 0.5) * 1.3, y: y + Math.random() * 1.2, z: z + (Math.random() - 0.5) * 0.8, size: 0.26, color: tint, life: 0.4 + Math.random() * 0.4, vy: 1.6 + Math.random() * 2 });
}
/** Taking a hit looks the same in every town level. Returns how long to hold still. */
export function knock(fx: Effects, rig: CameraRig, x: number, y: number, z: number): number {
  fx.impact(x, y + 1.3, z, 2.1, 0xff5f4e, 0.2);
  fx.shockwave(x, z, 2.8, 0xffffff, 0.4);
  fx.chunk(x, z, 7, [0xffffff, 0xffe7a8], 6, 0.17);
  rig.shake(0.5);
  return 0.09;
}
/** A pulse that peaks on whole numbers. */
export const beatOf = (t: number): number => 1 - clamp01((t - Math.floor(t)) * 2.2);
