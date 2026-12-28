import type { Directed, Director } from './ai/director';
import { scriptedRoom } from './ai/room-script';
import type { Moment, RoomDirection, RoomReport } from './ai/schema';
import type { Save } from './game/save';
import { store } from './game/save';
import type { Controls } from './input/controls';
import type { RoomLevel } from './levels';
import { TICKS_PER_SECOND, type CharacterId } from './sim/config';
import type { Sound } from './sound/sound';
import type { Line, Screens } from './ui/screens';
import type { Stage } from './view/stage';

const STEP = 1 / TICKS_PER_SECOND;
/** How long to celebrate a key before moving on. */
const LINGER = { room: 1.5, lost: 0.5, explained: 2.4 };
const CURTAIN = 0.26;
const HURTS = new Set(['caught', 'hurt', 'wipeout', 'bump', 'bonk', 'fellOff', 'overflow', 'fellIn', 'offBeat', 'ouch']);
/** After any of these a friend has something to say. */
const TROUBLES = new Set([...HURTS].filter((type) => type !== 'hurt'));

/** Plays any level made of rooms on screen: the same stage, sounds and controls as the fight, with its own rules. */
export class RoomMode {
  private linger = 0;
  private waiting = 0;
  /** The last question to the AI, and its answer once it is here. */
  private report: RoomReport | null = null;
  directed: Directed<RoomDirection> | null = null;
  /** What a friend says the first time something goes wrong in this room. */
  private trouble: Line | null = null;

  constructor(
    readonly level: RoomLevel, private stage: Stage, private screens: Screens, private controls: Controls, private sound: Sound, private save: Save, private director: Director,
    private isTouch: () => boolean, private onEnd: () => void, private onFinale: () => void,
  ) {}

  get run(): RoomLevel['run'] { return this.level.run; }
  private get isLast(): boolean { return this.run.room === this.run.rooms.length - 1; }
  get playing(): boolean { return this.run.phase === 'playing' || this.linger > 0; }

  start(character: CharacterId): void {
    this.linger = 0;
    this.forget();
    this.run.start(character);
    this.stage.startPlay(false, this.level.time);
    this.controls.release();
    this.controls.enabled = true;
    this.screens.showGame(this.isTouch(), this.level.id);
    this.sound.jingle('start');
    this.enterRoom();
    this.stage.focus();
  }

  restart(): void {
    if (this.run.phase !== 'playing' || this.linger > 0) return;
    // A puzzle can always do with a hint. Elsewhere, starting over by hand is no news.
    if (this.level.usePlan) this.forget();
    else this.ask('retry');
    this.open();
  }

  /** The same room again. */
  private open(lines: Line[] = []): void {
    this.run.restart();
    this.begin();
    this.screens.tell(this.run.canSkip ? [...lines.slice(0, 1), { speaker: 'juno', line: 'Tricky one. Skip it if you like.' }] : lines);
  }

  skip(): void {
    if (this.linger > 0 || !this.run.canSkip) return;
    this.forget();
    this.level.usePlan?.('standard');
    this.run.skip();
    this.afterRoom();
  }

  quit(): void {
    this.linger = 0;
    this.forget();
    this.run.quit();
    this.controls.enabled = false;
    this.onEnd();
  }

  frame(dt: number): void {
    const { run, stage, screens, sound } = this;
    // A hit pause has to run out even after the room is over, or the party never starts.
    const pace = stage.timeScale(dt);
    if (this.linger > 0) {
      if (this.linger > CURTAIN && this.linger - dt <= CURTAIN) screens.curtain();
      this.linger -= dt;
      sound.dance(run.world!.party ?? null, 1, run.world!.status === 'won');
      if (this.linger <= 0) this.moveOn();
      return;
    }
    this.waiting = Math.min(this.waiting + dt * pace, STEP * 5);
    while (this.waiting >= STEP && run.world!.status === 'running') {
      this.waiting -= STEP;
      run.tick(this.controls.read(null));
      stage.react(run.world!.events, run.world!);
      sound.react(run.world!.events);
      this.listen();
      if (run.world!.events.some((e) => HURTS.has(e.type))) screens.hurt();
      if (run.world!.events.some((e) => e.type === 'bossArrives')) sound.play('boss');
    }
    if (run.world!.status === 'won') {
      this.linger = this.isLast ? this.level.party : LINGER.room;
      sound.jingle('won');
      if (this.isLast) this.ask('finished');
      else if (!this.report || !this.level.usePlan) this.ask('next');
      screens.hint(this.level.won?.() ?? null);
    } else if (run.world!.status === 'dead') {
      if (this.report?.moment !== 'retry') this.ask('retry');
      const why = this.level.lost?.() ?? null;
      this.linger = why ? LINGER.explained : LINGER.lost;
      if (why) sound.jingle('lost');
      screens.hint(why);
    } else screens.hint(screens.talking && this.level.calm?.() ? null : this.level.hint(this.isTouch()));
    sound.dance(run.world!.party ?? null, this.blend, run.world!.status === 'won');
    const goal = this.level.goal();
    screens.pointer(goal && run.world!.status === 'running' ? stage.offScreen(goal) : null, goal?.name);
    screens.roomHud(run);
    screens.talkTick(dt);
    screens.stick(this.controls.thumb);
  }

