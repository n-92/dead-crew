/** Small helpers that make movement feel weighty instead of mechanical. */
export const ease = (t: number) => t * t * (3 - 2 * t);
export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
export const damp = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);

export const turnBetween = (from: number, to: number) => {
  const d = (to - from) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};
export const dampAngle = (from: number, to: number, rate: number, dt: number) => from + turnBetween(from, to) * (1 - Math.exp(-rate * dt));

/** A springy value: kick it and it wobbles back to its target. */
export class Spring {
  value = 0;
  speed = 0;
  constructor(private stiffness = 260, private damping = 16) {}
  kick(amount: number): void { this.speed += amount; }
  step(target: number, dt: number): number {
    // Small fixed slices keep the spring steady on slow devices.
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.speed += ((target - this.value) * this.stiffness - this.speed * this.damping) * h;
      this.value += this.speed * h;
    }
    return this.value;
  }
}
