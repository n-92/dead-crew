/**
 * Films the game frame by frame with a bot playing, so motion can be checked closely.
 *
 *   npm run film -- <folder> [--from 18] [--for 2] [--every 1] [--lives juno,mika] [--size 1280x800] [--scale 1] [--skill 0.85] [--seed 5] [--plan charge] [--menu] [--office 2 --ghosts 1] [--night 1] [--chase 1 --sink 1] [--town tide --room 2 --plan rotten]
 *
 * The page's clock is stepped by hand at exactly 60 frames a second, so results are the same every time.
 * Needs `npm run dev` to be running.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const folder = args[0];
const flag = (name, fallback) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
const from = Number(flag('from', 18));
const length = Number(flag('for', 2));
const every = Number(flag('every', 1));
const lives = flag('lives', 'mika').split(',');
const [width, height] = flag('size', '1280x800').split('x').map(Number);
const type = flag('type', 'png');
mkdirSync(folder, { recursive: true });

const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(flag('scale', 1)) });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
page.on('console', (m) => m.type() === 'error' && !m.text().includes('503') && console.log('CONSOLE', m.text()));
// The Showdown only opens once every other level has been beaten.
if (flag('town') === 'duel') await page.addInitScript(() => localStorage.setItem('dead-crew', JSON.stringify({ best: { lives: 1, seconds: 60 }, office: 60, night: 60, chase: 60, street: 60, roofs: 60, laundry: 60, tide: 60, party: 60 })));
if (!args.includes('--guide')) await page.addInitScript(() => localStorage.setItem('dead-crew-no-guide', '1'));
await page.addInitScript(() => {
  let now = 1000;
  let queue = [];
  let seed = 7;
  performance.now = () => now;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  window.requestAnimationFrame = (f) => queue.push(f);
  // Page animations follow the same clock, one frame at a time.
  const tickStyles = () => {
    for (const a of document.getAnimations()) {
      a.pause();
      a.currentTime = (a.currentTime ?? 0) + 1000 / 60;
      const end = a.effect.getComputedTiming().endTime;
      if (Number.isFinite(end) && a.currentTime >= end) a.finish();
    }
  };
  window.stepFrame = (count = 1) => {
    for (let i = 0; i < count; i++) { now += 1000 / 60; const run = queue; queue = []; run.forEach((f) => f(now)); tickStyles(); const strip = document.getElementById('banner'); if (!strip.hidden && strip.getAnimations().length === 0) strip.hidden = true; }
  };
});
await page.route('**/api/director', (route) => route.fulfill({ status: 200, json: {} }));
await page.goto(flag('url', 'http://localhost:5191/'));
await page.waitForFunction(() => document.body.dataset.phase === 'title', null, { polling: 50, timeout: 15000 });
const gpu = await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); });
console.log(gpu);
let frame = 0;
const snap = () => page.screenshot({ path: `${folder}/${String(frame++).padStart(4, '0')}.${type}`, type, ...(type === 'jpeg' ? { quality: 92 } : {}) });
const film = async (seconds) => { for (let i = 0; i < seconds * 60; i++) { await page.evaluate(() => window.stepFrame()); if (i % every === 0) await snap(); } };

await page.evaluate(() => window.stepFrame(30));
if (args.includes('--menu')) { await film(length); await browser.close(); process.exit(); }

// The Key Office is played by the worked answers from the tests. --office 2 --ghosts 1 starts once one ghost is left in room 2.
if (args.includes('--office')) {
  await page.evaluate(async ({ who, room, ghosts }) => {
    const { ANSWERS, makeWalker } = await import('/tests/unit/office-walk.ts');
    const run = window.keyOffice;
    const tick = run.tick.bind(run);
    let world = null;
    let walk = null;
    run.tick = () => {
      if (run.world !== world) { world = run.world; walk = makeWalker(ANSWERS[run.room]); }
      tick(walk(run.world));
    };
    document.querySelectorAll('#levels button')[1].click();
    document.querySelector(`[data-character=${who}]`).click();
    for (let i = 0; i < 60 * 120 && (run.room < room - 1 || run.world.office.placed < ghosts); i++) window.stepFrame();
  }, { who: lives[0], room: Number(flag('office', 1)), ghosts: Number(flag('ghosts', 0)) });
  await page.evaluate((n) => window.stepFrame(n), Math.round(from * 60));
  await film(length);
  console.log(await page.evaluate(() => `room ${window.keyOffice.room + 1}, ${window.keyOffice.world.office.placed} ghosts left, ${window.keyOffice.phase} ${window.keyOffice.seconds.toFixed(1)}s`), `${frame} pictures`);
  await browser.close();
  process.exit();
}

