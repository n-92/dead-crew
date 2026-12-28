import { expect, test, type Page } from '@playwright/test';

type Id = 'street' | 'roofs' | 'laundry' | 'tide' | 'party';
const LEVELS: { id: Id; name: string; opening: string; hint: string; ending: string; button: string }[] = [
  { id: 'street', name: 'Moving Day', opening: 'Cross!', hint: 'box', ending: 'Moved out!', button: 'Hold: ghost' },
  { id: 'roofs', name: 'The Rooftops', opening: 'Jump!', hint: 'Run right', ending: 'Top of the town!', button: 'Jump' },
  { id: 'laundry', name: 'The Laundromat', opening: 'Match!', hint: 'Space to throw', ending: 'All clean!', button: 'Throw' },
  { id: 'tide', name: 'High Tide', opening: 'Keep moving!', hint: 'Keep moving', ending: 'Still afloat!', button: 'Hold: ghost' },
  { id: 'party', name: 'Block Party', opening: 'Dance!', hint: 'bright tile', ending: 'What a party!', button: 'Dash' },
];
const look = <T>(page: Page, id: Id, read: string) => page.evaluate(`((run) => ${read})(window.town.${id})`) as Promise<T>;

const problems: string[] = [];
test.beforeEach(async ({ page }) => {
  problems.length = 0;
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  // Tests never call the real AI, so these play with the written lines.
  await page.route('**/api/director', (route) => route.fulfill({ json: {} }));
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
});
test.afterEach(() => { expect(problems).toEqual([]); });

for (const { id, name, opening, hint, ending } of LEVELS) {
  test(`${name}: starts, teaches, finishes and keeps the best score`, async ({ page }) => {
    await page.getByRole('button', { name }).click();
    await page.getByRole('button', { name: /Mika/ }).click();
    await expect(page.locator('#banner b')).toHaveText(opening);
    await expect(page.locator('#hint')).toContainText(hint, { timeout: 25_000 });
    for (const stage of [0, 1, 2]) {
      await expect.poll(() => look(page, id, '`${run.room} ${run.world.status}`'), { timeout: 25_000 }).toBe(`${stage} running`);
      await look(page, id, "{ run.world.status = 'won'; }");
    }
    await expect(page.locator('body')).toHaveAttribute('data-phase', 'won', { timeout: 25_000 });
    await expect(page.locator('#headline')).toHaveText(ending);
    await expect(page.locator('#banter li')).toHaveCount(2);
    await page.reload();
    await page.getByRole('button', { name }).click();
    await expect(page.getByRole('button', { name })).toHaveClass(/done/);
  });
}

test('losing starts the same stage again, and leaving goes back to the menu', async ({ page }) => {
  await page.getByRole('button', { name: 'High Tide' }).click();
  await page.getByRole('button', { name: /Juno/ }).click();
  await expect.poll(() => look<number>(page, 'tide', 'run.world?.tick ?? 0')).toBeGreaterThan(5);
  await look(page, 'tide', '{ run.world.tide.chances = 0; run.world.status = "dead"; }');
  await expect(page.locator('#hint')).toContainText('Soaked');
  await expect.poll(() => look(page, 'tide', '`${run.tries} ${run.room} ${run.world.status}`'), { timeout: 20_000 }).toBe('1 0 running');
  await page.getByRole('button', { name: 'Leave' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
});

test('the keyboard leaves a ghost on the road, and you stay where you are', async ({ page }) => {
  await page.getByRole('button', { name: 'Moving Day' }).click();
  await page.getByRole('button', { name: /Juno/ }).click();
  await expect.poll(() => look<number>(page, 'street', 'run.world?.tick ?? 0')).toBeGreaterThan(5);
  const before = await look<number>(page, 'street', 'run.world.player.x');
  await page.keyboard.down('Space');
  await expect.poll(() => look(page, 'street', 'run.world.ghosts.length'), { timeout: 20_000 }).toBe(1);
  await page.keyboard.up('Space');
  expect(await look<number>(page, 'street', 'run.world.player.x')).toBeCloseTo(before, 1);
});

test.describe('on a small phone', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
  for (const { id, name, button } of LEVELS) {
    test(`${name}: nothing spills off the screen`, async ({ page }) => {
      await page.getByRole('button', { name }).tap();
      const fits = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, #message, #room b, #tally')].filter((e) => e.offsetParent && e.offsetWidth).filter((e) => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1; }).map((e) => e.textContent));
      expect(await fits()).toEqual([]);
      await page.getByRole('button', { name: /Mika/ }).tap();
      await expect(page.locator('#dash')).toHaveText(button);
      await expect(page.locator('#tally')).toBeVisible();
      expect(await fits()).toEqual([]);
      expect(await look<number>(page, id, 'run.room')).toBe(0);
    });
  }
});
