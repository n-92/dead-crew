import * as THREE from 'three';
import type { OfficeState } from '../sim/office/office';
import type { Colour, Door, Plate, Room } from '../sim/office/room';
import { Shape, type Effects } from './effects';
import { css, FLOOR, Interior, outline, WALL } from './interior';
import { INK, toon } from './materials';
import { damp } from './motion';

/** Each button and its door share a colour and a shape, so nobody has to tell colours apart. */
export const DOOR_COLOURS: Record<Colour, number> = { a: 0xff5f4e, b: 0x2f8fff, c: 0xffbe1f };

function drawShape(c: CanvasRenderingContext2D, colour: Colour, x: number, y: number, r: number): void {
  c.beginPath();
  if (colour === 'a') c.arc(x, y, r * 0.86, 0, 7);
  if (colour === 'b') { c.moveTo(x, y - r); c.lineTo(x + r, y + r * 0.76); c.lineTo(x - r, y + r * 0.76); c.closePath(); }
  if (colour === 'c') c.rect(x - r * 0.78, y - r * 0.78, r * 1.56, r * 1.56);
}

/** A cream shape with a dark edge, for button tops and doors. */
const badges = new Map<string, THREE.MeshBasicMaterial>();
/** An unlit one is a dark socket, for a button nobody is holding yet. */
function badge(colour: Colour, lit = true): THREE.MeshBasicMaterial {
  const made = badges.get(colour + lit);
  if (made) return made;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  drawShape(c, colour, 64, 64, 46);
  c.lineJoin = 'round';
  c.lineWidth = 18; c.strokeStyle = css(INK); c.stroke();
  c.fillStyle = lit ? '#fff4e2' : '#8a5a1c'; c.fill();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true });
  badges.set(colour + lit, material);
  return material;
}

/** Corner points of the painted wire from a button to its door. Each colour keeps its own lane. */
function wire(plate: Plate, door: Door): { x: number; z: number }[] {
  const lane = { a: -0.45, b: 0, c: 0.45 }[plate.colour];
  const end = door.depth > door.width ? { x: door.x, z: door.z + lane } : { x: door.x + lane, z: door.z };
  return [plate, door.depth > door.width ? { x: plate.x, z: end.z } : { x: end.x, z: plate.z }, end];
}

interface Wire { line: THREE.MeshBasicMaterial; path: { x: number; z: number }[]; colour: Colour; lit: number }
interface DrawnPlate { cap: THREE.Group; wire: Wire }
interface DrawnDoor {
  panel: THREE.Group; colour: Colour; drop: number;
  /** One for each button of a door that needs several, and which plate it stands for. */
  lamps: { mark: THREE.Mesh; plate: number }[];
  /** The last stretch of wire that several buttons share. It only lights once all of them are held. */
  shared: Wire | null;
}

/** Builds a room from its picture and moves its doors, buttons and key. */
export class OfficeView extends Interior {
  private room: Room | null = null;
  private plates: DrawnPlate[] = [];
  private doors: DrawnDoor[] = [];
  private key = new THREE.Group();

  show(room: Room | null): void {
    this.group.visible = room !== null;
    if (!room || room === this.room) return;
    this.room = room;
    this.build(room, room.doors.map((door) => ({ ...door, paint: css(DOOR_COLOURS[door.colour]) })));
    this.doors = room.doors.map((door) => this.makeDoor(door, room));
    this.plates = room.plates.map((plate) => this.makePlate(plate, room.doors.find((d) => d.colour === plate.colour)!, room));
    this.key = this.makeKey();
    this.key.position.set(room.key.x, 0, room.key.z);
    this.built.add(this.key);
  }

