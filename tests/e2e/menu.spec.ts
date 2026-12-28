import { expect, test } from '@playwright/test';
import { silentUntilPressed } from './first-visit';

test.beforeEach(async ({ page }) => {
  await silentUntilPressed(page);
  await page.route('**/api/**', (r) => r.fulfill({ status: 503 }));
  // Counts the notes written while sound is really running.
  await page.addInitScript(() => {
    Object.assign(window, { notes: 0 });
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) { if (this.context.state === 'running') (window as unknown as { notes: number }).notes++; return start.apply(this, args); };
  });
});
const notes = (page: import('@playwright/test').Page) => page.evaluate(() => (window as unknown as { notes: number }).notes);

test.describe('as a player meets it', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  for (const how of ['click', 'key'] as const) {
    test(`the first screen asks for a ${how}, and that starts the music without choosing anything`, async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('#start button')).toBeVisible();
      await expect(page.locator('#cards')).toBeHidden();
      expect(await notes(page)).toBe(0);
      if (how === 'click') await page.mouse.click(300, 300); else await page.keyboard.press('Enter');
      await expect.poll(() => notes(page)).toBeGreaterThan(10);
      await expect(page.locator('#start')).toBeHidden();
      await expect(page.locator('#cards')).toBeVisible();
      await expect(page.locator('#guide')).toBeHidden();
      await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
    });
  }
});

test('music starts with the first click on the main screen, and mute stops it', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => document.body.dataset.phase === 'title');
  await page.locator('#stamps button').nth(2).click();
  await expect.poll(() => notes(page)).toBeGreaterThan(10);
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
  await page.locator('#mute').click();
  await page.waitForTimeout(400);
  const before = await notes(page);
  await page.waitForTimeout(800);
  expect(await notes(page)).toBe(before);
});

test('the characters stand clear of the title and the buttons at any size', async ({ page }) => {
  await page.goto('/');
  for (const [width, height] of [[1280, 800], [1440, 620], [390, 844], [360, 640], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    const rows = await page.evaluate(async () => {
      const { CameraRig } = await import('/src/view/camera.ts' as string);
      const menu = document.getElementById('menu')!;
      const [header, footer] = [menu.querySelector('header')!, menu.querySelector('footer')!];
      const rig = new CameraRig();
      rig.resize(innerWidth, innerHeight);
      const free = { top: header.offsetTop + header.offsetHeight, bottom: footer.offsetTop };
      rig.setFree(free.top + 14, free.bottom - 10);
      rig.showLineup();
      rig.cut();
      rig.update(null, 0, 0);
      const at = (x: number, y: number, z: number) => { const p = rig.camera.position.clone().set(x, y, z); return rig.onScreen(p); };
      return { ...free, boots: at(0, 0, 3.3).y, hair: at(0, 2.93, 2.7).y, hat: at(0, 4.27, -4.6).y, side: at(3, 1, 4).x };
    });
    expect(rows.boots).toBeLessThan(rows.bottom);
    expect(Math.min(rows.hair, rows.hat)).toBeGreaterThan(rows.top);
    expect(rows.side).toBeLessThan(width + 8);
  }
});
