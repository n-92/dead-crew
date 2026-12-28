import * as THREE from 'three';
import { ARENA } from '../sim/config';
import { COLUMNS, middleOf, ROWS, zonesOf } from '../sim/office/room';
import { INK, toon } from './materials';
import type { Cast } from './models';

export const WALL = 1.05;
/** The wall nearest the camera is low, so it never hides the floor behind it. */
const FRONT_WALL = 0.32;
export const FLOOR = 0.015;
const PIXELS = 80;
/** One carpet per area, so you can see at a glance which parts are shut off from each other. */
const CARPETS: readonly (readonly [string, string])[] = [['#f6e3c5', '#efd7b3'], ['#cdeadf', '#bfe0d4'], ['#ddd3f3', '#d0c4ec'], ['#fbd6c6', '#f5c8b6']];

export const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;
export const outline = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

/** All that is needed to build a room: its picture, and where the doormat goes. */
export interface Layout { rows: readonly string[]; start: { x: number; z: number } }
interface Door { x: number; z: number; width: number; depth: number; paint: string }

/** Builds the Landlord's offices from their pictures: carpet, walls, signs and furniture. Two levels use it. */
export class Interior {
  readonly group = new THREE.Group();
  protected carpets = CARPETS;
  /** Computer screens left on overnight. */
  protected screensOn = false;
  protected built = new THREE.Group();
  /** Things made for this room only, to free when it closes. */
  private owned: { dispose(): void }[] = [];

  constructor(protected cast: Cast) { this.group.visible = false; }

  /** Clears the old room away and puts up the shell of a new one. */
  protected build(room: Layout, doors: readonly Door[] = []): void {
    this.clear();
    this.floor(room, doors);
    this.walls(room);
    this.furniture(room);
  }

  /** Takes the old room down and frees what was made for it. */
  protected clear(): void {
    this.group.remove(this.built);
    for (const thing of this.owned) thing.dispose();
    this.owned = [];
    this.built = new THREE.Group();
    this.group.add(this.built);
  }

  /** A painted picture, measured in metres. */
  protected picture(width: number, height: number, scale: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const c = canvas.getContext('2d')!;
    c.scale(scale, scale);
    draw(c);
    const map = this.own(new THREE.CanvasTexture(canvas));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    return map;
  }

  protected own<T extends { dispose(): void }>(thing: T): T { this.owned.push(thing); return thing; }

  /** A box with the same dark edge as the Blender models. y is the bottom. */
  protected box(parent: THREE.Object3D, size: [number, number, number], at: [number, number, number], colour: number, edge = 0.045): THREE.Mesh {
    const mesh = new THREE.Mesh(this.own(new THREE.BoxGeometry(...size)), this.own(toon({ color: colour }, 0)));
    mesh.position.set(at[0], at[1] + size[1] / 2, at[2]);
    mesh.castShadow = mesh.receiveShadow = true;
    if (edge > 0) mesh.add(new THREE.Mesh(this.own(new THREE.BoxGeometry(size[0] + edge * 2, size[1] + edge * 2, size[2] + edge * 2)), outline));
    parent.add(mesh);
    return mesh;
  }

