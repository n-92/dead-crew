import { expect, test, type Page } from '@playwright/test';

type Hook = { deadCrew: import('../../src/game/session').Session };
const phase = (page: Page, value: string, timeout = 10_000) =>
  expect(page.locator('body')).toHaveAttribute('data-phase', value, { timeout });
const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

/** Runs the real page loop, but skips ahead so tests don't wait for a full fight. */
const loseLife = (page: Page) =>
  page.evaluate(() => { (window as unknown as Hook).deadCrew.world!.player.hp = 0; });

const DIRECTION = {
  plan: 'charge', taunt: 'Keep running! My fees run faster!',
  banter: [{ speaker: 'juno', line: 'You got posted by a letterbox. Again.' }, { speaker: 'mika', line: 'It was a very determined letterbox, okay?' }],
  bossArrives: { speaker: 'juno', line: 'Big hat, dead ahead!' }, lowHealth: { speaker: 'mika', line: 'One hit left. No pressure.' }, bossAngry: { speaker: 'juno', line: 'He’s cracking! Keep going!' },
};

test.beforeEach(async ({ page }) => {
  // Tests never call the real AI. This stands in for its answer.
  await page.route('**/api/director', (route) => route.fulfill({ json: DIRECTION }));
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  await page.goto('/');
  await phase(page, 'title');
  (page as Page & { problems: string[] }).problems = problems;
});
test.afterEach(({ page }) => {
  expect((page as Page & { problems: string[] }).problems).toEqual([]);
});

test('three lives build a crew, then the attempt ends and restarts', async ({ page }) => {
  await page.getByRole('button', { name: /Mika/ }).click();
  await phase(page, 'playing');
  for (let life = 1; life <= 3; life++) {
    // Check at once: a ghost leaves when its (here very short) recording ends.
    expect(await page.evaluate(() => (window as unknown as Hook).deadCrew.world!.ghosts.length)).toBe(life - 1);
    await page.waitForFunction(() => (window as unknown as Hook).deadCrew.world!.tick > 60);
    await loseLife(page);
    await phase(page, life < 3 ? 'nextLife' : 'lost');
    await page.getByRole('button', { name: /Juno/ }).click();
    await phase(page, 'playing');
  }
  expect(await page.evaluate(() => (window as unknown as Hook).deadCrew.world!.ghosts.length)).toBe(0);
});

test('the AI reacts between lives, and its boss plan is announced and used', async ({ page }) => {
  let report: Record<string, unknown> = {};
  await page.route('**/api/director', (route) => { report = route.request().postDataJSON() ?? report; return route.fulfill({ json: DIRECTION }); });
  await page.getByRole('button', { name: /Mika/ }).click();
  await page.waitForFunction(() => (window as unknown as Hook).deadCrew.world!.tick > 60);
  await loseLife(page);
  await phase(page, 'nextLife');
  await expect(page.locator('#banter')).toContainText('determined letterbox');
  await expect(page.locator('#notice')).toHaveText('Next life: he charges twice as often');
  expect(report).toMatchObject({ playedAs: 'mika', outcome: 'lifeLost', currentPlan: 'standard' });
  await page.getByRole('button', { name: /Juno/ }).click();
  await expect(page.locator('#talk')).toContainText('He charges twice as often');
  expect(await page.evaluate(() => (window as unknown as Hook).deadCrew.world!.tactic)).toBe('charge');
});

test('a slow or broken AI never holds the player up', async ({ page }) => {
  // Slower than the two-second death scene, but inside the five seconds the game waits.
  await page.route('**/api/director', async (route) => { await new Promise((r) => setTimeout(r, 4400)); await route.fulfill({ json: { plan: 'cheat' } }).catch(() => {}); });
  await page.getByRole('button', { name: /Mika/ }).click();
  await page.waitForFunction(() => (window as unknown as Hook).deadCrew.world!.tick > 60);
  await loseLife(page);
  await phase(page, 'nextLife');
  // Play on before the answer arrives: written lines and a listed plan are used.
  await page.getByRole('button', { name: /Juno/ }).click();
  await phase(page, 'playing');
  await expect(page.locator('#talk')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as Hook).deadCrew.world!.tactic)).not.toBe('standard');
  await loseLife(page);
  await phase(page, 'nextLife');
  // Nobody has a bubble until there is something to say.
  await expect(page.locator('#banter li')).toHaveCount(0);
  await expect(page.locator('#banter li.on')).toBeVisible({ timeout: 8000 });
  await expect(page.locator('#banter li.on')).toHaveCount(1);
});

