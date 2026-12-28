import type { Input } from '../sim/types';

const KEYS: Record<string, 'up' | 'down' | 'left' | 'right' | 'dash'> = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash',
};
const STICK_REACH = 55;

/** Turns keyboard, mouse and touch into one simple Input. */
export class Controls {
  enabled = false;
  private held = new Set<string>();
  /** Remembers a very quick tap so it is never missed between two ticks. */
  private dashTapped = false;
  private dashTouch = false;
  private secondFinger: number | null = null;
  private stick: { id: number; startX: number; startY: number; x: number; y: number } | null = null;
  private mouse: { x: number; y: number } | null = null;

  constructor(canvas: HTMLCanvasElement, dashButton: HTMLElement, private onTouch: () => void) {
    addEventListener('keydown', (e) => {
      const key = KEYS[e.code];
      if (!key || !this.enabled || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      // A dash key still down from the last life must be let go first.
      if (key === 'dash' && e.repeat) return;
      this.held.add(e.code);
      if (key === 'dash') this.dashTapped = true;
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.release());

    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      if (e.pointerType === 'mouse') { this.mouse = { x: e.clientX, y: e.clientY }; return; }
      this.onTouch();
      if (this.stick) { this.dashTapped = true; this.secondFinger = e.pointerId; }
      else this.stick = { id: e.pointerId, startX: e.clientX, startY: e.clientY, x: 0, y: 0 };
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.mouse && e.pointerType === 'mouse') this.mouse = { x: e.clientX, y: e.clientY };
      if (this.stick?.id === e.pointerId) {
        this.stick.x = (e.clientX - this.stick.startX) / STICK_REACH;
        this.stick.y = (e.clientY - this.stick.startY) / STICK_REACH;
      }
    });
    const end = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') this.mouse = null;
      if (this.stick?.id === e.pointerId) this.stick = null;
      if (this.secondFinger === e.pointerId) this.secondFinger = null;
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    dashButton.addEventListener('pointerdown', (e) => { e.preventDefault(); this.dashTouch = this.dashTapped = true; });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
      dashButton.addEventListener(type, () => { this.dashTouch = false; });
    }
  }

  release(): void {
    this.held.clear();
    this.dashTapped = this.dashTouch = false;
    this.stick = this.mouse = this.secondFinger = null;
  }

  /** The thumb stick to draw, if a finger is down. */
  get thumb(): { x: number; y: number; dx: number; dy: number } | null {
    const s = this.stick;
    return s && { x: s.startX, y: s.startY, dx: s.x, dy: s.y };
  }

  /** Where the mouse is while it is held down, for aiming by hand. */
  get aimingAt(): { x: number; y: number } | null { return this.mouse; }

  read(aim: number | null): Input {
    const on = (name: string) => [...this.held].some((code) => KEYS[code] === name);
    let moveX = Number(on('right')) - Number(on('left'));
    let moveZ = Number(on('down')) - Number(on('up'));
    if (this.stick && Math.hypot(this.stick.x, this.stick.y) > 0.15) { moveX = this.stick.x; moveZ = this.stick.y; }
    const dash = this.dashTapped || this.dashTouch || this.secondFinger !== null || on('dash');
    this.dashTapped = false;
    return { moveX, moveZ, dash, aim };
  }
}
