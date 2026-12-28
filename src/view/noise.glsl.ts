/** Small noise helpers shared by the shaders. */
export const NOISE = `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 17.17)); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.03 + 7.1) * 0.3 + noise(p * 4.1 + 3.7) * 0.15; }
  /** Distance to the nearest cell wall: thin web-like lines, like light on shallow water. */
  float web(vec2 p, float t) {
    vec2 i = floor(p), f = fract(p); vec2 best = vec2(0.0); float d = 8.0;
    vec2 cell = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y); vec2 o = 0.5 + 0.42 * sin(t + 6.2831 * hash2(i + g)); vec2 r = g + o - f;
      float k = dot(r, r); if (k < d) { d = k; best = r; cell = g; }
    }
    d = 8.0;
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
      vec2 g = cell + vec2(x, y); vec2 o = 0.5 + 0.42 * sin(t + 6.2831 * hash2(i + g)); vec2 r = g + o - f;
      if (dot(best - r, best - r) > 0.0001) d = min(d, dot(0.5 * (best + r), normalize(r - best)));
    }
    return d;
  }
`;
