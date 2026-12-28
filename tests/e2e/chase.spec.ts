import { expect, test, type Page } from '@playwright/test';

type Hook = { getaway: import('../../src/game/chase-run').ChaseRun };
const run = <T>(page: Page, read: (chase: Hook['getaway']) => T) =>
  page.evaluate(`(${read.toString()})(window.getaway)`) as Promise<T>;
const part = (page: Page, n: number) => expect.poll(() => run(page, (c) => `${c.room} ${c.world!.status}`), { timeout: 20_000 }).toBe(`${n} running`);

const problems: string[] = [];
const open = async (page: Page) => {
  problems.length = 0;
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  // Tests never call the real AI, so these play with the written lines.
  await page.route('**/api/director', (route) => route.fulfill({ json: {} }));
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
  await page.getByRole('button', { name: 'The Getaway' }).click();
};
test.beforeEach(({ page }) => open(page));
test.afterEach(() => { expect(problems).toEqual([]); });

test('ride all three parts, sink the Landlord and keep the best score', async ({ page }) => {
  await page.getByRole('button', { name: /Mika/ }).click();
  await expect(page.locator('#hint')).toContainText('Steer with', { timeout: 20_000 });
  for (const n of [0, 1]) {
    await part(page, n);
    await run(page, (c) => { c.world!.chase.coins = 10; c.world!.chase.gone = c.world!.chase.leg.length - 1; });
  }
  await part(page, 2);
  await run(page, (c) => { c.world!.chase.gone = c.world!.chase.leg.fight!; });
  await expect(page.locator('#boss-name')).toHaveText('The Landlord', { timeout: 20_000 });
  await run(page, (c) => { c.world!.chase.boats.find((b) => b.kind === 'landlord')!.hp = 0; });
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'won', { timeout: 20_000 });
  await expect(page.locator('#message')).toContainText('for skis saved');
  await page.reload();
  await expect(page.getByRole('button', { name: 'The Getaway' })).toHaveClass(/done/);
});

test('a lost ski rides on as a ghost, and losing all three starts the part again', async ({ page }) => {
  await page.getByRole('button', { name: /Juno/ }).click();
  await part(page, 0);
  const sink = () => run(page, (c) => {
    const { player, chase } = c.world!;
    player.hp = 1; player.safeTicks = 0; chase.air = 0;
    chase.things.push({ id: 9000 + chase.lives, kind: 'rock', x: player.x, z: player.z, prevX: player.x, prevZ: player.z, facing: 0, hp: 9, speed: 0, vx: 0 });
  });
  await sink();
  await expect(page.locator('#hint')).toContainText('Your ghost rides with you', { timeout: 20_000 });
  await expect(page.locator('#lives')).toHaveAttribute('aria-label', '1 of 2 ghosts left');
  expect(await run(page, (c) => c.world!.ghosts.length)).toBe(1);
  await run(page, (c) => { c.world!.chase.things = []; });
  await sink();
  await expect.poll(() => run(page, (c) => c.world!.ghosts.length)).toBe(2);
  await run(page, (c) => { c.world!.chase.things = []; });
  await sink();
  await expect(page.locator('#hint')).toContainText('All three skis sunk', { timeout: 20_000 });
  await expect.poll(() => run(page, (c) => `${c.tries} ${c.world!.status} ${c.world!.ghosts.length}`), { timeout: 20_000 }).toBe('1 running 0');
});

for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test.describe(`on a phone, ${viewport.width}x${viewport.height}`, () => {
  test.use({ viewport, hasTouch: true, isMobile: true });
  test('works by touch, and nothing overlaps', async ({ page }) => {
    const levels = await page.locator('#levels button').all();
    expect(levels).toHaveLength(10);
    for (const level of levels) {
      const box = (await level.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    }
    await page.getByRole('button', { name: /Mika/ }).tap();
    await part(page, 0);
    await run(page, (c) => { c.tries = 3; });
    await expect(page.locator('#skip')).toBeVisible();
    const boxes = await Promise.all(['#health', '#purse', '#boss', '#restart', '#skip', '#leave', '#mute', '#dash'].map(async (id) => ({ id, ...(await page.locator(id).boundingBox())! }))).then((all) => all.filter((box) => box.width > 0));
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) {
      const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
      expect(apart, `${a.id} and ${b.id} at ${viewport.width}x${viewport.height}`).toBe(true);
    }
    await page.locator('#dash').dispatchEvent('pointerdown', { pointerId: 5 });
    await expect.poll(() => run(page, (c) => c.world!.chase.air > 0)).toBe(true);
  });
  });
}
