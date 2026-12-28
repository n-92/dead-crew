import { ChaseRun } from '../game/chase-run';
import { DuelRun } from '../game/duel-run';
import { NightRun } from '../game/night-run';
import { PartyRun } from '../game/party-run';
import type { RoomRun } from '../game/room-run';
import type { RoomLevel } from '../levels';
import type { Session } from '../game/session';
import { GHOSTS_OUT } from '../sim/indoors';
import { duelIsOpen, LEVELS_BEFORE_DUEL, levelsBeaten, type Save } from '../game/save';
import { CHARACTER_IDS, CHARACTERS, ENEMIES, LIVES, TACTICS, type CharacterId } from '../sim/config';
import { partTicks } from '../sim/party/party';
import { PARTS } from '../sim/party/songs';
import { bossOf } from '../sim/world';
import type { Directed } from '../ai/director';
import type { RoomDirection } from '../ai/schema';
import type { Faces, Speaker } from '../view/stage';

const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const lives = (n: number) => (n === 1 ? '1 life' : `${n} lives`);
/** Only claim it was close when it really was. */
const CLOSE_CALL = 0.15;
const NAMES: Record<Speaker, string> = { juno: CHARACTERS.juno.name, mika: CHARACTERS.mika.name, boss: 'The Landlord' };
const GHOST = '<path d="M2 21V9.5a8 8 0 0 1 16 0V21l-2.7-2.5L12.7 21 10 18.5 7.3 21l-2.6-2.5z"/><ellipse cx="7" cy="9.5" rx="1.3" ry="2.2" style="fill:#231540;stroke:none"/><ellipse cx="13" cy="9.5" rx="1.3" ry="2.2" style="fill:#231540;stroke:none"/>';
/** A voice that has not started after this many seconds is not coming. */
const TOO_LATE = 2.6;
const wait = (seconds: number) => new Promise<void>((done) => setTimeout(done, seconds * 1000));
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** Something said during play. `live` marks words the AI has just written, whose voice comes from the server. */
export interface Line { speaker: Speaker; line: string; notice?: string; live?: boolean }

type Rooms = RoomLevel['id'];
export type Level = 'fight' | Rooms;
interface About { name: string; pitches: Record<CharacterId, string> }
interface RoomsAbout extends About {
  /** What the big button does, what a stage is called, and what is shouted at the end. */
  button: string; stage: string; ending: string;
  /** What was finished, before the time it took. */
  done: string;
}
const LOCK = '<svg viewBox="0 0 16 18" aria-hidden="true"><path d="M4 8V5.5a4 4 0 0 1 8 0V8"/><rect x="1.5" y="8" width="13" height="9" rx="2.5"/></svg>';
const FEET = { juno: 'Steady feet.', mika: 'Faster feet.' };
const LEVELS: { fight: About } & Record<Rooms, RoomsAbout> = {
  fight: { name: 'The Landlord', pitches: { juno: CHARACTERS.juno.pitch, mika: CHARACTERS.mika.pitch } },
  office: { name: 'The Key Office', pitches: FEET,
    button: 'Hold: ghost', stage: 'room', ending: 'Unlocked!', done: 'All 4 rooms' },
  night: { name: 'Night Shift', pitches: { juno: 'Quiet feet.', mika: 'Quick, quiet feet.' },
    button: 'Hold: ghost', stage: 'floor', ending: 'Got away!', done: 'Three deeds' },
  chase: { name: 'The Getaway', pitches: { juno: 'Quicker ski, close shots.', mika: 'Long shots.' },
    button: 'Jump', stage: 'part', ending: 'Got him!', done: '' },
  street: { name: 'Moving Day', pitches: FEET,
    button: 'Hold: ghost', stage: 'street', ending: 'Moved out!', done: 'Every box' },
  roofs: { name: 'The Rooftops', pitches: { juno: 'Steady jumps.', mika: 'Longer jumps.' },
    button: 'Jump', stage: 'block', ending: 'Top of the town!', done: 'All three blocks' },
  laundry: { name: 'The Laundromat', pitches: FEET,
    button: 'Throw', stage: 'load', ending: 'All clean!', done: 'All three loads' },
  tide: { name: 'High Tide', pitches: FEET,
    button: 'Hold: ghost', stage: 'pier', ending: 'Still afloat!', done: 'Everything saved' },
  party: { name: 'Block Party', pitches: { juno: 'Big moves.', mika: 'Quick moves.' },
    button: 'Dash', stage: 'song', ending: 'What a party!', done: '' },
  duel: { name: 'The Showdown', pitches: { juno: 'Big mop. Hits harder.', mika: 'Quick broom. Hits faster.' },
    button: 'Hit', stage: 'round', ending: 'Town’s yours!', done: 'All three rounds' },
};

