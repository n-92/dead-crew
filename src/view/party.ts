import * as THREE from 'three';
import type { GameEvent } from '../sim/types';
import { middleOfTile, PARTY, type PartyWorld } from '../sim/party/party';
import type { CameraRig } from './camera';
import { Shape, type Effects } from './effects';
import { INK, toon } from './materials';
import type { Puppet } from './models';
import { clamp01, damp } from './motion';
import { beatOf, knock, ring, TownView, type Frame } from './town';

const COUNT = PARTY.across * PARTY.deep;
const FLOOR = [0x6a4fc0, 0x4f7fd6, 0xb457b8, 0x3fa3b8];
const NEXT = 0xffd23f;
const GHOSTLY = 0x7fe9ff;
const TOP = 0.16;

/** Block Party: a floor of light on the deck, a band that grows, and a Landlord trying to read out his notice. */
export class PartyView extends TownView<PartyWorld> {
  readonly around = 'beach';
  private tiles: THREE.InstancedMesh;
  private heat = new Float32Array(COUNT);
  private flash = new Float32Array(COUNT);
  private flashTint = Array.from({ length: COUNT }, () => new THREE.Color());
  private band: Puppet[] = [];
  private landlord = this.cast.make('boss');
  private notice = new THREE.Group();
  private helper = new THREE.Object3D();
  private tint = new THREE.Color();
  private other = new THREE.Color();
  private cower = 0;
  private bump = 0;

  private lamp = new THREE.PointLight(0xffd9a0, 0, 7, 1.2);

