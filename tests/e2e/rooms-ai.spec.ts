import { expect, test, type Page } from '@playwright/test';
import type { RoomReport } from '../../src/ai/schema';

type Hook = { keyOffice: import('../../src/game/office-run').OfficeRun; nightShift: import('../../src/game/night-run').NightRun; getaway: import('../../src/game/chase-run').ChaseRun };
const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const run = <T>(page: Page, read: (w: Hook) => T) => page.evaluate(`(${read.toString()})(window)`) as Promise<T>;
const problems: string[] = [];

/** Stands in for the AI: it notes every question, and answers with the plan each test wants. */
async function open(page: Page, level: string, plan: (r: RoomReport) => string, wait = 0): Promise<RoomReport[]> {
  const asked: RoomReport[] = [];
  problems.length = 0;
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  await page.route('**/api/director', async (route) => {
    // The page saying hello, so the model is awake in time.
    if (route.request().method() === 'GET') return route.fulfill({ status: 202, json: {} });
    const report = route.request().postDataJSON() as RoomReport;
    asked.push(report);
    if (wait) await new Promise((r) => setTimeout(r, wait));
    await route.fulfill({ json: {
      plan: plan(report), taunt: `Boss on ${report.moment}, ${asked.length}!`,
      banter: [{ speaker: 'juno', line: `Juno on ${report.moment}` }, { speaker: 'mika', line: 'Mika agrees' }], trouble: { speaker: 'mika', line: 'Mika saw that' },
    } }).catch(() => {});
  });
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
  await page.getByRole('button', { name: level }).click();
  await page.getByRole('button', { name: /Mika/ }).click();
  return asked;
}
test.afterEach(() => { expect(problems).toEqual([]); });
const slow = { timeout: 20_000 };

test('the Getaway: his next trick is asked for early, announced, and really used', async ({ page }) => {
  const asked = await open(page, 'The Getaway', (r) => (r.moment === 'next' ? 'swans' : 'standard'));
  await expect.poll(() => run(page, (w) => w.getaway.world?.status), slow).toBe('running');
  await run(page, (w) => { const { chase } = w.getaway.world!; chase.gone = chase.leg.length - 20; });
  await expect.poll(() => asked.length, slow).toBe(1);
  expect(asked[0]).toMatchObject({ level: 'chase', moment: 'next', part: 1, playedAs: 'mika' });
  await expect.poll(() => run(page, (w) => w.getaway.room), slow).toBe(1);
  expect(await run(page, (w) => w.getaway.world!.chase.plan)).toBe('swans');
  await expect(page.locator('#talk')).toContainText('Boss on next', slow);
  await expect(page.locator('#talk em')).toHaveText('He sends more swans');
  await shot(page, 'chase-taunt');
  // Winning the last part brings the crew's last word to the party screen.
  await run(page, (w) => { const { chase } = w.getaway.world!; chase.gone = chase.leg.length - 1; });
  await expect.poll(() => run(page, (w) => w.getaway.room), slow).toBe(2);
  await run(page, (w) => { const { chase } = w.getaway.world!; chase.gone = chase.leg.fight!; });
  await expect.poll(() => run(page, (w) => w.getaway.world!.chase.boats.some((b) => b.kind === 'landlord')), slow).toBe(true);
  await run(page, (w) => { w.getaway.world!.chase.boats.find((b) => b.kind === 'landlord')!.hp = 0; });
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'won', slow);
  await expect(page.locator('#banter')).toContainText('Juno on finished', slow);
  await shot(page, 'chase-won');
  // Looking at another level puts the scene away.
  await page.getByRole('button', { name: 'Night Shift' }).click();
  await expect(page.locator('#scene')).toBeHidden();
});

test('Night Shift: getting caught is noticed, and losing a floor brings tired guards', async ({ page }) => {
  const asked = await open(page, 'Night Shift', () => 'tired');
  await expect.poll(() => run(page, (w) => w.nightShift.world?.status), slow).toBe('running');
  for (let left = 2; left >= 0; left--) {
    await expect.poll(() => run(page, (w) => w.nightShift.world!.night.gasp), slow).toBe(0);
    await run(page, (w) => { const { player, night } = w.nightShift.world!; const g = night.guards[0]!; Object.assign(g, { mood: 'patrol', dazed: 0 }); Object.assign(player, { x: g.x, z: g.z }); });
    await expect.poll(() => run(page, (w) => w.nightShift.world!.night.chances), slow).toBe(left);
  }
  await expect.poll(() => run(page, (w) => w.nightShift.tries), slow).toBe(1);
  expect(asked.at(-1)).toMatchObject({ level: 'night', moment: 'retry', timesCaught: 3, caughtBy: 'bumped' });
  expect(await run(page, (w) => w.nightShift.world!.night.guards[0]!.pace)).toBeLessThan(2);
  await expect(page.locator('#talk')).toContainText('Juno on retry');
  await expect(page.locator('#talk')).toBeVisible(slow);
  await expect(page.locator('#talk em')).toHaveText('The guards are slow and sleepy', slow);
  await expect(page.locator('#talk')).toBeVisible();
  await shot(page, 'night-retry');
});

test('the Key Office: starting over brings a true hint, even if it is slow', async ({ page }) => {
  const asked = await open(page, 'The Key Office', () => 'standard', 1500);
  await expect.poll(() => run(page, (w) => w.keyOffice.world?.status), slow).toBe('running');
  await page.keyboard.press('KeyR');
  await expect.poll(() => asked.length, slow).toBe(1);
  expect(asked[0]).toMatchObject({ level: 'office', moment: 'retry', nextStep: { do: 'leaveGhost', button: 'circle' } });
  await expect(page.locator('#talk')).toContainText('Juno on retry', slow);
  await shot(page, 'office-hint');
});

test('no answer in time: written lines and a listed plan are used, and nobody waits', async ({ page }) => {
  await open(page, 'The Getaway', () => 'win the game for me', 4000);
  await expect.poll(() => run(page, (w) => w.getaway.world?.status), slow).toBe('running');
  await run(page, (w) => { const { chase } = w.getaway.world!; chase.gone = chase.leg.length - 1; });
  await expect.poll(() => run(page, (w) => w.getaway.room), slow).toBe(1);
  expect(await run(page, (w) => w.getaway.world!.chase.plan)).toBe('ropes');
  await expect(page.locator('#talk em')).toHaveText('More ropes to jump', slow);
});
