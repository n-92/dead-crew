import { ENEMIES, TICKS_PER_SECOND, type EnemyKind } from '../sim/config';
import { distance } from '../sim/geometry';
import type { World } from '../sim/types';
import { bossOf } from '../sim/world';
import type { Report } from './schema';

/** Quietly notes how one life is being played, so the crew and the boss can react to it. */
export class Watcher {
  private hits: Record<EnemyKind, number> = { roller: 0, popper: 0, boss: 0 };
  private lastHit: EnemyKind | 'none' = 'none';
  private dashes = 0;
  private broken = 0;
  private stillTicks = 0;
  private ghostTicks = 0;
  private bossTicks = 0;
  private bossDistance = 0;

  watch(world: World): void {
    const p = world.player;
    for (const e of world.events) {
      if (e.type === 'hurt') { this.hits[e.by]++; this.lastHit = e.by; }
      if (e.type === 'dash') this.dashes++;
      if (e.type === 'broken') this.broken++;
    }
    if (Math.hypot(p.x - p.prevX, p.z - p.prevZ) < 0.01) this.stillTicks++;
    if (world.ghosts.some((g) => distance(g, p) < 2.5)) this.ghostTicks++;
    const boss = bossOf(world);
    if (boss) { this.bossTicks++; this.bossDistance += Math.max(0, distance(boss, p) - ENEMIES.boss.radius); }
  }

  summary(world: World) {
    const ticks = Math.max(1, world.tick);
    return {
      playedAs: world.player.character,
      secondsAlive: Math.round(world.tick / TICKS_PER_SECOND),
      knockedOutBy: world.status === 'dead' ? this.lastHit : 'none',
      hitsTaken: { ...this.hits },
      dashes: this.dashes,
      robotsBroken: this.broken,
      averageBossDistance: this.bossTicks ? Math.round((this.bossDistance / this.bossTicks) * 10) / 10 : null,
      timeStandingStill: Math.round((this.stillTicks / ticks) * 100) / 100,
      timeBesideGhosts: Math.round((this.ghostTicks / ticks) * 100) / 100,
      currentPlan: world.tactic,
    } satisfies Partial<Report>;
  }
}