  protected floor(room: Layout, doors: readonly Door[] = []): void {
    const canvas = document.createElement('canvas');
    canvas.width = COLUMNS * PIXELS;
    canvas.height = ROWS * PIXELS;
    const c = canvas.getContext('2d')!;
    c.scale(PIXELS, PIXELS);
    c.fillStyle = css(INK);
    c.fillRect(0, 0, COLUMNS, ROWS);
    const zones = zonesOf(room);
    zones.forEach((line, row) => line.forEach((own, column) => {
      // Furniture stands on the carpet of the area around it.
      const zone = own >= 0 ? own : Math.max(...[[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([r, c]) => zones[row + r!]?.[column + c!] ?? -1));
      const [light, dark] = this.carpets[Math.max(0, zone) % this.carpets.length]!;
      c.fillStyle = (Math.floor(column / 2) + Math.floor(row / 2)) % 2 ? dark : light;
      c.fillRect(column, row, 1.01, 1.01);
    }));
    const at = (p: { x: number; z: number }) => [p.x + ARENA.halfWidth, p.z + ARENA.halfDepth] as const;
    // Sunk doors leave a painted strip behind, so you can still see what belongs there.
    for (const door of doors) {
      const [x, y] = at(door);
      c.fillStyle = door.paint;
      c.fillRect(x - door.width / 2, y - door.depth / 2, door.width, door.depth);
      c.fillStyle = 'rgb(35 21 64 / .3)';
      c.fillRect(x - door.width / 2, y - door.depth / 2, door.width, door.depth);
    }
    // A doormat where everyone begins.
    const [sx, sy] = at(room.start);
    c.fillStyle = css(INK); c.beginPath(); c.roundRect(sx - 1.28, sy - 0.83, 2.56, 1.66, 0.2); c.fill();
    c.fillStyle = '#8a6bd1'; c.beginPath(); c.roundRect(sx - 1.2, sy - 0.75, 2.4, 1.5, 0.15); c.fill();
    c.strokeStyle = '#fff4e2'; c.lineWidth = 0.07; c.beginPath(); c.roundRect(sx - 1.02, sy - 0.57, 2.04, 1.14, 0.1); c.stroke();
    const map = this.own(new THREE.CanvasTexture(canvas));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const mesh = new THREE.Mesh(this.own(new THREE.PlaneGeometry(COLUMNS, ROWS).rotateX(-Math.PI / 2)), this.own(toon({ map }, 0)));
    mesh.position.y = FLOOR;
    mesh.receiveShadow = true;
    this.built.add(mesh);
  }

  protected walls(room: Layout): void {
    const isWall = (column: number, row: number) => '#E'.includes(room.rows[row]?.[column] ?? ' ');
    const heightOf = (row: number) => (row === ROWS - 1 ? FRONT_WALL : WALL);
    /** One solid shape with no faces between neighbours, so no seams show. `grow` pushes the open sides out. */
    const shell = (material: THREE.Material, grow: number, top: (height: number) => number, shadows: boolean) => {
      const at: number[] = [];
      const quad = (...p: [number, number, number][]) => { for (const i of [0, 1, 2, 0, 2, 3]) at.push(...p[i]!); };
      room.rows.forEach((line, row) => [...line].forEach((_, column) => {
        if (!isWall(column, row)) return;
        const { x, z } = middleOf(column, row);
        const y = top(heightOf(row));
        const open = { w: !isWall(column - 1, row), e: !isWall(column + 1, row), n: !isWall(column, row - 1), s: !isWall(column, row + 1) };
        const [x0, x1] = [x - 0.5 - (open.w ? grow : 0), x + 0.5 + (open.e ? grow : 0)];
        const [z0, z1] = [z - 0.5 - (open.n ? grow : 0), z + 0.5 + (open.s ? grow : 0)];
        quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]);
        if (open.s) quad([x0, 0, z1], [x1, 0, z1], [x1, y, z1], [x0, y, z1]);
        if (open.n) quad([x1, 0, z0], [x0, 0, z0], [x0, y, z0], [x1, y, z0]);
        if (open.e) quad([x1, 0, z1], [x1, 0, z0], [x1, y, z0], [x1, y, z1]);
        if (open.w) quad([x0, 0, z0], [x0, 0, z1], [x0, y, z1], [x0, y, z0]);
        // Where a wall meets the low front one, its end shows above it.
        const next = isWall(column, row + 1) ? top(heightOf(row + 1)) : y;
        if (next < y) quad([x0, next, z1], [x1, next, z1], [x1, y, z1], [x0, y, z1]);
      }));
      const shape = this.own(new THREE.BufferGeometry());
      shape.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
      shape.computeVertexNormals();
      const mesh = new THREE.Mesh(shape, material);
      mesh.castShadow = mesh.receiveShadow = shadows;
      this.built.add(mesh);
    };
    shell(this.own(toon({ color: 0xffe9cf }, 0)), 0, (h) => h, true);
    shell(this.own(toon({ color: 0x2fa99d }, 0)), 0.03, (h) => Math.min(0.42, h - 0.1), false);
    shell(outline, 0.055, (h) => h + 0.055, false);
    this.posters(room);
  }

  /** The Landlord's idea of decoration, along the back wall. */
  protected posters(room: Layout): void {
    const signs = [['LANDLORD & CO', '#ff5f4e', 3.4], ['RENT IS DUE', '#6a4fc0', 2.8], ['NO SMILING', '#2f8fff', 2.6]] as const;
    // One in the middle of each clear stretch of wall that has space for it.
    let used = 0;
    // A way out in the back wall needs its space too.
    const clear = [...room.rows[1]!].map((square, i) => (room.rows[0]!.slice(i - 1, i + 2).includes('E') ? 'E' : square)).join('');
    for (const stretch of clear.matchAll(/\.+/g)) {
      const [text, colour, width] = signs[used % signs.length]!;
      if (stretch[0].length < width + 0.6) continue;
      used++;
      const x = stretch.index + stretch[0].length / 2 - ARENA.halfWidth;
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = Math.round((512 * 0.62) / width);
      const c = canvas.getContext('2d')!;
      c.fillStyle = css(INK); c.fillRect(0, 0, 512, canvas.height);
      c.fillStyle = colour; c.fillRect(9, 9, 494, canvas.height - 18);
      c.fillStyle = '#fff4e2'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `900 ${Math.min(canvas.height * 0.62, 780 / text.length)}px "Avenir Next", "Trebuchet MS", sans-serif`;
      c.fillText(text, 256, canvas.height / 2 + 4);
      const map = this.own(new THREE.CanvasTexture(canvas));
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      const board = new THREE.Mesh(this.own(new THREE.PlaneGeometry(width, 0.62)), this.own(new THREE.MeshBasicMaterial({ map })));
      board.position.set(x, 0.72, -ARENA.halfDepth + 1.07);
      this.built.add(board);
    }
  }

  protected furniture(room: Layout): void {
    room.rows.forEach((line, row) => [...line].forEach((square, column) => {
      const { x, z } = middleOf(column, row);
      if (square === 'f') {
        this.box(this.built, [0.86, 1.25, 0.8], [x, 0, z], 0x8f9bd6);
        for (const y of [0.12, 0.5, 0.88]) {
          this.box(this.built, [0.68, 0.28, 0.05], [x, y, z + 0.4], 0xb5bff0, 0.02);
          this.box(this.built, [0.24, 0.07, 0.05], [x, y + 0.11, z + 0.45], 0xffd257, 0.015);
        }
      }
      if (square === 'p') {
        this.box(this.built, [0.62, 0.5, 0.62], [x, 0, z], 0xff8a5c);
        const leaves = this.cast.make('fern');
        leaves.position.set(x, 0.48, z);
        leaves.scale.setScalar(0.8);
        leaves.rotation.y = column * 2 + row;
        this.built.add(leaves);
      }
      if (square === 'd' && line[column - 1] !== 'd') this.desk(x + 0.5, z, column + row);
    }));
  }

  protected desk(x: number, z: number, look: number): void {
    const desk = new THREE.Group();
    desk.position.set(x, 0, z);
    for (const side of [-0.78, 0.78]) this.box(desk, [0.3, 0.6, 0.78], [side, 0, 0], 0xb9754f);
    this.box(desk, [1.94, 0.12, 0.92], [0, 0.6, 0], 0xe7a873);
    this.box(desk, [0.12, 0.2, 0.12], [-0.3, 0.72, -0.12], 0x4a3a78, 0.03);
    this.box(desk, [0.78, 0.5, 0.1], [-0.3, 0.86, -0.12], 0x4a3a78, 0.03);
    const screen = this.box(desk, [0.64, 0.36, 0.02], [-0.3, 0.93, -0.06], [0x7fe6ff, 0xffd257, 0xa6f0a0][look % 3]!, 0);
    if (this.screensOn && look % 2) screen.material = this.own(new THREE.MeshBasicMaterial({ color: [0x7fe6ff, 0xffd257, 0xa6f0a0][look % 3]! }));
    this.box(desk, [0.6, 0.05, 0.2], [-0.3, 0.72, 0.24], 0xfff4e2, 0.02);
    const papers = this.box(desk, [0.42, 0.18, 0.52], [0.5, 0.72, 0.05], 0xfff4e2, 0.03);
    papers.rotation.y = 0.25;
    this.box(desk, [0.44, 0.03, 0.12], [0.5, 0.9, 0.05], 0xff5f4e, 0).rotation.y = 0.25;
    this.built.add(desk);
  }

  protected flat(material: THREE.Material, width: number, depth: number): THREE.Mesh {
    return new THREE.Mesh(this.own(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2)), material);
  }
}