// Night Shift is played by the planner from the tests. --night 2 --from 5 starts five seconds into floor 2.
if (args.includes('--night')) {
  await page.evaluate(async ({ who, floor, wait }) => {
    const { findPlan, followPlan } = await import('/tests/unit/night-walk.ts');
    const { FLOORS } = await import('/src/sim/night/floors.ts');
    const run = window.nightShift;
    const tick = run.tick.bind(run);
    let world = null;
    let next = null;
    run.tick = () => {
      if (run.world !== world) { world = run.world; next = null;
        // --wait -1 walks straight into the light, to see what being caught looks like.
        if (wait < 0) next = () => ({ moveX: 0.45, moveZ: -0.5, dash: false, aim: null });
        for (let w = wait; !next; w += 40) { const plan = findPlan(who, FLOORS[run.room], w); if (plan) next = followPlan(plan); } }
      tick(next());
    };
    document.querySelectorAll('#levels button')[2].click();
    document.querySelector(`[data-character=${who}]`).click();
    while (run.room < floor - 1) run.nextRoom();
  }, { who: lives[0], floor: Number(flag('night', 1)), wait: Number(flag('wait', 60)) });
  await page.evaluate((n) => window.stepFrame(n), Math.round(from * 60));
  await film(length);
  console.log(await page.evaluate(() => `floor ${window.nightShift.room + 1}, ${window.nightShift.phase} ${window.nightShift.seconds.toFixed(1)}s`), `${frame} pictures`);
  await browser.close();
  process.exit();
}

// The Getaway is ridden by the bot from the tests. --chase 2 --from 5 starts five seconds into part 2. --sink 1 loses that many skis first.
if (args.includes('--chase')) {
  await page.evaluate(async ({ who, part, skill, seed, sink }) => {
    const { makeRider } = await import('/tests/unit/chase-bot.ts');
    const run = window.getaway;
    const tick = run.tick.bind(run);
    const ride = makeRider(skill, seed);
    run.tick = () => {
      const { world } = run;
      if (sink > 0 && world.tick > 60 && world.player.safeTicks === 0) { sink--; world.player.hp = 1; world.chase.things.push({ id: world.nextId++, kind: 'barrel', x: world.player.x, z: world.player.z, prevX: world.player.x, prevZ: world.player.z, facing: 0, hp: 1, speed: 0, vx: 0 }); }
      tick(ride(world));
    };
    document.querySelectorAll('#levels button')[3].click();
    document.querySelector(`[data-character=${who}]`).click();
    while (run.room < part - 1) run.nextRoom();
    // --ending starts just before the end of the part. With --weak the Landlord's boat is nearly sunk too.
    window.toEnd = (weak) => {
      window.stepFrame(30);
      const { chase } = run.world;
      if (weak) { while (!chase.boats.some((b) => b.kind === 'landlord' && b.age > 200)) window.stepFrame(); chase.boats.find((b) => b.kind === 'landlord').hp = 1; } else chase.gone = chase.leg.length - 28;
    };
  }, { who: lives[0], part: Number(flag('chase', 1)), skill: Number(flag('skill', 0.9)), seed: Number(flag('seed', 5)), sink: Number(flag('sink', 0)) });
  if (args.includes('--ending')) await page.evaluate((weak) => window.toEnd(weak), args.includes('--weak'));
  await page.evaluate((n) => window.stepFrame(n), Math.round(from * 60));
  await film(length);
  console.log(await page.evaluate(() => { const r = window.getaway; return `part ${r.room + 1}, ${r.phase} ${r.seconds.toFixed(1)}s, ${r.coins} coins, hull ${r.world?.player.hp}, ${r.world?.ghosts.length} ghosts`; }), `${frame} pictures`);
  await browser.close();
  process.exit();
}

