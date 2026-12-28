import { devices, expect, test } from '@playwright/test';

type Hook = { deadCrew: import('../../src/game/session').Session };
const { defaultBrowserType: _unused, ...phone } = devices['Pixel 7'];
test.use(phone);

test('touch: drag to move, second finger and button both dash', async ({ page }) => {
  await page.goto('/');
  await page.locator('.card').first().tap();
  await expect(page.locator('#dash')).toBeVisible();
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number; id: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const player = () => page.evaluate(() => { const p = (window as unknown as Hook).deadCrew.world!.player; return { x: p.x, dash: p.dashCooldown }; });

  await send('touchStart', [{ x: 120, y: 500, id: 1 }]);
  await send('touchMove', [{ x: 190, y: 500, id: 1 }]);
  await expect.poll(async () => (await player()).x).toBeGreaterThan(1);
  await send('touchStart', [{ x: 190, y: 500, id: 1 }, { x: 250, y: 400, id: 2 }]);
  await expect.poll(async () => (await player()).dash).toBeGreaterThan(0);
  await send('touchEnd', []);
  await expect.poll(async () => (await player()).dash).toBe(0);
  const stopped = (await player()).x;
  await page.waitForTimeout(200);
  expect((await player()).x).toBeCloseTo(stopped);
  await page.locator('#dash').tap();
  await expect.poll(async () => (await player()).dash).toBeGreaterThan(0);
});