export const levelName = (level: Level): string => LEVELS[level].name;

export class Screens {
  /** Which level the character cards will start. */
  level: Level = 'fight';
  private drawn = '';
  private talkFor = 0;
  private queue: Line[] = [];
  /** The bubble on screen, until it has been said aloud. */
  private unsaid: Line | null = null;
  private spoken: Line | null = null;
  /** True once the voice of the bubble on screen has started. */
  private speaking = false;
  /** Goes up when the menu's lines change, so the old ones stop being read out. */
  private reading = 0;
  /** True while the menu is put away. */
  get away(): boolean { return Boolean(el('menu').hidden); }
  get talking(): boolean { return this.talkFor > 0; }

  constructor(private faces: Faces, onPick: (id: CharacterId) => void, onLook: (id: CharacterId) => void, private heads: () => Partial<Record<Speaker, number>>,
    private voice: { say(speaker: Speaker, line: string, live?: boolean): Promise<number>; hush(): void }) {
    addEventListener('resize', () => this.pointBubbles());
    CHARACTER_IDS.forEach((id) => {
      const c = CHARACTERS[id];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'card';
      card.dataset.character = id;
      card.style.setProperty('--tint', `#${c.color.toString(16).padStart(6, '0')}`);
      const name = document.createElement('strong');
      name.textContent = c.name;
      const pitch = document.createElement('span');
      pitch.textContent = c.pitch;
      card.append(name, pitch);
      for (const type of ['focus', 'pointerenter']) card.addEventListener(type, () => onLook(id));
      card.addEventListener('click', () => onPick(id));
      el('cards').append(card);
    });
  }

  /**
   * One slim row of round stamps above the cards: a number, a star once beaten, or a lock. The name of the
   * chosen one is written beside them. Choosing one changes the cards, and a card still starts the game.
   */
  private showLevels(save: Save): void {
    const caption = (id: Level) => {
      const count = document.createElement('small');
      if (id === 'duel' && !duelIsOpen(save)) count.textContent = `${levelsBeaten(save)} of ${LEVELS_BEFORE_DUEL} ★`;
      el('level-name').replaceChildren(LEVELS[id].name, count);
    };
    caption(this.level);
    el('levels').onpointerleave = () => caption(this.level);
    el('stamps').replaceChildren(...(Object.keys(LEVELS) as Level[]).map((id, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-pressed', String(id === this.level));
      const beaten = id === 'fight' ? save.best !== null : save[id] !== null;
      const locked = id === 'duel' && !duelIsOpen(save);
      button.classList.toggle('done', beaten);
      const mark = document.createElement('i');
      mark.setAttribute('aria-hidden', 'true');
      if (locked) mark.innerHTML = LOCK; else mark.textContent = beaten ? '★' : String(i + 1);
      const name = document.createElement('span');
      name.className = 'sr';
      name.textContent = `${LEVELS[id].name}${beaten ? ', beaten' : locked ? `, locked, ${levelsBeaten(save)} of ${LEVELS_BEFORE_DUEL} beaten` : ''}`;
      button.append(mark, name);
      // Looking is enough to read a name.
      button.addEventListener('pointerenter', () => caption(id));
      button.addEventListener('focus', () => caption(id));
      button.addEventListener('blur', () => caption(this.level));
      if (id === 'duel') {
        button.id = 'showdown';
        button.classList.toggle('fresh', !locked && !beaten);
      }
      if (locked) {
        button.classList.add('locked');
        button.setAttribute('aria-disabled', 'true');
        button.addEventListener('click', () => { caption(id); this.stillLocked(button, save); });
      } else button.addEventListener('click', () => { this.level = id; this.showTitle(save); el('stamps').querySelector<HTMLElement>('[aria-pressed="true"]')?.focus(); });
      return button;
    }));
    for (const card of el('cards').querySelectorAll<HTMLElement>('.card')) card.querySelector('span')!.textContent = LEVELS[this.level].pitches[card.dataset.character as CharacterId];
  }

