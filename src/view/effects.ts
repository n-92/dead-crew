import * as THREE from 'three';
import { TIME, toon } from './materials';

/** Shapes drawn by one small shader, so a whole fight's effects take a single draw call. */
export enum Shape { Star, Ring, Glow, Orb, Bolt, Shadow, Scorch, Streak, Target, Heart }
const MAX_SPRITES = 1400;
const MAX_CHUNKS = 260;
const MAX_PUFFS = 260;

interface Sprite {
  shape: Shape; x: number; y: number; z: number; width: number; height: number; turn: number; color: THREE.Color;
  flat: boolean; life: number; age: number; grow: number; vx: number; vy: number; vz: number;
}
type SpriteOptions = Partial<Omit<Sprite, 'color' | 'age'>> & { shape: Shape; x: number; z: number; color?: number; size?: number };
interface Puff { floor: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; life: number; age: number; color: THREE.Color; spin: number }
interface Chunk extends Puff { bounce: number; gold: boolean; rx: number; rz: number }

const colors = new Map<number, THREE.Color>();
const color = (hex: number) => { let c = colors.get(hex); if (!c) colors.set(hex, c = new THREE.Color(hex)); return c; };

export class Effects {
  readonly group = new THREE.Group();
  /** Fewer, calmer effects for people who ask for reduced motion. */
  calm = false;
  /** On moving water, everything left behind is carried towards the camera at this speed. */
  drift = 0;
  /** The height of the ground where things happen next. */
  floor = 0;
  private sprites: Sprite[] = [];
  private puffs: Puff[] = [];
  private chunks: Chunk[] = [];
  private mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private a: Record<'place' | 'size' | 'style' | 'tint', THREE.InstancedBufferAttribute>;
  private puffMesh: THREE.InstancedMesh;
  private chunkMesh: THREE.InstancedMesh;
  private coinMesh: THREE.InstancedMesh;
  private helper = new THREE.Object3D();
  private count = 0;

