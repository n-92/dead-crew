import * as THREE from 'three';
import { CHARACTERS } from '../sim/config';
import { DUEL, hitLands, hitLength, isAngry, isOpen, warnOf, type DuelWorld, type Move } from '../sim/duel/duel';
import { ROUNDS, type Round } from '../sim/duel/rounds';
import type { GameEvent } from '../sim/types';
import { cheer, CREW_SIZE, CrewActor } from './actors';
import type { CameraRig } from './camera';
import { Shape, type Effects } from './effects';
import { css } from './interior';
import { BOSS_FLASH, INK, toon } from './materials';
import type { Prop, Puppet } from './models';
import { clamp01, damp, dampAngle, ease, Spring } from './motion';
import { ring, sparkle, TownView, type Frame } from './town';

const GOLD = 0xffc93c;
const GHOSTLY = 0x7fe9ff;
const COIN = 0.62;
/** What to do about each move, as a colour and a picture. The same three every time. */
const SIGNS: Record<Move, { tint: string; draw: (c: CanvasRenderingContext2D) => void }> = {
  punch: { tint: '#39cfff', draw: (c) => { c.moveTo(64, 26); c.quadraticCurveTo(80, 36, 97, 36); c.quadraticCurveTo(98, 78, 64, 102); c.quadraticCurveTo(30, 78, 31, 36); c.quadraticCurveTo(48, 36, 64, 26); } },
  coin: { tint: '#ffd23f', draw: (c) => { c.moveTo(64, 22); c.lineTo(102, 62); c.lineTo(80, 62); c.lineTo(80, 102); c.lineTo(48, 102); c.lineTo(48, 62); c.lineTo(26, 62); } },
  leap: { tint: '#ff6b57', draw: (c) => { c.moveTo(18, 64); c.lineTo(46, 34); c.lineTo(46, 52); c.lineTo(82, 52); c.lineTo(82, 34); c.lineTo(110, 64); c.lineTo(82, 94); c.lineTo(82, 76); c.lineTo(46, 76); c.lineTo(46, 94); } },
};

/** The Showdown, seen from the front row: the Landlord's own doorstep, with the town on one side and his robots on the other. */
/** A hit seen this close needs a crisp star and only a little glow, or it hides both of them. */
function pow(fx: Effects, x: number, y: number, size: number, tint: number, life = 0.14): void {
  fx.add({ shape: Shape.Star, x, y, z: 1.2, size, color: tint, life, turn: Math.random() * 6 });
}

