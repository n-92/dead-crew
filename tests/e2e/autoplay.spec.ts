import { expect, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] }, launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] } });

test('where the browser allows sound at once, the first screen steps aside', async ({ page }) => {
  await page.route('**/api/**', (r) => r.fulfill({ status: 503 }));
  await page.goto('/');
  await expect(page.locator('#cards')).toBeVisible();
  await expect(page.locator('#start')).toBeHidden();
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
});
