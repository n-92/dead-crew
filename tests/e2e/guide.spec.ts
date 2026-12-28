import { expect, test, type Page } from '@playwright/test';
import { silentUntilPressed } from './first-visit';

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(async ({ page }) => { await silentUntilPressed(page); await page.route('**/api/**', (r) => r.fulfill({ status: 503 })); });
/** Past the first screen. Its button never stops pulsing, so there is no waiting for it to hold still. */
const enter = async (page: Page) => { await expect(page.locator('#start button')).toBeVisible({ timeout: 20_000 }); await page.locator('#start button').click({ force: true }); await expect(page.locator('#start')).toBeHidden(); };
const ALL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

test('every level starts with its own guide, and any key begins the first stage', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const level of ALL) {
    await page.goto('/?unlock');
    await enter(page);
    await page.locator('#stamps button').nth(level).click();
    const name = await page.locator('#level-name').textContent();
    await page.locator('#cards button').first().click();
    await expect(page.locator('#guide h2')).toHaveText(name!);
    expect(await page.locator('#guide kbd.used').count()).toBeGreaterThan(0);
    await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
    await page.waitForTimeout(400);
    await page.keyboard.press('Space');
    await expect(page.locator('#guide')).toBeHidden();
    await expect(page.locator('body')).toHaveAttribute('data-phase', 'playing');
  }
  expect(errors).toEqual([]);
});

test('Escape goes back to the menu, and a guide shows once a visit', async ({ page }) => {
  await page.goto('/');
  await enter(page);
  await page.locator('#stamps button').nth(1).click();
  await page.locator('#cards button').first().click();
  await expect(page.locator('#guide')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
  await page.locator('#cards button').first().click();
  await expect(page.locator('#guide')).toBeVisible();
  await page.waitForTimeout(400);
  await page.locator('#guide button').click();
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'playing');
  await page.locator('#leave').click();
  await page.locator('#cards button').first().click();
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'playing');
  await expect(page.locator('#guide')).toBeHidden();
});

for (const [name, width, height] of [['upright', 360, 640], ['sideways', 740, 360]] as const) {
  test(`on a phone held ${name} every guide shows fingers and fits`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    await silentUntilPressed(page);
    await page.route('**/api/**', (r) => r.fulfill({ status: 503 }));
    for (const level of ALL) {
      await page.goto('/?unlock');
    await enter(page);
      await page.locator('#stamps button').nth(level).tap();
      await page.locator('#cards button').last().tap();
      const start = page.locator('#guide button');
      await expect(start).toHaveText('Tap to start');
      await expect(page.locator('#guide kbd')).toHaveCount(0);
      expect(await page.locator('#guide .stick').count()).toBeGreaterThan(0);
      const [over, wide] = await page.locator('#guide').evaluate((g) => [g.scrollHeight - g.clientHeight, g.scrollWidth - g.clientWidth]);
      expect(over).toBeLessThanOrEqual(0);
      expect(wide).toBeLessThanOrEqual(0);
      if (level > 0) continue;
      await page.waitForTimeout(400);
      await start.tap();
      await expect(page.locator('body')).toHaveAttribute('data-phase', 'playing');
    }
    await context.close();
  });
}

test('a bubble comes and goes with the voice', async ({ page }) => {
  // Notes when a voice really starts and ends, and when the bubble can be seen.
  await page.addInitScript(() => {
    localStorage.setItem('dead-crew-no-guide', '1');
    const clips = new WeakMap<AudioBuffer, number>();
    const log = { voice: [] as number[][], bubble: [] as number[] };
    Object.assign(window, { log });
    const decode = AudioContext.prototype.decodeAudioData;
    AudioContext.prototype.decodeAudioData = async function (data: ArrayBuffer) { const clip = await decode.call(this, data); clips.set(clip, 1); return clip; };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args: []) { if (this.buffer && clips.has(this.buffer)) log.voice.push([performance.now(), this.buffer.duration / this.playbackRate.value * 1000]); return start.apply(this, args); };
    const watch = () => {
      const box = document.getElementById('talk');
      if (box) { const seen = !box.hidden && !box.classList.contains('waiting') && getComputedStyle(box).visibility === 'visible'; if (seen !== (log.bubble.length % 2 === 1)) log.bubble.push(performance.now()); }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  await page.goto('/');
  await page.locator('#stamps button').nth(1).click();
  await page.locator('#cards button').first().click();
  type Log = { voice: [number, number][]; bubble: number[] };
  const log = () => page.evaluate(() => (window as unknown as { log: Log }).log);
  await expect.poll(async () => (await log()).bubble.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(2);
  const { voice, bubble } = await log();
  const [at, long] = voice[0]!;
  expect(Math.abs(bubble[0]! - at)).toBeLessThan(400);
  expect(bubble[1]! - at).toBeGreaterThan(long - 100);
});
