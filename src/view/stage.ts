import * as THREE from 'three';
import { BOSS, CHARACTER_IDS, CHARACTERS, ENEMIES, TICKS_PER_SECOND, type CharacterId } from '../sim/config';
import { bossIsWindingUp } from '../sim/robots';
import type { Bullet, Enemy, GameEvent, World } from '../sim/types';
import { bossOf } from '../sim/world';
import type { Picture, Pictures } from '../ui/guides';
import { cheer, CREW_SIZE, CrewActor, MUZZLE, RobotActor, sulk } from './actors';
import { CameraRig } from './camera';
import { ChaseView } from './chase';
import { DuelView } from './duel';
import { Effects, Shape } from './effects';
import { GHOST_FLOOR, GHOST_SOLID, HURT, PLAYER_AT, SAFE, SUN_FROM, TIME, trail, WINDOW } from './materials';
import type { Cast, Puppet } from './models';
import { clamp01, damp } from './motion';
import { LaundryView } from './laundry';
import { NightView } from './night';
import { OfficeView } from './office';
import { PartyView } from './party';
import { RoofsView } from './roofs';
import { StreetView } from './street';
import { TideView } from './tide';
import type { TownView } from './town';
import { NIGHT, type NightWorld } from '../sim/night/night';
import { BOATS, CHASE, LANDLORD, landlordOf, ramTime, type ChaseWorld } from '../sim/chase/chase';
import { ROUNDS } from '../sim/duel/rounds';
import { OFFICE } from '../sim/office/office';
import { Scenery } from './scenery';
import { DUSK, HORIZON } from './sky';

export type Speaker = CharacterId | 'boss';
export type Faces = Record<Speaker, string>;
/** What the menu shows behind it: who is standing there, and who has become a ghost. */
export interface Lineup { ghosts: CharacterId[]; mood: 'ready' | 'won' | 'lost' }

export type Time = 'day' | 'evening' | 'sunset' | 'night' | 'late';
const TIMES: Record<Time, { sky: number; shade: number; sun: number; haze: number; skyPower: number; sunPower: number }> = {
  day: { sky: 0xe9e4ff, shade: 0x9d86d8, sun: 0xfff0d2, haze: HORIZON, skyPower: 1.75, sunPower: 1.6 },
  evening: { sky: 0xd9a8e8, shade: 0x6b4aa8, sun: 0xff9a5c, haze: 0xff8a5a, skyPower: 1.75, sunPower: 1.6 },
  // Out on the water the light stays strong, so white foam stays white.
  sunset: { sky: 0xffe2ea, shade: 0x8a6fd0, sun: 0xffe6c8, haze: 0xffb087, skyPower: 1.75, sunPower: 1.45 },
  // The last round, under the street lights.
  late: { sky: 0xb7a6ff, shade: 0x5a3fb8, sun: 0xffe2b8, haze: 0x3a2a78, skyPower: 1.2, sunPower: 0.95 },
  // Moonlight: dark enough for torches to matter, light enough to read the room.
  night: { sky: 0x7f92ff, shade: 0x4433b0, sun: 0x9fc0ff, haze: 0x1b2a66, skyPower: 0.9, sunPower: 0.5 },
};

const SHOT_COLOR: Record<CharacterId, number> = { juno: 0xff9a1f, mika: 0x19c9ff };
const ENEMY_SHOT = 0xff2f6d;
const TINTS = { roller: [0x8b76c9, 0x43346f, 0xffc93c], popper: [0x7a86d8, 0x3b2f6b, 0xffc93c], boss: [0x7d70b8, 0x33265e, 0xffc02e] };

/** How far the boss charges, which is how long the warning on the ground is. */
const LANE_REACH = BOSS.chargeSpeed * (BOSS.charge / TICKS_PER_SECOND) + ENEMIES.boss.radius;

/** How far each character stands from the middle in the line-up. */
const SPOT = 1.6;

interface Afterimage { model: Puppet; material: THREE.MeshBasicMaterial; life: number }
interface Wreck { model: Puppet; age: number; spin: number; burst: number; hatY: number; hatSpeed: number }

type Town = 'street' | 'roofs' | 'laundry' | 'tide' | 'party' | 'duel';
const TOWNS: readonly Town[] = ['street', 'roofs', 'laundry', 'tide', 'party', 'duel'];
const townOf = (world: World | null) => TOWNS.find((town) => world?.[town]);