test('keyboard only: pick, move, dash, pause and win', async ({ page }) => {
  await page.keyboard.press('Enter');
  await phase(page, 'playing');
  await expect(page.locator('#hint')).toBeVisible();
  await page.keyboard.down('KeyD');
  await page.waitForFunction(() => (window as unknown as Hook).deadCrew.world!.player.x > 1);
  await expect(page.locator('#hint')).toBeHidden();
  await page.keyboard.press('Space');
  await page.waitForFunction(() => (window as unknown as Hook).deadCrew.world!.player.dashCooldown > 0);
  await page.keyboard.up('KeyD');

  await page.keyboard.press('Escape');
  await expect(page.locator('#resume')).toBeFocused();
  const before = await page.evaluate(() => (window as unknown as Hook).deadCrew.world!.tick);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as Hook).deadCrew.world!.tick)).toBe(before);
  await page.keyboard.press('Enter');

  await page.evaluate(() => { const w = (window as unknown as Hook).deadCrew.world!; w.tick = 959; w.player.hp = 99; });
  await page.waitForFunction(() => (window as unknown as Hook).deadCrew.world!.enemies.some((e) => e.kind === 'boss'));
  await page.evaluate(() => { (window as unknown as Hook).deadCrew.world!.enemies.find((e) => e.kind === 'boss')!.hp = 0; });
  await phase(page, 'won');
  await expect(page.locator('#message')).toContainText('best yet');
  await page.reload();
  // The menu shows the star, and no boxes of text.
  await expect(page.locator('#stamps button').first()).toHaveClass(/done/);
  await expect(page.locator('#message')).toBeHidden();
});

for (const [name, width, height] of [['phone', 390, 844], ['small', 360, 740], ['sideways', 844, 390], ['desktop', 1280, 800]] as const) {
  test(`a real fight at ${name} size`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await shot(page, `${name}-1-title`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const card of await page.locator('.card').all()) await expect(card).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: /Mika/ }).click();
    const keys = ['KeyA', 'KeyS', 'KeyD', 'KeyW'];
    for (let life = 0; life < 3; life++) {
      const until = Date.now() + 6_000;
      for (let i = 0; Date.now() < until; i++) {
        if (await page.locator('body').getAttribute('data-phase') !== 'playing') break;
        const key = keys[i % 4]!;
        await page.keyboard.down(key);
        await page.waitForTimeout(260);
        await page.keyboard.up(key);
        if (i === 12) await shot(page, `${name}-${life + 2}-fight`);
      }
      const now = await page.evaluate(() => ({ tick: (window as unknown as Hook).deadCrew.world!.tick, phase: (window as unknown as Hook).deadCrew.phase }));
      if (life === 2) {
        await page.evaluate(() => { const w = (window as unknown as Hook).deadCrew.world!; w.player.hp = 99; if (w.tick < 959) w.tick = 959; });
        await page.waitForTimeout(3500);
        await shot(page, `${name}-5-boss`);
        break;
      }
      if (now.phase === 'playing') await loseLife(page);
      await phase(page, 'nextLife');
      await expect(page.locator('#notice')).not.toBeEmpty();
      if (life === 0) await shot(page, `${name}-2-next`);
      for (const card of await page.locator('.card').all()) await expect(card).toBeInViewport({ ratio: 1 });
      await page.getByRole('button', { name: life ? /Mika/ : /Juno/ }).click();
      await phase(page, 'playing');
    }
  });
}