  /** Says what is missing. The level that was chosen stays chosen. */
  private stillLocked(button: HTMLElement, save: Save): void {
    const left = LEVELS_BEFORE_DUEL - levelsBeaten(save);
    const text = `He won’t face you yet! ${left === 1 ? 'One more star' : `${left} more stars`} to go! Levels you skipped don’t count.`;
    // Up under the title, where it hides nobody's face.
    el('message').textContent = text;
    el('announce').textContent = text;
    button.classList.remove('no');
    void button.offsetWidth;
    button.classList.add('no');
  }

  /** Only the name, the levels and the crew. The guide teaches the rest once a level is chosen. */
  private showTitle(save: Save): void {
    this.open('title', 'Dead Crew', '');
    el('announce').textContent = LEVELS[this.level].name;
    this.showLevels(save);
  }

  /** After a level made of rooms: the title again if they walked out, or a small party. */
  showRooms(id: Rooms, run: RoomRun, save: Save): void {
    if (run.phase !== 'won') { this.showTitle(save); return; }
    if (run instanceof ChaseRun) {
      const best = run.skipped === 0 && save.chase === run.coins;
      this.open('won', 'Got him!', run.skipped
        ? `You sank the Landlord’s boat and skipped ${run.skipped === 1 ? 'one part' : `${run.skipped} parts`}. The rest is still out there.`
        : `${run.coins} coins back: ${run.coins - run.bonus.skis - run.bonus.early} found, ${run.bonus.skis} for skis saved, ${run.bonus.early} for speed.${best ? ' Your best yet!' : save.chase ? ` Your best is ${save.chase}.` : ''}`);
      this.showLevels(save);
      return;
    }
    const { ending, stage, done, name } = LEVELS[id];
    const isBest = run.skipped === 0 && save[id] === (run instanceof PartyRun ? run.points : run.seconds);
    const caught = run instanceof NightRun ? (run.caught === 0 ? ' Nobody saw a thing.' : run.caught === 1 ? ' Caught just once.' : ` Caught ${run.caught} times.`) : '';
    this.open('won', ending, run.skipped
      ? `You made it to the end of ${name} and skipped ${run.skipped === 1 ? `one ${stage}` : `${run.skipped} ${stage}s`}. ${run.skipped === 1 ? 'It’ll' : 'They’ll'} still be there.`
      : `${run instanceof PartyRun ? `${run.points} points, and not one word of that notice.` : `${done} in ${Math.round(run.seconds)} seconds.`}${caught}${isBest ? ' Your best yet!' : ''}`);
    this.showLevels(save);
  }

  showMenu(session: Session, save: Save, isBest: boolean): void {
    if (session.phase === 'title') { this.showTitle(save); return; }
    const { headline, message } = this.words(session, isBest);
    this.open(session.phase, headline, message);
    if (session.phase !== 'nextLife') this.showLevels(save);
    // Losing hurts less when you can see how close it was.
    el('remaining').hidden = session.phase !== 'lost' || session.bossLeft >= 1;
    el('remaining-fill').style.transform = `scaleX(${session.bossLeft})`;
  }