// The levels in town are played by the bots from the tests. --town tide --room 2 --from 5 starts five seconds into pier 2. --plan sets what the Landlord does, --idle stands still.
if (args.includes('--town')) {
  await page.evaluate(async ({ who, id, room, skill, seed, plan, idle }) => {
    const bots = await import('/tests/unit/level-bots.ts');
    const run = window.town[id];
    const tick = run.tick.bind(run);
    let world = null;
    let play = null;
    run.tick = () => {
      if (run.world !== world) { world = run.world; play = idle ? () => bots.STILL : bots[`${id}Bot`]({ skill, seed, ghosts: true }); }
      tick(play(run.world));
    };
    document.querySelectorAll('#levels button')[Object.keys(window.town).indexOf(id) + 1].click();
    document.querySelector(`[data-character=${who}]`).click();
    while (run.room < room - 1) run.nextRoom();
    if (plan) { run.plan = plan; run.restart(); }
  }, { who: lives[0], id: flag('town', 'street'), room: Number(flag('room', 1)), skill: Number(flag('skill', 0.95)), seed: Number(flag('seed', 5)), plan: flag('plan', null), idle: args.includes('--idle') });
  await page.evaluate((n) => window.stepFrame(n), Math.round(from * 60));
  // --until won or dead runs on to that moment.
  if (args.includes('--until')) await page.evaluate(([id, status]) => { const run = window.town[id]; for (let i = 0; i < 60 * 120 && run.world?.status !== status; i++) window.stepFrame(); }, [flag('town'), flag('until')]);
  await film(length);
  console.log(await page.evaluate((id) => { const r = window.town[id]; return `${id} ${r.room + 1}, ${r.phase} ${r.world?.status} ${r.seconds.toFixed(1)}s, chances ${r.chances?.left}, ${r.world?.ghosts.length} ghosts`; }, flag('town')), `${frame} pictures`);
  await browser.close();
  process.exit();
}

await page.evaluate(async ({ skill, seed }) => {
  const { makeBot } = await import('/tests/unit/bot.ts');
  const bot = makeBot(skill, seed);
  const session = window.deadCrew;
  const tick = session.tick.bind(session);
  session.tick = () => tick(bot(session.world));
}, { skill: Number(flag('skill', 0.85)), seed: Number(flag('seed', 5)) });

for (let life = 0; life < lives.length; life++) {
  await page.evaluate((who) => document.querySelector(`[data-character=${who}]`).click(), lives[life]);
  if (life === 0) await page.keyboard.down('KeyW');
  const plan = flag('plan', null);
  if (plan) await page.evaluate((p) => { window.deadCrew.world.tactic = p; }, plan);
  if (life === lives.length - 1) break;
  await page.evaluate(() => { for (let i = 0; i < 60 * 90 && document.body.dataset.phase === 'playing'; i++) window.stepFrame(); window.stepFrame(120); });
  console.log(`life ${life + 1} ended:`, await page.evaluate(() => `${document.body.dataset.phase} ${window.deadCrew.seconds.toFixed(1)}s`));
}
if (args.includes('--until-menu')) { await page.evaluate(() => { for (let i = 0; i < 5400 && window.deadCrew.phase === 'playing'; i++) window.stepFrame(); }); await film(length); await browser.close(); process.exit(); }
if (args.includes('--safe')) await page.evaluate(() => { window.deadCrew.world.player.hp = 99; });
await page.evaluate((n) => window.stepFrame(n), Math.round(from * 60));
if (args.includes('--weak')) await page.evaluate(() => { const boss = window.deadCrew.world.enemies.find((e) => e.kind === 'boss'); if (boss) boss.hp = 1; });
await film(length);
console.log(await page.evaluate(() => `now ${document.body.dataset.phase} ${window.deadCrew.seconds.toFixed(1)}s`), `${frame} pictures`);
await browser.close();
