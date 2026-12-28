import { BOATS, CHASE, landlordOf, ramTime, THINGS, type ChaseWorld } from '../../src/sim/chase/chase';
import type { Input } from '../../src/sim/types';

/**
 * Rides like a person: it looks a few times a second and heads for the safest nearby water.
 * skill 0 mostly drifts about; skill 1 reads the water well.
 */
export function makeRider(skill: number, seed: number) {
  let s = seed * 7919 + 1;
  const random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  let held: Input = { moveX: 0, moveZ: 0, dash: false, aim: null };
  return (w: ChaseWorld): Input => {
    if (w.tick % 9 !== 0) return { ...held, dash: false };
    const p = w.player;
    if (random() > 0.45 + skill * 0.55) {
      const a = random() * Math.PI * 2;
      held = { moveX: Math.sin(a), moveZ: Math.cos(a), dash: random() < 0.12, aim: null };
      return held;
    }
    const { things, boats } = w.chase;
    const boss = landlordOf(w);
    // Close in to land on him, unless he is about to ram.
    const range = !boss || ramTime(boss) !== null ? 9 : 2;
    /** How bad it would be to be at x, z a moment from now. */
    const danger = (x: number, z: number): number => {
      let bad = Math.abs(x) * 0.02 + Math.abs(z - (boss ? Math.max(CHASE.water.front, boss.z + range) : 2.5)) * 0.05;
      if (boss) bad += Math.abs(x - boss.x) * 0.06;
      for (const t of things) {
        if (t.kind === 'coin') { if (t.z < z && z - t.z < 9) bad -= Math.max(0, 1 - Math.abs(t.x - x) / 1.2) * 0.12; continue; }
        const soon = (z - t.z) / t.speed;
        if (soon > -0.15 && soon < 1.1 && Math.abs(t.x + t.vx * soon - x) < THINGS[t.kind].radius + CHASE.radius + 0.35) bad += 3 * (1.3 - soon);
      }
      for (const b of boats) {
        if (b.kind === 'landlord') {
          const ram = ramTime(b);
          if (ram !== null && Math.abs(b.targetX - x) < BOATS.landlord.radius + 1) bad += 4;
          continue;
        }
        const soon = (z - b.z) / 12.5;
        if (b.kind === 'skiff' && soon > -0.1 && soon < 0.8 && Math.abs(b.x - x) < 1.8) bad += 3;
      }
      for (const b of w.bullets) {
        if (b.friendly) continue;
        for (const k of [6, 14, 24]) if (Math.hypot(b.x + b.vx * k - x, b.z + b.vz * k - z) < 1.15) bad += 1.6;
      }
      return bad;
    };
    let best = Infinity;
    let to = { x: 0, z: 0 };
    for (const dx of [0, -1, 1, -2.4, 2.4, -4.5, 4.5]) for (const dz of [0, -1.6, 1.6]) {
      const x = Math.min(CHASE.water.x, Math.max(-CHASE.water.x, p.x + dx));
      const z = Math.min(CHASE.water.back, Math.max(CHASE.water.front, p.z + dz));
      // Rocks on the way count too, so check halfway.
      const bad = danger(x, z) + danger((p.x + x) / 2, (p.z + z) / 2) * 0.5 + Math.abs(dx) * 0.03;
      if (bad < best) { best = bad; to = { x: x - p.x, z: z - p.z }; }
    }
    const l = Math.max(1, Math.hypot(to.x, to.z));
    // No way round: jump when it is nearly here.
    const wall = things.some((t) => t.kind !== 'coin' && p.z - t.z > 0 && (p.z - t.z) / t.speed < 0.3 && Math.abs(t.x - p.x) < THINGS[t.kind].radius + CHASE.radius + 0.1)
      || boats.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < BOATS[b.kind].radius + 2.6);
    held = { moveX: to.x / l, moveZ: to.z / l, dash: wall && random() < 0.3 + skill * 0.7, aim: null };
    return held;
  };
}