  private makeDoor(door: Door, room: Room): DrawnDoor {
    const panel = new THREE.Group();
    const thin = door.depth > door.width ? [0.72, door.depth] as const : [door.width, 0.72] as const;
    this.box(panel, [thin[0], WALL - 0.05, thin[1]], [0, 0, 0], DOOR_COLOURS[door.colour]);
    const buttons = room.plates.flatMap((plate, i) => (plate.colour === door.colour ? [i] : []));
    const marks = buttons.map((plate, i) => {
      const mark = this.flat(badge(door.colour), 0.72, 0.72);
      const along = (i - (buttons.length - 1) / 2) * 0.86;
      mark.position.set(door.width > door.depth ? along : 0, WALL - 0.03, door.width > door.depth ? 0 : along);
      panel.add(mark);
      return { mark, plate };
    });
    if (door.width > door.depth) {
      const front = new THREE.Mesh(this.own(new THREE.PlaneGeometry(0.72, 0.72)), badge(door.colour));
      front.position.set(0, WALL / 2, 0.38);
      panel.add(front);
    }
    panel.position.set(door.x, 0, door.z);
    this.built.add(panel);
    // The same shape waits on the floor underneath.
    const below = this.flat(badge(door.colour), 0.8, 0.8);
    below.position.set(door.x, FLOOR + 0.01, door.z);
    this.built.add(below);
    const shared = buttons.length > 1 ? this.makeWire(door.colour, wire(this.nearest(door, room), door).slice(1)) : null;
    return { panel, colour: door.colour, drop: 0, lamps: buttons.length > 1 ? marks : [], shared };
  }

  /** The button whose wire joins last. The buttons of one door all sit on the same side of it. */
  private nearest(door: Door, room: Room): Plate {
    const far = (p: Plate) => (door.depth > door.width ? Math.abs(p.x - door.x) : Math.abs(p.z - door.z));
    return room.plates.filter((p) => p.colour === door.colour).reduce((a, b) => (far(b) < far(a) ? b : a));
  }

  private makeWire(colour: Colour, path: { x: number; z: number }[]): Wire {
    const line = this.own(new THREE.MeshBasicMaterial());
    const edge = this.own(new THREE.MeshBasicMaterial({ color: INK }));
    for (const [material, width, y] of [[edge, 0.3, 0.006], [line, 0.17, 0.012]] as const) {
      for (let i = 0; i + 1 < path.length; i++) {
        const [a, b] = [path[i]!, path[i + 1]!];
        const strip = this.flat(material, Math.abs(a.x - b.x) + width, Math.abs(a.z - b.z) + width);
        strip.position.set((a.x + b.x) / 2, FLOOR + y, (a.z + b.z) / 2);
        this.built.add(strip);
      }
    }
    return { line, path, colour, lit: 0 };
  }

  private makePlate(plate: Plate, door: Door, room: Room): DrawnPlate {
    const tint = DOOR_COLOURS[plate.colour];
    const path = wire(plate, door);
    // With several buttons, each one's own wire stops where the last of them joins.
    if (room.plates.filter((p) => p.colour === plate.colour).length > 1) path[2] = wire(this.nearest(door, room), door)[1]!;
    const disc = (radius: number, height: number, colour: number) => {
      const mesh = new THREE.Mesh(this.own(new THREE.CylinderGeometry(radius, radius, height, 28).translate(0, height / 2, 0)), this.own(toon({ color: colour }, 0)));
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    };
    const base = disc(0.98, 0.09, INK);
    const rim = disc(0.9, 0.12, 0xfff4e2);
    const cap = new THREE.Group();
    const side = disc(0.76, 0.26, INK);
    const top = disc(0.72, 0.28, tint);
    const mark = this.flat(badge(plate.colour), 0.95, 0.95);
    mark.position.y = 0.285;
    cap.add(side, top, mark);
    for (const part of [base, rim, cap]) { part.position.x = plate.x; part.position.z = plate.z; this.built.add(part); }
    return { cap, wire: this.makeWire(plate.colour, path) };
  }

