import * as THREE from 'three';
import { TIME, toon } from './materials';
import { NOISE } from './noise.glsl';

export const SAND_LEVEL = -1.2;

/**
 * Sand, wet sand, foam and sea in one surface. The shoreline is a formula, so foam always
 * meets the sand exactly and waves can wash up and slide back.
 */
export function ground(): THREE.Mesh {
  const material = toon({}, 0);
  const color = (hex: number) => ({ value: new THREE.Color(hex) });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uTime: TIME, uSand: color(0xf7d49a), uSandDark: color(0xe8b877), uSandLight: color(0xffe8bd), uWet: color(0xc99a68),
      uShallow: color(0x86ecd6), uMid: color(0x2cbfd2), uDeep: color(0x1a7fc4), uAbyss: color(0x1a62ad), uFoam: color(0xffffff),
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vGround;
        uniform float uTime;
        uniform vec3 uSand, uSandDark, uSandLight, uWet, uShallow, uMid, uDeep, uAbyss, uFoam;
        ${NOISE}
        /** Metres past the waterline: negative on the beach, positive out at sea. */
        float shore(vec2 p) {
          vec2 q = (p - vec2(0.0, 0.8)) / vec2(23.0, 15.6);
          float ring = pow(pow(abs(q.x), 2.6) + pow(abs(q.y), 2.6), 1.0 / 2.6);
          return (ring - 1.0) * 15.0 + (fbm(p * 0.13) - 0.5) * 5.0 + sin(p.x * 0.31) * 0.5;
        }
        vec3 groundColor(vec2 p) {
          float px = length(fwidth(p));
          float near = 1.0 - smoothstep(0.03, 0.16, px);
          float d = shore(p);
          float wander = fbm(p * 0.22 + 5.0);
          float wash = d - 0.75 * sin(uTime * 0.55 + wander * 9.0) - 0.2;

          // Sand: soft dunes, wind ripples in patches, and grains.
          float dune = fbm(p * 0.3);
          vec3 sand = mix(uSand, uSandLight, smoothstep(0.52, 0.56, dune) * 0.6);
          sand = mix(sand, uSandDark, smoothstep(0.40, 0.36, dune) * 0.35);
          float ripple = sin((p.y + 0.55 * sin(p.x * 0.7) + 0.9 * noise(p * 0.8)) * 7.0);
          sand = mix(sand, uSandDark, smoothstep(0.55, 0.8, ripple) * smoothstep(0.45, 0.6, noise(p * 0.21 + 9.0)) * 0.38 * near);
          float grain = hash(floor(p * 14.0));
          sand = mix(sand, grain > 0.5 ? uSandLight : uSandDark, step(0.955, abs(grain - 0.5) * 2.0) * 0.55 * near);
          float wetness = smoothstep(-2.6, -2.45, d + 0.5 * wander);
          sand = mix(sand, uWet, wetness * 0.55 + smoothstep(-1.3, -1.2, d + 0.6 * wander) * 0.25);

          // Sea: colour deepens in soft steps, like cut paper.
          float deep = d + (fbm(p * 0.16 + uTime * 0.02) - 0.5) * 7.0;
          vec3 sea = mix(uShallow, uMid, smoothstep(1.6, 2.1, deep) * 0.55 + smoothstep(4.2, 4.9, deep) * 0.45);
          sea = mix(sea, uDeep, smoothstep(9.0, 10.0, deep) * 0.55 + smoothstep(15.0, 16.5, deep) * 0.45);
          sea = mix(sea, uAbyss, smoothstep(24.0, 60.0, d) * 0.8);
          vec2 drift = p + vec2(sin(p.y * 0.5 + uTime * 0.6), cos(p.x * 0.5 + uTime * 0.5)) * 0.22;
          float lace = web(drift * 0.52, uTime * 0.7);
          float line = smoothstep(0.055 + px * 0.4, 0.02, lace) * (1.0 - smoothstep(0.1, 0.35, px));
          sea = mix(sea, mix(uShallow, uFoam, 0.45), line * mix(0.75, 0.16, smoothstep(1.0, 14.0, d)));
          float shade = smoothstep(0.30, 0.42, noise(p * vec2(0.35, 0.9) + vec2(uTime * 0.12, -uTime * 0.25)));
          sea *= mix(0.94, 1.0, shade);

          // Foam: a solid lip at the waterline, lace behind it, and lines rolling in from deeper water.
          float lip = 1.0 - smoothstep(0.30, 0.36 + px, wash);
          float holes = smoothstep(0.10, 0.17, web(p * 1.35 + vec2(uTime * 0.08, 0.0), uTime * 0.5));
          float trail = (1.0 - smoothstep(0.4, 2.3, wash)) * (1.0 - holes);
          float foam = max(lip, step(0.35, trail));
          for (int i = 0; i < 2; i++) {
            float k = fract(uTime * 0.075 + float(i) * 0.5 + wander * 0.35);
            float at = mix(8.5, 0.6, k);
            float thick = 0.34 * sin(k * 3.1416);
            float broken = smoothstep(0.36, 0.44, noise(p * 0.55 + float(i) * 31.0));
            foam = max(foam, (1.0 - smoothstep(thick, thick + 0.05 + px, abs(d - at + 0.4 * sin(p.x * 0.8 + p.y * 0.5)))) * broken * step(0.08, thick));
          }
          sea = mix(sea, uFoam, foam * 0.95);

          // Sun glints far out.
          vec2 cell = floor(p * vec2(0.55, 0.9)); vec2 f = fract(p * vec2(0.55, 0.9)) - 0.5;
          float twinkle = step(0.93, hash(cell)) * max(0.0, sin(uTime * 2.2 + hash(cell + 3.0) * 40.0));
          sea = mix(sea, uFoam, smoothstep(0.10, 0.06, abs(f.x) * 0.5 + abs(f.y) * 2.4) * twinkle * smoothstep(6.0, 9.0, d));

          return mix(sand, sea, smoothstep(-0.02, 0.03 + px, wash));
        }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = groundColor(vGround);');
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(700, 700).rotateX(-Math.PI / 2), material);
  mesh.position.y = SAND_LEVEL;
  mesh.receiveShadow = true;
  return mesh;
}
