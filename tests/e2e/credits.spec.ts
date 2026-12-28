import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => { await page.route('**/api/**', (r) => r.fulfill({ status: 503 })); });

for (const [width, height] of [[1280, 800], [390, 844], [360, 640], [844, 390]] as const) {
  test(`the credits open from the corner and close again at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
    const opener = page.getByRole('button', { name: 'Credits' });
    // The corner is its own: nothing on the menu is under it, once the title has dropped into place.
    await expect.poll(() => page.evaluate(() => {
      const mine = document.getElementById('credits-open')!.getBoundingClientRect();
      const title = document.createRange();
      title.selectNodeContents(document.getElementById('headline')!);
      // A line of text has empty room above its letters, which may touch the button.
      const room = parseFloat(getComputedStyle(document.getElementById('headline')!).fontSize) * 0.15;
      return ([[title, room], [document.getElementById('mute')!, 0], [document.getElementById('levels')!, 0]] as const).some(([o, above]) => { const r = o.getBoundingClientRect(); return r.left < mine.right && r.right > mine.left && r.top + above < mine.bottom && r.bottom > mine.top; });
    })).toBe(false);
    const box = page.locator('#credits');
    await opener.click();
    await expect(box).toContainText('Gemma 4');
    // Everybody is there, and every picture really shows somebody.
    await expect(box.locator('li')).toHaveText(['Aung Naing Oo', 'Juno', 'Mika', 'The Ghosts', 'The Landlord', 'Roller', 'Popper', 'Night Guard', 'Swan']);
    expect(await box.locator('img').evaluateAll((all) => all.every((i) => (i as HTMLImageElement).naturalWidth > 50))).toBe(true);
    await expect(page.locator('#cards')).toBeHidden();
    expect(await box.evaluate((b) => b.scrollHeight <= b.clientHeight && b.scrollWidth <= b.clientWidth)).toBe(true);
    // The keys that choose somebody do nothing here.
    expect(await box.locator('b').evaluateAll((all) => all.every((b) => b.scrollWidth <= b.clientWidth))).toBe(true);
    await page.keyboard.press('1');
    await expect(box).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(box).toBeHidden();
    await expect(opener).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(box).toBeVisible();
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(box).toBeHidden();
    await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
    // Out of the way once a level starts.
    await page.getByRole('button', { name: /Juno/ }).click();
    await expect(opener).toBeHidden();
  });
}