  constructor(...args: ConstructorParameters<typeof TownView>) {
    super(...args);
    const size = PARTY.tile - 0.16;
    this.tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(size, 0.14, size), new THREE.MeshBasicMaterial(), COUNT);
    const edge = new THREE.InstancedMesh(new THREE.BoxGeometry(PARTY.tile + 0.02, 0.1, PARTY.tile + 0.02), new THREE.MeshBasicMaterial({ color: INK }), COUNT);
    this.tiles.frustumCulled = edge.frustumCulled = false;
    this.group.add(this.tiles, edge);
    for (let i = 0; i < COUNT; i++) {
      const { x, z } = middleOfTile(i);
      this.helper.position.set(x, 0.05, z);
      this.helper.updateMatrix();
      edge.setMatrixAt(i, this.helper.matrix);
      this.tiles.setColorAt(i, this.tint.set(0));
    }
    // A stage behind the deck, with the band on the sides and him in the middle.
    this.built = new THREE.Group();
    this.group.add(this.built);
    this.box(this.built, [21, 1.5, 3.4], [0, -1.1, -10.7], 0xffb347, 0.06);
    this.box(this.built, [21.2, 0.16, 3.6], [0, 0.36, -10.7], 0xfff4e2, 0.05);
    ([['drums', -6.2, 1.3], ['bass', 5.0, 1.15], ['keys', 9.2, 1.1]] as const).forEach(([name, x, scale]) => {
      const model = this.cast.make(name);
      model.position.set(x, 0.52, -10.3);
      model.scale.setScalar(scale);
      this.built.add(model);
      this.band.push(model);
    });
    for (const x of [-9.4, -3.2]) { const model = this.cast.make('speaker'); model.position.set(x, 0.52, -11.2); model.scale.setScalar(1.2); this.built.add(model); }
    this.landlord.position.set(0.6, 0.52, -10.6);
    this.landlord.scale.setScalar(1.12);
    this.built.add(this.landlord);
    const paper = this.box(this.notice, [1.15, 1.5, 0.05], [0, -0.75, 0], 0xfff4e2, 0.05);
    paper.material = this.own(toon({ color: 0xfff4e2, emissive: 0x8a7a6a, emissiveIntensity: 0.5 }, 0));
    this.box(this.notice, [0.86, 0.2, 0.02], [0, 0.4, 0.04], 0xff5f4e, 0);
    for (const y of [0.16, -0.02, -0.2, -0.38]) this.box(this.notice, [0.82, 0.07, 0.02], [0, y, 0.04], 0x6a4fc0, 0);
    this.built.add(this.notice);
    this.group.add(this.lamp);
  }

  protected open(): void { this.heat.fill(0); this.flash.fill(0); this.cower = 0; }

  react(events: readonly GameEvent[], world: PartyWorld, fx: Effects, rig: CameraRig): number {
    let still = 0;
    for (const e of events) {
      if (e.type === 'beat') this.bump = 1;
      if (e.type === 'onBeat') {
        const i = Math.round(e.x / PARTY.tile + (PARTY.across - 1) / 2) + Math.round(e.z / PARTY.tile + (PARTY.deep - 1) / 2) * PARTY.across;
        this.flash[i] = 1;
        const tint = e.ghost ? GHOSTLY : e.streak >= 8 ? 0xff8ad8 : NEXT;
        this.flashTint[i]!.set(tint);
        fx.add({ shape: Shape.Ring, x: e.x, y: TOP + 0.05, z: e.z, size: e.ghost ? 1.8 : 2.6, color: tint, life: 0.4, flat: true });
        if (!e.ghost) {
          fx.impact(e.x, 0.4, e.z, 1.3, tint, 0.14);
          fx.chunk(e.x, e.z, Math.min(10, 3 + e.streak), [0xff5f4e, 0xffd23f, 0x4fd0ff, 0x7ce08a, 0xffffff], 5, 0.16);
        }
      }
      if (e.type === 'offBeat') still = knock(fx, rig, e.x, 0, e.z) * 0.5;
      if (e.type === 'partDone') { fx.shockwave(e.x, e.z, 5, 0x9ff4ff, 0.6); rig.zoom(0.4); if (world.status === 'won') rig.shake(0.3); }
    }
    return still;
  }

  update(world: PartyWorld, { crew, blend, dt, now, fx }: Frame): void {
    const { party: p, player } = world;
    const running = world.status === 'running';
    const time = p.time + (running ? blend : 0);
    const pulse = beatOf(time / p.beat);
    this.bump = damp(this.bump, 0, 9, dt);
    const mine = p.dances[p.dances.length - 1]!.filter((t) => t.done === null);
    const target = running ? mine[0] : undefined;
    const after = running && p.plan !== 'blackout' ? mine[1] : undefined;
    // Tiles the ghosts are heading for, so you can see their dance and stay out of its way.
    const theirs = new Set(running ? p.dances.slice(0, -1).flatMap((dance) => dance.find((t) => t.done === null)?.tile ?? []) : []);
    for (let i = 0; i < COUNT; i++) {
      const { x, z } = middleOfTile(i);
      const lit = target?.tile === i ? 1 : after?.tile === i ? 0.32 : 0;
      this.heat[i] = damp(this.heat[i]!, lit, 16, dt);
      this.flash[i] = damp(this.flash[i]!, 0, 5, dt);
      const column = i % PARTY.across;
      const row = Math.floor(i / PARTY.across);
      this.tint.set(FLOOR[(column + row * 2 + (running ? 0 : Math.floor(now * 4))) % FLOOR.length]!).multiplyScalar(0.27 + pulse * 0.16 * ((column + row) % 2 ? 1 : 0.4) + (running ? 0 : 0.4));
      if (theirs.has(i)) this.tint.lerp(this.other.set(0x2f8fc8), 0.75);
      this.tint.lerp(this.other.set(NEXT), this.heat[i]!);
      this.tint.lerp(this.flashTint[i]!, this.flash[i]! * 0.9);
      this.tiles.setColorAt(i, this.tint);
      this.helper.position.set(x, 0.09 + this.flash[i]! * 0.08, z);
      this.helper.updateMatrix();
      this.tiles.setMatrixAt(i, this.helper.matrix);
    }
    this.tiles.instanceColor!.needsUpdate = this.tiles.instanceMatrix.needsUpdate = true;

    if (target) {
      const { x, z } = middleOfTile(target.tile);
      const left = Math.max(0, (target.at - time) / (p.beat * 2));
      const half = PARTY.tile / 2;
      // The ring closes on the tile and touches its edge exactly on the beat.
      ring(fx, x, TOP + 0.05, z, half * 0.62 + clamp01(left) * 2.6, 0xffffff, 0.72);
      ring(fx, x, TOP + 0.04, z, half * 0.62, 0x231540, 0.6);
      fx.stamp(Shape.Glow, x, TOP + 0.03, z, 2.6, 2.6, 0, NEXT, true, 0.5 + pulse * 0.3);
      // A line of dots leads the eye from one tile to the next.
      if (after) {
        const to = middleOfTile(after.tile);
        for (let k = 1; k < 4; k++) fx.stamp(Shape.Glow, x + ((to.x - x) * k) / 4, TOP + 0.06, z + ((to.z - z) * k) / 4, 0.3, 0.3, 0, 0xffffff, true, 0.55);
      }
    }
    // A warm light follows your feet, so you never lose yourself on the dark floor.
    const me = crew.get(player.id)!.model.position;
    this.lamp.position.set(me.x, 3.4, me.z + 2.2);
    this.lamp.intensity = 14;
    fx.stamp(Shape.Glow, me.x, TOP + 0.03, me.z, 2.2, 2.1, 0, 0xffc873, true, 0.55);
    ring(fx, me.x, TOP + 0.06, me.z, 0.78, 0xfff0c8, 0.6);
    for (const actor of [player, ...world.ghosts]) {
      const { model } = crew.get(actor.id)!;
      if (world.status === 'dead' && actor === player) continue;
      model.position.y = TOP + (running ? Math.abs(Math.sin((time / p.beat) * Math.PI)) * 0.16 : 0);
      if (running) model.part('head').rotation.z += Math.sin((time / p.beat) * Math.PI) * 0.14;
      if (actor !== player) fx.stamp(Shape.Glow, actor.x, TOP + 0.05, actor.z, 1.5, 1.4, 0, GHOSTLY, true, 0.55);
    }

    // Each instrument starts to bounce when its part does.
    this.band.forEach((model, i) => {
      const on = running ? i < p.part || (i === p.part && p.playing && time > PARTY.count * p.beat) : world.status === 'won';
      const kick = on ? (running ? pulse : beatOf(now * 2)) : 0;
      model.scale.y = damp(model.scale.y, model.scale.x * (1 - kick * 0.12), 24, dt);
      model.rotation.z = on ? Math.sin((running ? time / p.beat : now * 2) * Math.PI) * 0.05 : 0;
      if (on) fx.stamp(Shape.Glow, model.position.x, 0.6, model.position.z, 2.4, 1.6, 0, [0xff8a5c, 0xa77bff, 0x54f0d0][i]!, true, 0.4 + kick * 0.5);
      if (on && kick > 0.9 && Math.random() < 0.25) fx.add({ shape: Shape.Heart, x: model.position.x + (Math.random() - 0.5) * 1.6, y: 2, z: model.position.z, size: 0.24, color: [0xff8a5c, 0xc9a6ff, 0x9dffe8][i]!, life: 0.9, vy: 1.8 });
    });

    // The louder it gets, the lower he crouches and the tighter he holds his ears.
    this.cower = damp(this.cower, world.status === 'won' ? 1.15 : world.status === 'dead' ? 0 : p.part * 0.45 + (p.playing ? 0.1 : -0.2), 4, dt);
    const c = clamp01(this.cower);
    const boss = this.landlord;
    const smug = world.status === 'dead' ? Math.abs(Math.sin(now * 7)) * 0.15 : 0;
    boss.position.y = 0.52 + smug;
    boss.part('body').rotation.set(c * 0.24, Math.sin(now * 1.4) * 0.07 * (1 - c), Math.sin(now * 22) * 0.02 * c);
    boss.part('body').position.y = 0.6 - c * 0.16 + this.bump * 0.05 * c;
    for (const [side, s] of [['fistL', 1], ['fistR', -1]] as const) {
      const fist = boss.part(side);
      // From waving his notice about to covering his ears.
      const up = s < 0 ? 1.5 + Math.sin(now * 3) * 0.1 : 0.55 + Math.sin(now * 2.8) * 0.12;
      fist.position.set(s * (1.62 - c * 0.44), up + (1.75 - up) * c, 0.35 + c * 0.15);
    }
    boss.part('hat').position.y = 1.86 + this.bump * 0.12 * c;
    const drop = clamp01((c - 0.35) * 3);
    this.notice.position.set(boss.position.x - 2.0, 2.75 + smug - drop * 2.05, boss.position.z + 0.75 + drop * 0.5);
    this.notice.rotation.set(-0.15 - drop * 1.25, 0, 0.1 + Math.sin(now * 3) * 0.06 * (1 - drop));
  }

  override floorOf(): number { return TOP; }
}