export class DuelView extends TownView<DuelWorld> {
  readonly around = 'road';
  private boss = this.cast.make('boss');
  private signs = {} as Record<Move, THREE.Sprite>;
  private coins = new Map<number, THREE.Group>();
  private bigCoin = this.makeCoin();
  private reach: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** A crescent held out in front while blocking. */
  private shield = new THREE.Mesh(new THREE.RingGeometry(1.18, 1.42, 20, 1, -0.95, 1.9), new THREE.MeshBasicMaterial({ color: 0x5fdcff, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
  private crowd: { model: Puppet; phase: number; ours: boolean; size: number }[] = [];
  private friend: CrewActor | null = null;
  private fallen: CrewActor | null = null;
  private hat: THREE.Object3D | null = null;
  private squash = new Spring(210, 12);
  private flinch = new Spring(260, 17);
  private yaw = 0;
  private slump = 0;
  private lid = 0;
  private guard = 0;
  private flashing = false;
  private rested = 1;
  /** Seconds since the round was over. */
  private over = 0;
  private roar = 0;
  private stage: Round | null = null;
  private lamps: THREE.PointLight[] = [];

  constructor(...args: ConstructorParameters<typeof TownView>) {
    super(...args);
    this.group.add(this.boss, this.bigCoin);
    for (const [move, { tint, draw }] of Object.entries(SIGNS) as [Move, (typeof SIGNS)[Move]][]) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const c = canvas.getContext('2d')!;
      c.fillStyle = css(INK); c.beginPath(); c.roundRect(2, 2, 124, 124, 34); c.fill();
      c.fillStyle = tint; c.beginPath(); c.roundRect(11, 11, 106, 106, 26); c.fill();
      c.lineJoin = 'round'; c.lineWidth = 12; c.strokeStyle = css(INK); c.fillStyle = '#fff'; c.beginPath(); draw(c); c.closePath(); c.stroke(); c.fill();
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      const sign = this.signs[move] = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, fog: false }));
      sign.renderOrder = 20;
      this.group.add(sign);
    }
    this.reach = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.9).rotateX(-Math.PI / 2).translate(0.5, 0, 0), new THREE.MeshBasicMaterial({ color: 0xff2f4d, transparent: true, depthWrite: false }));
    this.reach.position.y = 0.03;
    this.group.add(this.reach);
    this.shield.renderOrder = 6;
    this.group.add(this.shield);
  }

  private makeCoin(): THREE.Group {
    const coin = new THREE.Group();
    const disc = (r: number, deep: number, tint: number, basic = false) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, deep, 24).rotateX(Math.PI / 2), basic ? new THREE.MeshBasicMaterial({ color: tint, side: THREE.BackSide }) : toon({ color: tint, emissive: 0x7a4a00, emissiveIntensity: 0.35 }, 0));
    const edge = disc(COIN, 0.24, 0xffb02e);
    edge.castShadow = true;
    coin.add(edge, disc(COIN * 0.8, 0.27, 0xffdf7a), disc(COIN + 0.06, 0.34, INK, true));
    // His hat is on the money, of course. It also shows which way the coin turns.
    for (const [w, h, y] of [[0.62, 0.1, -0.16], [0.38, 0.36, 0.05]] as const) { const bit = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.3), toon({ color: 0xc97a10 }, 0)); bit.position.y = y; coin.add(bit); }
    return coin;
  }

  protected open(world: DuelWorld): void {
    const { round } = world.duel;
    if (this.friend) this.group.remove(this.friend.model);
    if (this.fallen) this.group.remove(this.fallen.model);
    if (this.hat) this.hat.removeFromParent();
    this.fallen = this.hat = null;
    if (round !== this.stage) { this.stage = round; this.buildStage(ROUNDS.indexOf(round)); }
    this.friend = new CrewActor(this.cast, world.player.character === 'juno' ? 'mika' : 'juno', false, 0.6, true);
    this.group.add(this.friend.model);
    for (const coin of this.coins.values()) this.group.remove(coin);
    this.coins.clear();
    this.boss.relax();
    this.boss.cover(null);
    this.boss.visible = true;
    this.over = this.roar = this.slump = this.lid = this.guard = 0;
    this.flashing = false;
    this.yaw = -1.1;
  }

  /** His front door, on a square of paving, with a red carpet he never lets anybody use. */
  private buildStage(which: number): void {
    this.clear();
    const [w, back, front] = [60, -7.4, 24];
    const floor = this.picture(w, front - back, 34, (c) => {
      c.translate(w / 2, -back);
      c.fillStyle = '#e8c79a'; c.fillRect(-w / 2, back, w, front - back);
      for (let x = -w / 2; x < w / 2; x += 1.5) for (let z = back; z < front; z += 1.5) { c.fillStyle = (Math.round(x / 1.5) * 7 + Math.round(z / 1.5) * 5) % 3 ? '#f6dfbd' : '#ecd0a4'; c.beginPath(); c.roundRect(x + 0.04, z + 0.04, 1.42, 1.42, 0.1); c.fill(); }
      const e = DUEL.edge + 1.3;
      c.fillStyle = css(INK); c.beginPath(); c.roundRect(-e - 0.1, -1.75, e * 2 + 0.2, 3.3, 0.3); c.fill();
      c.fillStyle = '#ffc93c'; c.beginPath(); c.roundRect(-e, -1.65, e * 2, 3.1, 0.24); c.fill();
      c.fillStyle = '#d8405a'; c.beginPath(); c.roundRect(-e + 0.2, -1.45, e * 2 - 0.4, 2.7, 0.14); c.fill();
      c.fillStyle = '#e25a70'; for (let x = -e + 0.6; x < e - 1; x += 1.8) { c.beginPath(); c.moveTo(x, -0.1); c.lineTo(x + 0.45, -0.55); c.lineTo(x + 0.9, -0.1); c.lineTo(x + 0.45, 0.35); c.fill(); }
      c.fillStyle = '#d8405a'; c.fillRect(-1.7, back, 3.4, -back - 1.5); c.fillStyle = '#ffc93c'; for (const x of [-1.75, 1.6]) c.fillRect(x, back, 0.15, -back - 1.6);
    });
    const top = new THREE.Mesh(this.own(new THREE.PlaneGeometry(w, front - back).rotateX(-Math.PI / 2)), this.own(toon({ map: floor }, 0)));
    top.position.set(0, 0.012, (front + back) / 2);
    top.receiveShadow = true;
    this.built.add(top);
    this.box(this.built, [w, 1.6, front - back], [0, -1.6, (front + back) / 2], 0xd9b184, 0.06);
    this.house(which);

    const put = (name: Prop, x: number, z: number, turn = 0, size = 1, y = 0) => { const m = this.cast.make(name); m.position.set(x, y, z); m.rotation.y = turn; m.scale.setScalar(size); this.built.add(m); return m; };
    // Something from every level the crew has been through, brought along to watch.
    put('van', -14.6, -5.4, 0.5, 1.15); put('carton', -11.9, -4.4, 0.3, 1.1); put('carton', -11.8, -4.5, 0.9, 0.95, 1);
    put('washer', 12.2, -5.2, -0.4, 1.15); put('cooler', 10.5, -4.6, -0.3, 1.1); put('parasol', -9.7, -6.0, 0.3, 1.15);
    put('palm', -11.4, -8.6, 0.5, 1.5); put('palm', 11.6, -8.8, 2.4, 1.6); put('palm', -17.5, -7, 1.4, 1.35); put('palm', 17.2, -6.6, 3, 1.4);
    put('fern', 5.2, -6.1, 0, 0.9); put('fern', -5.2, -6.1, 1, 0.9); put('bloom', 6.6, -6.3, 2, 0.95); put('bloom', -6.6, -6.3, 0, 0.95);
    this.crowd = [];
    const fan = (name: 'roller' | 'popper' | 'guard' | 'drums' | 'keys' | 'bass', x: number, z: number, size: number, ours: boolean) => { const model = this.cast.make(name); model.position.set(x, 0, z); model.rotation.y = -x * 0.045; model.scale.setScalar(size); this.built.add(model); this.crowd.push({ model, phase: x * 1.7, ours, size }); };
    fan('drums', -8.3, -4.5, 1.15, true); fan('keys', -5.9, -4.9, 1, true);
    fan('roller', 6.4, -5.9, 1, false); fan('popper', 7.7, -5.6, 1, false); fan('roller', 9.0, -5.9, 1, false); fan('guard', 10.2, -5.8, 1, false);
    for (const light of this.lamps) this.group.remove(light);
    this.lamps = [];
    if (which === 2) for (const x of [-5.5, 0, 5.5]) { const light = new THREE.PointLight(0xffb070, 9, 9, 1.5); light.position.set(x, 4.2, -4.6); this.lamps.push(light); this.group.add(light); }
  }

  private house(which: number): void {
    const [width, tall, z] = [15.5, 9.4, -7.6];
    const late = which === 2;
    this.box(this.built, [width, tall, 4], [0, 0, z - 2], 0xe9b9a0, 0.09);
    const map = this.picture(width, tall, 52, (c) => {
      c.fillStyle = '#ffdcc2'; c.fillRect(0, 0, width, tall);
      c.fillStyle = '#f7cbb0'; for (let y = 0; y < tall; y += 0.8) for (let x = (Math.round(y / 0.8) % 2) * 0.8; x < width; x += 1.6) { c.beginPath(); c.roundRect(x + 0.04, y + 0.04, 0.72, 0.72, 0.05); c.fill(); }
      c.fillStyle = '#e59a86'; c.fillRect(0, 4.62, width, 0.2);
      const pane = (x: number, y: number, w: number, h: number, lit: boolean) => {
        c.fillStyle = css(INK); c.beginPath(); c.roundRect(x - w / 2 - 0.12, y - 0.12, w + 0.24, h + 0.24, 0.12); c.fill();
        c.fillStyle = lit ? '#ffe08a' : '#7fb6e8'; c.fillRect(x - w / 2, y, w, h);
        c.fillStyle = lit ? '#fff3c4' : '#b9dcf7'; c.beginPath(); c.moveTo(x - w / 2, y + h * 0.7); c.lineTo(x + w * 0.2, y); c.lineTo(x + w / 2, y); c.lineTo(x - w / 2, y + h); c.fill();
        c.fillStyle = css(INK); c.fillRect(x - 0.04, y, 0.08, h); c.fillRect(x - w / 2, y + h * 0.45, w, 0.08);
        c.fillStyle = '#ffc93c'; c.fillRect(x - w / 2 - 0.2, y + h + 0.1, w + 0.4, 0.16);
      };
      for (const [i, x] of [2.2, 5.0, 10.5, 13.3].entries()) { pane(x, 2.4, 1.35, 1.7, late || i === 2); pane(x, 5.6, 1.35, 1.9, late || i === 1); }
      pane(width / 2, 2.4, 1.35, 1.7, late);
    });
    const face = new THREE.Mesh(this.own(new THREE.PlaneGeometry(width, tall)), this.own(toon({ map }, 0)));
    face.position.set(0, tall / 2, z + 0.03);
    face.receiveShadow = true;
    this.built.add(face);
    // The door, big enough for a hat.
    this.box(this.built, [3.7, 4.5, 0.4], [0, 0, z + 0.2], 0xffc93c, 0.07);
    this.box(this.built, [3.0, 4.1, 0.2], [0, 0, z + 0.42], 0x6a4fc0, 0.05);
    this.box(this.built, [0.08, 4.0, 0.22], [0, 0, z + 0.46], INK, 0);
    for (const s of [-1, 1]) { this.box(this.built, [1.0, 1.4, 0.1], [s * 0.76, 2.2, z + 0.56], 0x8a6bd8, 0.03); this.box(this.built, [1.0, 1.4, 0.1], [s * 0.76, 0.45, z + 0.56], 0x8a6bd8, 0.03); this.box(this.built, [0.16, 0.5, 0.16], [s * 0.22, 1.75, z + 0.62], 0xffc93c, 0.03); }
    for (const [i, w] of [5.2, 4.4].entries()) this.box(this.built, [w, 0.16, 1.1 - i * 0.4], [0, i * 0.16, z + 0.7], 0xfff0d6, 0.04);
    for (const s of [-1, 1]) { this.box(this.built, [0.6, 4.9, 0.6], [s * 2.5, 0, z + 0.45], 0xfff0d6, 0.05); this.box(this.built, [0.9, 0.3, 0.9], [s * 2.5, 4.8, z + 0.45], 0xffc93c, 0.05); }
    const sign = this.picture(7.4, 1.25, 90, (c) => {
      c.fillStyle = css(INK); c.fillRect(0, 0, 7.4, 1.25); c.fillStyle = '#ff5f4e'; c.fillRect(0.09, 0.09, 7.22, 1.07);
      c.fillStyle = '#fff4e2'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 0.82px "Avenir Next", "Trebuchet MS", sans-serif'; c.fillText('LANDLORD & CO', 3.7, 0.67);
    });
    this.box(this.built, [7.4, 1.25, 0.24], [0, 5.15, z + 0.5], 0xff5f4e, 0.08);
    const board = new THREE.Mesh(this.own(new THREE.PlaneGeometry(7.4, 1.25)), this.own(new THREE.MeshBasicMaterial({ map: sign })));
    board.position.set(0, 5.775, z + 0.64);
    this.built.add(board);
    this.box(this.built, [width + 0.9, 0.5, 5], [0, tall, z - 1.9], 0xffc93c, 0.08);
    this.box(this.built, [width - 3, 1.7, 3], [0, tall + 0.5, z - 2.4], 0xb87ad0, 0.08);
    // Flags along the front, one colour for each member of the crew.
    for (let i = 0; i < 13; i++) {
      const t = i / 12;
      const flag = new THREE.Mesh(this.own(new THREE.ConeGeometry(0.27, 0.55, 3).rotateX(Math.PI)), this.own(toon({ color: [0xffa62b, 0x2ec4b6, 0xff5f4e, 0xfff4e2][i % 4]! }, 0)));
      flag.scale.z = 0.12;
      flag.position.set(-8.6 + t * 17.2, 7.6 - Math.sin(t * Math.PI * 2) ** 2 * 0.8 - 0.3, z + 1.1);
      this.built.add(flag);
    }
  }

  react(events: readonly GameEvent[], world: DuelWorld, fx: Effects, rig: CameraRig): number {
    const { duel: d, player: p } = world;
    let still = 0;
    for (const e of events) {
      if (e.type === 'whack') {
        const y = d.hit?.step === 3 ? d.y + 1.4 : 1.75;
        const x = e.x;
        pow(fx, x, y, e.heavy ? 1.35 : 0.8, e.counter ? 0xffb02e : 0xcfc8f5, e.heavy ? 0.18 : 0.13);
        // Coins fly out only when it really hurts him.
        if (e.counter) fx.chunk(x, 0.3, e.heavy ? 14 : 6, [0xffffff], e.heavy ? 7 : 5, 0.24, true, 2.2);
        else fx.chunk(x, 0.4, e.heavy ? 5 : 2, [0x9d92d6, 0x7d70b8], 4, 0.14, false, 1.7);
        this.flinch.kick(e.heavy ? 5.5 : 2.6);
        this.squash.kick(e.heavy ? -2.4 : -1);
        rig.shake(e.heavy ? 0.32 : 0.1, d.boss.way * -1, 0);
        still = Math.max(still, e.heavy ? 0.075 : 0.03);
        if (e.heavy) this.roar = 1;
      }
      if (e.type === 'ouch') {
        pow(fx, e.x, d.y + 1.5, 1.6, 0xff5f4e, 0.2);
        fx.shockwave(e.x, 0, 2.6, 0xffffff, 0.35);
        fx.chunk(e.x, 0, 6, [0xffffff, 0xffe7a8], 6, 0.17);
        rig.shake(0.55, d.boss.way, 0);
        still = Math.max(still, world.status === 'dead' ? 0.2 : 0.1);
      }
      if (e.type === 'guarded') { pow(fx, e.x, 1.6, 1.2, 0x39cfff, 0.2); rig.shake(0.22, d.boss.way, 0); still = Math.max(still, 0.05); }
      if (e.type === 'hop') fx.puff(e.x, 0, 5, { size: 0.26, speed: 2.4 });
      if (e.type === 'thud') fx.puff(e.x, 0, 4, { size: 0.22, speed: 2.2 });
      if (e.type === 'cleared') sparkle(fx, e.x, d.y + 0.6, 0.3, GOLD, 8);
      if (e.type === 'windup') { this.squash.kick(e.move === 'leap' ? -3.4 : 1.4); }
      if (e.type === 'swoosh') { fx.puff(e.x, 0, 6, { size: 0.34, speed: 3.4, turn: -d.boss.way * Math.PI / 2, spread: 1.4 }); rig.shake(0.12); }
      if (e.type === 'coinOut') { fx.puff(e.x, 0, 6, { size: 0.3, speed: 3 }); fx.shockwave(e.x, 0, 1.6, GOLD, 0.3); rig.shake(0.15); }
      if (e.type === 'leapUp') { fx.puff(e.x, 0, 12, { size: 0.46, speed: 5 }); this.squash.kick(5); rig.shake(0.2); }
      if (e.type === 'leapDown') { fx.puff(e.x, 0, 20, { size: 0.62, speed: 8, life: 0.6 }); fx.shockwave(e.x, 0, DUEL.boss.leap.reach * 1.5, 0xffffff, 0.45); fx.chunk(e.x, 0, 9, [0xb98f7b, 0xe8c79a], 7, 0.24); this.squash.kick(-6.5); rig.shake(0.75); still = Math.max(still, 0.05); }
      if (e.type === 'burst') fx.chunk(e.x, 0, 10, [0xffffff], 6, 0.24, true, 0.6);
      if (e.type === 'ghostHit') { pow(fx, e.x, 1.7, 1.9, GHOSTLY, 0.24); fx.shockwave(e.x, 0, 4, 0x9ff4ff, 0.5); sparkle(fx, e.x, 1, 0.4, GHOSTLY, 18); rig.shake(0.6, -d.boss.way, 0); rig.zoom(0.35); still = Math.max(still, 0.11); }
      if (e.type === 'swing' && e.step === 2) fx.puff(p.x, 0, 3, { size: 0.24, speed: 2 });
      if (e.type === 'toppled') { fx.add({ shape: Shape.Star, x: e.x, y: 2.2, z: -2, size: 4.6, color: GOLD, life: 0.45 }); fx.shockwave(e.x, 0, 6, 0xffffff, 0.5); fx.chunk(e.x, 0, 40, [0xffffff], 11, 0.26, true, 2.2); this.roar = 1; }
    }
    return still;
  }

  update(world: DuelWorld, frame: Frame): void {
    const { duel: d } = world;
    const { dt, now, fx } = frame;
    if (world.status !== 'running') this.over += dt;
    this.roar = damp(this.roar, 0, 1.6, dt);
    this.drawPlayer(world, frame);
    this.drawGhosts(world, frame);
    if (world.status === 'won') this.topple(world, frame);
    else this.drawBoss(world, frame);
    this.drawCoins(world, frame);
    // Whoever is doing well has the louder half of the crowd.
    for (const { model, phase, ours, size } of this.crowd) {
      const glad = world.status === 'won' ? (ours ? 1 : 0) : world.status === 'dead' ? (ours ? 0 : 1) : 0.25 + (ours ? this.roar : 0);
      const hop = Math.abs(Math.sin(now * (4 + glad * 3) + phase));
      model.position.y = hop * 0.42 * glad;
      model.scale.y = size * (1 + (hop - 0.5) * 0.09);
      model.rotation.x = world.status === 'won' && !ours ? 0.25 : 0;
    }
    const friend = this.friend!;
    friend.stand(-6.9, -3.6, 0.6, dt, now, 2);
    friend.model.position.y = 0;
    if (world.status === 'won' || this.roar > 0.35) cheer(friend, now, 0, 0.6);
    // The ring underfoot fills up as the next ghost gets closer.
    if (world.status === 'running' && world.ghosts.length < 2 && d.spirit > 60) fx.stamp(Shape.Glow, world.player.x, 0.03, 0, 1.8, 1.1, 0, GHOSTLY, true, (d.spirit - 60) / 60);
  }

  private drawPlayer(world: DuelWorld, { crew, blend, dt, now, fx }: Frame): void {
    const { duel: d, player: p } = world;
    const actor = crew.get(p.id)!;
    const { model } = actor;
    const side = d.boss.x >= p.x ? 1 : -1;
    fx.stamp(Shape.Shadow, model.position.x, 0.03, 0, 0.8 - d.y * 0.12, 0.6 - d.y * 0.09, 0, 0xffffff, true, 0.9);
    model.rotation.order = world.status === 'dead' ? 'YXZ' : 'XYZ';
    if (world.status === 'dead') {
      // Knocked over backwards, away from him, with a slide.
      this.shield.visible = false;
      const fall = ease(clamp01(this.over / 0.28));
      model.rotation.set(-1.5 * fall, side * 1.45, 0);
      model.position.set(p.x - side * 0.6 * fall, Math.sin(fall * Math.PI) * 0.5 + 0.3 * fall, 0.1);
      this.rise(world, dt, now, fx);
      return;
    }
    if (world.status === 'won') { this.shield.visible = false; model.rotation.y *= 1 - 0.65 * clamp01(this.over / 0.5); if (this.hat) return; model.position.y = damp(d.y, 0, 9, this.over); return; }
    const y = d.prevY + (d.y - d.prevY) * blend;
    model.position.y = y;
    // Turned a little towards the front row, so you can see who it is.
    model.rotation.y *= 0.76;
    const [body, arms, head, legL, legR] = ['body', 'arms', 'head', 'legL', 'legR'].map((n) => model.part(n)) as [THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D];
    this.shield.visible = false;
    this.guard = damp(this.guard, d.guarding ? 1 : 0, 20, dt);
    const g = this.guard;
    body.rotation.x += -0.2 * g;
    arms.rotation.x += 0.2 * g; arms.rotation.z -= 0.55 * g;
    head.rotation.x += 0.16 * g;
    legL.rotation.x += -0.3 * g; legR.rotation.x += 0.35 * g;
    if (d.guarding && d.boss.doing === 'punch') { this.shield.visible = true; this.shield.position.set(model.position.x, 1.35, 0.8); this.shield.rotation.z = side > 0 ? 0 : Math.PI; this.shield.scale.setScalar(1 + Math.sin(now * 14) * 0.03); }
    if (!d.onGround) {
      const rising = clamp01(d.vy / 16 + 0.5);
      legL.rotation.x = -0.5 - rising * 0.7; legR.rotation.x = 0.35 + rising * 0.3;
      arms.rotation.x -= 0.15;
    }
    if (p.safeTicks > DUEL.safe - 18) { const hurt = (p.safeTicks - DUEL.safe + 18) / 18; body.rotation.x -= hurt * 0.65; head.rotation.x -= hurt * 0.5; arms.rotation.x -= hurt * 1.1; legL.rotation.x -= hurt * 0.7; }
    if (!d.hit) return;

    const { step } = d.hit;
    const t = d.hit.t + blend;
    const lands = step === 3 ? 4 : hitLands(p.character, step);
    const length = step === 3 ? 18 : hitLength(p.character, step);
    const back = t < lands ? ease(clamp01(t / lands)) : 0;
    // Snaps to the end at the moment it lands, then eases home.
    const out = t < lands ? 0 : 1 - ease(clamp01((t - lands) / (length - lands)));
    if (step === 0) { arms.rotation.x += -0.65 * back + 1.0 * out; body.rotation.y += -0.55 * back + 0.75 * out; body.rotation.x += 0.35 * out; }
    if (step === 1) { arms.rotation.x += 0.45 * back + 0.85 * out; body.rotation.y += 1.15 * back - 1.05 * out; body.rotation.x += 0.2 * out; }
    if (step === 2) { arms.rotation.x += -0.8 * back + 1.05 * out; body.rotation.x += -0.45 * back + 0.4 * out; model.scale.y *= 1 - back * 0.12; legR.rotation.x += 0.7 * out; legL.rotation.x -= 0.5 * out; }
    if (step === 3) { body.rotation.x -= 0.5; legL.rotation.x = -1.5; legR.rotation.x = -0.2; arms.rotation.x += 0.7; }
    body.position.z = 0.25 * out - 0.2 * back;
    model.position.x += side * out * 0.12;
    // A bright sweep, so every swing can be seen even when it misses.
    const tint = CHARACTERS[p.character].color;
    if (t >= lands && t < lands + 5 && step < 3) {
      const x = model.position.x + side * (step === 2 ? 1.9 : 1.35);
      if (step === 2) { fx.stamp(Shape.Star, x, 1.75, 1, 0.8, 0.8, now * 9, tint, false, 0.7); }
      else fx.stamp(Shape.Streak, x, step ? 1.5 : 1.75, 0.7, 0.13, 0.95, side * (step ? 1.55 : 0.7), tint, false, 0.8);
    }
    if (step === 3 && t < 12) fx.stamp(Shape.Streak, model.position.x + side * 0.5, y + 0.9, 0.7, 0.14, 1.2, side * 1.1, 0xffffff, false, 0.7);
    if (step === 2 && t >= lands && t - blend < lands + 1) fx.puff(model.position.x + side * 1.4, 0, 2, { size: 0.26, speed: 4, y: 1.6, turn: side * Math.PI / 2, spread: 1 });
  }

  /** Down you go, and up floats the ghost who will help you next time. */
  private rise(world: DuelWorld, dt: number, now: number, fx: Effects): void {
    const { player: p, duel: d } = world;
    const side = d.boss.x >= p.x ? 1 : -1;
    if (this.over < 0.35) return;
    if (!this.fallen) {
      this.fallen = new CrewActor(this.cast, p.character, true, 0, true);
      this.group.add(this.fallen.model);
      fx.shockwave(p.x, 0, 3.2, 0x9ff4ff, 0.6);
      sparkle(fx, p.x, 0.6, 0.4, GHOSTLY, 14);
    }
    const t = clamp01((this.over - 0.35) / 0.7);
    const out = 1 - (1 - t) ** 3;
    this.fallen.stand(p.x - side * 1.9 * out, 0.9, (1 - out) * 5, dt, now, 0);
    this.fallen.model.position.y = Math.sin(Math.min(1, t * 1.15) * Math.PI) * 1.2 + 0.1;
    if (t > 0.8) cheer(this.fallen, now, 0, 0.4);
  }

  private drawGhosts({ ghosts, duel: d }: DuelWorld, { crew, now, fx }: Frame): void {
    for (const g of ghosts) {
      const { model } = crew.get(g.id)!;
      const sent = d.sent.includes(g.id);
      model.rotation.y *= 0.76;
      if (!sent) { model.position.y = 0.06 + Math.sin(now * 2.6 + g.id) * 0.06; continue; }
      const way = Math.sign(g.x - g.prevX) || 1;
      model.part('body').rotation.x += 0.55;
      model.part('arms').rotation.x += 0.8;
      for (const [y, long] of [[0.7, 2.2], [1.5, 3], [2.2, 1.8]] as const) fx.stamp(Shape.Streak, model.position.x - way * (0.9 + long * 0.5), y, g.z + 0.2, 0.12, long, Math.PI / 2, GHOSTLY, false, 0.8);
      fx.stamp(Shape.Glow, model.position.x, 1.3, g.z, 1.7, 1.7, 0, GHOSTLY, false, 0.45);
    }
  }

  private drawBoss(world: DuelWorld, { blend, dt, now, fx }: Frame): void {
    const { duel: d, player: p } = world;
    const { boss } = d;
    const { boss: model } = this;
    const [body, hat] = [model.part('body'), model.part('hat')];
    const near = boss.way > 0 ? 'fistR' : 'fistL';
    const far = boss.way > 0 ? 'fistL' : 'fistR';
    const x = boss.prevX + (boss.x - boss.prevX) * blend;
    // Drawn a little lower than he really is, so his feet never leave the picture.
    const y = (boss.prevY + (boss.y - boss.prevY) * blend) * 0.55;
    const t = boss.t + (world.status === 'running' ? blend : 0);
    const gloat = world.status === 'dead';
    const move = boss.doing === 'punch' || boss.doing === 'coin' || boss.doing === 'leap' ? boss.doing : null;
    const warn = move ? warnOf(d.round, d.plan, move) : 1;
    const ready = move && t < warn ? ease(clamp01(t / (warn * 0.7))) : 0;
    const angry = isAngry(d);
    const open = isOpen(boss) && !gloat;

    this.slump = damp(this.slump, open ? 1 : 0, open ? 9 : 14, dt);
    this.lid = damp(this.lid, open ? 1 : 0, open ? 16 : 20, dt);
    // Puffed out, he turns to whoever he was after, so his face is always in the picture.
    const toward = open ? (p.x < x ? -1 : 1) : boss.way;
    this.yaw = dampAngle(this.yaw, toward * (move === 'punch' ? 1.12 : gloat ? 0.3 : 1.02), 12, dt);
    const flinch = this.flinch.step(0, dt);
    const waddle = Math.sin(now * (angry ? 9 : 6));
    const moving = Math.abs(boss.x - boss.prevX) > 0.01 && boss.doing === 'rest' ? 1 : 0.35;
    model.position.set(x, y + (gloat ? Math.abs(Math.sin(now * 7)) * 0.22 : Math.abs(waddle) * 0.09 * moving), 0);
    model.rotation.set(0, this.yaw, 0);

    // One flash for each few hits, however fast they land.
    this.rested += dt;
    const flash = world.tick - boss.hurtAt < 4 && (this.flashing ? this.rested < 0.07 : this.rested > 0.22);
    if (flash !== this.flashing) { this.flashing = flash; this.rested = 0; model.cover(flash ? BOSS_FLASH : null); }

    // Where everything goes. Each move leans one way first, so its shape alone gives it away.
    let lean = flinch * -0.12 + this.slump * 0.2;
    let roll = waddle * 0.05 * moving;
    const guard = { x: 1.42, y: 0.95 + Math.sin(now * 3) * 0.06, z: 0.75 };
    const fists = { [near]: { ...guard, size: 1 }, [far]: { ...guard, size: 1 } } as Record<string, { x: number; y: number; z: number; size: number }>;
    const [mine, other] = [fists[near]!, fists[far]!];
    if (move === 'punch') {
      const go = clamp01((t - warn) / 4);
      const home = clamp01((t - warn - 7) / 5);
      const out = t >= warn ? go * (1 - home * 0.5) : 0;
      lean += -0.22 * ready + 0.32 * out;
      Object.assign(mine, { x: 1.62 - out * 0.7, y: 0.95 + ready * 0.35 - out * 0.1, z: 0.75 - ready * 1.75 + out * 1.55, size: 1 + ready * 0.55 + out * 0.75 });
      if (t < warn && t > warn * 0.45) fx.stamp(Shape.Glow, x - boss.way * 0.9, 1.75, 1.6, 1.5, 1.5, 0, 0xff5f4e, false, 0.35 + 0.3 * Math.sin(now * 26));
      if (out > 0.3) for (const s of [-0.35, 0.1, 0.5]) fx.stamp(Shape.Streak, x + boss.way * 1.7, 1.75 + s, 1.4, 0.09, 1.6, Math.PI / 2, 0xffffff, false, out * 0.7);
    }
    const lifted = move === 'coin' && boss.thrown < Math.max(1, d.round.coins - (d.plan === 'puffed' ? 1 : 0));
    let hold = 0;
    if (move === 'coin') {
      // Each coin is lifted overhead first, then bowled.
      const { between } = DUEL.boss.coin;
      const since = t - warn - Math.max(0, boss.thrown - 1) * between;
      hold = !lifted ? 0 : boss.thrown === 0 ? ready || Number(t >= warn) : ease(clamp01((since - 10) / 12));
      const throwing = boss.thrown > 0 ? 1 - clamp01((since - 2) / 12) : 0;
      lean += -0.16 * hold + 0.42 * throwing;
      for (const f of [mine, other]) Object.assign(f, { x: guard.x - hold * 0.5 - throwing * 0.5, y: guard.y + hold * 2.7 - throwing * 0.65, z: guard.z - hold * 0.45 + throwing * 1.0 });
    }
    if (move === 'leap') {
      const air = clamp01((t - warn) / DUEL.boss.leap.air);
      const up = t >= warn ? 1 : 0;
      lean += 0.12 * ready + (up ? -0.25 + air * 0.75 : 0);
      for (const f of [mine, other]) Object.assign(f, { x: guard.x + 0.3 + up * 0.25, y: guard.y - ready * 0.75 + up * 1.7, z: guard.z - ready * 0.4 - up * 0.3 });
      if (!up && ready > 0.2) model.position.x += Math.sin(now * 70) * 0.05;
      model.scale.y = 1;
    }
    if (gloat) { for (const f of [mine, other]) Object.assign(f, { x: 1.6, y: 2.3 + Math.sin(now * 7) * 0.2, z: 0.4 }); roll = Math.sin(now * 7) * 0.06; }
    const s = this.slump;
    for (const f of [mine, other]) { f.y += (0.02 - f.y) * s; f.z += (0.55 - f.z) * s; f.x += (1.35 - f.x) * s; }
    const pant = s * Math.sin(now * 9) * 0.035;
    body.position.y = 0.6 - s * 0.2 + pant;
    body.rotation.set(lean, 0, roll + (boss.doing === 'stunned' ? Math.sin(now * 5) * 0.12 * s : 0));
    for (const [name, f] of Object.entries(fists)) {
      const fist = model.part(name);
      const k = move === 'punch' || move === 'coin' ? 1 : 1 - Math.exp(-18 * dt);
      const sign = name === 'fistL' ? 1 : -1;
      fist.position.x += (sign * f.x - fist.position.x) * k;
      fist.position.y += (f.y - fist.position.y) * k;
      fist.position.z += (f.z - fist.position.z) * k;
      fist.scale.setScalar(damp(fist.scale.x, f.size, 30, dt));
    }
    // Puffed out, his lid pops open and the rent shows.
    const l = this.lid;
    hat.position.set(0, 1.86 + l * (0.42 + Math.abs(Math.sin(now * 9)) * 0.1), -l * 0.5);
    hat.rotation.set(-l * 0.75 - lean * 0.3, 0, -waddle * 0.05);
    if (l > 0.3) {
      fx.stamp(Shape.Glow, x, y + 3.0, -0.2, 1.7 * l, 0.8 * l, 0, 0xffb02e, false, 0.55);
      if (Math.random() < dt * 9) fx.chunk(x + (Math.random() - 0.5), 0.2, 1, [0xffffff], 2.4, 0.2, true, 3);
    }
    if (boss.doing === 'stunned') for (let i = 0; i < 4; i++) { const a = now * 4 + (i * Math.PI) / 2; fx.stamp(Shape.Star, x + Math.cos(a) * 1.5, 4.5 + Math.sin(a * 2) * 0.1, Math.sin(a) * 1.1, 0.42, 0.42, a, 0xffe28a, false, 0.75); }
    if (angry && world.tick % 9 === 0 && !gloat) fx.puff(x - boss.way * 1.5, -0.6, 1, { size: 0.24, speed: 0.8, y: y + 2.6, up: 3.4, life: 0.45, color: 0xffffff });

    let stretch = 1 + this.squash.step(0, dt);
    if (move === 'leap' && t < warn) stretch *= 1 - ready * 0.2;
    if (move === 'leap' && t >= warn) stretch *= 1.08;
    const wide = 1 / Math.sqrt(Math.max(0.45, stretch));
    model.scale.set(wide, stretch, wide);

    fx.stamp(Shape.Shadow, x, 0.028, 0, 1.9 - y * 0.12, 1.25 - y * 0.08, 0, 0xffffff, true, 1);
    if (move === 'leap' && boss.t > warn) {
      const close = clamp01((t - warn) / DUEL.boss.leap.air);
      fx.stamp(Shape.Target, boss.to, 0.05, 0, DUEL.boss.leap.reach * (1.5 - close * 0.4), DUEL.boss.leap.reach * (1.5 - close * 0.4), 0, 0xff2f4d, true, 0.95);
      ring(fx, boss.to, 0.06, 0, DUEL.boss.leap.reach * (1 - close * 0.95) + 0.2, 0xffffff, 0.8);
    }
    this.reach.visible = move === 'punch' && t < warn + 6;
    if (this.reach.visible) {
      this.reach.position.x = x;
      this.reach.scale.x = boss.way * (DUEL.boss.punch.reach + DUEL.boss.punch.lunge) * Math.max(0.35, ready || 1);
      this.reach.material.opacity = 0.3 + 0.2 * Math.sin(now * 22);
    }
    this.bigCoin.visible = hold > 0.15;
    if (this.bigCoin.visible) { this.bigCoin.position.set(x - boss.way * 0.1, y + 2.4 + hold * 2.25, 0.3); this.bigCoin.scale.setScalar(Math.min(1, hold * 1.3)); this.bigCoin.rotation.y = boss.way * 0.35; }

    for (const [name, sign] of Object.entries(this.signs) as [Move, THREE.Sprite][]) {
      const show = name === move && !gloat && (t < warn + (name === 'leap' ? DUEL.boss.leap.air : name === 'coin' ? 12 : 6) || (name === 'coin' && lifted));
      const pop = show ? clamp01(t / 7) : 0;
      sign.visible = pop > 0;
      // Overshoots a little as it pops up, and settles.
      const size = 1.5 * pop * (1 + Math.sin(pop * Math.PI) * 0.35) * (1 + Math.sin(now * 13) * 0.04);
      sign.scale.set(size, size, 1);
      // On the player's side of his hat, where they are already looking.
      // Once he is in the air it hangs over whoever has to run.
      const over = name === 'leap' && t >= warn;
      sign.position.set(over ? p.x : x + boss.way * 1.75, over ? d.y + 4.0 : 4.35, 1.2);
    }
  }

  /** Over he goes. After the last round he keeps going, and leaves only his hat. */
  private topple(world: DuelWorld, { crew, dt, now, fx }: Frame): void {
    const { boss } = world.duel;
    const { boss: model } = this;
    const t = this.over;
    const away = -boss.way as 1 | -1;
    model.cover(null);
    this.bigCoin.visible = this.reach.visible = false;
    for (const sign of Object.values(this.signs)) sign.visible = false;
    for (const [side, s] of [['fistL', 1], ['fistR', -1]] as const) model.part(side).position.set(s * 1.7, 1.7 + Math.sin(now * 16 + s) * 0.3, 0.3);
    model.part('hat').rotation.set(-0.5, 0, 0);
    model.scale.setScalar(1);
    if (ROUNDS.indexOf(world.duel.round) < ROUNDS.length - 1) {
      // Flat on his back, with one bounce.
      const fall = clamp01(t / 0.45);
      const bounce = t > 0.45 ? Math.abs(Math.sin(Math.min(1, (t - 0.45) / 0.35) * Math.PI)) * 0.35 : 0;
      model.position.set(boss.x + away * ease(fall) * 1.6, Math.sin(fall * Math.PI) * 1.1 + bounce + fall * 0.9, 0);
      model.rotation.set(0, boss.way * 1.1, away * -1.45 * ease(fall), 'ZYX');
      if (t > 0.45 && t - dt <= 0.45) { fx.puff(model.position.x, 0, 22, { size: 0.6, speed: 7, life: 0.7 }); fx.shockwave(model.position.x, 0, 4, 0xffffff, 0.45); fx.chunk(model.position.x, 0, 18, [0xffffff], 7, 0.24, true, 1.4); }
      for (let i = 0; i < 4; i++) { const a = now * 4 + (i * Math.PI) / 2; if (t > 0.6) fx.stamp(Shape.Star, model.position.x + away * 2.2 + Math.cos(a) * 0.9, 2.4 + Math.sin(a) * 0.25, 1, 0.4, 0.4, a, 0xffe28a, false, 0.75); }
      return;
    }
    // Up past the palms, out over the sea and gone. The house is wide, so he only turns away once he is clear of it.
    const fly = Math.max(0, t - 0.12);
    model.position.set(boss.x + away * fly * 15, fly * 9.5 - fly * fly * 1.6, -Math.max(0, fly - 0.5) * 48);
    model.rotation.set(-fly * 7, 0, fly * 4);
    model.visible = fly < 1.35;
    if (model.visible && Math.random() < 0.8) fx.puff(model.position.x, model.position.z, 1, { size: 0.5, speed: 0.6, y: model.position.y, up: 0.2, life: 0.7 });
    if (fly >= 1.35 && fly - dt < 1.35) { const { x, y, z } = model.position; fx.add({ shape: Shape.Star, x, y, z, size: 5, color: 0xfff0b0, life: 0.5 }); fx.add({ shape: Shape.Glow, x, y, z, size: 9, color: 0xffe28a, life: 0.6 }); }
    if (Math.random() < dt * 30) fx.chunk((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 3, 1, [0xffffff], 1.2, 0.26, true, 6 + Math.random() * 2);
    // The hat comes down on the winner's head.
    const head = crew.get(world.player.id)!.model.part('head');
    if (t < 1.5) return;
    if (!this.hat) { this.hat = this.cast.make('boss').part('hat'); this.hat.scale.setScalar(0.4); this.hat.rotation.set(-0.12, 0, 0.14); head.add(this.hat); }
    const drop = clamp01((t - 1.5) / 0.75);
    this.hat.position.set(0, 0.62 + (1 - drop * drop) * 4.6, 0.02);
    this.hat.rotation.y = (1 - drop) * 9;
    if (drop >= 1 && t - dt < 2.25) { const m = crew.get(world.player.id)!.model.position; pow(fx, m.x, 2.1 * CREW_SIZE, 1.1, GOLD, 0.2); sparkle(fx, m.x, 2, 0.4, GOLD, 20); }
  }

  private drawCoins(world: DuelWorld, { blend, fx }: Frame): void {
    // Once a round is over, nothing is left rolling.
    const coins = world.status === 'running' ? world.duel.coins : [];
    for (const [id, coin] of this.coins) if (!coins.some((c) => c.id === id)) { this.group.remove(coin); this.coins.delete(id); }
    for (const c of coins) {
      let coin = this.coins.get(c.id);
      if (!coin) { coin = this.makeCoin(); this.coins.set(c.id, coin); this.group.add(coin); }
      const x = c.prevX + (c.x - c.prevX) * blend;
      coin.position.set(x, COIN + 0.03, 0);
      coin.rotation.z = -x / COIN;
      fx.stamp(Shape.Shadow, x, 0.03, 0, 0.7, 0.4, 0, 0xffffff, true, 0.9);
      for (const y of [0.35, 0.85]) fx.stamp(Shape.Streak, x - c.way * 1.25, y, 0.3, 0.08, 1.3, Math.PI / 2, 0xffe9a8, false, 0.55);
    }
  }
}
