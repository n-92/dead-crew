import { Director, type Directed } from './ai/director';
import { FIRST_LINES, scripted } from './ai/script';
import type { Direction, Report } from './ai/schema';
import { duelIsOpen, isBetter, load, remember, store } from './game/save';
import { Session } from './game/session';
import { blockParty, getaway, highTide, keyOffice, laundromat, movingDay, nightShift, rooftops, showdown } from './levels';
import type { RoomLevel } from './levels';
import { RoomMode } from './room-mode';
import { Controls } from './input/controls';
import { BOSS, CHARACTER_IDS, ENEMIES, TACTICS, TICKS_PER_SECOND, type CharacterId } from './sim/config';
import { angleTo } from './sim/geometry';
import { bossOf } from './sim/world';
import { Sound } from './sound/sound';
import { setUpCredits } from './ui/credits';
import { Guide } from './ui/guide';
import { levelName, Screens } from './ui/screens';
import { showStart } from './ui/start';
import { Cast } from './view/models';
import { Stage } from './view/stage';

const STEP = 1 / TICKS_PER_SECOND;
/** A pause after each life, so the player sees what happened before the menu. */
const LINGER = { nextLife: 2.0, lost: 2.0, won: 4.6 };
/** The curtain starts closing this long before the menu, so the change of scene happens behind it. */
const CURTAIN = 0.26;
const MAX_STEPS_PER_FRAME = 5;

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const cast = await Cast.load().catch((error: unknown) => {
  document.getElementById('message')!.textContent = 'The game couldn’t load. Check your connection and reload the page.';
  throw error;
});
const stage = new Stage(canvas, cast);
const director = new Director();
const session = new Session();
const sound = new Sound();
const save = load();
let touch = matchMedia('(pointer: coarse)').matches;
let paused = false;
let moved = false;
let linger = 0;
let waiting = 0;
let last = performance.now();

/** What the crew will say next, and the report it answers. `directed` is null while the AI is thinking. */
let report: Report | null = null;
let directed: Directed | null = null;
let lines: Pick<Direction, 'bossArrives' | 'lowHealth' | 'bossAngry'> = FIRST_LINES;
/** Whether those lines were written by the AI just now, rather than recorded beforehand. */
let live = false;
const said = new Set<keyof typeof lines>();

const controls = new Controls(canvas, document.getElementById('dash')!, () => { touch = true; });
/** Listens first, so the bubbles are aimed at where the characters end up. */
addEventListener('resize', () => { if (!screens.away) stage.fitLineup(screens.free()); });
const faces = stage.faces();
const screens = new Screens(faces, pick, (id) => stage.highlight(id), () => stage.heads(), sound);
// Words that arrive late can make the menu taller. Whatever happens to it, the characters keep clear of it.
const menuSize = new ResizeObserver(() => { if (!screens.away) stage.fitLineup(screens.free()); });
for (const part of document.querySelectorAll('#menu > header, #menu > footer')) menuSize.observe(part);
setUpCredits(faces, (who, names) => stage.pictures(who, names), () => screens.quiet());
const guide = new Guide((who, names) => stage.pictures(who, names));
/** Tests and the filming tool go straight into the level. The built game ignores this. */
const guided = !(import.meta.env.DEV && localStorage.getItem('dead-crew-no-guide'));
const mode = (level: RoomLevel) => new RoomMode(level, stage, screens, controls, sound, save, director, () => touch, endRooms, () => screens.finale(rooms.directed));
const modes = { office: mode(keyOffice()), night: mode(nightShift()), chase: mode(getaway()),
  street: mode(movingDay()), roofs: mode(rooftops()), laundry: mode(laundromat()), tide: mode(highTide()), party: mode(blockParty()), duel: mode(showdown()) };
/** Whichever level made of rooms was started last. Only one is ever playing. */
let rooms: RoomMode = modes.office;

/** A character was chosen. The first stage of every level starts with a look at the buttons. */
function pick(character: CharacterId): void {
  if (session.phase === 'playing' || linger > 0 || rooms.playing || guide.open) return;
  if (screens.level === 'duel' && !duelIsOpen(save)) return;
  sound.unlock();
  director.wake();
  if (!guided || session.phase === 'nextLife') { begin(character); return; }
  screens.quiet();
  guide.show(screens.level, levelName(screens.level), character, touch, () => begin(character));
}

