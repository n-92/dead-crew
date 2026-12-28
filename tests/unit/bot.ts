import { choosePlan } from '../../src/ai/script';
import { load } from '../../src/game/save';
import { ARENA, ENEMIES, type CharacterId, type TacticId } from '../../src/sim/config';
import type { Input, World } from '../../src/sim/types';
import { Session } from '../../src/game/session';

/** skill 0 wanders; skill 1 dodges well. It only reacts every few ticks, like a person. */
export function makeBot(skill: number, seed: number) {
  let s = seed * 7919 + 1;
  const random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  let held: Input = { moveX: 0, moveZ: 0, dash: false, aim: null };
  return (w: World): Input => {
    if (w.tick % 12 !== 0) return { ...held, dash: false };
    if (random() > 0.35 + skill * 0.6) {
      const a = random() * Math.PI * 2;
      held = { moveX: Math.sin(a), moveZ: Math.cos(a), dash: random() < 0.1, aim: null };
      return held;
    }
    const p = w.player;
    let x = -p.x * 0.05, z = -p.z * 0.09, close = false;
    const avoid = (o: { x: number; z: number }, reach: number, weight: number) => {
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz) || 0.01;
      if (d > reach) return;
      x += (dx / d) * weight * (1 - d / reach + 0.1); z += (dz / d) * weight * (1 - d / reach + 0.1);
      if (d < 1.4) close = true;
    };
    for (const e of w.enemies) avoid(e, ENEMIES[e.kind].radius + 3.5, e.kind === 'boss' ? 2.5 : 1.5);
    for (const b of w.bullets) if (!b.friendly) avoid({ x: b.x + b.vx * 15, z: b.z + b.vz * 15 }, 2.5, 1.5);
    if (Math.abs(p.x) > ARENA.halfWidth - 1.5) x -= Math.sign(p.x);
    if (Math.abs(p.z) > ARENA.halfDepth - 1.5) z -= Math.sign(p.z);
    // Drift towards the nearest robot when nothing is close, so short-range guns can fire.
    const e = w.enemies[w.enemies.length - 1];
    if (e && !close) { const d = Math.hypot(e.x - p.x, e.z - p.z) || 1; x += ((e.x - p.x) / d) * 0.35; z += ((e.z - p.z) / d) * 0.35; }
    const l = Math.hypot(x, z) || 1;
    held = { moveX: x / l, moveZ: z / l, dash: close && random() < skill, aim: null };
    return held;
  };
}

export function playAttempt(skill: number, seed: number, picks: CharacterId[], plan: TacticId | 'adapts' = 'adapts') {
  const save = load();
  // As in the game: the first life is plain, then the boss changes his plan.
  let tactic: TacticId = 'standard';
  const session = new Session();
  const bot = makeBot(skill, seed);
  const lifeSeconds: number[] = [];
  const bossLeft: number[] = [];
  for (let i = 0; i < 3 && session.phase !== 'won'; i++) {
    session.start(picks[i % picks.length]!, tactic);
    while (session.phase === 'playing' && session.world!.tick < 60 * 180) session.tick(bot(session.world!));
    lifeSeconds.push(Math.round(session.seconds));
    bossLeft.push(session.bossLeft);
    if (session.phase === 'playing') break;
    tactic = plan === 'adapts' ? choosePlan(session.report(save)) : plan;
  }
  return { won: session.phase === 'won', lives: lifeSeconds.length, lifeSeconds, bossLeft: session.bossLeft, stuck: session.phase === 'playing' };
}