  constructor() {
    const quad = new THREE.InstancedBufferGeometry();
    quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    const attribute = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPRITES * size), size).setUsage(THREE.DynamicDrawUsage);
    this.a = { place: attribute(4), size: attribute(4), style: attribute(2), tint: attribute(3) };
    for (const [name, value] of Object.entries(this.a)) quad.setAttribute(name, value);
    this.mesh = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uTime: TIME },
      vertexShader: `
        attribute vec4 place; attribute vec4 size; attribute vec2 style; attribute vec3 tint;
        varying vec2 vP; varying float vLife; varying float vShape; varying vec3 vTint; varying float vSize;
        void main() {
          vSize = size.x; vP = position.xy; vLife = place.w; vShape = style.x; vTint = tint;
          vec2 q = position.xy * size.xy; float s = sin(size.z), c = cos(size.z);
          vec4 mv;
          if (style.y > 0.5) mv = viewMatrix * vec4(place.xyz + vec3(q.x * c + q.y * s, 0.0, -q.x * s + q.y * c), 1.0);
          else { mv = viewMatrix * vec4(place.xyz, 1.0); mv.xy += vec2(q.x * c - q.y * s, q.x * s + q.y * c); }
          gl_Position = projectionMatrix * mv;
          // Pull upright shapes towards the camera in depth only, so the floor never slices a glow in half.
          if (style.y < 0.5) { vec4 near = projectionMatrix * vec4(mv.xy, mv.z + (abs(style.x - 3.0) < 0.5 ? 3.5 : min(size.y, 4.0)), 1.0); gl_Position.z = near.z / near.w * gl_Position.w; }
        }`,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vP; varying float vLife; varying float vShape; varying vec3 vTint; varying float vSize;
        const vec3 INK = vec3(0.017, 0.007, 0.05);
        void main() {
          float r = length(vP), a = atan(vP.y, vP.x), t = 1.0 - vLife, px = fwidth(r) * 1.2;
          vec3 c = vTint; float alpha = 0.0; float add = 0.0;
          int shape = int(vShape + 0.5);
          if (shape == 0) {
            float spike = mix(0.34, 1.0, pow(abs(cos(a * 4.0)), 7.0)) * mix(0.72, 1.0, abs(sin(a * 2.5 + 1.0)));
            float outer = 1.0 - smoothstep(spike - px, spike + px, r * mix(1.0, 1.35, t));
            float hole = smoothstep(t * 0.75 - px, t * 0.75 + px, r / max(spike, 0.01));
            c = mix(vec3(1.0), vTint, smoothstep(0.25, 0.75, r / spike)); alpha = outer * hole;
          } else if (shape == 1) {
            float R = 0.94 * (1.0 - vLife * vLife * vLife); float w = min(0.17, 0.30 / vSize) * vLife + 0.012 / vSize;
            alpha = (1.0 - smoothstep(w, w + px, abs(r - R))) * min(1.0, vLife * 2.5);
            c = mix(vec3(1.0), vTint, smoothstep(-0.6, 0.8, (r - R) / w));
          } else if (shape == 2) {
            add = exp(-r * r * 4.5) * vLife * smoothstep(1.0, 0.7, r);
          } else if (shape == 3) {
            float beat = 0.03 * sin(uTime * 16.0 + vTint.r * 9.0);
            float body = 1.0 - smoothstep(0.62 + beat - px, 0.62 + beat + px, r);
            c = mix(INK, vTint, 1.0 - smoothstep(0.50 + beat - px, 0.50 + beat + px, r));
            c = mix(c, vec3(1.0, 0.93, 0.85), 1.0 - smoothstep(0.24 - px, 0.24 + px, length(vP - vec2(-0.06, 0.08))));
            alpha = body; add = (1.0 - body) * 0.42 * smoothstep(1.0, 0.55, r);
          } else if (shape == 4) {
            float head = smoothstep(-1.0, 0.75, vP.y); float w = 0.9 * head * sqrt(max(0.0, 1.0 - pow(max(0.0, (vP.y - 0.6) / 0.4), 2.0)));
            float x = abs(vP.x); float e = fwidth(vP.x) * 1.2;
            alpha = 1.0 - smoothstep(w - e, w + e, x);
            c = mix(vec3(1.0), vTint, smoothstep(w * 0.45, w * 0.62, x)); alpha *= smoothstep(-1.0, -0.2, vP.y);
          } else if (shape == 5) {
            alpha = 0.34 * (1.0 - smoothstep(0.75, 1.0, r)) * vLife; c = INK;
          } else if (shape == 6) {
            float rough = 0.72 + 0.12 * sin(a * 7.0 + vTint.r * 20.0) + 0.09 * sin(a * 13.0);
            alpha = 0.36 * (1.0 - smoothstep(rough - 0.12, rough, r)) * min(1.0, vLife * 3.0); c = INK;
          } else if (shape == 7) {
            float w = (1.0 - abs(vP.y)) * 0.9; float e = fwidth(vP.x) * 1.2;
            alpha = (1.0 - smoothstep(w - e, w + e, abs(vP.x))) * vLife;
          } else if (shape == 8) {
            float ring = 1.0 - smoothstep(0.07, 0.07 + px, abs(r - 0.9)); float dash = step(0.35, fract(a / 6.2832 * 10.0 + uTime * 0.6));
            float fill = 1.0 - smoothstep(0.86 * t - px, 0.86 * t + px, r);
            alpha = max(ring * dash, fill * 0.35);
          } else {
            vec2 q = vP * 1.25; q.y += 0.15; float h = pow(q.x * q.x + q.y * q.y - 0.45, 3.0) - q.x * q.x * q.y * q.y * q.y;
            alpha = step(h, 0.0) * min(1.0, vLife * 3.0);
          }
          if (alpha + add < 0.003) discard;
          gl_FragColor = vec4(c * alpha + vTint * add, alpha);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;

    const pool = (shape: THREE.BufferGeometry, material: THREE.Material, size: number) => {
      const mesh = new THREE.InstancedMesh(shape, material, size);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.setColorAt(0, color(0xffffff));
      this.group.add(mesh);
      return mesh;
    };
    const faceted = new THREE.IcosahedronGeometry(1, 1);
    faceted.computeVertexNormals();
    this.puffMesh = pool(faceted, toon({}, 0), MAX_PUFFS);
    this.puffMesh.castShadow = false;
    this.chunkMesh = pool(new THREE.BoxGeometry(1, 0.55, 0.8), toon(), MAX_CHUNKS);
    this.coinMesh = pool(new THREE.CylinderGeometry(0.7, 0.7, 0.2, 10).rotateX(Math.PI / 2), toon({ color: 0xffd257, emissive: 0x7a4300 }), MAX_CHUNKS);
    this.group.add(this.mesh);
  }

  clear(): void { this.sprites = []; this.puffs = []; this.chunks = []; }

  add(o: SpriteOptions): void {
    if (this.sprites.length > MAX_SPRITES / 2) return;
    const size = o.size ?? 1;
    this.sprites.push({ width: size, height: size, turn: 0, flat: false, life: 0.2, grow: 0, vx: 0, vy: 0, vz: 0, ...o, y: (o.y ?? 0.85) + this.floor, age: 0, color: color(o.color ?? 0xffffff) });
  }

  /** Draws one shape for this frame only. Used for shots, which the game moves. */
  stamp(shape: Shape, x: number, y: number, z: number, width: number, height: number, turn: number, tint: number, flat: boolean, life = 1): void {
    this.write(shape, x, y, z, width, height, turn, color(tint), flat, life);
  }

  puff(x: number, z: number, count: number, o: { color?: number; size?: number; speed?: number; y?: number; up?: number; life?: number; turn?: number; spread?: number } = {}): void {
    const n = this.calm ? Math.ceil(count / 2) : count;
    for (let i = 0; i < n && this.puffs.length < MAX_PUFFS; i++) {
      const a = (o.turn ?? 0) + (i / n + Math.random() * 0.5 / n - 0.5) * (o.spread ?? Math.PI * 2);
      const v = (o.speed ?? 2.5) * (0.6 + Math.random() * 0.6);
      this.puffs.push({
        floor: this.floor, x: x + Math.sin(a) * 0.2, y: this.floor + (o.y ?? 0.2) + Math.random() * 0.15, z: z + Math.cos(a) * 0.2, vx: Math.sin(a) * v, vy: (o.up ?? 0.9) * (0.5 + Math.random()), vz: Math.cos(a) * v,
        size: (o.size ?? 0.3) * (0.65 + Math.random() * 0.6), life: (o.life ?? 0.5) * (0.75 + Math.random() * 0.5), age: 0, color: color(o.color ?? 0xfff3df), spin: Math.random() * 6,
      });
    }
  }

  chunk(x: number, z: number, count: number, tints: number[], speed: number, size: number, gold = false, y = 0.7): void {
    const n = this.calm ? Math.ceil(count / 2) : count;
    for (let i = 0; i < n && this.chunks.length < MAX_CHUNKS; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.75);
      this.chunks.push({
        floor: this.floor, x, y: this.floor + y + Math.random() * 0.4, z, vx: Math.sin(a) * v, vy: 3.5 + Math.random() * speed * 0.75, vz: Math.cos(a) * v, size: size * (0.55 + Math.random() * 0.8),
        life: 0.9 + Math.random() * 0.7, age: 0, color: color(tints[i % tints.length]!), spin: (Math.random() - 0.5) * 22, bounce: 0.45, gold, rx: Math.random() * 6, rz: Math.random() * 6,
      });
    }
  }

  /** The bright cross-shaped pop used for every hit. */
  impact(x: number, y: number, z: number, size: number, tint: number, life = 0.13): void {
    this.add({ shape: Shape.Star, x, y, z, size, color: tint, life, turn: Math.random() * 6 });
    this.add({ shape: Shape.Glow, x, y, z, size: size * 1.7, color: tint, life: life * 1.2 });
  }

  shockwave(x: number, z: number, size: number, tint: number, life = 0.45): void {
    this.add({ shape: Shape.Ring, x, y: 0.05, z, size, color: tint, life, flat: true });
  }

  update(dt: number): void {
    this.sprites = this.sprites.filter((s) => (s.age += dt) < s.life);
    for (const s of this.sprites) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += (s.vz + this.drift) * dt;
      const g = 1 + s.grow * (s.age / s.life);
      this.write(s.shape, s.x, s.y, s.z, s.width * g, s.height * g, s.turn, s.color, s.flat, 1 - s.age / s.life);
    }
    this.drawPuffs(dt);
    this.drawChunks(dt);
  }

  private drawPuffs(dt: number): void {
    this.puffs = this.puffs.filter((p) => (p.age += dt) < p.life);
    const h = this.helper;
    this.puffs.forEach((p, i) => {
      const drag = Math.exp(-4.5 * dt);
      p.vx *= drag; p.vz *= drag; p.vy *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += (p.vz + this.drift * 0.8) * dt;
      const t = p.age / p.life;
      // Swell quickly, then shrink to nothing: smoke that disappears instead of fading.
      const size = p.size * Math.min(1, 0.35 + t * 5) * (1 - Math.max(0, (t - 0.25) / 0.75) ** 1.6);
      h.position.set(p.x, Math.max(p.floor + size * 0.6, p.y), p.z);
      h.rotation.set(p.spin, p.spin * 1.7, 0);
      h.scale.setScalar(Math.max(0.0001, size));
      h.updateMatrix();
      this.puffMesh.setMatrixAt(i, h.matrix);
      this.puffMesh.setColorAt(i, p.color);
    });
    this.finish(this.puffMesh, this.puffs.length);
  }

  private drawChunks(dt: number): void {
    this.chunks = this.chunks.filter((p) => (p.age += dt) < p.life);
    const h = this.helper;
    let coins = 0;
    let bits = 0;
    for (const p of this.chunks) {
      p.vy -= 24 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += (p.vz + this.drift * 0.7) * dt;
      const floor = p.floor + p.size * 0.3;
      if (p.y < floor && p.vy < 0) { p.y = floor; p.vy *= -p.bounce; p.vx *= 0.6; p.vz *= 0.6; p.spin *= 0.55; }
      p.rx += p.spin * dt; p.rz += p.spin * 0.7 * dt;
      h.position.set(p.x, p.y, p.z);
      h.rotation.set(p.rx, 0, p.rz);
      h.scale.setScalar(p.size * Math.min(1, (p.life - p.age) * 5));
      h.updateMatrix();
      if (p.gold) this.coinMesh.setMatrixAt(coins++, h.matrix);
      else { this.chunkMesh.setMatrixAt(bits, h.matrix); this.chunkMesh.setColorAt(bits++, p.color); }
    }
    this.finish(this.coinMesh, coins);
    this.finish(this.chunkMesh, bits);
  }

  private finish(mesh: THREE.InstancedMesh, count: number): void {
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private write(shape: Shape, x: number, y: number, z: number, w: number, h: number, turn: number, tint: THREE.Color, flat: boolean, life: number): void {
    const i = this.count;
    if (i >= MAX_SPRITES) return;
    this.count++;
    this.a.place.setXYZW(i, x, y, z, life);
    this.a.size.setXYZW(i, w, h, turn, 0);
    this.a.style.setXY(i, shape, flat ? 1 : 0);
    this.a.tint.setXYZ(i, tint.r, tint.g, tint.b);
  }

  /** Sends everything written this frame to the graphics card. */
  flush(): void {
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    for (const attribute of Object.values(this.a)) attribute.needsUpdate = true;
    this.count = 0;
  }
}
