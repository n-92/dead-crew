import { expect, test, type Page } from '@playwright/test';

const ALL = { best: { lives: 1, seconds: 60 }, office: 60, night: 60, chase: 60, street: 60, roofs: 60, laundry: 60, tide: 60, party: 60 };
const look = <T>(page: Page, read: string) => page.evaluate(`((run) => ${read})(window.town.duel)`) as Promise<T>;
const problems: string[] = [];
const open = async (page: Page, save: object) => {
  problems.length = 0;
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  // Tests never call the real AI, so these play with the written lines.
  await page.route('**/api/director', (route) => route.fulfill({ json: {} }));
  await page.addInitScript((s) => { if (!localStorage.getItem('dead-crew')) localStorage.setItem('dead-crew', s); }, JSON.stringify(save));
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
  await page.waitForFunction('window.town');
};
const showdown = (page: Page) => page.getByRole('button', { name: /The Showdown/ });
test.afterEach(() => { expect(problems).toEqual([]); });

test('stays locked until every other level is beaten', async ({ page }) => {
  await open(page, { ...ALL, party: null });
  await expect(showdown(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(showdown(page)).toContainText('8 of 9');
  await page.getByRole('button', { name: 'High Tide' }).click();
  await showdown(page).click({ force: true });
  await expect(page.locator('#message')).toContainText('One more star');
  await expect(page.getByRole('button', { name: 'High Tide' })).toHaveAttribute('aria-pressed', 'true');
  // Beating the last one opens it.
  await page.getByRole('button', { name: 'Block Party' }).click();
  await page.getByRole('button', { name: /Mika/ }).click();
  for (const stage of [0, 1, 2]) {
    await expect.poll(() => page.evaluate('`${window.town.party.room} ${window.town.party.world?.status}`'), { timeout: 25_000 }).toBe(`${stage} running`);
    await page.evaluate("window.town.party.world.status = 'won'");
  }
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'won', { timeout: 25_000 });
  await page.reload();
  await expect(showdown(page)).toHaveClass(/fresh/);
  await expect(showdown(page)).not.toHaveAttribute('aria-disabled', 'true');
});

test('three rounds, then the town is yours', async ({ page }) => {
  test.slow();
  await open(page, ALL);
  await showdown(page).click();
  await page.getByRole('button', { name: /Mika/ }).click();
  await expect(page.locator('#banner b')).toHaveText('Hit him!');
  await expect(page.locator('#boss-name')).toHaveText('The Landlord');
  for (const round of [0, 1, 2]) {
    await expect.poll(() => look(page, '`${run.room} ${run.world.status}`'), { timeout: 25_000 }).toBe(`${round} running`);
    await look(page, "{ const { player: p, duel: d } = run.world; d.boss.hp = 1; p.x = d.boss.x - 2.5; }");
    await expect.poll(async () => { await page.keyboard.press('Space', { delay: 40 }); return look(page, '`${run.room} ${run.world.status}`'); }, { timeout: 15_000 }).not.toBe(`${round} running`);
  }
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'won', { timeout: 60_000 });
  await expect(page.locator('#headline')).toHaveText('Town’s yours!');
  await page.reload();
  await showdown(page).click();
  await expect(showdown(page)).toHaveClass(/done/);
});

test('the keyboard walks, blocks, jumps, hits and sends a ghost', async ({ page }) => {
  await open(page, ALL);
  await showdown(page).click();
  await page.getByRole('button', { name: /Juno/ }).click();
  await expect.poll(() => look<number>(page, 'run.world?.tick ?? 0')).toBeGreaterThan(5);
  await page.keyboard.down('KeyA');
  await expect.poll(() => look(page, 'run.world.duel.guarding')).toBe(true);
  await page.keyboard.up('KeyA');
  await page.keyboard.down('KeyW');
  await expect.poll(() => look<number>(page, 'run.world.duel.y')).toBeGreaterThan(0.3);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('Space');
  await expect.poll(() => look<number>(page, 'run.world.duel.ghostsSent'), { timeout: 10_000 }).toBe(1);
  await page.keyboard.up('Space');
});

for (const viewport of [{ width: 360, height: 740 }, { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1280, height: 800 }]) {
  test.describe(`at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport, hasTouch: viewport.width < 1000, isMobile: viewport.width < 1000 });
    test('nothing overlaps', async ({ page }) => {
      await open(page, ALL);
      await showdown(page).click();
      await page.getByRole('button', { name: /Mika/ }).click();
      await expect.poll(() => look<number>(page, 'run.world?.tick ?? 0')).toBeGreaterThan(5);
      await look(page, '{ run.tries = 3; }');
      await expect(page.locator('#skip')).toBeVisible();
      const boxes = await Promise.all(['#me-face', '#mine', '#spirit', '#boss-fill', '#boss-name', '#boss-face', '#room-name', '#restart', '#skip', '#leave', '#mute', '#dash'].map(async (id) => ({ id, ...((await page.locator(id).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }) }))).then((all) => all.filter((b) => b.width > 0));
      for (const [i, a] of boxes.entries()) {
        expect(a.x >= 0 && a.x + a.width <= viewport.width && a.y + a.height <= viewport.height, `${a.id} is on the screen`).toBe(true);
        for (const b of boxes.slice(i + 1)) expect(a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1, `${a.id} and ${b.id}`).toBe(true);
      }
    });
  });
}