function begin(character: CharacterId): void {
  if (screens.level !== 'fight' && session.phase !== 'nextLife') {
    report = directed = null;
    rooms = modes[screens.level];
    rooms.start(character);
    document.body.dataset.phase = 'playing';
    return;
  }
  if (session.phase !== 'nextLife') { save.attempts++; store(save); }
  const direction = directed?.direction ?? (report && scripted(report));
  live = directed?.source === 'ai';
  const again = session.phase === 'nextLife';
  // A new attempt always starts with the plain fight. The boss only adapts within an attempt.
  stage.startPlay(!again);
  session.start(character, again && direction ? direction.plan : 'standard');
  lines = direction ?? FIRST_LINES;
  if (live) for (const l of [lines.bossArrives, lines.lowHealth, lines.bossAngry]) sound.ready(l.speaker, l.line);
  report = directed = null;
  said.clear();
  sound.jingle('start');
  sound.play('fight');
  waiting = 0;
  controls.release();
  controls.enabled = true;
  screens.showGame(touch);
  if (again && direction) screens.say('boss', direction.taunt, TACTICS[direction.plan].notice, live);
  stage.focus();
  document.body.dataset.phase = session.phase;
}

function sayOnce(moment: keyof typeof lines): void {
  if (said.has(moment)) return;
  said.add(moment);
  screens.say(lines[moment].speaker, lines[moment].line, '', live);
}

function commentate(): void {
  const world = session.world!;
  if (world.status !== 'running') return;
  const boss = bossOf(world);
  if (world.events.some((e) => e.type === 'bossArrives')) {
    if (session.life === 1) screens.banner('The Landlord', 'He wants the rent. All of it.');
    sound.play('boss');
    sayOnce('bossArrives');
  }
  if (world.player.hp === 1) sayOnce('lowHealth');
  if (boss && boss.hp < ENEMIES.boss.hp * BOSS.angryBelow) sayOnce('bossAngry');
}

/** Ask as soon as the life ends, so the answer is often ready when the menu opens. */
function askDirector(): void {
  if (session.phase !== 'nextLife') { remember(save, { won: session.phase === 'won', bossLeft: session.bossLeft }); store(save); }
  const asked = report = session.report(save);
  directed = null;
  void director.ask(asked).then((answer) => {
    // Too late if the player has already moved on.
    if (report !== asked) return;
    directed = answer;
    if (answer.source === 'ai') for (const l of [...answer.direction.banter, { speaker: 'boss' as const, line: answer.direction.taunt }]) sound.ready(l.speaker, l.line);
    if (linger <= 0) screens.scene(directed, session);
  });
}

function finishLife(): void {
  controls.enabled = false;
  sound.play(session.phase === 'nextLife' ? 'menu' : 'title');
  stage.showLineup({
    ghosts: session.phase === 'lost' ? [] : session.past.map((r) => r.character),
    mood: session.phase === 'won' ? 'won' : session.phase === 'lost' ? 'lost' : 'ready',
  });
  let isBest = false;
  if (session.phase === 'won') {
    const result = { lives: session.life, seconds: session.seconds };
    isBest = isBetter(result, save.best);
    if (isBest) { save.best = result; store(save); }
  }
  screens.showMenu(session, save, isBest);
  stage.fitLineup(screens.free());
  screens.scene(directed, session);
  document.body.dataset.phase = session.phase;
}

/** Back to the menu from a level made of rooms, whether it was finished or not. */
function endRooms(): void {
  const won = rooms.run.phase === 'won';
  sound.play('title');
  stage.showLineup({ ghosts: [], mood: won ? 'won' : 'ready' });
  screens.showRooms(rooms.level.id, rooms.run, save);
  stage.fitLineup(screens.free());
  if (won) screens.finale(rooms.directed);
  document.body.dataset.phase = won ? 'won' : 'title';
}

