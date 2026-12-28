import { expect, test, type Page } from '@playwright/test';

/** Counts the voice clips that start. They are the only sounds that come from files. */
const listen = (page: Page) => page.addInitScript(() => {
  const clips = new WeakSet<AudioBuffer>();
  Object.assign(window, { heard: 0 });
  const decode = AudioContext.prototype.decodeAudioData;
  AudioContext.prototype.decodeAudioData = async function (data: ArrayBuffer) { const clip = await decode.call(this, data); clips.add(clip); return clip; };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args: []) { if (this.buffer && clips.has(this.buffer)) (window as unknown as { heard: number }).heard++; return start.apply(this, args); };
});
const heard = (page: Page) => page.evaluate(() => (window as unknown as { heard: number }).heard);

const LIVE = { plan: 'standard', taunt: 'Rent!', banter: [{ speaker: 'juno', line: 'Brand new words!' }, { speaker: 'mika', line: 'Quite new.' }], trouble: { speaker: 'juno', line: 'Oops, new trouble!' } };

test('written lines are spoken, and mute keeps everybody quiet', async ({ page }) => {
  const files: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => { if (r.url().includes('/voices/')) files.push(`${r.status()} ${r.url().split('/').pop()}`); });
  await listen(page);
  await page.route('**/api/director', (r) => r.fulfill({ status: 503 }));
  await page.goto('/');
  await page.locator('#levels button').nth(1).click();
  await page.locator('#cards button').first().click();
  await expect.poll(() => files.length).toBeGreaterThan(0);
  expect(files[0]).toMatch(/^200 (juno|mika)-\w+\.mp3$/);
  await expect.poll(() => heard(page)).toBeGreaterThan(0);
  await page.locator('#mute').click();
  const before = await heard(page);
  const fetched = files.length;
  await page.keyboard.press('r');
  await page.waitForTimeout(1500);
  expect(await heard(page)).toBe(before);
  expect(files.length).toBe(fetched);
  expect(errors).toEqual([]);
});

test('live lines are spoken by the server that wrote them', async ({ page }) => {
  const asked: string[] = [];
  await listen(page);
  await page.route('**/api/director', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 202, json: {} }) : r.fulfill({ json: LIVE })));
  await page.route('**/api/voice/**', (r) => { asked.push(r.request().url()); return r.fulfill({ status: 204 }); });
  await page.goto('/');
  await page.locator('#levels button').nth(1).click();
  await page.locator('#cards button').first().click();
  await page.waitForFunction(() => document.body.dataset.phase === 'playing');
  await page.waitForTimeout(500);
  await page.keyboard.press('r');
  await expect(page.locator('#talk')).toContainText('new', { timeout: 15_000 });
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  // A voice that never arrives does not hold up the words.
  await expect(page.locator('#talk')).toBeHidden({ timeout: 15_000 });
});

test('live lines are spoken in the middle of a fight too', async ({ page }) => {
  const asked: string[] = [];
  const line = (speaker: string, text: string) => ({ speaker, line: text });
  await page.route('**/api/director', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 202, json: {} }) : r.fulfill({ json: {
    plan: 'rings', taunt: 'New rings!', banter: [line('juno', 'New one.'), line('mika', 'New two.')], bossArrives: line('juno', 'New hat!'), lowHealth: line('mika', 'New ouch!'), bossAngry: line('juno', 'New rage!') } })));
  await page.route('**/api/voice/**', (r) => { asked.push(r.request().url()); return r.fulfill({ status: 204 }); });
  await page.goto('/');
  await page.locator('[data-character=mika]').click();
  await page.evaluate(() => { (window as any).deadCrew.world.player.hp = 0; });
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'nextLife', { timeout: 20_000 });
  await page.locator('[data-character=juno]').click();
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'playing');
  await page.waitForTimeout(300);
  await page.evaluate(() => { (window as any).deadCrew.world.player.hp = 1; });
  await expect(page.locator('#talk')).toContainText('New ouch!', { timeout: 10_000 });
  await expect.poll(() => asked.some((url) => url.includes('/mika-'))).toBe(true);
});
