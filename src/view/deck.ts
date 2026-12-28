import * as THREE from 'three';
import { INK, TIME, toon } from './materials';

/** A repeatable random number source, so the deck looks the same every time. */
function dice(seed: number): () => number {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

const WOODS = ['#c9a188', '#c2997f', '#cea68c', '#bd9480', '#cba287', '#c49b86'];

/** The painted boardwalk: worn planks, nails, a faded crew badge and the line that marks the edge. */
function paint(width: number, depth: number, scale: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(depth * scale);
  const c = canvas.getContext('2d')!;
  c.scale(scale, scale);
  c.lineCap = c.lineJoin = 'round';
  const random = dice(4711);
  const between = (a: number, b: number) => a + (b - a) * random();

  c.fillStyle = '#86605f';
  c.fillRect(0, 0, width, depth);
  const rows = Math.round(depth / 0.75);
  const h = depth / rows;
  const gap = 0.028;
  const boards: [number, number, number][] = [];
  for (let row = 0; row < rows; row++) {
    let x = -between(0, 3.5);
    while (x < width) {
      const w = between(3.2, 6.4);
      boards.push([x, row * h, w]);
      x += w;
    }
  }
  const clipped = ([x, y, w]: [number, number, number], draw: () => void) => {
    c.save();
    c.beginPath();
    c.roundRect(x + gap, y + gap, w - gap * 2, h - gap * 2, 0.05);
    c.clip();
    draw();
    c.restore();
  };
  for (const board of boards) {
    const [x, y, w] = board;
    clipped(board, () => {
      c.fillStyle = WOODS[Math.floor(random() * WOODS.length)]!;
      c.fillRect(x, y, w, h);
      // Broad brush strokes first, then fine grain.
      for (let i = 0; i < 4; i++) {
        c.fillStyle = random() > 0.5 ? 'rgb(255 226 196 / .10)' : 'rgb(110 62 72 / .09)';
        const top = y + between(0, h);
        c.beginPath();
        c.ellipse(x + between(0, w), top, between(0.6, 2.2), between(0.03, 0.11), between(-0.02, 0.02), 0, 7);
        c.fill();
      }
      for (let i = 0; i < 6; i++) {
        const gy = y + h * (i + between(0.2, 0.8)) / 6;
        const from = x + between(-0.2, w * 0.5);
        const to = from + between(0.8, w * 0.8);
        c.strokeStyle = `rgb(92 52 62 / ${between(0.05, 0.16)})`;
        c.lineWidth = between(0.010, 0.024);
        c.beginPath();
        c.moveTo(from, gy);
        c.bezierCurveTo(from + (to - from) * 0.3, gy + between(-0.05, 0.05), from + (to - from) * 0.7, gy + between(-0.05, 0.05), to, gy + between(-0.02, 0.02));
        c.stroke();
      }
      if (random() < 0.3) {
        const kx = x + between(0.5, w - 0.5);
        const ky = y + between(h * 0.3, h * 0.7);
        for (const [r, a] of [[0.15, 0.22], [0.10, 0.3], [0.05, 0.55]] as const) {
          c.fillStyle = `rgb(92 52 62 / ${a})`;
          c.beginPath(); c.ellipse(kx, ky, r * 1.5, r * 0.7, 0, 0, 7); c.fill();
        }
      }
      c.fillStyle = 'rgb(255 236 214 / .30)';
      c.fillRect(x, y + gap, w, 0.03);
      c.fillStyle = 'rgb(84 44 60 / .18)';
      c.fillRect(x, y + h - gap - 0.045, w, 0.05);
    });
  }

  // Paint goes on a separate layer so it can be worn away along the grain.
  const layer = document.createElement('canvas');
  layer.width = canvas.width;
  layer.height = canvas.height;
  const p = layer.getContext('2d')!;
  p.scale(scale, scale);
  p.lineCap = p.lineJoin = 'round';
  const cx = width / 2;
  const cy = depth / 2;
  // A painted border and court lines, like a worn beach-ball court.
  p.fillStyle = '#1fa79f';
  p.beginPath(); p.rect(0, 0, width, depth); p.roundRect(1.0, 1.0, width - 2, depth - 2, 0.6); p.fill('evenodd');
  for (const side of [0, 1]) {
    const x = side ? width - 1 : 1;
    p.fillStyle = 'rgb(31 167 159 / .55)';
    p.beginPath(); p.arc(x, cy, 4.3, side ? Math.PI / 2 : -Math.PI / 2, side ? Math.PI * 1.5 : Math.PI / 2); p.fill();
    p.lineWidth = 0.13;
    p.strokeStyle = '#fff1dc';
    p.stroke();
  }
  p.lineWidth = 0.13;
  p.strokeStyle = '#fff1dc';
  for (const [a, b] of [[1.4, cy - 4.4], [cy + 4.4, depth - 1.4]] as const) { p.beginPath(); p.moveTo(cx, a); p.lineTo(cx, b); p.stroke(); }
  p.lineWidth = 0.20;
  p.strokeStyle = '#fff1dc';
  p.beginPath(); p.roundRect(1.0, 1.0, width - 2, depth - 2, 0.6); p.stroke();
  p.lineWidth = 0.07;
  p.strokeStyle = '#ff7a64';
  p.beginPath(); p.roundRect(1.32, 1.32, width - 2.64, depth - 2.64, 0.4); p.stroke();
  badge(p, cx, cy);
  p.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 2600; i++) {
    p.fillStyle = `rgb(0 0 0 / ${between(0.25, 0.9)})`;
    p.beginPath();
    p.ellipse(between(0, width), between(0, depth), between(0.06, 0.55), between(0.008, 0.032), 0, 0, 7);
    p.fill();
  }
  p.fillStyle = 'rgb(0 0 0 / .85)';
  for (let row = 0; row <= rows; row++) p.fillRect(0, row * h - gap, width, gap * 2);
  c.save();
  c.globalAlpha = 0.62;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(layer, 0, 0);
  c.restore();

  for (const [x, y, w] of boards) {
    for (const nx of [x + 0.14, x + w - 0.14]) for (const ny of [y + h * 0.27, y + h * 0.73]) {
      c.fillStyle = '#7d5a5e';
      c.beginPath(); c.arc(nx, ny, 0.028, 0, 7); c.fill();
      c.fillStyle = 'rgb(255 236 214 / .75)';
      c.beginPath(); c.arc(nx - 0.01, ny - 0.012, 0.012, 0, 7); c.fill();
    }
  }
  // Drifts of sand break the deck into big light and dark areas.
  for (const [dx, dy, rx, ry] of [[0.4, depth - 0.2, 5.6, 2.3], [width - 0.6, depth - 0.4, 6.2, 2.0], [width * 0.42, depth, 4.6, 1.1], [width, 1.2, 2.6, 2.6], [0, 2.4, 2.0, 3.0]] as const) {
    for (const [grow, tint] of [[1.12, 'rgb(233 190 135 / .55)'], [1, '#f3d09a'], [0.72, '#fadfae']] as const) {
      c.fillStyle = tint;
      c.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const wobble = 1 + 0.10 * Math.sin(a * 5 + dx) + 0.06 * Math.sin(a * 9 + dy);
        c.lineTo(dx + Math.cos(a) * rx * grow * wobble, dy + Math.sin(a) * ry * grow * wobble);
      }
      c.fill();
    }
  }
  // Sand blown on to the boards, thickest in the corners.
  for (let i = 0; i < 260; i++) {
    const side = random();
    const edge = between(0, 1) ** 2.4;
    const x = side < 0.5 ? between(0, width) : (side < 0.75 ? edge * 3.5 : width - edge * 3.5);
    const y = side >= 0.5 ? between(0, depth) : (side < 0.25 ? edge * 2.4 : depth - edge * 2.4);
    c.fillStyle = `rgb(250 219 165 / ${between(0.10, 0.34)})`;
    c.beginPath(); c.ellipse(x, y, between(0.12, 0.7), between(0.04, 0.2), between(-0.3, 0.3), 0, 7); c.fill();
  }
  return canvas;
}

