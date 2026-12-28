import * as THREE from 'three';
import { ARENA } from '../sim/config';
import type { World } from '../sim/types';
import { clamp } from '../sim/geometry';
import { damp, ease } from './motion';

/** Moves between the line-up shot behind the menus and the playing view, and handles shake. */
/** How far the crew and the Landlord reach on the main screen: the front of the boots, the tops, and the weapons at the sides. */
const LINEUP = { boots: 3.3, hair: 3, hat: 4.4, side: 3.05 };

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.3, 900);
  calm = false;
  private blend = 0;
  private playing = false;
  private x = 0;
  private z = 1;
  private distance = 20;
  private roamX = 0;
  private roamZ = 0;
  private trauma = 0;
  private pushX = 0;
  private pushZ = 0;
  private lineup = { from: new THREE.Vector3(), at: new THREE.Vector3() };
  private from = new THREE.Vector3();
  private at = new THREE.Vector3();
  private punch = 0;
  private half = 10;
  private width = 1;
  private height = 1;

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    const { camera } = this;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const spread = 2 * Math.tan((camera.fov / 2) * (Math.PI / 180));
    // On a computer the whole width of the deck fits. Tall phones can't fit it, so there the camera follows.
    // A puzzle needs more of the room in view than a fight does.
    // On a wide screen the depth of the room is what has to fit.
    this.distance = clamp((this.view === 'whole' && camera.aspect < 1 ? 24.5 : 28.5) / (spread * camera.aspect), this.view === 'indoors' || this.view === 'deck' || this.view === 'whole' ? 26 : 22, { arena: 35, indoors: 48, deck: 60, whole: 110, water: 40, side: 42, duel: 50 }[this.view]);
    // From the side it is the jump ahead that has to fit.
    if (this.view === 'side') this.distance = clamp(23 / (spread * camera.aspect), 20, 42);
    const half = (this.distance * spread * camera.aspect) / 2;
    this.half = half;
    this.roamX = Math.max(0, ARENA.halfWidth + 2.6 - half);
    this.roamZ = 2.6;

    this.fitLineup();
  }

  /** The part of the page between the title and the buttons, in pixels from the top. */
  setFree(top: number, bottom: number): void { this.free = { top, bottom }; this.fitLineup(); }
  private free: { top: number; bottom: number } | null = null;

  /** Steps back until everyone fits between the title and the buttons, from hat to boots and from side to side. */
  private fitLineup(): void {
    const { top, bottom } = this.free ?? { top: this.height * 0.2, bottom: this.height * 0.8 };
    const eye = this.camera.clone();
    eye.clearViewOffset();
    const { from, at } = this.lineup;
    const see = (x: number, y: number, z: number) => this.look.set(x, y, z).project(eye);
    const heightOnPage = (y: number, z: number) => (1 - see(0, y, z).y) / 2 * this.height;
    for (let back = 7; back <= 34; back += 0.25) {
      // Looking higher moves everyone down the page. Stop when the boots stand just above the buttons.
      let [low, high] = [-6, 14];
      for (let i = 0; i < 14; i++) {
        const middle = (low + high) / 2;
        from.set(0, Math.max(1.3, middle * 0.72), 3 + back);
        at.set(0, middle, 3);
        eye.position.copy(from);
        eye.lookAt(at);
        eye.updateMatrixWorld();
        if (heightOnPage(0, LINEUP.boots) < bottom) low = middle; else high = middle;
      }
      const tallest = Math.min(heightOnPage(LINEUP.hair, 2.7), heightOnPage(LINEUP.hat, -4.6));
      if (tallest >= top && see(LINEUP.side, 1, 4).x <= 0.98) return;
    }
  }
  private look = new THREE.Vector3();

  /** Jumps straight to the line-up. Used behind the wipe, where nobody sees the cut. */
  cut(): void { this.blend = 0; this.trauma = this.punch = this.stare = 0; }
  play(): void { this.playing = true; this.x = 0; this.y = 0; this.z = 1.4; }
  private y = 0;
  private view: 'arena' | 'indoors' | 'deck' | 'whole' | 'water' | 'side' | 'duel' = 'arena';
  /**
   * Indoors it pulls back on tall screens, so you can see the door your button opens.
   * On the water it looks lower and further ahead, so you can see what is coming.
   */
  setView(view: CameraRig['view']): void { if (view !== this.view) { this.view = view; this.resize(this.width, this.height); } }
  showLineup(): void { this.playing = false; }

  shake(amount: number, x = 0, z = 0): void {
    if (this.calm) return;
    this.trauma = Math.min(1, this.trauma + amount);
    const length = Math.hypot(x, z) || 1;
    this.pushX += (x / length) * amount * 0.9;
    this.pushZ += (z / length) * amount * 0.9;
  }
  /** Turns to look at something important for a moment. */
  spotlight(x: number, z: number, seconds: number): void { if (!this.calm) this.spot = { x, z, left: seconds }; }
  /** Where a point in the world lands on the screen, in page pixels. */
  onScreen(point: THREE.Vector3): { x: number; y: number } {
    const p = point.project(this.camera);
    return { x: (p.x + 1) / 2 * this.width, y: (1 - p.y) / 2 * this.height };
  }
  private spot = { x: 0, z: 0, left: 0 };
  private stare = 0;
  /** A quick zoom in, for big moments. */
  zoom(amount: number): void { if (!this.calm) this.punch = Math.max(this.punch, amount); }

  /** Along the street, looking ahead. It keeps to the height of the roofs, not of every hop. */
  private follow(x: number, { y, safe, lift }: NonNullable<World['roofs']>, dt: number): void {
    this.x = damp(this.x, x + this.half * 0.34, lift ? 9 : 6, dt);
    this.x = clamp(this.x, x - this.half * 0.4, x + this.half * 0.6);
    this.y = damp(this.y, Math.max(safe.y - 1.5, safe.y * 0.55 + y * 0.45) + 1.1, 4.5, dt);
    const tall = (this.half / this.camera.aspect) * 0.62;
    this.y = Math.max(this.y, y + 2.4 - tall);
  }

  /** Keeps both of them in the picture, closer when they are close. */
  private watchDuel(p: { x: number }, { boss, y }: NonNullable<World['duel']>, dt: number): void {
    const { aspect, fov } = this.camera;
    const spread = 2 * Math.tan((fov / 2) * (Math.PI / 180));
    const tall = aspect < 0.8;
    const apart = Math.abs(boss.x - p.x);
    this.distance = damp(this.distance, clamp((apart + (tall ? 5.6 : 9.4)) / (spread * aspect), 11.6, 50), 3.2, dt);
    this.half = (this.distance * spread * aspect) / 2;
    const roam = Math.max(0, 10.5 - this.half);
    this.x = damp(this.x, clamp((p.x + boss.x) / 2, -roam, roam), 5, dt);
    this.y = damp(this.y, Math.max(0, Math.max(boss.y - 1.4, y - 1) * 0.35), 7, dt);
  }

  /** Low and level, like a seat in the front row. */
  private fromTheFrontRow(d: number, jx: number, jy: number, shake: number, now: number): void {
    const tall = this.camera.aspect < 0.8;
    const x = this.x + jx;
    this.camera.position.set(x, this.y + 2.2 + d * 0.06 + jy, d);
    this.camera.lookAt(x, this.y + (tall ? 2.6 : 0.75 + d * 0.15) + jy, 0);
    this.camera.setViewOffset(this.width, this.height, 0, 0, this.width, this.height);
    this.camera.rotateZ(shake * 0.018 * Math.sin(now * 47));
    this.camera.updateMatrixWorld();
  }

  private fromTheSide(d: number, jx: number, jy: number, shake: number, now: number): void {
    this.camera.position.set(this.x + jx, this.y + d * 0.2 + jy, d * 0.98);
    this.camera.lookAt(this.x + jx, this.y + 0.6 + jy, 0);
    this.camera.setViewOffset(this.width, this.height, 0, -this.height * 0.04, this.width, this.height);
    this.camera.rotateZ(shake * 0.018 * Math.sin(now * 47));
    this.camera.updateMatrixWorld();
  }

  update(world: World | null, dt: number, now: number): void {
    const wanted = this.playing ? 1 : 0;
    this.blend = this.calm ? wanted : clamp(this.blend + Math.sign(wanted - this.blend) * dt / 0.75, 0, 1);
    if (world && this.playing) {
      const boss = world.enemies.find((e) => e.kind === 'boss');
      const p = world.player;
      const afloat = world.chase !== undefined;
      const whole = this.view === 'whole';
      const indoors = this.view === 'indoors' || this.view === 'deck' || whole;
      const still = whole || (indoors && this.roamX < 3);
      const tx = still ? 0 : clamp(p.x * 0.85 + (boss ? (boss.x - p.x) * 0.22 : 0), -this.roamX, this.roamX);
      // The offices are puzzles to read, so there the picture holds still.
      const tz = afloat ? -1.4 : indoors ? (whole && this.camera.aspect < 0.8 ? -5 : -0.9) : clamp((p.z + (boss ? (boss.z - p.z) * 0.42 : -1.7)) * 0.6, -this.roamZ - 1.4, this.roamZ);
      this.x = damp(this.x, tx, 4.5, dt);
      this.z = damp(this.z, tz, 4.5, dt);
      // Whatever else is going on, the player stays well inside the picture.
      if (!still) this.x = clamp(this.x, p.x - this.half * 0.5, p.x + this.half * 0.5);
      if (world.duel) this.watchDuel(p, world.duel, dt);
      if (world.roofs) this.follow(p.x, world.roofs, dt);
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    this.punch = damp(this.punch, 0, 5, dt);
    this.pushX = damp(this.pushX, 0, 13, dt);
    this.pushZ = damp(this.pushZ, 0, 13, dt);
    const shake = this.trauma * this.trauma;
    const jx = this.pushX + shake * 0.55 * (Math.sin(now * 61) + Math.sin(now * 37 + 2)) * 0.5;
    const jz = this.pushZ + shake * 0.55 * (Math.sin(now * 53 + 1) + Math.sin(now * 41)) * 0.5;

    const t = ease(this.blend);
    this.spot.left -= dt;
    this.stare = damp(this.stare, this.spot.left > 0 ? 1 : 0, this.spot.left > 0 ? 9 : 6, dt);
    const d = this.distance * (1 - this.punch * 0.16) * (1 - this.stare * 0.3);
    const x = this.x + (this.spot.x - this.x) * this.stare * 0.9;
    const z = this.z + (this.spot.z - this.z) * this.stare * 0.9;
    if (this.view === 'duel') { this.fromTheFrontRow(this.distance * (1 - this.punch * 0.2), jx, jz, shake, now); return; }
    if (this.view === 'side') { this.fromTheSide(d, jx, jz, shake, now); return; }
    const [up, back] = this.view === 'water' ? [0.6, 0.8] : [0.745, 0.667];
    const drift = this.calm ? 0 : Math.sin(now * 0.35) * 0.18;
    this.from.lerpVectors(this.lineup.from, this.at.set(x + jx, d * up, z + d * back + jz), t);
    this.from.x += drift * (1 - t);
    this.at.set(x + jx, 0.4 + this.stare, z + jz).lerp(this.lineup.at, 1 - t);
    this.camera.position.copy(this.from);
    this.camera.lookAt(this.at);
    // While playing, slide the picture down so the bars at the top never cover the action.
    const slide = -this.height * (this.camera.aspect < 0.8 ? 0.075 : 0.05) * t;
    this.camera.setViewOffset(this.width, this.height, 0, slide, this.width, this.height);
    this.camera.rotateZ(shake * 0.018 * Math.sin(now * 47));
    this.camera.updateMatrixWorld();
  }
}
