import * as THREE from 'three';
import { TIME, toon } from './materials';
import { NOISE } from './noise.glsl';

/** How far the water has rushed past, in metres. Everything painted on the sea moves by it. */
export const TRAVEL = { value: 0 };

const color = (hex: number) => ({ value: new THREE.Color(hex) });

/** Open water in the same colours as the sea around the beach. `rush` draws the crests out, as they look at speed. */
export function sea(rush = true): { mesh: THREE.Mesh; reef: { value: number } } {
  const material = toon({}, 0);
  /** 0 is deep water, 1 is a shallow reef. */
  const reef = { value: 0 };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uTime: TIME, uTravel: TRAVEL, uReef: reef, uRush: { value: rush ? 1 : 0 },
      uShallow: color(0x86ecd6), uMid: color(0x2cbfd2), uDeep: color(0x1a8fd0), uFoam: color(0xffffff),
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSea;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vSea;
        uniform float uTime, uTravel, uReef, uRush;
        uniform vec3 uShallow, uMid, uDeep, uFoam;
        ${NOISE}
        vec3 seaColor() {
          float px = length(fwidth(vSea));
          vec2 p = vec2(vSea.x, vSea.y - uTravel);
          // Colour changes in soft steps, like cut paper.
          float deep = fbm(p * vec2(0.075, 0.05)) + 0.10 * noise(p * 0.4) - uReef * 0.16;
          vec3 c = mix(uShallow, uMid, 0.35 + 0.65 * smoothstep(0.30, 0.33, deep));
          c = mix(c, uDeep, 0.60 * smoothstep(0.44, 0.47, deep) + 0.40 * smoothstep(0.60, 0.63, deep));
          // Swells: long shaded bands across the way you are going.
          float swell = sin(p.y * 0.62 + sin(p.x * 0.23) * 1.6 + uTime * 0.8);
          c *= 1.0 - 0.07 * smoothstep(0.15, 0.40, swell);
          // Light on the water.
          vec2 drift = p + vec2(sin(p.y * 0.5 + uTime * 0.6), cos(p.x * 0.5 + uTime * 0.5)) * 0.22;
          float lace = web(drift * vec2(0.62, 0.40), uTime * 0.7);
          float line = smoothstep(0.045 + px * 0.4, 0.015, lace) * (1.0 - smoothstep(0.06, 0.22, px));
          // Only in patches, or the whole sea looks tiled.
          line *= smoothstep(0.52, 0.80, noise(p * vec2(0.16, 0.10) + 21.0) + uReef * 0.08);
          c = mix(c, mix(uShallow, uFoam, 0.30), line * mix(0.26, 0.42, uReef));
          // Broken white crests, drawn out by the speed.
          float crest = noise(p * vec2(3.0, 0.24) + 11.0) * (0.72 + 0.4 * noise(p * vec2(0.30, 0.12) + 40.0));
          float edge = 0.015 + px * 0.3;
          c = mix(c, mix(uShallow, uFoam, 0.55), smoothstep(0.88 - edge, 0.88 + edge, crest) * 0.7 * uRush * (1.0 - smoothstep(0.15, 0.4, px)));
          return c;
        }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = seaColor();');
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2), material);
  mesh.receiveShadow = true;
  return { mesh, reef };
}

const flatShader = (fragment: string) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { uTime: TIME },
  vertexShader: 'varying vec2 vP; varying float vSeed; void main() { vP = uv; vSeed = floor(modelMatrix[3].x); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float uTime; varying vec2 vP; varying float vSeed; ${NOISE}
    void main() { float a; ${fragment} if (a < 0.01) discard; gl_FragColor = vec4(vec3(0.96, 1.0, 1.0), a);
    #include <colorspace_fragment>
    }`,
});
/** The V of foam behind anything with an engine. It starts at the stern and trails towards +z. */
const WAKE = flatShader(`
  float x = abs(vP.x * 2.0 - 1.0), t = 1.0 - vP.y;
  float n = noise(vec2(vP.x * 9.0, t * 11.0 - uTime * 9.0));
  float px = fwidth(x) * 1.5;
  float arm = abs(x - (0.16 + 0.70 * t));
  float w = 0.17 * (1.0 - t) * (0.45 + n);
  float churn = 0.30 * (1.0 - t * 1.15) * (0.35 + n * 1.1);
  a = max(1.0 - smoothstep(w - px, w + px, arm), 1.0 - smoothstep(churn - px, churn + px, x)) * smoothstep(1.0, 0.75, t) * 0.92;`);
/** Broken foam around something the water has to go round. */
const SKIRT = flatShader(`
  vec2 q = vP * 2.0 - 1.0; float r = length(q), g = atan(q.y, q.x);
  float n = noise(vec2(cos(g), sin(g)) * 3.0 + uTime * 0.9 + vSeed);
  float px = fwidth(r) * 1.5, R = 0.70 + 0.05 * sin(uTime * 3.0 + vSeed), w = 0.05 + 0.13 * n;
  a = (1.0 - smoothstep(w - px, w + px, abs(r - R))) * 0.9;`);

export function wake(width: number, length: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length).rotateX(-Math.PI / 2).translate(0, 0.035, length / 2), WAKE);
  return mesh;
}
export function skirt(radius: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2.7, radius * 2.7).rotateX(-Math.PI / 2).translate(0, 0.03, 0), SKIRT);
  return mesh;
}