  /** Every menu is the same page with different words. */
  private open(phase: Session['phase'], headline: string, message: string): void {
    el('headline').textContent = headline;
    el('message').textContent = message;
    el('menu').dataset.phase = phase;
    el('remaining').hidden = el('scene').hidden = true;
    el('notice').textContent = '';
    el('levels').hidden = phase === 'nextLife';
    el('menu').hidden = false;
    el('danger').className = '';
    el('banner').hidden = el('stick').hidden = true;
    el('room').hidden = el('hud').hidden = el('hint').hidden = el('dash').hidden = el('talk').hidden = true;
    el('announce').textContent = `${headline}. ${message}`;
    el('cards').querySelector('button')?.focus({ preventScroll: true });
  }

  private words(session: Session, isBest: boolean): { headline: string; message: string } {
    const boss = Math.max(1, Math.round(session.bossLeft * 100));
    switch (session.phase) {
      case 'nextLife': {
        const last = session.past[session.past.length - 1]!;
        const name = CHARACTERS[last.character].name;
        return {
          headline: session.livesLeft === 1 ? 'Last life' : 'You’re back',
          message: session.past.length === 1
            ? `Time rewinds, and ${name} fights beside you as a ghost. Who’s next?`
            : 'Now two ghosts have your back. Who finishes it?',
        };
      }
      case 'won':
        return {
          headline: 'Evicted!',
          message: `You beat the Landlord in ${lives(session.life)} and ${Math.round(session.seconds)} seconds.${isBest ? ' That’s your best yet.' : ''}`,
        };
      case 'lost':
        return session.bossLeft <= CLOSE_CALL
          ? { headline: 'So close!', message: `The Landlord had ${boss}% left. Again?` }
          : { headline: 'Rent’s due', message: session.bossLeft < 1 ? `The Landlord had ${boss}% left. Longer lives make stronger ghosts.` : 'Survive until the Landlord arrives. Longer lives make stronger ghosts.' };
      default: return { headline: 'Dead Crew', message: '' };
    }
  }

  /** The crew and the boss react between lives. Pass null while waiting for the answer. */
  scene(directed: Directed | null, session: Session): void {
    const moreLives = session.phase === 'nextLife';
    const lines: Line[] = directed ? [...directed.direction.banter] : [];
    if (directed && moreLives) lines.push({ speaker: 'boss', line: directed.direction.taunt });
    const notice = directed && moreLives ? TACTICS[directed.direction.plan].notice : '';
    this.bubbles(directed && lines, directed?.source === 'ai', notice);
    if (session.phase === 'title') el('scene').hidden = true;
  }

  /** The crew's last word on the party screen of a level made of rooms. Null while waiting for the answer. */
  finale(directed: Directed<RoomDirection> | null): void {
    // The player may already be reading about another level.
    if (el('menu').dataset.phase !== 'won') return;
    this.bubbles(directed && directed.direction.banter, directed?.source === 'ai');
  }

  /** Everyone keeps their own place, but a bubble only shows while its line is being said. */
  private bubbles(lines: Line[] | null, live: boolean, notice = ''): void {
    this.reading++;
    el('scene').hidden = false;
    const rows = (lines ?? []).map(({ speaker, line }, index) => {
      const row = document.createElement('li');
      row.dataset.speaker = speaker;
      if (lines!.findIndex((r) => r.speaker === speaker) !== index) row.className = 'second';
      const face = document.createElement('img');
      face.src = this.faces[speaker];
      face.alt = `${NAMES[speaker]}:`;
      const text = document.createElement('span');
      text.textContent = line;
      row.append(face, text);
      return row;
    });
    el('banter').replaceChildren(...rows);
    this.pointBubbles();
    if (notice) el('notice').textContent = `Next life: ${lowerFirst(notice)}`;
    if (!lines) return;
    void this.readOut(lines, rows, live);
    el('announce').textContent = `${lines.map((l) => `${NAMES[l.speaker]}: ${l.line}`).join(' ')} ${notice}`;
  }