/** The crew's badge: a grinning ghost in front of a sun. */
function badge(p: CanvasRenderingContext2D, x: number, y: number): void {
  p.save();
  p.translate(x, y);
  p.scale(1.12, 1.12);
  p.fillStyle = '#ffb347';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    p.beginPath();
    p.moveTo(Math.cos(a - 0.10) * 2.55, Math.sin(a - 0.10) * 2.55);
    p.lineTo(Math.cos(a) * (i % 2 ? 3.05 : 3.4), Math.sin(a) * (i % 2 ? 3.05 : 3.4));
    p.lineTo(Math.cos(a + 0.10) * 2.55, Math.sin(a + 0.10) * 2.55);
    p.fill();
  }
  p.beginPath(); p.arc(0, 0, 2.35, 0, 7); p.fill();
  p.fillStyle = '#ff6b57';
  p.beginPath(); p.arc(0, 0, 2.05, 0, 7); p.fill();
  p.fillStyle = '#fff4e2';
  p.beginPath();
  p.moveTo(-1.15, 1.35);
  p.lineTo(-1.15, -0.35);
  p.bezierCurveTo(-1.15, -2.0, 1.15, -2.0, 1.15, -0.35);
  p.lineTo(1.15, 1.35);
  p.quadraticCurveTo(0.86, 0.85, 0.575, 1.3);
  p.quadraticCurveTo(0.29, 0.85, 0, 1.3);
  p.quadraticCurveTo(-0.29, 0.85, -0.575, 1.3);
  p.quadraticCurveTo(-0.86, 0.85, -1.15, 1.35);
  p.fill();
  p.fillStyle = '#4a2f55';
  for (const s of [-1, 1]) { p.beginPath(); p.ellipse(s * 0.42, -0.45, 0.19, 0.30, 0, 0, 7); p.fill(); }
  p.beginPath(); p.moveTo(-0.5, 0.18); p.quadraticCurveTo(0, 0.85, 0.5, 0.18); p.closePath(); p.fill();
  p.restore();
}

