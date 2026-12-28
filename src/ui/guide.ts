import type { CharacterId } from '../sim/config';
import { GUIDES, picturesFor, type Actor, type Draw, type Step } from './guides';

const LOOP = 3000;
/** The moment shown when somebody has asked their device for less movement. */
const FREEZE = 0.45;
/** A key still down from choosing a character must not skip the guide. */
const PATIENCE = 350;

const SHIELD = '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/></svg>';
const ARROW = '<svg viewBox="0 0 24 24"><path d="M12 3l8 9h-5v9H9v-9H4z"/></svg>';
const DRAWN: Partial<Record<Actor['is'], string>> = {
  signShield: SHIELD, signUp: ARROW,
  key: '<svg viewBox="0 0 40 24"><path d="M21 9h17v6h-4v5h-5v-5h-8a9 9 0 1 1 0-6zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" fill-rule="evenodd"/></svg>',
  deed: '<svg viewBox="0 0 24 28"><path d="M3 3h18v22H3z"/><path d="M7 9h10M7 14h10M7 19h6"/></svg>',
  pow: '<svg viewBox="0 0 40 40"><path d="M20 1l4 11 10-7-5 11 10 4-10 4 5 11-10-7-4 11-4-11-10 7 5-11L1 20l10-4L6 5l10 7z"/></svg>',
};

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, name = '', text = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (name) node.className = name;
  if (text) node.textContent = text;
  return node;
};

/** The card before the first stage of a level: a few looping scenes, each with the button that does it. */
export class Guide {
  private box = document.getElementById('guide')!;
  private then: (() => void) | null = null;
  private since = 0;
  /** Going straight back into a level is no time for a lesson, so each guide shows once a visit. */
  private seen = new Set<string>();
  private drawn = new Map<string, string>();

