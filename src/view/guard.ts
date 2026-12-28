import * as THREE from 'three';
import { TICKS_PER_SECOND } from '../sim/config';
import type { Floor } from '../sim/night/floor';
import { isBusy, isWaking, NIGHT, type Guard } from '../sim/night/night';
import { rayLength, TORCH } from '../sim/night/sight';
import { css } from './interior';
import { INK, TIME } from './materials';
import type { Cast, Puppet } from './models';
import { clamp01, damp, Spring, turnBetween } from './motion';

const RAYS = 90;
/** Torch light: gold is a guard on watch, red means they have nearly got you, blue is busy with a ghost and harmless. */
const WATCH = new THREE.Color(0xffc21f);
const SEEN = new THREE.Color(0xff3b30);
const BUSY = new THREE.Color(0x4fdcff);

const beamShader = (fragment: string, blending: Partial<THREE.ShaderMaterialParameters>) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, ...blending,
  uniforms: { uTime: TIME, uTint: { value: new THREE.Color() }, uAlert: { value: 0 }, uPower: { value: 1 } },
  vertexShader: 'attribute vec2 ray; varying vec2 vRay; void main() { vRay = ray; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float uTime, uAlert, uPower; uniform vec3 uTint; varying vec2 vRay; void main() { float far = vRay.x, side = abs(vRay.y); ${fragment} }`,
});

/** The light on the floor. It is worked out with the same rays as the rules, so its edge is exactly where you get seen. */
class Beam {
  readonly group = new THREE.Group();
  private shape = new THREE.BufferGeometry();
  private at = new THREE.BufferAttribute(new Float32Array((RAYS + 2) * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private ray = new THREE.BufferAttribute(new Float32Array((RAYS + 2) * 2), 2).setUsage(THREE.DynamicDrawUsage);
  private materials: THREE.ShaderMaterial[];

  constructor() {
    const index: number[] = [];
    for (let i = 1; i <= RAYS; i++) index.push(0, i, i + 1);
    this.shape.setIndex(index);
    this.shape.setAttribute('position', this.at);
    this.shape.setAttribute('ray', this.ray);
    this.materials = [
      // Brightens whatever is there, so carpets keep their colour in the light.
      beamShader('gl_FragColor = vec4(uTint * (1.0 - 0.45 * far) * uPower, 1.0);', { blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor }),
      // A soft glow, and a clear line where the light ends.
      beamShader(`
        float e = fwidth(side) * 1.2, r = fwidth(far) * 1.2;
        float line = max(smoothstep(0.94 - e, 0.94, side) * step(0.12, far), smoothstep(0.98 - r, 0.98, far));
        float wave = 0.5 + 0.5 * sin(far * 34.0 - uTime * (6.0 + uAlert * 10.0));
        float a = (0.62 * (1.0 - far * 0.42) + line * 0.7 + uAlert * 0.2 * wave) * uPower;
        gl_FragColor = vec4(uTint, a);
        #include <colorspace_fragment>`, {}),
    ];
    this.materials.forEach((material, i) => {
      const mesh = new THREE.Mesh(this.shape, material);
      mesh.frustumCulled = false;
      mesh.position.y = 0.05 + i * 0.004;
      mesh.renderOrder = 1 + i;
      this.group.add(mesh);
    });
  }

  update(floor: Floor, from: { x: number; z: number }, facing: number, tint: THREE.Color, alert: number, power: number): void {
    // A harmless light is faint and lies under the dangerous ones, so the two never mix up.
    this.group.children.forEach((mesh, i) => { mesh.renderOrder = (power < 0.9 ? 1 : 3) + i; });
    this.at.setXYZ(0, from.x, 0, from.z);
    this.ray.setXY(0, 0, 0);
    for (let i = 0; i <= RAYS; i++) {
      const side = (i / RAYS) * 2 - 1;
      const angle = facing + side * TORCH.half;
      const far = rayLength(floor, from, angle, TORCH.reach);
      this.at.setXYZ(i + 1, from.x + Math.sin(angle) * far, 0, from.z + Math.cos(angle) * far);
      this.ray.setXY(i + 1, far / TORCH.reach, side);
    }
    this.at.needsUpdate = this.ray.needsUpdate = true;
    for (const { uniforms } of this.materials) { (uniforms.uTint!.value as THREE.Color).copy(tint); uniforms.uAlert!.value = alert; uniforms.uPower!.value = power; }
  }

  dispose(): void { this.shape.dispose(); for (const m of this.materials) m.dispose(); }
}

/** The little signs over a guard's head. */
const signs = new Map<string, THREE.SpriteMaterial>();
function sign(text: string, colour: number): THREE.SpriteMaterial {
  const made = signs.get(text + colour);
  if (made) return made;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.font = '900 104px "Avenir Next", "Trebuchet MS", sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  c.lineWidth = 26; c.strokeStyle = css(INK); c.strokeText(text, 64, 68);
  c.fillStyle = css(colour); c.fillText(text, 64, 68);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map, depthTest: false, transparent: true });
  signs.set(text + colour, material);
  return material;
}