  /** One after another. Each bubble pops up as its voice starts and goes when it stops. */
  private async readOut(lines: Line[], rows: HTMLElement[], live: boolean): Promise<void> {
    const turn = this.reading;
    for (const [i, { speaker, line }] of lines.entries()) {
      const seconds = await this.speak(speaker, line, live);
      if (turn !== this.reading) return;
      rows[i]!.classList.add('on');
      await wait(seconds);
      if (turn !== this.reading) return;
      rows[i]!.classList.remove('on');
      await wait(0.15);
      if (turn !== this.reading) return;
    }
  }

  /** Starts a line and says how long to show it. Without a voice, that is as long as it takes to read. */
  private async speak(speaker: Speaker, line: string, live: boolean): Promise<number> {
    const seconds = await Promise.race([this.voice.say(speaker, line, live), wait(TOO_LATE).then(() => 0)]);
    return seconds || Math.max(1.8, 0.9 + line.split(' ').length * 0.3);
  }

  /** The space the menu leaves for the characters, with room kept for what may still be written there. */
  free(): { top: number; bottom: number } {
    const menu = el('menu');
    const header = menu.querySelector('header')!;
    const footer = menu.querySelector('footer')!;
    // Bubbles pop up over their heads between lives and after a win or a loss.
    // On a phone held sideways there is no height to spare, and most of them fit beside the heads.
    const talk = menu.dataset.phase === 'title' ? 14 : innerHeight <= 480 ? 24 : 78;
    const words = menu.dataset.phase === 'nextLife' && !el('notice').textContent ? 46 : 0;
    return { top: header.offsetTop + header.offsetHeight + talk, bottom: footer.offsetTop - words - 10 };
  }

  /** Whoever was talking on the menu stops. */
  quiet(): void {
    this.reading++;
    this.voice.hush();
    for (const row of el('banter').children) row.classList.remove('on');
  }

  /** Aims each bubble's tail at the head of whoever is speaking. */
  private pointBubbles(): void {
    if (el('scene').hidden) return;
    const heads = this.heads();
    for (const row of el('banter').querySelectorAll<HTMLElement>('li')) {
      const head = heads[row.dataset.speaker as Speaker];
      if (head === undefined) continue;
      const box = { left: row.offsetLeft, width: row.offsetWidth };
      const parent = (row.offsetParent as HTMLElement | null)?.getBoundingClientRect().left ?? 0;
      row.style.setProperty('--tail', `${Math.min(box.width - 34, Math.max(16, head - parent - box.left - 11))}px`);
    }
  }

  /** A quick diagonal wipe that hides the change of scene. */
  curtain(): void {
    const box = el('curtain');
    box.hidden = true;
    void box.offsetWidth;
    box.hidden = false;
    box.onanimationend = () => { box.hidden = true; };
  }

  /** A speech bubble during play. */
  say(speaker: Speaker, line: string, notice = '', live = false): void { this.tell([{ speaker, line, notice, live }]); }

  /** Several bubbles, one after another. Whatever was being said before is dropped. */
  tell(lines: Line[]): void {
    if (lines.length === 0) return;
    const [first, ...rest] = lines;
    this.queue = rest;
    const { speaker, line, notice = '' } = first!;
    const box = el('talk');
    box.dataset.speaker = speaker;
    box.querySelector('img')!.src = this.faces[speaker];
    box.querySelector('b')!.textContent = NAMES[speaker];
    box.querySelector('span')!.textContent = line;
    box.querySelector('em')!.textContent = notice;
    // It stays unseen until the voice starts.
    box.hidden = false;
    box.classList.add('waiting');
    this.talkFor = notice ? 4.6 : 3.4;
    this.unsaid = first!;
    this.speaking = false;
    this.voice.hush();
  }

