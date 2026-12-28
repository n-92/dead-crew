import * as THREE from 'three';
import { ARENA } from '../sim/config';
import type { Floor } from '../sim/night/floor';
import { isHidden, type NightWorld } from '../sim/night/night';
import type { GameEvent } from '../sim/types';
import { Shape, type Effects } from './effects';
import { GuardActor } from './guard';
import { css, Interior } from './interior';
import { INK, toon } from './materials';
import { damp } from './motion';

const GREEN = 0x54f0a0;
/** Light is added to a blue floor, so it takes a purer green to look green there. */
const GREEN_LIGHT = 0x2bff3a;

/** An office after dark: guards and their torches, the deed, and a lit way out. */
export class NightView extends Interior {
  protected override carpets = [['#b9c8ff', '#a4b4f7'], ['#9adbe6', '#86cbdc'], ['#d3b6f5', '#c4a3ee']] as const;
  protected override screensOn = true;
  private floorPlan: Floor | null = null;
  private world: NightWorld | null = null;
  private guards = new Map<number, GuardActor>();
  private deed = new THREE.Group();
  private exit: { sign: THREE.MeshBasicMaterial; leaf: THREE.Group; open: number } | null = null;

  show(world: NightWorld | null): void {
    this.group.visible = world !== null;
    if (world === this.world) return;
    this.world = world;
    for (const guard of this.guards.values()) { this.group.remove(...guard.objects); guard.dispose(); }
    this.guards.clear();
    if (!world) return;
    const { floor } = world.night;
    if (floor !== this.floorPlan) {
      this.floorPlan = floor;
      this.build(floor);
      this.exit = this.makeExit(floor);
      this.deed = this.makeDeed();
    }
    this.exit!.open = 0;
    for (const { id } of world.night.guards) {
      const guard = new GuardActor(this.cast);
      this.guards.set(id, guard);
      this.group.add(...guard.objects);
    }
  }

  react(events: readonly GameEvent[]): void {
    const nearest = (e: { x: number; z: number }) => {
      const g = this.world?.night.guards.find((one) => Math.hypot(one.x - e.x, one.z - e.z) < 0.3);
      return g && this.guards.get(g.id);
    };
    for (const e of events) {
      if (e.type === 'lured') nearest(e)?.say('?!', 0x7fe9ff, 1.1);
      if (e.type === 'shrug') nearest(e)?.say('…', 0xfff4e2, 1.1);
    }
  }

  private makeExit(floor: Floor): NonNullable<NightView['exit']> {
    const { x } = floor.exit;
    const z = -ARENA.halfDepth + 1;
    this.box(this.built, [2.3, 1.16, 0.12], [x, 0, z + 0.02], 0x3b2f6b, 0.05);
    const dark = this.own(new THREE.MeshBasicMaterial({ color: 0x9cf7c8 }));
    const light = new THREE.Mesh(this.own(new THREE.PlaneGeometry(1.86, 1.0)), dark);
    light.position.set(x, 0.5, z + 0.09);
    this.built.add(light);
    // The door slides up out of the way.
    const leaf = new THREE.Group();
    this.box(leaf, [1.9, 1.02, 0.08], [0, 0, 0], 0x6a4fc0, 0.03);
    for (const y of [0.2, 0.47, 0.74]) this.box(leaf, [1.7, 0.05, 0.03], [0, y, 0.05], 0x4a3a88, 0);
    leaf.position.set(x, 0, z + 0.13);
    this.built.add(leaf);

    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 96;
    const c = canvas.getContext('2d')!;
    c.fillStyle = css(INK); c.beginPath(); c.roundRect(0, 0, 256, 96, 18); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.roundRect(9, 9, 238, 78, 11); c.fill();
    c.fillStyle = css(INK); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 64px "Avenir Next", "Trebuchet MS", sans-serif'; c.fillText('EXIT', 128, 52);
    const map = this.own(new THREE.CanvasTexture(canvas));
    map.colorSpace = THREE.SRGBColorSpace;
    const sign = this.own(new THREE.MeshBasicMaterial({ map, transparent: true }));
    const board = new THREE.Mesh(this.own(new THREE.PlaneGeometry(1.7, 0.64)), sign);
    board.position.set(x, 1.62, z);
    board.rotation.x = -0.45;
    this.built.add(board);
    return { sign, leaf, open: 0 };
  }