  private makeKey(): THREE.Group {
    const key = new THREE.Group();
    const spin = new THREE.Group();
    const gold = this.own(toon({ color: 0xffc62e, emissive: 0x6b3a00, emissiveIntensity: 0.35 }));
    const add = (shape: THREE.BufferGeometry, line: THREE.BufferGeometry, x: number, y: number) => {
      const mesh = new THREE.Mesh(this.own(shape), gold);
      mesh.castShadow = true;
      mesh.position.set(x, y, 0);
      mesh.add(new THREE.Mesh(this.own(line), outline));
      spin.add(mesh);
    };
    add(new THREE.TorusGeometry(0.36, 0.13, 10, 22), new THREE.TorusGeometry(0.36, 0.19, 10, 22), 0, 0.62);
    add(new THREE.BoxGeometry(0.2, 0.95, 0.2), new THREE.BoxGeometry(0.31, 1.06, 0.31), 0, -0.2);
    add(new THREE.BoxGeometry(0.34, 0.15, 0.18), new THREE.BoxGeometry(0.45, 0.26, 0.29), 0.22, -0.55);
    add(new THREE.BoxGeometry(0.26, 0.15, 0.18), new THREE.BoxGeometry(0.37, 0.26, 0.29), 0.18, -0.25);
    spin.position.y = 1.45;
    spin.rotation.z = 0.35;
    spin.scale.setScalar(1.15);
    key.add(spin);
    return key;
  }

  update(state: OfficeState, taken: boolean, dt: number, now: number, effects: Effects): void {
    this.plates.forEach((plate, i) => {
      const down = state.pressed[i]!;
      const { wire } = plate;
      this.light(wire, down, dt, now, effects);
      plate.cap.position.y = 0.09 - wire.lit * 0.2;
      // An empty button calls for attention with a slow ring.
      if (wire.lit <= 0.5) { const t = (now * 0.7 + i * 0.4) % 1; effects.stamp(Shape.Ring, wire.path[0]!.x, 0.05, wire.path[0]!.z, 1.1 + t * 0.7, 1.1 + t * 0.7, 0, DOOR_COLOURS[wire.colour], true, (1 - t) * 0.8); }
    });
    for (const door of this.doors) {
      door.drop = damp(door.drop, state.open[door.colour] ? 1 : 0, state.open[door.colour] ? 13 : 20, dt);
      door.panel.position.y = -door.drop * (WALL + 0.1);
      door.panel.visible = door.drop < 0.97;
      for (const { mark, plate } of door.lamps) mark.material = badge(door.colour, state.pressed[plate]);
      if (door.shared) this.light(door.shared, door.lamps.every(({ plate }) => state.pressed[plate]), dt, now, effects);
    }
    this.key.visible = !taken;
    const { x, z } = this.key.position;
    this.key.children[0]!.rotation.y = now * 1.8;
    this.key.children[0]!.position.y = 1.45 + Math.sin(now * 2.4) * 0.12;
    if (taken) return;
    effects.stamp(Shape.Shadow, x, 0.03, z, 0.7, 0.55, 0, 0xffffff, true, 0.6);
    effects.stamp(Shape.Glow, x, 0.05, z, 2.1 + Math.sin(now * 2.4) * 0.15, 1.7, 0, 0xffb52e, true, 0.38);
  }

  private light(wire: Wire, on: boolean, dt: number, now: number, effects: Effects): void {
    wire.lit = damp(wire.lit, on ? 1 : 0, 16, dt);
    wire.line.color.set(DOOR_COLOURS[wire.colour]).lerp(new THREE.Color(0xffffff), wire.lit * 0.25).multiplyScalar(0.45 + wire.lit * 0.55);
    if (wire.lit > 0.5) this.pulse(wire, now, effects);
  }

  /** Beads of light run along a live wire, from the button towards the door. */
  private pulse(wire: Wire, now: number, effects: Effects): void {
    const { path } = wire;
    const lengths = path.slice(1).map((p, i) => Math.hypot(p.x - path[i]!.x, p.z - path[i]!.z));
    const total = lengths.reduce((a, b) => a + b, 0);
    for (let d = (now * 5) % 1.6; d < total; d += 1.6) {
      let left = d;
      let i = 0;
      while (left > lengths[i]! && i < lengths.length - 1) left -= lengths[i++]!;
      const t = lengths[i]! ? left / lengths[i]! : 0;
      const [a, b] = [path[i]!, path[i + 1]!];
      effects.stamp(Shape.Glow, a.x + (b.x - a.x) * t, 0.06, a.z + (b.z - a.z) * t, 0.32, 0.32, 0, 0xffffff, true, 0.8);
    }
  }
}
