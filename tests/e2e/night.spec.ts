import { devices, expect, test, type Page } from '@playwright/test';

type Hook = { nightShift: import('../../src/game/night-run').NightRun };
const run = <T>(page: Page, read: (night: Hook['nightShift']) => T) =>
  page.evaluate(`(${read.toString()})(window.nightShift)`) as Promise<T>;
/** Puts the player on a spot, so tests don't depend on how fast this computer draws. */
const place = (page: Page, what: 'deed' | 'exit' | 'guard') =>
  page.evaluate((spot) => {
    const { player, night } = (window as unknown as Hook).nightShift.world!;
    const to = spot === 'guard' ? night.guards[0]! : spot === 'deed' ? night.deed : night.floor.exit;
    player.x = to.x; player.z = to.z;
    // Taking and leaving is not a test of dodging.
    if (spot !== 'guard') night.guards.forEach((g) => { g.x = -11; g.z = 5; g.facing = -Math.PI / 2; g.mood = 'back'; g.path = []; });
  }, what);
const running = (page: Page, floor: number) =>
  expect.poll(() => run(page, (n) => `${n.room} ${n.world!.status}`), { timeout: 20_000 }).toBe(`${floor} running`);

const problems: string[] = [];
test.beforeEach(async ({ page }) => {
  problems.length = 0;
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  // Tests never call the real AI, so these play with the written lines.
  await page.route('**/api/director', (route) => route.fulfill({ json: {} }));
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
  await page.getByRole('button', { name: 'Night Shift' }).click();
});
test.afterEach(() => { expect(problems).toEqual([]); });

test('take the deed, get out, and finish all three floors', async ({ page }) => {
  await page.getByRole('button', { name: /Mika/ }).click();
  await expect(page.locator('#hint')).toHaveText('Walk to the glowing spot', { timeout: 20_000 });
  for (let floor = 0; floor < 3; floor++) {
    await running(page, floor);
    await place(page, 'deed');
    await expect.poll(() => run(page, (n) => n.world!.night.hasDeed)).toBe(true);
    if (floor === 0) await expect(page.locator('#hint')).toHaveText('Got it! Now get to the exit', { timeout: 20_000 });
    await place(page, 'exit');
  }
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'won', { timeout: 15_000 });
  await expect(page.locator('#message')).toContainText('Three deeds');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Night Shift' })).toHaveClass(/done/);
});

test('being caught costs a chance, and the third time starts the floor again', async ({ page }) => {
  await page.getByRole('button', { name: /Juno/ }).click();
  await expect(page.locator('#health')).toHaveAttribute('aria-label', 'Chances: 3 of 3');
  await place(page, 'guard');
  await expect(page.locator('#hint')).toContainText('Too close! 2 more chances', { timeout: 20_000 });
  await expect(page.locator('#health')).toHaveAttribute('aria-label', 'Chances: 2 of 3');
  for (const left of [1, 0]) {
    await expect.poll(() => run(page, (n) => n.world!.night.gasp), { timeout: 20_000 }).toBe(0);
    await run(page, (n) => { n.world!.night.guards[0]!.mood = 'patrol'; });
    await place(page, 'guard');
    await expect.poll(() => run(page, (n) => n.world!.night.chances), { timeout: 20_000 }).toBe(left);
  }
  await expect.poll(() => run(page, (n) => n.tries), { timeout: 20_000 }).toBe(1);
  await expect(page.locator('#health')).toHaveAttribute('aria-label', 'Chances: 3 of 3');
});

test('leave, then play the Key Office and the fight', async ({ page }) => {
  await page.getByRole('button', { name: /Juno/ }).click();
  await page.getByRole('button', { name: 'Leave' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
  await page.getByRole('button', { name: 'The Key Office' }).click();
  await page.getByRole('button', { name: /Mika/ }).click();
  await expect(page.locator('#room-name')).toContainText('1 of 4');
  await expect(page.locator('#health')).toBeHidden();
  await page.getByRole('button', { name: 'Leave' }).click();
  await page.getByRole('button', { name: 'The Landlord' }).click();
  await page.getByRole('button', { name: /Mika/ }).click();
  await expect(page.locator('#health')).toBeVisible();
  await expect(page.locator('#room')).toBeHidden();
});

test.describe('on a phone', () => {
  const { defaultBrowserType: _unused, ...phone } = devices['Pixel 7'];
  test.use(phone);
  test('all three levels fit, and holding the button leaves a ghost', async ({ page }) => {
    for (const level of await page.locator('#levels button').all()) {
      const box = (await level.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    }
    await page.locator('.card').first().tap();
    const box = (await page.locator('#dash').boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + 40, y: box.y + 40, id: 1 }] });
    await expect.poll(() => run(page, (n) => n.world!.night.placed)).toBe(1);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  });
});