/** Draws the world. It only reads the game state and never changes it. */
export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private rig = new CameraRig();
  private effects = new Effects();
  private scenery: Scenery;
  private office: OfficeView;
  private night: NightView;
  private chase: ChaseView;
  /** The town levels and the Showdown, by the part of the world each one draws. */
  private towns: Record<Town, TownView>;
  private crew = new Map<number, CrewActor>();
  private robots = new Map<number, RobotActor>();
  private standing: { actor: CrewActor; hop: number }[] = [];
  private landlord: Puppet;
  private lineup: Lineup | null = null;
  private focused: CharacterId = 'juno';
  private afterimages: Afterimage[] = [];
  private wreck: Wreck | null = null;
  private risen: { actor: CrewActor; age: number; x: number; z: number; side: number } | null = null;
  private lane: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private ring: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private world: World | null = null;
  private lastShotId = 0;
  private dust = 0;
  private freeze = 0;
  private entrance = 0;
  private slow = 0;
  private lights: { sky: THREE.HemisphereLight; sun: THREE.DirectionalLight } | null = null;
  private light = TIMES.day;
  private probe = new THREE.Vector3();
  private dim = 0;
  private coins = 0;
  private calm = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private canvas: HTMLCanvasElement, private cast: Cast) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.scene.fog = new THREE.Fog(HORIZON, 70, 330);
    this.scene.background = new THREE.Color(HORIZON);
    this.addLights(this.scene, true);
    const phone = matchMedia('(pointer: coarse)').matches;
    this.scenery = new Scenery(cast, Math.min(this.renderer.capabilities.maxTextureSize, phone ? 2048 : 3700));
    this.office = new OfficeView(cast);
    this.night = new NightView(cast);
    this.chase = new ChaseView(cast);
    // Each view reads only its own part of the world, and is only ever handed worlds that have it.
    this.towns = { street: new StreetView(cast), roofs: new RoofsView(cast), laundry: new LaundryView(cast), tide: new TideView(cast), party: new PartyView(cast), duel: new DuelView(cast) } as unknown as Record<Town, TownView>;
    this.scene.add(this.scenery.group, this.office.group, this.night.group, this.chase.group, ...TOWNS.map((town) => this.towns[town].group), this.effects.group);

    this.landlord = cast.make('boss');
    this.landlord.scale.setScalar(1.15);
    this.landlord.position.set(0, 0, -4.6);
    this.lane = this.makeLane();
    this.ring = this.makeRing();
    this.scene.add(this.landlord, this.lane, this.ring);
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  private addLights(scene: THREE.Scene, shadows: boolean): void {
    // Cool, violet shade against warm light is what makes flat colours feel sunny.
    const sky = new THREE.HemisphereLight(0xe9e4ff, 0x9d86d8, 1.75);
    scene.add(sky);
    const sun = new THREE.DirectionalLight(0xfff0d2, 1.6);
    sun.position.copy(SUN_FROM).multiplyScalar(1.6);
    if (shadows) {
      sun.castShadow = true;
      sun.shadow.mapSize.setScalar(matchMedia('(pointer: coarse)').matches ? 2048 : 4096);
      Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 19, bottom: -19, near: 5, far: 75 });
      sun.shadow.bias = -0.0006;
      sun.shadow.normalBias = 0.03;
      sun.shadow.radius = 2;
    }
    scene.add(sun);
    if (shadows) { this.lights = { sky, sun }; scene.add(sun.target); }
  }

  private makeLane(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
    const shape = new THREE.PlaneGeometry(ENEMIES.boss.radius * 2, LANE_REACH).rotateX(-Math.PI / 2).translate(0, 0, LANE_REACH / 2);
    const lane = new THREE.Mesh(shape, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: TIME, uFill: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main() { vP = vec2(uv.x * 2.0 - 1.0, 1.0 - uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform float uTime, uFill; varying vec2 vP;
        void main() {
          float e = fwidth(vP.x) * 1.5;
          float edge = smoothstep(0.90 - e, 0.90, abs(vP.x));
          float arrow = step(0.55, fract(vP.y * 5.0 - abs(vP.x) * 0.45 - uTime * 2.4)) * step(abs(vP.x), 0.72);
          float filled = step(vP.y, uFill);
          float a = max(edge * 0.95, max(0.20 + filled * 0.22, arrow * (0.35 + filled * 0.35))) * smoothstep(1.0, 0.82, vP.y);
          gl_FragColor = vec4(mix(vec3(1.0, 0.10, 0.20), vec3(1.0, 0.86, 0.80), arrow * filled), a);
          #include <colorspace_fragment>
        }`,
    }));
    lane.position.y = 0.045;
    lane.renderOrder = 1;
    lane.visible = false;
    return lane;
  }

  /** The player's marker. The bright arc refills until the next dash is ready. */
  private makeRing(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.5).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uReady: { value: 1 }, uTint: { value: new THREE.Color() }, uFacing: { value: 0 }, uPulse: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform float uReady, uFacing, uPulse; uniform vec3 uTint; varying vec2 vP;
        void main() {
          float r = length(vP), e = fwidth(r) * 1.3, a = atan(vP.x, -vP.y);
          float band = 1.0 - smoothstep(0.055, 0.055 + e, abs(r - 0.72));
          float ink = 1.0 - smoothstep(0.105, 0.105 + e, abs(r - 0.72));
          float sweep = step(fract(a / 6.28318 + 0.5), uReady);
          float turn = mod(a - uFacing + 3.14159, 6.28318) - 3.14159;
          float nose = step(abs(turn), max(0.0, (0.99 - r) * 1.1)) * step(0.80, r);
          vec3 c = mix(vec3(0.02, 0.01, 0.06), mix(vec3(0.45, 0.40, 0.55), mix(uTint, vec3(1.0), 0.35 + uPulse * 0.6), sweep), max(band, nose));
          gl_FragColor = vec4(c, max(max(ink, band), nose) * (0.55 + 0.45 * sweep));
          #include <colorspace_fragment>
        }`,
    }));
    ring.position.y = 0.04;
    ring.renderOrder = 1;
    ring.visible = false;
    return ring;
  }

  /** Where on the edge of the screen to point at something out of view. Null while it can be seen. */
  offScreen({ x, z }: { x: number; z: number }): { x: number; y: number; angle: number } | null {
    const at = this.probe.set(x, 0.8, z).project(this.rig.camera);
    const [w, h] = [innerWidth, innerHeight];
    const [sx, sy] = [(at.x + 1) * w / 2, (1 - at.y) * h / 2];
    if (sx > 12 && sx < w - 12 && sy > 12 && sy < h - 12) return null;
    // Clear of the buttons at the top and the ghost button at the bottom.
    const px = Math.min(w - 62, Math.max(62, sx));
    const py = Math.min(h - 170, Math.max(Math.min(230, h * 0.4), sy));
    return { x: px, y: py, angle: Math.atan2(sy - py, sx - px) };
  }

  private resize(): void {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.rig.resize(innerWidth, innerHeight);
  }

  /** Small pictures for speech bubbles, taken from the real models. */
  faces(): Faces {
    const canvas = document.createElement('canvas');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(192, 192, false);
    const snap = (name: Speaker, fov: number, from: THREE.Vector3Tuple, at: THREE.Vector3Tuple) => {
      const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 30);
      camera.position.set(...from);
      camera.lookAt(...at);
      const scene = new THREE.Scene();
      this.addLights(scene, false);
      scene.add(this.cast.make(name));
      renderer.render(scene, camera);
      return canvas.toDataURL();
    };
    const faces: Faces = {
      juno: snap('juno', 21, [-0.5, 1.45, 3.6], [0, 1.4, 0]),
      mika: snap('mika', 18, [-0.5, 1.45, 3.6], [0, 1.36, 0]),
      boss: snap('boss', 27, [-0.9, 2.2, 7.5], [0, 2.1, 0]),
    };
    renderer.dispose();
    renderer.forceContextLoss();
    return faces;
  }

  /** Whole-body pictures for the guides, each cropped to its model. */
  pictures(who: CharacterId, names: Picture[]): Pictures {
    if (names.length === 0) return {};
    const canvas = document.createElement('canvas');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    const pictures: Pictures = {};
    for (const name of names) {
      const { model, turn, above } = this.pose(who, name);
      model.rotation.y = turn;
      const scene = new THREE.Scene();
      this.addLights(scene, false);
      scene.add(model);
      scene.updateMatrixWorld(true);
      const camera = new THREE.OrthographicCamera();
      camera.position.set(0, Math.sin(above) * 20, Math.cos(above) * 20);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld(true);
      // As tight as the model allows, seen from where the camera is.
      const box = new THREE.Box3();
      const point = new THREE.Vector3();
      model.traverseVisible((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const at = (o.geometry as THREE.BufferGeometry).getAttribute('position');
        for (let i = 0; i < at.count; i++) box.expandByPoint(point.fromBufferAttribute(at as THREE.BufferAttribute, i).applyMatrix4(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse));
      });
      box.expandByScalar(0.06);
      Object.assign(camera, { left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y, near: 0.1, far: 60 });
      camera.updateProjectionMatrix();
      const { x, y } = box.getSize(new THREE.Vector3());
      const scale = 200 / Math.max(x, y);
      renderer.setSize(Math.round(x * scale), Math.round(y * scale), false);
      renderer.render(scene, camera);
      pictures[name] = canvas.toDataURL();
    }
    renderer.dispose();
    renderer.forceContextLoss();
    return pictures;
  }

  /** A model standing the way a guide needs it, how far it is turned, and how far above it the camera is. */
  private pose(who: CharacterId, name: Picture): { model: THREE.Object3D; turn: number; above: number } {
    const side = 0.95;
    switch (name) {
      case 'me': return { model: this.cast.make(who), turn: side, above: 0.35 };
      case 'meUp': return { model: this.cast.make(who), turn: Math.PI, above: 0.5 };
      case 'ghost': return { model: this.cast.ghost(who), turn: side, above: 0.35 };
      case 'meMop': case 'ghostMop': {
        const model = name === 'meMop' ? this.cast.make(who) : this.cast.ghost(who);
        model.holdMop(true);
        return { model, turn: side, above: 0.15 };
      }
      case 'rider': {
        const model = new THREE.Group();
        const crew = this.cast.make(who);
        crew.scale.setScalar(CREW_SIZE);
        crew.position.y = 0.5;
        model.add(this.cast.make('ski'), crew);
        return { model, turn: Math.PI, above: 0.6 };
      }
      case 'boss': case 'bossOpen': {
        const model = this.cast.make('boss');
        if (name === 'bossOpen') { const hat = model.part('hat'); hat.rotation.x = -0.6; hat.position.y += 0.25; }
        return { model, turn: -0.75, above: 0.15 };
      }
      case 'guard': case 'cart': return { model: this.cast.make(name), turn: -1.2, above: 0.5 };
      case 'shirt': case 'dress': return { model: this.cast.make(name), turn: 0, above: 0.2 };
      case 'van': return { model: this.cast.make(name), turn: 0.3, above: 0.5 };
      default: return { model: this.cast.make(name), turn: -0.5, above: 0.55 };
    }
  }

  /** The arena point under the mouse, used for aiming by hand. */
  pointAt(clientX: number, clientY: number): { x: number; z: number } | null {
    const pointer = new THREE.Vector2((clientX / innerWidth) * 2 - 1, 1 - (clientY / innerHeight) * 2);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(pointer, this.rig.camera);
    const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.8), new THREE.Vector3());
    return hit && { x: hit.x, z: hit.z };
  }

  /** Puts the crew in front of the camera for the menus. */
  showLineup(lineup: Lineup): void {
    this.clearWorld();
    this.clearLineup();
    this.lineup = lineup;
    this.landlord.visible = lineup.mood !== 'won';
    this.dim = 0;
    GHOST_SOLID.value = WINDOW.value.w = 0;
    this.setTime(lineup.mood === 'lost' ? 'evening' : 'day');
    this.landlord.relax();
    const add = (id: CharacterId, ghost: boolean) => {
      const actor = new CrewActor(this.cast, id, ghost, 0);
      this.standing.push({ actor, hop: 0 });
      this.scene.add(actor.model);
    };
    CHARACTER_IDS.forEach((id) => add(id, false));
    lineup.ghosts.slice(0, 3).forEach((id) => add(id, true));
    // The joke only works if she really is wearing it.
    if (lineup.mood === 'won') {
      const hat = this.cast.make('boss').part('hat');
      hat.position.set(0, 0.62, 0.02);
      hat.rotation.set(-0.12, 0, 0.14);
      hat.scale.setScalar(0.40);
      this.standing.find((s) => !s.actor.ghost && s.actor.character === 'mika')!.actor.model.part('head').add(hat);
      this.focused = 'mika';
    }
    this.rig.showLineup();
    this.rig.cut();
  }

  /** Everyone on the main screen stands between these two heights, in page pixels. */
  fitLineup({ top, bottom }: { top: number; bottom: number }): void { this.rig.setFree(top, bottom); }

  /** Mops and brooms in the menu picture while the Showdown is chosen, guns for everything else. */
  holdMops(on: boolean): void { for (const { actor } of this.standing) if (actor.mop !== on) actor.holdMop(on); }

  private setTime(time: Time): void {
    const light = this.light = TIMES[time];
    DUSK.value = time === 'late' ? 2 : time === 'evening' || time === 'sunset' ? 1 : 0;
    const { sky, sun } = this.lights!;
    sky.intensity = light.skyPower;
    sun.intensity = light.sunPower;
    sky.color.set(light.sky);
    sky.groundColor.set(light.shade);
    sun.color.set(light.sun);
    (this.scene.fog as THREE.Fog).color.set(light.haze);
  }

  /** Where each speaker's head is on the screen, so speech bubbles can point at them. */
  heads(): Partial<Record<Speaker, number>> {
    this.rig.update(null, 0, TIME.value);
    const at = (x: number, y: number, z: number) => this.rig.onScreen(new THREE.Vector3(x, y, z)).x;
    return { juno: at(-SPOT, 2.4, 2.9), mika: at(SPOT, 2.4, 2.9), ...(this.landlord.visible ? { boss: at(0, 3, -4.6) } : {}) };
  }

  /** The character under the player's finger or keyboard focus steps forward. */
  highlight(id: CharacterId): void {
    if (this.focused === id) return;
    this.focused = id;
    this.standing.find((s) => !s.actor.ghost && s.actor.character === id)?.actor.bounce(2.6);
  }

  /** The first life of an attempt gives the boss a grand entrance. Later lives keep it short. */
  startPlay(first: boolean, time: Time = 'day'): void { this.setTime(time); this.dim = 0; GHOST_SOLID.value = WINDOW.value.w = 0; this.entrance = first ? 1.15 : 0.3; this.clearLineup(); this.clearWorld(); this.rig.play(); }

  /** Big hits stop time for a blink. Returns how much of this frame the game should run. */
  timeScale(dt: number): number {
    if (this.freeze > 0) { this.freeze -= dt; return 0; }
    if (this.slow > 0) { this.slow -= dt; return 0.22; }
    return 1;
  }

  react(events: readonly GameEvent[], world: World): void {
    const fx = this.effects;
    const town = townOf(world);
    fx.floor = world.roofs?.y ?? 0;
    this.night.react(events);
    if (town) this.freeze = Math.max(this.freeze, this.towns[town].react(events, world, fx, this.rig));
    if (world.chase) this.freeze = Math.max(this.freeze, this.chase.react(events, fx, this.rig));
    for (const e of events) {
      switch (e.type) {
        case 'shot': this.shot(e.x, e.z, e.character, e.ghost, world); break;
        case 'spark': fx.impact(e.x, 0.95, e.z, 0.62, 0xffc23a, 0.11); fx.chunk(e.x, e.z, 1, [0xffd257, 0xfff1c0], 4, 0.13); break;
        case 'blocked': fx.impact(e.x, 0.9, e.z, 0.8, 0x6fe9ff, 0.16); fx.shockwave(e.x, e.z, 1.1, 0x9ff4ff, 0.3); break;
        case 'hurt': {
          // White and small: red belongs to the things you must dodge.
          fx.add({ shape: Shape.Star, x: e.x, y: 1.6, z: e.z, size: 1.15, color: 0xfff0c8, life: 0.12, turn: Math.random() * 6 });
          fx.shockwave(e.x, e.z, 2.0, 0xffffff, 0.3);
          fx.chunk(e.x, e.z, 6, [0xffffff, 0xffe7a8], 6, 0.17);
          this.rig.shake(0.55);
          this.freeze = Math.max(this.freeze, 0.075);
          if (world.player.hp <= 0) { this.slow = 0.4; this.freeze = 0.14; this.rig.spotlight(e.x, e.z, 2.4); this.fallDown(world); }
          break;
        }
        case 'dash': this.dash(e.x, e.z, world); break;
        case 'ghostGone':
          fx.shockwave(e.x, e.z, 1.8, 0x9ff4ff, 0.6);
          for (let i = 0; i < 9; i++) fx.add({ shape: Shape.Glow, x: e.x + (Math.random() - 0.5) * 1.1, y: 0.3 + Math.random(), z: e.z + (Math.random() - 0.5) * 0.7, size: 0.26, color: 0x8ff2ff, life: 0.6 + Math.random() * 0.5, vy: 1.4 + Math.random() * 1.6 });
          break;
        case 'broken': this.broken(e.x, e.z, e.kind); break;
        case 'plateDown': fx.shockwave(e.x, e.z, 1.7, 0xffffff, 0.3); break;
        case 'doorOpen': fx.puff(e.x, e.z, 8, { size: 0.3, speed: 2.4, life: 0.45 }); this.rig.shake(0.12); break;
        case 'doorShut': fx.puff(e.x, e.z, 5, { size: 0.22, speed: 1.6, life: 0.35 }); break;
        case 'caught':
          this.freeze = 0.1;
          this.rig.shake(0.45);
          this.rig.spotlight(e.x, e.z, 0.85);
          fx.impact(e.x, 1.5, e.z, 2.2, 0xff5f4e, 0.2);
          fx.shockwave(e.x, e.z, 3, 0xffffff, 0.4);
          this.crew.get(world.player.id)?.bounce(5);
          break;
        case 'gotDeed':
        case 'escaped':
        case 'gotKey':
          fx.impact(e.x, 1.4, e.z, 1.8, 0xffd257, 0.16);
          fx.shockwave(e.x, e.z, 3.4, 0xffd257, 0.5);
          fx.chunk(e.x, e.z, 22, [0xffffff], 6, 0.24, true, 1.2);
          this.rig.shake(0.2);
          break;
        case 'toppled': this.freeze = 0.16; this.slow = 0.8; this.rig.shake(0.8); this.rig.zoom(1); break;
        case 'ghostLeft':
          fx.shockwave(e.x, e.z, 2.6, 0x9ff4ff, 0.5);
          for (let i = 0; i < 14; i++) fx.add({ shape: Shape.Glow, x: e.x + (Math.random() - 0.5) * 1.3, y: 0.2 + Math.random() * 1.6, z: e.z + (Math.random() - 0.5) * 0.8, size: 0.26, color: 0x8ff2ff, life: 0.4 + Math.random() * 0.4, vy: 1.6 + Math.random() * 2 });
          if (!world.duel) this.crew.get(world.player.id)?.bounce(4);
          break;
        default: break;
      }
    }
  }

  private shot(x: number, z: number, who: CharacterId, ghost: boolean, world: World): void {
    const from = ghost
      ? world.ghosts.find((g) => g.x === x && g.z === z && g.character === who)
      : world.player;
    if (!from) return;
    const drawn = this.crew.get(from.id);
    drawn?.fire();
    if (ghost && drawn) { x = drawn.model.position.x; z = drawn.model.position.z; }
    const reach = MUZZLE[who];
    const sx = Math.sin(from.facing);
    const sz = Math.cos(from.facing);
    const tint = ghost ? 0x9deaff : SHOT_COLOR[who];
    const mx = x + sx * reach;
    const mz = z + sz * reach;
    const big = who === 'juno';
    const lift = world.chase ? 0.5 : 0;
    this.effects.add({ shape: Shape.Star, x: mx, y: 1.15 + lift, z: mz, size: (big ? 1.05 : 0.5) * (ghost ? 0.75 : 1), color: tint, life: big ? 0.1 : 0.06, turn: Math.random() * 6 });
    if (ghost) return;
    this.effects.add({ shape: Shape.Glow, x: mx, y: 1.0 + lift, z: mz, size: big ? 2.2 : 0.95, color: tint, life: 0.09 });
    if (big) {
      this.effects.puff(mx, mz, 5, { size: 0.24, speed: 4.5, y: 0.9, turn: from.facing, spread: 1.1, life: 0.38, up: 0.5 });
      this.rig.shake(0.14, -sx, -sz);
    }
  }

  private dash(x: number, z: number, world: World): void {
    const angle = Math.atan2(world.player.dashX, world.player.dashZ);
    this.effects.puff(x, z, 7, { size: 0.34, speed: 3.6, turn: angle + Math.PI, spread: 1.9, life: 0.45 });
    this.effects.shockwave(x, z, 1.3, 0xffffff, 0.28);
    this.crew.get(world.player.id)?.bounce(-2.5);
  }

  private broken(x: number, z: number, kind: Enemy['kind']): void {
    const fx = this.effects;
    if (kind === 'boss') {
      const actor = [...this.robots.values()].find((r) => r.robot.kind === 'boss');
      if (actor) {
        this.robots.delete(actor.robot.id);
        actor.model.cover(null);
        this.wreck = { model: actor.model, age: 0, spin: 0, burst: 0, hatY: 0, hatSpeed: 0 };
      }
      this.freeze = 0.16;
      this.slow = 0.9;
      this.rig.shake(0.7);
      this.rig.zoom(1);
      fx.impact(x, 1.6, z, 2.8, 0xff9d2e, 0.22);
      return;
    }
    fx.impact(x, 0.8, z, 1.75, 0xffb52e, 0.17);
    fx.shockwave(x, z, 1.9, 0xffe0a0, 0.34);
    fx.puff(x, z, 9, { size: 0.42, speed: 3.6, y: 0.5, life: 0.55 });
    fx.chunk(x, z, 9, TINTS[kind], 6.5, 0.24);
    fx.chunk(x, z, 3, [0xffffff], 5, 0.17, true);
    fx.add({ shape: Shape.Scorch, x, y: 0.03, z, size: 0.9, life: 3.2, flat: true, turn: Math.random() * 6 });
    this.rig.shake(0.2);
    this.freeze = Math.max(this.freeze, 0.03);
  }

  /** Robots back away from a fallen player, so nothing stands where the ghost appears. */
  private giveRoom(model: Puppet, room: number): void {
    const { x, z, age, side } = this.risen!;
    const dx = model.position.x - x || -side;
    const dz = model.position.z - z;
    const away = Math.hypot(dx, dz);
    if (away >= room) return;
    const step = (room - away) * (1 - (1 - clamp01(age / 0.45)) ** 3);
    model.position.x += (dx / away) * step;
    model.position.z += (dz / away) * step;
  }

  /** The player topples over, and their ghost floats up out of them. */
  private fallDown(world: World): void {
    const p = world.player;
    const actor = new CrewActor(this.cast, p.character, true, p.facing, !!world.duel);
    actor.model.visible = false;
    this.scene.add(actor.model);
    // The ghost rises on whichever side has more room.
    const boss = bossOf(world);
    const side = boss && Math.hypot(boss.x - p.x, boss.z - p.z) < 6 ? (boss.x > p.x ? -1 : 1) : p.x > 0 ? -1 : 1;
    this.risen = { actor, age: 0, x: p.x, z: p.z, side };
  }

  /** `blend` is how far we are between the last tick and the next one, from 0 to 1. */
  draw(world: World | null, blend: number, dt: number, now: number): void {
    TIME.value = now;
    this.calm.matches ? this.setCalm(true) : this.setCalm(false);
    if (world !== this.world && !this.lineup) {
      this.clearWorld();
      // The last leg of the chase runs into the sunset.
      if (world?.duel) this.setTime((['day', 'sunset', 'late'] as const)[ROUNDS.indexOf(world.duel.round)] ?? 'day');
      if (world?.chase) this.setTime(world.chase.leg.fight === null ? 'day' : 'sunset');
    }
    this.world = world;
    const chase = !this.lineup && world?.chase ? world as ChaseWorld : null;
    const town = this.lineup ? undefined : townOf(world);
    this.rig.setView(chase ? 'water' : town === 'roofs' ? 'side' : town === 'duel' ? 'duel' : town === 'laundry' || town === 'party' ? 'whole' : town ? 'deck' : !this.lineup && (world?.office ?? world?.night) ? 'indoors' : 'arena');
    this.scenery.show(chase ? 'nothing' : town ? this.towns[town].around : 'beach');
    this.effects.floor = 0;
    this.shine(town === 'roofs' ? world!.player.x : 0, town === 'roofs' ? world!.roofs!.safe.y : 0);
    this.effects.drift = chase ? CHASE.scroll : 0;
    this.chase.show(chase);
    this.office.show(this.lineup ? null : world?.office?.room ?? null);
    this.night.show(!this.lineup && world?.night ? world as NightWorld : null);
    for (const name of TOWNS) this.towns[name].show(name === town ? world : null);
    GHOST_FLOOR.value = town === 'roofs' ? -99 : 0;
    if (this.lineup) this.drawLineup(dt, now);
    else if (world) this.drawWorld(world, blend, dt, now);
    this.drawAfterimages(dt);
    this.scenery.update(now);
    this.effects.update(dt);
    this.effects.flush();
    this.rig.update(this.lineup ? null : world, dt, now);
    this.renderer.render(this.scene, this.rig.camera);
  }

  /** The sun only lights a patch, so it has to come along on a long street. */
  private shine(x: number, y: number): void {
    const { sun } = this.lights!;
    sun.target.position.set(x, y, 0);
    sun.position.copy(SUN_FROM).multiplyScalar(1.6).add(sun.target.position);
  }

  private setCalm(on: boolean): void { this.rig.calm = this.effects.calm = on; }

  private clearLineup(): void {
    for (const { actor } of this.standing) this.scene.remove(actor.model);
    this.standing = [];
    this.lineup = null;
    this.landlord.visible = false;
  }

  private clearWorld(): void {
    for (const { model } of [...this.crew.values(), ...this.robots.values(), ...this.afterimages]) this.scene.remove(model);
    if (this.wreck) this.scene.remove(this.wreck.model);
    if (this.risen) this.scene.remove(this.risen.actor.model);
    this.crew.clear();
    this.robots.clear();
    this.afterimages = [];
    this.wreck = this.risen = null;
    this.effects.clear();
    this.lane.visible = this.ring.visible = false;
    PLAYER_AT.value.set(999, 999);
    this.freeze = this.slow = 0;
    this.lastShotId = 0;
  }

  private drawLineup(dt: number, now: number): void {
    let ghosts = 0;
    this.standing.forEach((s, i) => {
      const { actor } = s;
      if (actor.ghost) {
        const won = this.lineup?.mood === 'won';
        const spot = [[-3.5, 0.9, 0.35], [3.5, 0.9, -0.35], [0, 0.6, 0]][ghosts++]!;
        actor.stand(spot[0]!, spot[1]!, spot[2]!, dt, now, i * 2);
        if (won) { actor.model.position.y = 0; cheer(actor, now, i, 0.32); }
        return;
      }
      const side = actor.character === 'juno' ? -1 : 1;
      const chosen = actor.character === this.focused ? 1 : 0;
      s.hop = damp(s.hop, chosen, 9, dt);
      actor.stand(side * SPOT, 2.7 + s.hop * 0.5, -side * 0.2, dt, now, i * 2);
      actor.model.position.y = 0;
      if (this.lineup?.mood === 'won') cheer(actor, now, i, 0.32);
      if (this.lineup?.mood === 'lost') sulk(actor, now, i);
      this.effects.stamp(Shape.Shadow, side * SPOT, 0.03, 2.7 + s.hop * 0.5, 0.8, 0.62, 0, 0xffffff, true, 0.6);
      if (s.hop > 0.02) this.effects.stamp(Shape.Glow, side * SPOT, 0.05, 3.2, 1.9 * s.hop, 1.3 * s.hop, 0, CHARACTERS[actor.character].color, true, 0.75);
    });
    if (this.lineup?.mood === 'won') this.rainCoins(0, 1.5, dt);
    if (!this.landlord.visible) return;
    // He enjoys winning far too much.
    const gloat = this.lineup?.mood === 'lost' ? Math.abs(Math.sin(now * 7)) * 0.14 : 0;
    this.landlord.position.y = gloat;
    this.landlord.scale.setScalar(this.lineup?.mood === 'lost' ? 1.35 : 1.15);
    const sway = Math.sin(now * 1.4);
    this.landlord.part('body').rotation.set(0, sway * 0.08, sway * 0.02);
    this.landlord.part('body').position.y = 0.6 + Math.abs(Math.sin(now * 2.8)) * 0.05;
    this.landlord.part('hat').rotation.z = -sway * 0.03;
    for (const [side, s] of [['fistL', 1], ['fistR', -1]] as const) this.landlord.part(side).position.y = 0.55 + Math.sin(now * 2.8 + s) * 0.12;
  }

  private drawWorld(world: World, blend: number, dt: number, now: number): void {
    const town = townOf(world);
    const alive = new Set<number>();
    const p = world.player;
    for (const actor of [p, ...world.ghosts]) {
      alive.add(actor.id);
      let drawn = this.crew.get(actor.id);
      if (!drawn) {
        drawn = new CrewActor(this.cast, actor.character, actor !== p, actor.facing, !!world.duel);
        this.crew.set(actor.id, drawn);
        this.scene.add(drawn.model);
      }
      // Once a chase is won the riders turn round and cheer instead.
      if (!(world.chase && world.status === 'won')) drawn.update(actor, blend, this.freeze > 0 ? 0 : dt, now);
      // In the office a ghost has a button to hold, so it never makes way.
      if (actor !== p && !world.office && !world.night && (!town || town === 'tide')) drawn.stepAside(p, dt, world.chase ? (world.status === 'dead' ? 5.5 : 3.1) : 1.9);
    }
    this.drawPlayer(world, dt);
    if (world.office) this.office.update(world.office, world.status === 'won', dt, now, this.effects);
    if (world.chase) this.chase.update(world as ChaseWorld, this.crew, blend, this.freeze > 0 ? 0 : dt, now, this.effects);
    if (world.night) this.night.update(world as NightWorld, this.crew.get(p.id)!.model.position, blend, dt, now, this.effects);
    const indoors = world.office ?? world.night;
    if (indoors) this.drawIndoors(world, indoors.leaving / (world.office ? OFFICE.hold : NIGHT.hold), dt, now);
    if (town) {
      const view = this.towns[town];
      this.drawIndoors(world, view.hold && (world[town] as { leaving: number }).leaving / view.hold, dt, now, (id) => view.floorOf(id));
      // On the roofs a ghost is right under your feet, so it must not thin out there, and there is no floor for the ring.
      if (town === 'roofs') { this.ring.visible = false; PLAYER_AT.value.set(999, 999); }
      view.update(world, { crew: this.crew, blend, dt: this.freeze > 0 ? 0 : dt, now, fx: this.effects });
    }
    if (world.status === 'won') this.celebrate(world, dt, now);
    const over = this.wreck !== null && this.wreck.age >= 0.95;
    for (const robot of over ? [] : world.enemies) {
      if (robot.hp <= 0) continue;
      alive.add(robot.id);
      let drawn = this.robots.get(robot.id);
      if (!drawn) {
        drawn = new RobotActor(this.cast, robot);
        this.robots.set(robot.id, drawn);
        this.scene.add(drawn.model);
        const boss = robot.kind === 'boss';
        this.effects.add({ shape: Shape.Target, x: robot.x, y: 0.05, z: robot.z, size: boss ? 2.6 : 0.95, color: ENEMY_SHOT, life: boss ? 0.5 : 0.31, flat: true });
      }
      this.drawRobot(world, robot, drawn, blend, dt, now);
      if (this.risen) this.giveRoom(drawn.model, robot.kind === 'boss' ? 4.6 : 2.6);
    }
    for (const map of [this.crew, this.robots]) {
      for (const [id, actor] of map) if (!alive.has(id)) { this.scene.remove(actor.model); map.delete(id); }
    }
    if (!over && !(world.chase && world.status !== 'running') && !(this.risen && this.risen.age > 0.12)) this.drawShots(world, blend);
    this.drawLane(world);
    this.drawWreck(world, dt);
    this.drawRisen(dt, now);
    this.openWindow(world);
    // The world goes dark when a life ends, so the new ghost is the brightest thing in it.
    this.dim = damp(this.dim, this.risen ? 1 : 0, 4, dt);
    this.lights!.sky.intensity = this.light.skyPower * (1 - this.dim * 0.66);
    this.lights!.sun.intensity = this.light.sunPower * (1 - this.dim * 0.78);
  }

  /** Cuts a see-through window in the boss when he stands between the camera and the player. */
  private openWindow(world: World): void {
    const boss = bossOf(world);
    const p = world.player;
    const hidden = boss !== null && boss.z > p.z - 0.2 && boss.z - p.z < 5.5 && Math.abs(boss.x - p.x) < 2.7;
    WINDOW.value.w = damp(WINDOW.value.w, hidden ? 0.72 : 0, 12, 1 / 60);
    if (WINDOW.value.w < 0.02) WINDOW.value.w = 0;
    if (!hidden) return;
    const ratio = this.renderer.getPixelRatio();
    const middle = this.rig.onScreen(new THREE.Vector3(p.x, 1.1, p.z));
    const side = this.rig.onScreen(new THREE.Vector3(p.x + 2.0, 1.1, p.z));
    WINDOW.value.set(middle.x * ratio, (innerHeight - middle.y) * ratio, (side.x - middle.x) * ratio, WINDOW.value.w);
  }

  /** What both indoor levels share: the ring that fills as you leave a ghost, and the party at the end. */
  private drawIndoors(world: World, leaving: number, dt: number, now: number, floorOf = (_id: number) => 0): void {
    GHOST_SOLID.value = 0.7;
    const { uniforms } = this.ring.material;
    if (leaving > 0 && leaving < 1) {
      uniforms.uReady!.value = leaving;
      (uniforms.uTint!.value as THREE.Color).set(0x8ff2ff);
    }
    if (world.status !== 'won') return;
    this.ring.visible = false;
    [world.player, ...world.ghosts].forEach((actor, i) => {
      const drawn = this.crew.get(actor.id)!;
      drawn.stand(drawn.model.position.x, drawn.model.position.z, 0, dt, now, i);
      drawn.model.position.y = floorOf(actor.id);
      cheer(drawn, now, i);
    });
  }

  private drawPlayer(world: World, dt: number): void {
    const p = world.player;
    const { model } = this.crew.get(p.id)!;
    const hurt = p.safeTicks > 0 && world.tick > 60;
    // Red for a moment, then blink white while nothing can hurt you. Never vanish: you must always see yourself.
    const white = world.chase ? (p.hp === CHASE.hull ? CHASE.safe.wipeout : CHASE.safe.hit) - 14 : 56;
    model.cover(hurt && p.safeTicks > white ? HURT : hurt && Math.floor(world.tick / 5) % 2 === 0 ? SAFE : null);
    if (p.dashTicks > 0 && world.tick % 2 === 0 && this.afterimages.length < 8 && !this.freeze) this.leaveAfterimage(model, CHARACTERS[p.character].color);
    if (world.status !== 'running') model.cover(null);
    if (world.status === 'dead' && !world.chase) {
      model.rotation.x = damp(model.rotation.x, -Math.PI / 2 + 0.12, 9, 1);
      model.position.y = 0.32;
    }
    const { uniforms } = this.ring.material;
    this.ring.visible = world.status !== 'dead';
    this.ring.position.x = model.position.x;
    this.ring.position.z = model.position.z;
    PLAYER_AT.value.set(model.position.x, model.position.z);
    const ready = 1 - p.dashCooldown / (world.chase ? CHASE.rest : 54);
    uniforms.uPulse!.value = ready >= 1 && uniforms.uReady!.value < 1 ? 1 : damp(uniforms.uPulse!.value as number, 0, 8, dt);
    uniforms.uReady!.value = clamp01(ready);
    uniforms.uFacing!.value = model.rotation.y;
    (uniforms.uTint!.value as THREE.Color).set(CHARACTERS[p.character].color);

    const speed = Math.hypot(p.x - p.prevX, p.z - p.prevZ) * TICKS_PER_SECOND;
    this.dust += speed * dt;
    if (this.dust > 2.1 && !world.chase && !(world.roofs && !world.roofs.onGround) && p.dashTicks === 0) {
      this.dust = 0;
      this.effects.puff(p.x, p.z, 1, { y: 0.2 + (world.roofs?.y ?? 0), size: 0.17, speed: 0.7, life: 0.36, up: 0.5 });
    }
  }

  /** The fight is over: everyone turns to the camera and jumps for joy. */
  private celebrate(world: World, dt: number, now: number): void {
    if (!this.wreck || this.wreck.age < 1.3) return;
    GHOST_SOLID.value = damp(GHOST_SOLID.value, 1, 3, dt);
    this.rainCoins(world.player.x, world.player.z, dt);
    [world.player, ...world.ghosts].forEach((actor, i) => {
      const drawn = this.crew.get(actor.id)!;
      drawn.stand(actor.x, actor.z, 0, dt, now, i);
      drawn.model.position.y = 0;
      cheer(drawn, now, i);
    });
  }

  /** All that rent, given back. */
  private rainCoins(x: number, z: number, dt: number): void {
    this.coins += dt * 26;
    for (; this.coins > 1; this.coins--) this.effects.chunk(x + (Math.random() - 0.5) * 9, z + (Math.random() - 0.5) * 6, 1, [0xffffff], 1.2, 0.26, true, 5 + Math.random() * 2);
  }

  /** With the boss gone, his robots and their shots go too. */
  private clearField(world: World): void {
    for (const b of world.bullets) if (!b.friendly) this.effects.puff(b.x, b.z, 3, { size: 0.26, speed: 1.6, y: 0.8 });
    for (const [id, { model, robot }] of this.robots) {
      this.scene.remove(model);
      this.robots.delete(id);
      if (robot.kind !== 'boss') this.broken(robot.x, robot.z, robot.kind);
    }
  }

  private leaveAfterimage(source: Puppet, color: number): void {
    const material = trail(color);
    const model = this.cast.make(source.parts.tail ? 'mika' : 'juno').dress(material, null);
    model.position.copy(source.position);
    model.rotation.copy(source.rotation);
    model.scale.copy(source.scale);
    model.part('body').rotation.copy(source.part('body').rotation);
    this.scene.add(model);
    this.afterimages.push({ model, material, life: 1 });
  }

  private drawAfterimages(dt: number): void {
    this.afterimages = this.afterimages.filter((a) => {
      a.life -= dt / 0.24;
      a.material.opacity = Math.max(0, a.life) * 0.5;
      if (a.life > 0) return true;
      this.scene.remove(a.model);
      a.material.dispose();
      return false;
    });
  }

  private drawRobot(world: World, robot: Enemy, drawn: RobotActor, blend: number, dt: number, now: number): void {
    const news = drawn.update(world, blend, dt, now, this.calm.matches);
    const boss = robot.kind === 'boss';
    const { x, z } = drawn.model.position;
    if (news.landed) {
      this.effects.puff(x, z, boss ? 22 : 7, { size: boss ? 0.8 : 0.32, speed: boss ? 10 : 4, life: boss ? 0.8 : 0.45 });
      this.effects.shockwave(x, z, boss ? 5.5 : 1.7, boss ? 0xffd257 : 0xffffff, boss ? 0.6 : 0.3);
      if (boss) {
        this.effects.shockwave(x, z, 3.4, 0xffffff, 0.4);
        this.effects.add({ shape: Shape.Scorch, x, y: 0.03, z, size: 2.6, life: 6, flat: true });
        this.effects.chunk(x, z, 16, [0xb98f7b, 0x7a4a3a], 8, 0.3);
        this.rig.shake(0.9);
        this.freeze = this.entrance;
        this.rig.spotlight(x, z, this.entrance);
      }
    }
    if (news.slammed) {
      this.effects.shockwave(x, z, 4.4, ENEMY_SHOT, 0.5);
      this.effects.puff(x, z, 14, { size: 0.5, speed: 7, life: 0.55 });
      this.rig.shake(0.45);
    }
    if (!boss) return;
    if (news.charging && !this.freeze) {
      this.effects.puff(x, z, 2, { size: 0.6, speed: 2, life: 0.5, turn: robot.facing + Math.PI, spread: 1.6 });
      this.rig.shake(0.05);
    }
    const angry = robot.hp < ENEMIES.boss.hp * BOSS.angryBelow;
    if ((angry && world.tick % 9 === 0) || (bossIsWindingUp(world, robot) && world.tick % 4 === 0)) {
      const s = world.tick % 2 ? 1 : -1;
      this.effects.puff(x + Math.cos(robot.facing) * 1.35 * s, z - Math.sin(robot.facing) * 1.35 * s, 1, { size: 0.36, speed: 1.4, y: 2.4, up: 2.6, life: 0.6, color: angry ? 0xffb4a8 : 0xffffff });
    }
  }

  private drawShots(world: World, blend: number): void {
    const fx = this.effects;
    let newest = this.lastShotId;
    const boss = bossOf(world);
    for (const b of world.bullets) {
      const x = b.prevX + (b.x - b.prevX) * blend;
      const z = b.prevZ + (b.z - b.prevZ) * blend;
      if (b.id > this.lastShotId) { newest = Math.max(newest, b.id); if (!b.friendly) this.enemyFired(world, b); }
      if (b.friendly) this.drawOurShot(b, x, z);
      else {
        // Big shots form at the edge of the boss, not inside him.
        const clear = boss && b.from === 'boss' ? clamp01((Math.hypot(x - boss.x, z - boss.z) - 1.75) / 0.5) : 1;
        if (clear <= 0) continue;
        fx.stamp(Shape.Shadow, x, 0.035, z, 0.34 * clear, 0.26 * clear, 0, 0xffffff, true);
        fx.stamp(Shape.Orb, x, 0.85, z, 0.62 * clear, 0.62 * clear, 0, ENEMY_SHOT, false);
      }
    }
    this.lastShotId = newest;
  }

  private drawOurShot(b: Bullet, x: number, z: number): void {
    const juno = b.damage < 2;
    const speed = Math.hypot(b.vx, b.vz) * TICKS_PER_SECOND;
    // Shots start inside the shooter in the rules. Show them only once they have left the barrel.
    const range = juno ? CHARACTERS.juno.weapon.range : CHARACTERS.mika.weapon.range;
    const flown = range - (b.life / TICKS_PER_SECOND) * speed;
    if (flown < (juno ? MUZZLE.juno : MUZZLE.mika) * 0.8) return;
    const tint = juno ? SHOT_COLOR.juno : SHOT_COLOR.mika;
    const fade = juno ? clamp01((b.life / 8)) : 1;
    // Riders stand higher than walkers.
    const y = this.world?.chase ? 1.5 : 1;
    this.effects.stamp(Shape.Bolt, x, y, z, (juno ? 0.15 : 0.13) * (0.4 + 0.6 * fade), juno ? 0.42 : 0.85, b.facing, tint, true);
    this.effects.stamp(Shape.Glow, x, y - 0.02, z, juno ? 0.42 : 0.34, juno ? 0.5 : 1.15, b.facing, tint, true, 0.6 * fade);
  }

  private enemyFired(world: World, b: Bullet): void {
    if (b.from !== 'popper') return;
    const robot = world.enemies.find((e) => e.kind === 'popper' && Math.hypot(e.x - b.x, e.z - b.z) < 0.6);
    if (!robot) return;
    this.robots.get(robot.id)?.fire();
    this.effects.add({ shape: Shape.Star, x: b.x + Math.sin(b.facing) * 0.8, y: 0.75, z: b.z + Math.cos(b.facing) * 0.8, size: 0.7, color: ENEMY_SHOT, life: 0.1 });
    this.effects.puff(b.x + Math.sin(b.facing) * 0.8, b.z + Math.cos(b.facing) * 0.8, 3, { size: 0.2, speed: 2, y: 0.6, turn: b.facing, spread: 1, life: 0.35 });
  }

  private drawLane(world: World): void {
    if (world.chase) { this.drawRam(world as ChaseWorld); return; }
    const boss = bossOf(world);
    const winding = boss !== null && bossIsWindingUp(world, boss);
    this.lane.visible = winding;
    this.lane.scale.set(1, 1, 1);
    if (!boss || !winding) return;
    this.lane.position.x = boss.x;
    this.lane.position.z = boss.z;
    this.lane.rotation.y = boss.facing;
    const fill = this.lane.material.uniforms.uFill!;
    fill.value = clamp01((fill.value as number) + 1 / BOSS.windup);
    if (this.laneAge !== boss.age) { if (boss.age - this.laneAge > 3) fill.value = 0; this.laneAge = boss.age; }
  }
  private laneAge = -99;

  /** Where the Landlord's boat is about to come down the water. */
  private drawRam(world: ChaseWorld): void {
    const boat = landlordOf(world);
    const since = boat && ramTime(boat);
    this.lane.visible = since !== null && since < LANDLORD.ram.warn;
    if (!boat || since === null) return;
    this.lane.position.set(boat.targetX, 0.07, LANDLORD.z + 2);
    this.lane.rotation.y = 0;
    this.lane.scale.set((BOATS.landlord.radius + CHASE.radius) / ENEMIES.boss.radius, 1, (LANDLORD.ram.z + BOATS.landlord.radius - LANDLORD.z - 2) / LANE_REACH);
    this.lane.material.uniforms.uFill!.value = since / LANDLORD.ram.warn;
  }

  /** The boss shakes apart in a string of blasts, then pops and leaves his hat behind. */
  private drawWreck(world: World, dt: number): void {
    const w = this.wreck;
    if (!w) return;
    const fx = this.effects;
    const { x, z } = w.model.position;
    w.age += dt;
    w.burst -= dt;
    if (w.age < 0.95) {
      w.model.position.y = 0;
      w.model.rotation.z = Math.sin(w.age * 60) * 0.05;
      w.model.scale.setScalar(1 + w.age * 0.13);
      if (w.burst <= 0) {
        w.burst = 0.1;
        const a = Math.random() * 6;
        fx.impact(x + Math.sin(a) * 1.3, 0.6 + Math.random() * 2.2, z + Math.cos(a) * 1.1, 1.4, 0xffb52e, 0.16);
        fx.puff(x + Math.sin(a) * 1.2, z + Math.cos(a) * 1.2, 4, { size: 0.5, y: 1.4, speed: 2.5 });
        this.rig.shake(0.22);
      }
      return;
    }
    if (w.hatSpeed === 0) {
      w.hatSpeed = 13;
      this.clearField(world);
      w.model.scale.setScalar(1);
      w.model.rotation.z = 0;
      const hat = w.model.part('hat');
      for (const [name, part] of Object.entries(w.model.parts)) if (name !== 'body' && name !== 'hat') part.visible = false;
      w.model.part('body').traverse((o) => { if (o instanceof THREE.Mesh) { let up: THREE.Object3D | null = o; while (up && up !== hat) up = up.parent; o.visible = up === hat; } });
      fx.impact(x, 1.6, z, 3.8, 0xff9d2e, 0.24);
      fx.shockwave(x, z, 8.5, 0xffd257, 0.7);
      fx.shockwave(x, z, 5, 0xffffff, 0.5);
      fx.puff(x, z, 30, { size: 1.0, speed: 10, y: 1, life: 0.9 });
      fx.chunk(x, z, 34, TINTS.boss, 12, 0.42, false, 1.4);
      fx.chunk(x, z, 60, [0xffffff], 12, 0.26, true, 1.6);
      fx.add({ shape: Shape.Scorch, x, y: 0.03, z, size: 3.2, life: 8, flat: true });
      this.rig.shake(1);
    }
    const hat = w.model.part('hat');
    w.hatSpeed -= 26 * dt;
    w.hatY = Math.max(-1.75, w.hatY + w.hatSpeed * dt);
    if (w.hatY <= -1.75 && w.hatSpeed < 0) w.hatSpeed *= -0.35;
    hat.position.y = 1.86 + w.hatY;
    if (w.hatY > -1.7) w.spin += dt * 9;
    hat.rotation.set(w.hatY > -1.7 ? Math.sin(w.spin) * 0.5 : 0, w.spin, 0);
  }

  private drawRisen(dt: number, now: number): void {
    const r = this.risen;
    if (!r) return;
    r.age += dt;
    if (r.age < 0.25) return;
    const t = clamp01((r.age - 0.25) / 0.75);
    if (!r.actor.model.visible) {
      r.actor.model.visible = true;
      this.effects.shockwave(r.x, r.z, 3.2, 0x9ff4ff, 0.6);
      this.effects.add({ shape: Shape.Star, x: r.x, y: 1.4, z: r.z, size: 2.0, color: 0x7fe9ff, life: 0.18 });
      r.actor.bounce(5);
    }
    // Pops up and to the side of the fallen body, turning to face the player.
    PLAYER_AT.value.set(999, 999);
    GHOST_SOLID.value = 1;
    const out = 1 - (1 - t) ** 3;
    r.actor.stand(r.x + r.side * 1.5 * out, r.z + 0.5 * out, (1 - out) * Math.PI * 2, dt, now, 0);
    r.actor.model.position.y = Math.sin(Math.min(1, t * 1.15) * Math.PI) * 1.3 + 0.25 + Math.sin(now * 3) * 0.08;
    if (t > 0.75) cheer(r.actor, now, 0);
    if (t < 1 && Math.random() < 0.4) this.effects.add({ shape: Shape.Glow, x: r.x + (Math.random() - 0.5) * 1.2, y: 0.2 + t * 1.6, z: r.z + (Math.random() - 0.5), size: 0.2, color: 0x8ff2ff, life: 0.6, vy: 1.6 });
  }

  focus(): void { this.canvas.focus({ preventScroll: true }); }
}