/** A guard on their one wheel: they lean into the ride, peer about, and go wide-eyed at a ghost. */
export class GuardActor {
  readonly model: Puppet;
  readonly beam = new Beam();
  private bubble = new THREE.Sprite(sign('?', 0xffffff));
  private pop = new Spring(320, 13);
  private squash = new Spring(300, 13);
  private showing = '';
  private shown = 0;
  private lean = 0;
  private sway = 0;
  private tint = WATCH.clone();
  private power = 1;
  /** Come inside this and they notice you, whichever way they look. It is drawn at its true size. */
  private reach = new THREE.Mesh(new THREE.RingGeometry(NIGHT.touch - 0.09, NIGHT.touch, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));

  constructor(cast: Cast) {
    this.model = cast.make('guard');
    this.bubble.renderOrder = 9;
    this.reach.renderOrder = 5;
  }

  /** Shows a sign over the guard's head for a moment. */
  say(text: string, colour: number, seconds: number): void {
    this.showing = text;
    this.shown = seconds;
    this.bubble.material = sign(text, colour);
    this.pop.value = 0;
    this.pop.kick(9);
    this.squash.kick(3.4);
  }

  get objects(): THREE.Object3D[] { return [this.model, this.beam.group, this.bubble, this.reach]; }

  update(floor: Floor, g: Guard, blend: number, dt: number, now: number): void {
    const { model } = this;
    const x = g.prevX + (g.x - g.prevX) * blend;
    const z = g.prevZ + (g.z - g.prevZ) * blend;
    const facing = g.prevFacing + turnBetween(g.prevFacing, g.facing) * blend;
    const speed = Math.hypot(g.x - g.prevX, g.z - g.prevZ) * TICKS_PER_SECOND;
    const turning = turnBetween(g.prevFacing, g.facing) * TICKS_PER_SECOND;
    const busy = isBusy(g);
    const alert = clamp01(g.alert / NIGHT.spotted);
    const staring = g.mood === 'staring';

    model.position.set(x, 0, z);
    model.rotation.y = facing;
    model.part('wheel').rotation.x += (speed / 0.3) * dt;
    this.lean = damp(this.lean, clamp01(speed / NIGHT.hurry) * 0.22 - alert * 0.12 + (staring ? 0.16 : 0), 9, dt);
    this.sway = damp(this.sway, turning * -0.045, 9, dt);
    const idle = Math.sin(now * 2.1 + g.id);
    const body = model.part('body');
    body.rotation.set(this.lean, 0, this.sway + (speed > 0.1 ? Math.sin(now * 9 + g.id) * 0.025 : idle * 0.018));
    const head = model.part('head');
    // The camera looks down on him, so he lifts his chin or all you would see is cap.
    const up = Math.max(0, Math.cos(facing)) * 0.42;
    const tremble = staring ? Math.sin(now * 38) * 0.012 : 0;
    head.position.z = 0.02 + Math.sin(this.lean) * 0.75;
    head.rotation.set(this.lean * 0.4 - up, tremble + (speed < 0.1 && !staring && alert === 0 ? Math.sin(now * 1.3 + g.id * 2) * 0.16 : 0), this.sway + (staring ? Math.sin(now * 2.4) * 0.13 : 0));
    const shocked = busy || alert > 0;
    model.part('calm').visible = !shocked;
    model.part('wide').visible = shocked;
    const stretch = 1 + this.squash.step(0, dt) + idle * 0.008;
    model.scale.set(SIZE / Math.sqrt(stretch), SIZE * stretch, SIZE / Math.sqrt(stretch));

    // About to be dangerous again: the torch blinks between the two colours.
    const blink = isWaking(g) && Math.sin(now * 15) > 0;
    this.tint.lerp(busy && !blink ? BUSY : alert > 0 ? SEEN : WATCH, 1 - Math.exp(-22 * dt));
    this.power = damp(this.power, busy ? (blink ? 0.8 : 0.38) : 1, 16, dt);
    this.beam.update(floor, { x, z }, facing, this.tint, busy ? 0 : alert, this.power);
    this.reach.position.set(x, 0.062, z);
    this.reach.visible = !busy;
    this.reach.material.color.copy(this.tint);
    if (busy && this.showing === '!') this.shown = 0;

    if (!busy && alert > 0 && this.showing !== '!') this.say('!', 0xff5f4e, 0.4);
    if (!busy && alert > 0) this.shown = Math.max(this.shown, 0.3);
    this.shown -= dt;
    this.bubble.visible = this.shown > 0;
    if (this.shown <= 0) this.showing = '';
    const size = Math.max(0.01, this.pop.step(1, dt)) * 1.15;
    this.bubble.scale.setScalar(size);
    this.bubble.position.set(x, 2.95 * SIZE + 0.15, z);
  }

  dispose(): void { this.beam.dispose(); this.reach.geometry.dispose(); this.reach.material.dispose(); }
}
/** As tall as the crew, who are also drawn larger than their rule size. */
const SIZE = 1.12;
