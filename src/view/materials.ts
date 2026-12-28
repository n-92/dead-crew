import * as THREE from 'three';
import type { CharacterId } from '../sim/config';

/** Seconds since the page opened. Every animated shader shares this one value. */
export const TIME = { value: 0 };
/** Where the player stands, so ghosts can thin out when they overlap them. */
export const PLAYER_AT = { value: new THREE.Vector2(999, 999) };
export const INK = 0x231540;
export const SUN_FROM = new THREE.Vector3(-9, 17, 10);

/** Shadow, half-tone, light: flat steps instead of a smooth fade give the drawn look. */
const bands = new THREE.DataTexture(new Uint8Array([0, 0, 165, 255]), 4, 1, THREE.RedFormat);
bands.minFilter = bands.magFilter = THREE.NearestFilter;
bands.needsUpdate = true;

/** Toon paint with a bright rim on the sunny edge, so shapes stand off the background. */
export function toon(parameters: THREE.MeshToonMaterialParameters = {}, rim = 0.35): THREE.MeshToonMaterial {
  const material = new THREE.MeshToonMaterial({ gradientMap: bands, ...parameters });
  if (rim > 0) {
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        #if NUM_DIR_LIGHTS > 0
          float edge = 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0);
          float sunny = smoothstep(0.05, 0.25, dot(normal, directionalLights[0].direction));
          outgoingLight += (diffuseColor.rgb * 0.7 + 0.3) * smoothstep(0.60, 0.72, edge) * sunny * ${rim.toFixed(2)};
        #endif
        #include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => `rim${rim}`;
  }
  return material;
}

/** A round window cut through the boss wherever he would hide the player. x, y and radius are in screen pixels. */
export const WINDOW = { value: new THREE.Vector4(0, 0, 1, 0) };
/** Skips pixels in a fine fixed pattern, which looks see-through without any sorting trouble. */
export function withWindow<T extends THREE.Material>(material: T): T {
  const earlier = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    earlier(shader, renderer);
    shader.uniforms.uWindow = WINDOW;
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uWindow;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (uWindow.w > 0.0) {
          vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
          // The standard 4x4 ordered pattern, worked out from its 2x2 halves.
          vec2 fine = mod(cell, 2.0), wide = floor(cell / 2.0);
          float order = (4.0 * (2.0 * abs(fine.x - fine.y) + fine.y) + 2.0 * abs(wide.x - wide.y) + wide.y + 0.5) / 16.0;
          float open = uWindow.w * (1.0 - smoothstep(0.72, 1.0, distance(gl_FragCoord.xy, uWindow.xy) / uWindow.z));
          if (order < open) discard;
        }`);
  };
  material.customProgramCacheKey = () => `${key}window`;
  return material;
}

export const PAINT = toon({ vertexColors: true });
export const GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });
export const OUTLINE = new THREE.MeshBasicMaterial({ vertexColors: true });
/** Hits brighten the paint instead of turning everything white, so long fights never strobe. */
export const FLASH = toon({ vertexColors: true, emissive: 0xffb84d, emissiveIntensity: 0.6 });
export const BOSS_FLASH = withWindow(toon({ vertexColors: true, emissive: 0xffb84d, emissiveIntensity: 0.6 }));
/** The player's blink while nothing can hurt them. */
export const SAFE = toon({ vertexColors: true, emissive: 0xcfeaff, emissiveIntensity: 0.45 });
export const HURT = new THREE.MeshBasicMaterial({ color: 0xffffff });
/**
 * Fills in depth first, so a see-through body doesn't show its own insides.
 * It sits a hair further away than the body, or the two would fight over the same depth and flicker.
 */
export const DEPTH_ONLY = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 8 });

/** Ghosts are drawn in two tones of light with a glowing outline, and thin out towards the ground. */
export const GHOST_SOLID = { value: 0 };
/** Height of the ground that ghosts thin out towards. */
export const GHOST_FLOOR = { value: 0 };
const spirit = (rim: number, outline: boolean) => new THREE.ShaderMaterial({
  vertexColors: true, transparent: true, depthWrite: false,
  uniforms: { uTime: TIME, uPlayer: PLAYER_AT, uRim: { value: new THREE.Color(rim) }, uLow: { value: new THREE.Color(0x2f80f5) }, uHigh: { value: new THREE.Color(0xb9f6ff) }, uLine: { value: outline ? 1 : 0 }, uSolid: GHOST_SOLID, uFloor: GHOST_FLOOR },
  vertexShader: `
    varying vec3 vC; varying vec3 vW; varying float vUp; varying float vNear; uniform vec2 uPlayer;
    void main() {
      vC = color.rgb; vNear = smoothstep(1.2, 2.6, distance((modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz, uPlayer));
      vec4 w = modelMatrix * vec4(position, 1.0);
      vW = w.xyz; vUp = normalize(mat3(modelMatrix) * normal).y;
      vec4 seen = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * seen;
    }`,
  fragmentShader: `
    uniform float uTime, uLine, uSolid, uFloor; uniform vec3 uRim, uLow, uHigh;
    varying vec3 vC; varying vec3 vW; varying float vUp; varying float vNear;
    void main() {
      float wisp = 0.5 + 0.5 * sin(vW.y * 6.0 - uTime * 3.2 + sin(vW.x * 2.5 + uTime) * 1.3);
      float body = smoothstep(0.05, 0.85, vW.y - uFloor + wisp * 0.14);
      float value = dot(sqrt(vC), vec3(0.3, 0.55, 0.15));
      float tone = smoothstep(0.42, 0.46, value) * 0.4 + smoothstep(0.72, 0.76, value) * 0.35;
      vec3 c = mix(uLow, uHigh, tone + smoothstep(-0.6, 1.0, vUp) * 0.3);
      float alpha = mix(0.72, 1.0, uSolid);
      c = mix(c, c * 1.12 + 0.06, uSolid);
      if (uLine > 0.5) { c = mix(uRim, vec3(0.86, 0.98, 1.0), 0.75); alpha = 0.95; }
      gl_FragColor = vec4(c, alpha * body * mix(uLine > 0.5 ? 0.45 : 0.10, 1.0, vNear));
      #include <colorspace_fragment>
    }`,
});
export interface Spirit { body: THREE.Material; line: THREE.Material }
export const GHOSTS: Record<CharacterId, Spirit> = {
  juno: { body: spirit(0xffa62b, false), line: spirit(0xffa62b, true) },
  mika: { body: spirit(0x2ff0d8, false), line: spirit(0x2ff0d8, true) },
};

/** Flat, see-through copies left behind by a dash. */
export const trail = (color: number) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false });