  /** How far we are between two ticks, for smooth drawing. */
  get blend(): number { return this.run.world?.status === 'running' ? this.waiting / STEP : 1; }

  private enterRoom(lines: Line[] = []): void {
    const { rooms } = this.run;
    const room = rooms[this.run.room]!;
    this.begin();
    this.screens.banner(this.run.room === 0 ? this.level.opening : room.name, `${this.level.part} ${this.run.room + 1} of ${rooms.length}`);
    if (room.tip) lines.push({ speaker: this.run.room % 2 ? 'mika' : 'juno', line: room.tip });
    this.screens.tell(lines);
  }

  private begin(): void {
    this.level.watch.begin();
    this.waiting = 0;
    this.controls.release();
    this.sound.play(this.level.music);
    this.screens.hint(null);
    this.screens.roomHud(this.run);
  }

  /** After the celebration, or after the last chance is gone. */
  private moveOn(): void {
    if (this.run.world!.status === 'dead') { this.linger = 0; this.open(this.answer()); return; }
    // His plan has to be known before the next room is laid out. After the last one, the words wait for the menu.
    const lines = this.isLast ? [] : this.answer();
    this.run.nextRoom();
    this.afterRoom(lines);
  }

  private forget(): void { this.report = this.directed = this.trouble = null; }

  /** Asks how to react to what just happened. The game never waits for the answer. */
  private ask(moment: Moment): void {
    const asked = this.report = this.level.watch.report(moment);
    this.directed = null;
    void this.director.askRoom(asked).then((answer) => {
      // Too late if something else has happened since.
      if (this.report !== asked) return;
      this.directed = answer;
      if (answer.source === 'ai') {
        // Fetched now, so the voices are there when the words are.
        const { banter, taunt, trouble } = answer.direction;
        const soon: Line[] = moment === 'finished' ? banter : [...(moment === 'next' ? [] : banter.slice(0, 1)), { speaker: 'boss', line: taunt }, trouble];
        for (const { speaker, line } of soon) this.sound.ready(speaker, line);
      }
      if (moment === 'finished') { if (!this.playing) this.onFinale(); }
      // Nothing in a puzzle depends on the answer, so a late one is still welcome.
      else if (!this.level.usePlan && this.linger <= 0) this.screens.follow(this.answer());
    });
  }

  /** Takes up the answer: sets the Landlord's plan and returns what to say. Written lines step in for a late one. */
  private answer(): Line[] {
    const { report } = this;
    if (!report || (!this.directed && !this.level.usePlan)) return [];
    const { direction, source } = this.directed ?? { direction: scriptedRoom(report), source: 'script' as const };
    const live = source === 'ai';
    const notice = this.level.usePlan?.(direction.plan) ?? '';
    const [first] = direction.banter;
    this.forget();
    this.trouble = { ...direction.trouble, live };
    const taunt: Line = { speaker: 'boss', line: direction.taunt, notice, live };
    if (report.moment === 'help') return [{ ...first!, live }];
    return report.moment === 'retry' ? [{ ...first!, live }, taunt] : [taunt];
  }

  /** Watches for moments worth a word, or worth asking about early. */
  private listen(): void {
    const { watch } = this.level;
    const world = this.run.world!;
    watch.watch();
    if (world.status !== 'running') return;
    if (this.trouble && world.events.some((e) => TROUBLES.has(e.type))) { this.screens.tell([this.trouble]); this.trouble = null; }
    // The last chance is gone, and the scene that follows is short, so ask now.
    if (this.run.chances?.left === 0 && world.events.some((e) => e.type === 'caught')) this.ask('retry');
    // Dropping the deed again means the end is not that near after all.
    if (this.report?.moment === 'next' && this.level.usePlan && !watch.nearlyDone()) this.forget();
    if (!this.report && !this.isLast && watch.nearlyDone()) this.ask('next');
    if (!this.report && watch.needsHelp()) this.ask('help');
  }

  private afterRoom(lines: Line[] = []): void {
    if (this.run.phase === 'playing') { this.enterRoom(lines); return; }
    this.controls.enabled = false;
    // Only a full run counts as a record.
    const { id } = this.level;
    const best = this.save[id];
    const score = this.level.score();
    if (this.run.skipped === 0 && (best === null || this.level.beats(score, best))) {
      this.save[id] = score;
      store(this.save);
    }
    this.onEnd();
  }
}