/** Swaying palm shadows fall across the corners, from trees that stand out of view. */
function palmShade(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.uniforms.uTime = TIME;
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDeck;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeck = position.xz;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
    varying vec2 vDeck; uniform float uTime;
    float palm(vec2 p, vec2 at, float size, float phase) {
      float gust = sin(uTime * 0.9 + phase) * 0.6 + sin(uTime * 2.3 + phase * 2.1) * 0.25;
      vec2 q = (p - at - vec2(gust * 0.16, gust * 0.07)) / size;
      float r = length(q);
      if (r > 1.05) return 0.0;
      float a = atan(q.y, q.x) + phase + gust * 0.03 + r * 0.35;
      float slice = 6.28318 / 8.0;
      float k = floor(a / slice);
      float off = (fract(a / slice) - 0.5) * slice;
      float side = abs(r * sin(off));
      float len = 0.86 + 0.14 * sin(k * 2.7 + phase);
      float leaf = 0.15 * pow(max(0.0, sin(3.14159 * clamp(r / len, 0.0, 1.0))), 0.6) * (0.62 + 0.38 * fract(r * 8.0 - side * 9.0));
      float soft = 0.016 + 0.012 * r;
      return max(1.0 - smoothstep(leaf - soft, leaf + soft, side), 1.0 - smoothstep(0.07, 0.10, r));
    }`)
    .replace('#include <map_fragment>', `#include <map_fragment>
      float shade = max(max(palm(vDeck, vec2(-12.0, 6.3), 5.4, 0.4), palm(vDeck, vec2(12.6, 7.2), 5.0, 2.2)), max(palm(vDeck, vec2(-12.6, -6.6), 4.6, 4.1), palm(vDeck, vec2(11.8, -5.6), 5.0, 5.3)));
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.60, 0.80), shade * 0.85);`);
}

export function deck(halfWidth: number, halfDepth: number, maxTexture: number): THREE.Group {
  const g = new THREE.Group();
  const width = (halfWidth + 1) * 2;
  const depth = (halfDepth + 1) * 2;
  const texture = new THREE.CanvasTexture(paint(width, depth, Math.min(132, maxTexture / width)));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const boards = toon({ map: texture }, 0);
  boards.onBeforeCompile = palmShade;
  const top = new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2), boards);
  top.receiveShadow = true;
  g.add(top);
  const slab = (w: number, h: number, d: number, y: number, color: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toon({ color }, 0));
    mesh.position.y = y;
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  };
  slab(width - 0.02, 0.22, depth - 0.02, -0.12, 0x9a6a58);
  slab(width + 0.09, 0.07, depth + 0.09, -0.04, INK);
  slab(width - 0.5, 0.9, depth - 0.5, -0.65, 0x5c3f55);
  return g;
}
