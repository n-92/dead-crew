import { devices, expect, test, type Page } from '@playwright/test';

type Hook = { keyOffice: import('../../src/game/office-run').OfficeRun };
const run = <T>(page: Page, read: (office: Hook['keyOffice']) => T) =>
  page.evaluate(`(${read.toString()})(window.keyOffice)`) as Promise<T>;
/** Puts the player on a spot, so tests don't depend on how fast this computer draws. */
const place = (page: Page, what: 'plate' | 'key') =>
  page.evaluate((spot) => {
    const { player, office } = (window as unknown as Hook).keyOffice.world!;
    const to = spot === 'key' ? office.room.key : office.room.plates[0]!;
    player.x = to.x; player.z = to.z;
  }, what);

const problems: string[] = [];
test.beforeEach(async ({ page }) => {
  problems.length = 0;
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  // Tests never call the real AI, so these play with the written lines.
  await page.route('**/api/director', (route) => route.fulfill({ json: {} }));
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
  await page.getByRole('button', { name: 'The Key Office' }).click();
});
test.afterEach(() => { expect(problems).toEqual([]); });

test('a held key leaves one ghost on the button, and the player walks on from there', async ({ page }) => {
  await page.getByRole('button', { name: /Mika/ }).click();
  await expect(page.locator('#hint')).toHaveText('Stand on the button');
  await place(page, 'plate');
  await expect(page.locator('#hint')).toHaveText('Hold Space to leave a ghost here');
  await page.keyboard.down('Space');
  await expect.poll(() => run(page, (o) => o.world!.office.placed)).toBe(1);
  // Nobody is sent back to the start, and holding on does not leave a second one.
  expect(await run(page, (o) => Math.hypot(o.world!.player.x - o.world!.ghosts[0]!.x, o.world!.player.z - o.world!.ghosts[0]!.z))).toBe(0);
  const then = await run(page, (o) => o.world!.tick);
  await page.keyboard.down('Space');
  await expect.poll(() => run(page, (o) => o.world!.tick)).toBeGreaterThan(then + 40);
  expect(await run(page, (o) => o.world!.office.placed)).toBe(1);
  await page.keyboard.up('Space');
  await page.keyboard.down('KeyD');
  await expect.poll(() => run(page, (o) => o.world!.player.x - o.world!.ghosts[0]!.x)).toBeGreaterThan(2);
  await page.keyboard.up('KeyD');
  expect(await run(page, (o) => o.world!.office.open.a)).toBe(true);
  await place(page, 'key');
  await expect.poll(() => run(page, (o) => o.room), { timeout: 20_000 }).toBe(1);
  await expect(page.locator('#room-name')).toContainText('Two at once');
});

test('start over, skip, pause, leave, and go back to the fight', async ({ page }) => {
  await page.getByRole('button', { name: /Juno/ }).click();
  await expect(page.locator('#skip')).toBeHidden();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Start over' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#paused')).toBeVisible();
  const paused = await run(page, (o) => o.world!.tick);
  await page.waitForTimeout(300);
  expect(await run(page, (o) => o.world!.tick)).toBe(paused);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Skip room' }).click();
  expect(await run(page, (o) => o.room)).toBe(1);
  await expect(page.locator('#skip')).toBeHidden();
  await page.getByRole('button', { name: 'Leave' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
  await page.getByRole('button', { name: 'The Landlord' }).click();
  await page.getByRole('button', { name: /Mika/ }).click();
  await expect(page.locator('#health')).toBeVisible();
  await expect(page.locator('#room')).toBeHidden();
});

test('finishing the last room shows the result and saves the best time', async ({ page }) => {
  await page.getByRole('button', { name: /Mika/ }).click();
  for (let room = 0; room < 4; room++) {
    await expect.poll(() => run(page, (o) => `${o.room} ${o.world!.status}`), { timeout: 20_000 }).toBe(`${room} running`);
    await place(page, 'key');
  }
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'won', { timeout: 15_000 });
  await expect(page.locator('#message')).toContainText('All 4 rooms');
  await page.reload();
  await expect(page.getByRole('button', { name: 'The Key Office' })).toHaveClass(/done/);
});

test('a door with two buttons says so when only one is held', async ({ page }) => {
  await page.getByRole('button', { name: /Mika/ }).click();
  for (let room = 0; room < 3; room++) {
    await expect.poll(() => run(page, (o) => `${o.room} ${o.world!.status}`), { timeout: 20_000 }).toBe(`${room} running`);
    await place(page, 'key');
  }
  await expect.poll(() => run(page, (o) => `${o.room} ${o.world!.status}`), { timeout: 20_000 }).toBe('3 running');
  await run(page, (o) => { const { player, office } = o.world!; const to = office.room.plates.find((p) => p.colour === 'c')!; player.x = to.x; player.z = to.z; });
  await expect(page.locator('#hint')).toHaveText('1 of 2 square buttons held');
  expect(await run(page, (o) => o.world!.office.open.c)).toBe(false);
});

test.describe('on a phone', () => {
  const { defaultBrowserType: _unused, ...phone } = devices['Pixel 7'];
  test.use(phone);
  test('holding the button leaves a ghost, a tap does not', async ({ page }) => {
    await page.locator('.card').first().tap();
    const button = page.locator('#dash');
    await expect(button).toBeVisible();
    await button.tap();
    await page.waitForTimeout(800);
    expect(await run(page, (o) => o.world!.office.placed)).toBe(0);
    const box = (await button.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + 40, y: box.y + 40, id: 1 }] });
    await expect.poll(() => run(page, (o) => o.world!.office.placed)).toBe(1);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  });
});
