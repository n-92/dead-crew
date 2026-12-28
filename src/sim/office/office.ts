import { CHARACTERS, PLAYER, seconds, type CharacterId } from '../config';
import { distance } from '../geometry';
import { GHOSTS_OUT, holdForGhost, walk, type Leaving } from '../indoors';
import type { Actor, Input, World } from '../types';
import { createWorld } from '../world';
import { doorAt, isSolid, type Colour, type Door, type Plate, type Room } from './room';

export const OFFICE = {
  /** How close to the middle of a button counts as standing on it. */
  plateReach: 0.95,
  keyReach: 1.1,
  ghosts: GHOSTS_OUT,
  /** Hold the button this long to leave a ghost. Long enough that a stray tap does nothing. */
  hold: seconds(0.5),
} as const;

export interface OfficeState extends Leaving {
  room: Room;
  /** One for each of the room's plates. */
  pressed: boolean[];
  open: Record<Colour, boolean>;
}
export type OfficeWorld = World & { office: OfficeState };

export function createOffice(character: CharacterId, room: Room): OfficeWorld {
  const world = createWorld(character, []);
  const { player } = world;
  player.x = player.prevX = room.start.x;
  player.z = player.prevZ = room.start.z;
  player.safeTicks = 0;
  return { ...world, office: { room, pressed: room.plates.map(() => false), open: { a: false, b: false, c: false }, leaving: 0, placed: 0 } };
}

export const isOn = (actor: { x: number; z: number }, plate: Plate): boolean => distance(actor, plate) < OFFICE.plateReach;

/** Advances the puzzle by one tick. As in the arena, the same inputs always give the same result. */
export function stepOffice(world: OfficeWorld, input: Input): void {
  world.events = [];
  if (world.status !== 'running') return;
  world.tick++;
  walk(world, input, CHARACTERS[world.player.character].speed, world.office.room.rows, (square) => {
    const door = doorAt(square);
    return door ? !world.office.open[door] : isSolid(square);
  });
  holdForGhost(world, world.office, input, OFFICE.hold);
  updateDoors(world);
  if (distance(world.player, world.office.room.key) < OFFICE.keyReach) {
    world.status = 'won';
    world.events.push({ type: 'gotKey', ...world.office.room.key });
  }
}

function updateDoors(world: OfficeWorld): void {
  const { office } = world;
  const crew: Actor[] = [world.player, ...world.ghosts];
  office.room.plates.forEach((plate, i) => {
    const down = crew.some((a) => isOn(a, plate));
    if (down !== office.pressed[i]) world.events.push({ type: down ? 'plateDown' : 'plateUp', x: plate.x, z: plate.z });
    office.pressed[i] = down;
  });
  for (const door of office.room.doors) {
    const held = office.room.plates.every((plate, i) => plate.colour !== door.colour || office.pressed[i]);
    // A door never shuts on the player.
    const open = held || (office.open[door.colour] && isInside(world.player, door));
    if (open !== office.open[door.colour]) world.events.push({ type: open ? 'doorOpen' : 'doorShut', x: door.x, z: door.z });
    office.open[door.colour] = open;
  }
}

const isInside = (p: Actor, door: Door): boolean =>
  Math.abs(p.x - door.x) < door.width / 2 + PLAYER.radius && Math.abs(p.z - door.z) < door.depth / 2 + PLAYER.radius;
