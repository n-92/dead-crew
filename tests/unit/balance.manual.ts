import { TACTIC_IDS } from '../../src/sim/config';
import { playAttempt } from './bot';
for (const skill of [0, 0.3, 0.6, 0.85, 1]) for (const picks of [['juno'], ['mika'], ['mika', 'juno']] as const) {
  const r = Array.from({ length: 60 }, (_, i) => playAttempt(skill, i + 1, [...picks]));
  const wins = r.filter((x) => x.won);
  const avg = (n: number[]) => (n.reduce((a, b) => a + b, 0) / (n.length || 1)).toFixed(1);
  console.log(`skill ${skill} ${picks.join('+').padEnd(9)} win ${(wins.length / r.length * 100).toFixed(0)}%  by life ${[1, 2, 3].map((l) => wins.filter((w) => w.lives === l).length).join('/')}  life1 ${avg(r.map((x) => x.lifeSeconds[0]!))}s  attempt ${avg(r.map((x) => x.lifeSeconds.reduce((a, b) => a + b, 0)))}s  lost with boss at ${avg(r.filter((x) => !x.won).map((x) => x.bossLeft * 100))}%  stuck ${r.filter((x) => x.stuck).length}`);
}

console.log('\nWin rate when the boss uses one plan for lives 2 and 3 (mika+juno)');
for (const plan of TACTIC_IDS) {
  const rates = [0.3, 0.6, 0.85].map((skill) => {
    const r = Array.from({ length: 100 }, (_, i) => playAttempt(skill, i + 1, ['mika', 'juno'], plan));
    return `${Math.round(r.filter((x) => x.won).length)}%`.padStart(5);
  });
  console.log(plan.padEnd(9), 'skill .3/.6/.85:', ...rates);
}