  /** Adds bubbles after whatever is being said now. */
  follow(lines: Line[]): void {
    if (el('talk').hidden) this.tell(lines);
    else this.queue.push(...lines);
  }

  talkTick(dt: number): void {
    if (this.talkFor <= 0) return;
    if (this.unsaid) {
      // A line that a hint or the big strip is covering waits its turn.
      if (getComputedStyle(el('talk')).visibility === 'hidden') return;
      const now = this.unsaid;
      this.unsaid = null;
      this.spoken = now;
      void this.speak(now.speaker, now.line, now.live ?? false).then((seconds) => {
        if (this.spoken !== now || this.unsaid || this.talkFor <= 0) return;
        this.speaking = true;
        // What the Landlord is about to try has to be readable too.
        this.talkFor = Math.max(seconds + 0.15, now.notice ? 2.6 : 0);
        el('talk').classList.remove('waiting');
      });
    }
    if (!this.speaking) return;
    this.talkFor -= dt;
    if (this.talkFor > 0) return;
    this.speaking = false;
    el('talk').hidden = true;
    this.tell(this.queue);
  }

  showGame(touch: boolean, level: Level = 'fight'): void {
    this.reading++;
    this.voice.hush();
    this.talkFor = 0;
    this.queue = [];
    el('talk').hidden = true;
    this.pointer(null);
    el('menu').hidden = true;
    el('hud').hidden = false;
    el('dash').hidden = !touch;
    el('dash').textContent = level === 'fight' ? 'Dash' : LEVELS[level].button;
    el('room').hidden = level === 'fight';
    document.body.dataset.level = level;
    document.body.classList.toggle('town', !['fight', 'office', 'night', 'chase'].includes(level));
    el('skip').textContent = `Skip ${level === 'fight' ? 'room' : LEVELS[level].stage}`;
    el('purse').hidden = level !== 'chase' && level !== 'party';
    el('purse').classList.toggle('points', level === 'party');
    el('tally').hidden = true;
    el('trip').hidden = true;
    el('boss-name').textContent = NAMES.boss;
    const duel = level === 'duel';
    el('health').hidden = level === 'office' || duel;
    el('mine').hidden = el('spirit').hidden = el('boss-face').hidden = !duel;
    if (duel) el<HTMLImageElement>('boss-face').src = this.faces.boss;
    this.drawn = '';
  }

  /** An arrow at the edge of the screen towards something out of view. */
  pointer(at: { x: number; y: number; angle: number } | null, name = ''): void {
    const box = el('pointer');
    box.hidden = at === null;
    if (!at) return;
    box.style.translate = `${Math.round(at.x)}px ${Math.round(at.y)}px`;
    box.querySelector('i')!.style.rotate = `${at.angle.toFixed(2)}rad`;
    const text = box.querySelector('b')!;
    if (text.textContent !== name) text.textContent = name;
    box.dataset.name = name;
  }

  private hinted = '';
  hint(text: string | null): void {
    el('hint').hidden = text === null;
    if (!text || text === this.hinted) return;
    this.hinted = text;
    // Keys stand out, and keep pressing themselves.
    el('hint').replaceChildren(...text.split(/\b(Space|WASD|[WDR])\b/).map((part, i) => {
      if (i % 2 === 0) return part;
      const key = document.createElement('kbd');
      key.textContent = part;
      return key;
    }));
  }