  /** A paper deed with a fat red seal. */
  private makeDeed(): THREE.Group {
    const deed = new THREE.Group();
    const paper = this.box(deed, [0.82, 1.04, 0.07], [0, -0.52, 0], 0xfff4e2, 0.05);
    paper.material = this.own(toon({ color: 0xfff4e2, emissive: 0x9a7a4a, emissiveIntensity: 0.7 }, 0));
    for (const side of [-1, 1]) {
      for (const [y, w] of [[0.28, 0.5], [0.12, 0.58], [-0.02, 0.58]] as const) this.box(deed, [w, 0.055, 0.02], [0, y, side * 0.04], 0x6a4fc0, 0);
      const seal = new THREE.Mesh(this.own(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 9).rotateX(Math.PI / 2)), this.own(new THREE.MeshBasicMaterial({ color: 0xff3b4e })));
      seal.position.set(0.16, -0.28, side * 0.06);
      deed.add(seal);
    }
    this.built.add(deed);
    return deed;
  }

  update(world: NightWorld, player: THREE.Vector3, blend: number, dt: number, now: number, effects: Effects): void {
    const { night } = world;
    for (const g of night.guards) this.guards.get(g.id)!.update(night.floor, g, blend, dt, now);

    // The deed waits in a pool of light, then floats along over your shoulder.
    const { deed } = this;
    const carried = night.hasDeed;
    const size = damp(deed.scale.x, carried ? 0.5 : 1.05, 9, dt);
    deed.scale.setScalar(size);
    if (carried) {
      deed.position.x = damp(deed.position.x, player.x - 0.75, 11, dt);
      deed.position.z = damp(deed.position.z, player.z - 0.1, 11, dt);
      deed.position.y = damp(deed.position.y, 2.55 + Math.sin(now * 3) * 0.1, 11, dt);
    } else {
      deed.position.set(night.deed.x, 1.3 + Math.sin(now * 2.4) * 0.12, night.deed.z);
      effects.stamp(Shape.Shadow, night.deed.x, 0.03, night.deed.z, 0.6, 0.45, 0, 0xffffff, true, 0.6);
      effects.stamp(Shape.Glow, night.deed.x, 0.06, night.deed.z, 2.2 + Math.sin(now * 2.4) * 0.15, 1.9, 0, 0xffb52e, true, 0.55);
    }
    deed.rotation.y = Math.sin(now * 1.6) * 0.55;

    const exit = this.exit!;
    exit.open = damp(exit.open, carried ? 1 : 0, 7, dt);
    exit.leaf.position.y = exit.open * -1.2;
    const blink = carried ? 0.85 + 0.15 * Math.sin(now * 6) : 0.4;
    exit.sign.color.set(carried ? GREEN : 0xa99bd0).multiplyScalar(blink);
    const { x } = night.floor.exit;
    if (exit.open > 0.05) {
      effects.stamp(Shape.Glow, x, 0.07, night.floor.exit.z + 1.9, 2.2, 2.0, 0, GREEN_LIGHT, true, 0.6 * exit.open);
      const t = (now * 0.8) % 1;
      effects.stamp(Shape.Ring, x, 0.06, night.floor.exit.z + 1.5, 0.7 + t, 0.7 + t, 0, GREEN_LIGHT, true, (1 - t) * exit.open);
    }

    // Where to leave the first ghost: a ghostly target that beats until it has worked once.
    const { spot } = night.floor;
    if (spot && !night.fooled && world.ghosts.length === 0) {
      const beat = 0.5 + 0.5 * Math.sin(now * 4);
      effects.stamp(Shape.Glow, spot.x, 0.06, spot.z, 1.9, 1.7, 0, 0x6fe9ff, true, 0.45 + beat * 0.35);
      effects.stamp(Shape.Ring, spot.x, 0.07, spot.z, 0.85 + beat * 0.15, 0.85 + beat * 0.15, 0, 0xffffff, true, 0.9);
    }

    // The mat is a hiding place, and says so while you stand on it.
    const { start } = night.floor;
    const hidden = isHidden(world);
    effects.stamp(Shape.Glow, start.x, 0.05, start.z, 1.7, 1.3, 0, 0x8f7bff, true, hidden ? 0.6 : 0.3);
    for (const ghost of world.ghosts) effects.stamp(Shape.Glow, ghost.x, 0.06, ghost.z, 1.8, 1.5, 0, 0x6fe9ff, true, 0.5);
    // A ghost's time runs out as a ring around their feet.
    for (const g of night.guards) {
      const ghost = g.mood === 'staring' && world.ghosts.find((one) => one.id === g.ghost);
      if (ghost) { const left = 1 - g.waited / g.stare; effects.stamp(Shape.Ring, ghost.x, 0.07, ghost.z, 0.6 + left * 1.1, 0.6 + left * 1.1, 0, 0x9ff4ff, true, 0.75); }
    }
  }
}
