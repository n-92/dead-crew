import { describe, expect, it } from 'vitest';
import { GUIDES, picturesFor } from '../../src/ui/guides';

const LEVELS = ['fight', 'office', 'night', 'chase', 'street', 'roofs', 'laundry', 'tide', 'party', 'duel'];

describe('the guides before the first stage', () => {
  it('every level has one', () => expect(Object.keys(GUIDES).sort()).toEqual([...LEVELS].sort()));

  it.each(LEVELS)('%s: every moment is in order and inside the loop', (level) => {
    for (const { press, touch, scene } of GUIDES[level]!) {
      expect(press.length > 0).toBe(touch !== null);
      press.forEach(({ from, to }, i) => { expect(from).toBeLessThan(to); expect(to).toBeLessThan(0.95); if (press[i + 1]?.key === press[i]!.key) expect(press[i + 1]!.from).toBeGreaterThan(to + 0.02); });
      for (const { path } of scene) {
        const times = path.map(([at]) => at);
        expect(times[0]).toBe(0);
        expect(times).toEqual([...times].sort((a, b) => a - b));
        expect(Math.max(...times)).toBeLessThanOrEqual(1);
      }
    }
    expect(picturesFor(GUIDES[level]!).length).toBeGreaterThan(0);
  });

  it('holding a button looks longer than tapping it', () => {
    for (const { press, touch } of Object.values(GUIDES).flat()) {
      if (touch && 'button' in touch) for (const { from, to } of press) expect(to - from > 0.2).toBe(touch.button.startsWith('Hold'));
    }
  });
});