  constructor(private draw: Draw) {
    this.box.addEventListener('click', () => this.go());
    // Any key at all starts the level, so nobody has to look for the right one.
    addEventListener('keydown', (e) => {
      if (!this.open || e.metaKey || e.ctrlKey || e.altKey || e.key === 'Tab') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.key === 'Escape') { this.seen.delete(this.box.dataset.guide!); this.close(); } else this.go();
    }, { capture: true });
  }

  get open(): boolean { return this.then !== null; }

  /** Shows the guide of a level, and calls `then` once the player is ready. */
  show(level: string, name: string, who: CharacterId, touch: boolean, then: () => void): void {
    if (this.seen.has(level)) { then(); return; }
    this.seen.add(level);
    this.box.dataset.guide = level;
    const steps = GUIDES[level]!;
    this.paint(who, steps);
    this.then = then;
    this.since = performance.now();
    const list = make('ol');
    list.style.setProperty('--steps', String(steps.length));
    // It has to be on the page before anything can start moving.
    this.box.replaceChildren(make('h2', '', name), list, make('button', '', touch ? 'Tap to start' : 'Press any key to start'));
    this.box.querySelector('button')!.type = 'button';
    if (!touch) this.box.append(make('small', '', 'The arrow keys work too'));
    this.box.hidden = false;
    for (const step of steps) this.add(list, step, who, touch);
    this.box.querySelector('button')!.focus({ preventScroll: true });
  }

  private close(): (() => void) | null {
    const { then } = this;
    this.then = null;
    this.box.hidden = true;
    this.box.replaceChildren();
    return then;
  }

  private go(): void { if (this.open && performance.now() - this.since > PATIENCE) this.close()!(); }

  /** Pictures of the real models, made the first time they are needed. */
  private paint(who: CharacterId, steps: Step[]): void {
    const missing = picturesFor(steps).filter((is) => !this.drawn.has(`${who} ${is}`));
    for (const [is, url] of Object.entries(this.draw(who, missing))) this.drawn.set(`${who} ${is}`, url);
  }

  private add(list: HTMLElement, step: Step, who: CharacterId, touch: boolean): void {
    const row = make('li');
    const scene = make('div', 'scene');
    scene.setAttribute('aria-hidden', 'true');
    const buttons = make('div', 'press');
    row.append(scene, buttons, make('p', '', step.text));
    list.append(row);
    for (const actor of step.scene) {
      const url = this.drawn.get(`${who} ${actor.is}`);
      const node = url ? make('img', actor.is.startsWith('ghost') ? 'ghost' : '') : make('i', `d-${actor.is}`);
      if (url) (node as HTMLImageElement).src = url;
      else node.innerHTML = DRAWN[actor.is] ?? '';
      node.style.width = `${actor.wide}px`;
      scene.append(node);
      this.play(node, actor.path.map(([at, x, y, size = 1, solid = 1, turn = 0]) => ({
        offset: at, opacity: solid, transform: `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${turn}deg) scale(${size})`,
        ...(actor.spring ? { easing: 'ease-in-out' } : {}),
      })));
    }
    if (step.press.length === 0) { buttons.append(make('b', 'auto', 'No button')); return; }
    if (touch && step.touch) this.finger(buttons, step, step.touch);
    else this.keys(buttons, step);
  }

  private keys(box: HTMLElement, { press }: Step): void {
    const space = press[0]!.key === 'Space';
    const pad = make('div', space ? 'pad wide' : 'pad');
    for (const name of space ? ['Space'] : ['W', 'A', 'S', 'D']) {
      const key = make('kbd', `k-${name.toLowerCase()}`, name);
      pad.append(key);
      this.pressing(key, press.filter((p) => p.key === name), 'translateY(4px)');
    }
    box.append(pad);
  }

  private finger(box: HTMLElement, { press }: Step, how: NonNullable<Step['touch']>): void {
    if ('button' in how) {
      const button = make('b', 'round', how.button === 'Hold: ghost' ? how.button : how.button.replace('Hold: ', ''));
      box.append(button);
      this.pressing(button, press, 'translateY(4px) scale(.94)');
      if (how.button.startsWith('Hold')) box.append(make('em', '', 'Hold'));
      return;
    }
    const pad = make('b', 'stick');
    const thumb = make('i');
    pad.append(thumb);
    box.append(pad, make('em', '', 'Drag'));
    const at = (x: number, y: number) => `translate(${x * 20}px, ${y * 20}px)`;
    const { from, to } = press[0]!;
    const [x, y] = how.drag;
    this.play(thumb, [{ offset: 0, transform: at(0, 0) }, { offset: from, transform: at(0, 0) }, { offset: from + 0.08, transform: at(x, y) }, { offset: to, transform: at(x, y) }, { offset: Math.min(0.99, to + 0.08), transform: at(0, 0) }, { offset: 1, transform: at(0, 0) }]);
  }

  /** Down and up again. While it is held, it fills up, so a hold never looks like a tap. */
  private pressing(node: HTMLElement, press: Step['press'], down: string): void {
    if (press.length === 0) return;
    node.classList.add('used');
    const up = { transform: 'none', boxShadow: '0 5px 0 #231540' };
    const low = { transform: down, boxShadow: '0 1px 0 #231540' };
    this.play(node, [{ offset: 0, ...up }, ...press.flatMap(({ from, to }) => [{ offset: from, ...up }, { offset: from + 0.02, ...low }, { offset: to, ...low }, { offset: to + 0.02, ...up }]), { offset: 1, ...up }]);
    const fill = make('i');
    node.append(fill);
    const none = { transform: 'scaleX(0)', opacity: 1 };
    this.play(fill, [{ offset: 0, ...none }, ...press.flatMap(({ from, to }) => [
      { offset: from, ...none }, { offset: to - from > 0.2 ? to : from + 0.02, transform: 'scaleX(1)', opacity: 1 }, { offset: to + 0.01, transform: 'scaleX(1)', opacity: 1 }, { offset: to + 0.02, transform: 'scaleX(1)', opacity: 0 }, { offset: to + 0.03, transform: 'scaleX(0)', opacity: 0 },
    ]), { offset: 1, transform: 'scaleX(0)', opacity: 0 }]);
  }

  private play(node: Element, frames: Keyframe[]): void {
    // One pose is a thing that stays put.
    if (frames.length === 1) frames = [frames[0]!, { ...frames[0]!, offset: 1 }];
    else if (frames[frames.length - 1]!.offset !== 1) frames = [...frames, { ...frames[frames.length - 1]!, offset: 1 }];
    const film = node.animate(frames, { duration: LOOP, iterations: Infinity });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { film.pause(); film.currentTime = LOOP * FREEZE; }
  }
}