function setPaused(on: boolean): void {
  if (on === paused || (on && session.phase !== 'playing' && !rooms.playing)) return;
  paused = on;
  controls.release();
  screens.paused(on);
  if (!on) stage.focus();
}

function advance(dt: number): void {
  waiting = Math.min(waiting + dt, STEP * MAX_STEPS_PER_FRAME);
  while (waiting >= STEP && session.phase === 'playing') {
    waiting -= STEP;
    const pointer = controls.aimingAt;
    const target = pointer && stage.pointAt(pointer.x, pointer.y);
    const input = controls.read(target ? angleTo(session.world!.player, target) : null);
    if (input.moveX || input.moveZ) moved = true;
    session.tick(input);
    stage.react(session.world!.events, session.world!);
    sound.react(session.world!.events);
    commentate();
    if (session.world!.events.some((e) => e.type === 'hurt')) screens.hurt();
  }
  if (session.phase !== 'playing') {
    linger = LINGER[session.phase as keyof typeof LINGER];
    screens.hush();
    askDirector();
    sound.jingle(session.phase as 'nextLife' | 'won' | 'lost');
  }
}

function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (rooms.playing) {
    if (!paused) rooms.frame(dt);
  } else if (linger > 0) {
    if (linger > CURTAIN && linger - dt <= CURTAIN) screens.curtain();
    linger -= dt;
    if (linger <= 0) finishLife();
  } else if (session.phase === 'playing' && !paused) {
    advance(dt * stage.timeScale(dt));
    screens.hud(session);
    screens.talkTick(dt);
    screens.stick(controls.thumb);
    screens.hint(moved ? null : touch ? 'Drag anywhere to move' : 'Move with WASD or the arrow keys');
  }
  sound.tick(paused);
  stage.holdMops(screens.level === 'duel');
  if (rooms.playing) stage.draw(rooms.run.world, rooms.blend, paused ? 0 : dt, now / 1000);
  else stage.draw(session.world, session.phase === 'playing' ? waiting / STEP : 1, paused ? 0 : dt, now / 1000);
  requestAnimationFrame(frame);
}

document.getElementById('resume')!.addEventListener('click', () => setPaused(false));
document.getElementById('restart')!.addEventListener('click', () => { rooms.restart(); stage.focus(); });
document.getElementById('skip')!.addEventListener('click', () => { rooms.skip(); stage.focus(); });
document.getElementById('leave')!.addEventListener('click', () => rooms.quit());
document.getElementById('mute')!.addEventListener('click', () => {
  sound.muted = save.muted = !save.muted;
  if (save.muted) sound.hush();
  store(save);
  screens.mute(save.muted);
  if ((session.phase === 'playing' || rooms.playing) && !paused) stage.focus();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' || e.code === 'KeyP') setPaused(!paused);
  if (e.code === 'KeyR' && rooms.playing && !paused && !e.repeat) rooms.restart();
  const choice = CHARACTER_IDS[Number(e.key) - 1];
  if (choice && !e.repeat) pick(choice);
});

sound.muted = save.muted;
// Browsers keep a page silent until it is clicked or a key is pressed, so the music starts right then.
for (const type of ['pointerdown', 'pointerup', 'click', 'keydown']) addEventListener(type, () => sound.unlock(), { capture: true });
screens.mute(save.muted);
director.wake();
screens.showMenu(session, save, false);
stage.showLineup({ ghosts: [], mood: 'ready' });
stage.fitLineup(screens.free());
document.body.dataset.phase = session.phase;
if (guided && !save.muted) {
  const close = showStart(touch, () => document.querySelector<HTMLElement>('#cards button')!.focus({ preventScroll: true }));
  // Some browsers trust a page they know well. There the music starts by itself, and nobody has to click.
  sound.unlock();
  setTimeout(() => { if (sound.running) close(); }, 150);
}
if (import.meta.env.DEV) Object.assign(window, { deadCrew: session, stage, keyOffice: modes.office.run, nightShift: modes.night.run, getaway: modes.chase.run, town: Object.fromEntries(Object.entries(modes).map(([id, { run }]) => [id, run])) });
requestAnimationFrame(frame);