  /** Ghosts to leave, chances if anybody is after you, the room's name and a way out. */
  roomHud(run: RoomRun): void {
    if (run instanceof ChaseRun) this.chaseHud(run);
    if (run instanceof DuelRun) this.duelHud(run);
    this.tally(run);
    const { chances } = run;
    const key = `rooms/${run.rooms[run.room]?.name}/${run.ghostsLeft}/${chances?.left}/${run.canSkip}/${run.world?.player.character}`;
    if (key === this.drawn || !run.world) return;
    this.drawn = key;
    this.showWho(run.world.player.character, run.ghostsLeft, GHOSTS_OUT, 'ghosts');
    if (chances) this.pips(chances.left, chances.of, run instanceof ChaseRun ? 'Hull' : 'Chances');
    el('boss').hidden = !(run instanceof ChaseRun || run instanceof DuelRun);
    if (!(run instanceof DuelRun)) el('danger').className = '';
    el('room-name').textContent = `${run.room + 1} of ${run.rooms.length}  ${run.rooms[run.room]!.name}`;
    el('skip').hidden = !run.canSkip;
  }

  /** How much of the job is done: boxes, washing, things or roof. */
  private tally({ world }: RoomRun): void {
    if (!world) return;
    const { street, laundry, tide, roofs, party } = world;
    const [done, of, what] = street ? [street.delivered, street.street.boxes, 'boxes'] : laundry ? [Math.min(laundry.washed, laundry.load.bundles), laundry.load.bundles, 'washed'] : tide ? [tide.saved, tide.pier.things, 'saved']
      : roofs ? [Math.max(0, Math.min(1, world.player.x / roofs.block.goal)), 1, ''] : party ? [party.part + Math.min(1, party.time / partTicks(party)), PARTS.length, ''] : [0, 0, ''];
    if (of === 0) return;
    const share = Math.min(1, done / of);
    const key = `${share.toFixed(3)}/${of}/${party?.score}`;
    if (key === this.tallied && !el('tally').hidden) return;
    this.tallied = key;
    el('tally').hidden = false;
    el('tally').querySelector('i')!.style.transform = `scaleX(${share})`;
    el('tally').querySelector('span')!.textContent = what ? `${done} of ${of} ${what}` : '';
    if (party) { el('purse').querySelector('b')!.textContent = String(party.score); el('purse').setAttribute('aria-label', `${party.score} points`); }
  }
  private tallied = '';

  /** The way ahead, or once he turns to fight, the Landlord's boat with the way to the harbour under it. */
  private chaseHud(run: ChaseRun): void {
    const { bossLeft, progress } = run;
    const key = `${run.coins}/${bossLeft?.toFixed(3)}/${progress.toFixed(3)}/${run.room}`;
    if (key === this.chased) return;
    this.chased = key;
    el('purse').querySelector('b')!.textContent = String(run.coins);
    el('purse').setAttribute('aria-label', `${run.coins} coins`);
    el('boss').classList.toggle('trip', bossLeft === null);
    el('boss-name').textContent = bossLeft === null ? `${run.room + 1} of ${run.rooms.length}  ${run.rooms[run.room]!.name}` : NAMES.boss;
    for (const bar of ['boss-fill', 'boss-lag']) el(bar).style.transform = `scaleX(${bossLeft ?? progress})`;
    el('trip').hidden = bossLeft === null;
    el('trip').querySelector('i')!.style.transform = `scaleX(${progress})`;
    el('trip').classList.toggle('late', progress > 0.8);
  }
  private chased = '';

