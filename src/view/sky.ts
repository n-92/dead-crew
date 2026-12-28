import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toon } from './materials';

export const HORIZON = 0xd9f1f2;

/** 0 is a bright afternoon, 1 is sunset, 2 is night. */
export const DUSK = { value: 0 };

export function sky(): THREE.Group {
  const g = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uDusk: DUSK, uTop: { value: new THREE.Color(0x2f8fe0) }, uMid: { value: new THREE.Color(0x86d3f2) }, uLow: { value: new THREE.Color(0xfff1d2) }, uHaze: { value: new THREE.Color(HORIZON) } },
    vertexShader: 'varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uDusk; uniform vec3 uTop, uMid, uLow, uHaze; varying vec3 vP;
      void main() {
        float h = normalize(vP).y;
        vec3 c = mix(uHaze, uLow, smoothstep(0.0, 0.05, h));
        c = mix(c, uMid, smoothstep(0.04, 0.22, h));
        c = mix(c, uTop, smoothstep(0.18, 0.62, h));
        // A few broad rays fanning from the sun, very faint.
        float a = atan(vP.y + 0.05, vP.x + 0.55);
        c += vec3(1.0, 0.9, 0.7) * smoothstep(0.6, 1.0, sin(a * 22.0)) * 0.05 * smoothstep(0.5, 0.0, h);
        vec3 evening = mix(vec3(1.0, 0.44, 0.20), vec3(0.78, 0.20, 0.32), smoothstep(0.02, 0.24, h));
        evening = mix(evening, vec3(0.13, 0.08, 0.36), smoothstep(0.18, 0.62, h));
        c = mix(c, evening, min(uDusk, 1.0));
        if (uDusk > 1.0) {
          vec3 night = mix(vec3(0.30, 0.16, 0.46), vec3(0.05, 0.05, 0.22), smoothstep(0.0, 0.3, h));
          vec2 cell = vec2(atan(vP.x, -vP.z) * 38.0, h * 46.0), id = floor(cell);
          float n = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
          vec2 at = fract(cell) - vec2(0.3 + n * 0.4, 0.3 + fract(n * 7.0) * 0.4);
          night += vec3(1.0, 0.95, 0.8) * step(0.86, n) * (1.0 - smoothstep(0.04, 0.10, length(at))) * smoothstep(0.03, 0.2, h);
          c = mix(c, night, uDusk - 1.0);
        }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -10;
  g.add(dome);

  // Chunky low-poly cumulus banks along the horizon.
  const paint = toon({ color: 0xffffff, emissive: 0x8d94b8, emissiveIntensity: 0.55, fog: false }, 0);
  const banks: [number, number, number, number][] = [[-105, 15, -230, 1.5], [-32, 9, -270, 1.15], [58, 19, -250, 1.8], [140, 11, -215, 1.2], [-190, 13, -170, 1.3], [205, 16, -120, 1.4]];
  banks.forEach(([x, y, z, size], bank) => {
    const puffs: THREE.BufferGeometry[] = [];
    const count = 9;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1) - 0.5;
      const r = (11 - Math.abs(t) * 13) * (0.8 + 0.35 * Math.abs(Math.sin(i * 2.7 + bank)));
      const ball = new THREE.IcosahedronGeometry(Math.max(3, r), 2);
      ball.scale(1.25, 1, 0.7);
      ball.translate(t * 62, Math.max(0, r * 0.45 + Math.sin(i * 1.9 + bank * 2) * 2), Math.sin(i * 4.1) * 4);
      const p = ball.getAttribute('position');
      for (let k = 0; k < p.count; k++) if (p.getY(k) < 0) p.setY(k, p.getY(k) * 0.12);
      puffs.push(ball);
    }
    const mesh = new THREE.Mesh(mergeGeometries(puffs), paint);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(size);
    g.add(mesh);
  });
  return g;
}
