import { Watcher } from '../ai/watcher';
import type { Report } from '../ai/schema';
import { ENEMIES, LIVES, TICKS_PER_SECOND, type CharacterId, type TacticId } from '../sim/config';
import type { Input, Recording, World } from '../sim/types';
import { bossOf, createWorld, step } from '../sim/world';
import type { Save } from './save';

export type Phase = 'title' | 'playing' | 'nextLife' | 'won' | 'lost';

/** One attempt at the boss: up to three lives, each leaving a ghost behind. */
export class Session {
  phase: Phase = 'title';
  world: World | null = null;
  past: Recording[] = [];
  /** Lowest share of boss health left in this attempt. 1 means it was never hurt. */
  bossLeft = 1;
  private watcher = new Watcher();

  get livesLeft(): number { return LIVES - this.past.length; }
  /** Which life this is, counting from 1. */
  get life(): number { return this.past.length + 1; }
  get seconds(): number { return (this.world?.tick ?? 0) / TICKS_PER_SECOND; }

  start(character: CharacterId, tactic: TacticId = 'standard'): void {
    if (this.phase === 'playing') return;
    if (this.phase !== 'nextLife') { this.past = []; this.bossLeft = 1; }
    this.world = createWorld(character, this.past, tactic);
    this.watcher = new Watcher();
    this.phase = 'playing';
  }

  tick(input: Input): void {
    if (this.phase !== 'playing' || !this.world) return;
    step(this.world, input);
    this.watcher.watch(this.world);
    const boss = bossOf(this.world);
    if (boss) this.bossLeft = Math.min(this.bossLeft, Math.max(0, boss.hp / ENEMIES.boss.hp));
    if (this.world.status === 'won') { this.bossLeft = 0; this.phase = 'won'; }
    if (this.world.status === 'dead') {
      this.past.push(this.world.recording);
      this.phase = this.livesLeft > 0 ? 'nextLife' : 'lost';
    }
  }

  /** What the AI director gets to see about the life that just ended. */
  report(save: Save): Report {
    return {
      ...this.watcher.summary(this.world!),
      outcome: this.phase === 'won' ? 'won' : this.phase === 'lost' ? 'attemptLost' : 'lifeLost',
      ghosts: this.past.map((r) => r.character),
      livesLeft: this.livesLeft,
      bossHealthLeft: Math.round(this.bossLeft * 100) / 100,
      attempts: save.attempts,
      wins: save.recent.filter((o) => o.won).length,
      recentAttempts: save.recent.map((o) => ({ won: o.won, bossLeft: Math.round(o.bossLeft * 100) / 100 })),
    };
  }
}