  /** Two bars, face to face, and how close the next ghost is. */
  private duelHud(run: DuelRun): void {
    const { mine, his, spirit } = run.health;
    const full = run.ghostsLeft >= GHOSTS_OUT;
    // Nobody chats over a warning. What they say waits until he is puffed out.
    const doing = run.world?.duel.boss.doing;
    el('talk').classList.toggle('hush', run.world?.status === 'running' && (doing === 'punch' || doing === 'coin' || doing === 'leap'));
    const key = `${mine}/${his}/${spirit}/${full}`;
    if (key === this.duelled) return;
    this.duelled = key;
    for (const bar of ['mine-fill', 'mine-lag']) el(bar).style.transform = `scaleX(${mine})`;
    for (const bar of ['boss-fill', 'boss-lag']) el(bar).style.transform = `scaleX(${his})`;
    el('mine').setAttribute('aria-label', `Health: ${Math.round(mine * 100)}%`);
    el('mine').classList.toggle('low', mine < 0.3);
    el('danger').classList.toggle('low', mine < 0.2 && mine > 0);
    el('spirit').querySelector('i')!.style.transform = `scaleX(${full ? 1 : spirit})`;
    el('spirit').querySelector('span')!.textContent = full ? 'Ghosts ready' : 'Next ghost';
  }
  private duelled = '';

  private showWho(character: CharacterId, left: number, total: number, what: 'lives' | 'ghosts'): void {
    el<HTMLImageElement>('me-face').src = this.faces[character];
    el('me').style.setProperty('--tint', `#${CHARACTERS[character].color.toString(16).padStart(6, '0')}`);
    el('lives').innerHTML = Array.from({ length: total }, (_, i) => `<svg viewBox="0 0 20 22" class="${i < left ? '' : 'used'}">${GHOST}</svg>`).join('');
    el('lives').setAttribute('aria-label', `${left} of ${total} ${what} left`);
  }

  private pips(left: number, of: number, what: string): void {
    el('health').innerHTML = Array.from({ length: of }, (_, i) => `<i class="${i < left ? '' : 'lost'}"></i>`).join('');
    el('health').classList.toggle('low', left === 1);
    el('health').setAttribute('aria-label', `${what}: ${left} of ${of}`);
  }

  hud(session: Session): void {
    const world = session.world;
    if (!world) return;
    const max = CHARACTERS[world.player.character].hp;
    const hp = Math.max(0, world.player.hp);
    const boss = bossOf(world);
    const key = `${hp}/${max}/${session.livesLeft}/${boss?.hp ?? '-'}`;
    if (key === this.drawn) return;
    this.drawn = key;
    this.pips(hp, max, 'Health');
    el('danger').classList.toggle('low', hp === 1);
    this.showWho(world.player.character, session.livesLeft, LIVES, 'lives');
    el('boss').hidden = !boss;
    if (boss) for (const bar of ['boss-fill', 'boss-lag']) el(bar).style.transform = `scaleX(${Math.max(0, boss.hp / ENEMIES.boss.hp)})`;
  }

  hush(): void { el('talk').hidden = true; el('danger').classList.remove('low'); }

  hurt(): void {
    const box = el('danger');
    box.classList.remove('hit');
    void box.offsetWidth; // restarts the animation
    box.classList.add('hit');
  }

  /** The big strip that sweeps across when the boss arrives. */
  banner(title: string, line: string): void {
    const box = el('banner');
    box.hidden = true;
    void box.offsetWidth;
    box.querySelector('b')!.textContent = title;
    box.querySelector('span')!.textContent = line;
    box.hidden = false;
    box.onanimationend = () => { box.hidden = true; };
  }

  /** The thumb stick appears wherever the player puts their finger. */
  stick(at: { x: number; y: number; dx: number; dy: number } | null): void {
    const box = el('stick');
    box.hidden = !at;
    if (!at) return;
    box.style.left = `${at.x}px`;
    box.style.top = `${at.y}px`;
    const length = Math.max(1, Math.hypot(at.dx, at.dy));
    (box.firstElementChild as HTMLElement).style.transform = `translate(${(at.dx / length) * 38}px, ${(at.dy / length) * 38}px)`;
  }

  paused(on: boolean): void {
    el('paused').hidden = !on;
    if (on) el('resume').focus();
  }

  mute(muted: boolean): void {
    el('mute').setAttribute('aria-label', muted ? 'Sound is off' : 'Sound is on');
    el('mute').setAttribute('aria-pressed', String(muted));
  }
}
