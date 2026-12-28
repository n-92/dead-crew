import { expect, test, type Page } from '@playwright/test';

/** What the AI says after a win. It arrives well after the menu has opened. */
const LATE = 3500;
const says = (speaker: string, line: string) => ({ speaker, line });
const ANSWER = { taunt: 'Rent!', banter: [says('juno', 'We won, and I barely broke a sweat today!'), says('mika', 'You broke three lamps.')],
  trouble: says('juno', 'Oops!'), bossArrives: says('juno', 'Hat!'), lowHealth: says('mika', 'Ouch!'), bossAngry: says('juno', 'Angry!') };
const beaten = { best: { lives: 1, seconds: 60 }, office: 60, night: 60, chase: 60, street: 60, roofs: 60, laundry: 60, tide: 60, party: 60, duel: 60 };
type Hook = {
  stage: { rig: { camera: { position: { clone(): { set(x: number, y: number, z: number): unknown } } }; onScreen(at: unknown): { y: number } } };
  deadCrew: import('../../src/game/session').Session;
  town: Record<string, { world?: { tick: number; status: string } }>;
};

const open = async (page: Page, level: string) => {
  await page.addInitScript((save) => localStorage.setItem('dead-crew', JSON.stringify(save)), beaten);
  await page.route('**/api/**', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 202, json: {} });
    if (!route.request().url().includes('director')) return route.fulfill({ status: 204 });
    await new Promise((done) => setTimeout(done, LATE));
    await route.fulfill({ json: { ...ANSWER, plan: level === 'The Landlord' ? 'charge' : 'standard' } }).catch(() => {});
  });
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');
  await page.getByRole('button', { name: level }).click();
  await page.getByRole('button', { name: /Juno/ }).click();
};

/** How far the boots stand above the top of the buttons, in pixels. */
const clear = (page: Page) => page.evaluate(() => {
  const { rig } = (window as unknown as Hook).stage;
  const boots = rig.camera.position.clone();
  boots.set(0, 0, 3.3);
  return document.querySelector<HTMLElement>('#menu footer')!.offsetTop - rig.onScreen(boots).y;
});

const showsEverybody = async (page: Page) => {
  await expect(page.locator('#banter')).toContainText('barely broke a sweat', { timeout: 20_000 });
  // The camera and the buttons settle.
  await expect(page.locator('#menu footer')).toHaveCSS('opacity', '1');
  await expect.poll(() => clear(page)).toBeGreaterThan(0);
  // Anything else that makes the buttons taller moves the camera too.
  await page.evaluate(() => { const more = document.createElement('p'); more.style.height = '45px'; document.querySelector('#menu footer')!.append(more); });
  await expect.poll(() => clear(page)).toBeGreaterThan(0);
};

for (const [id, name, width, height] of [
  ['office', 'The Key Office', 1440, 620], ['night', 'Night Shift', 1280, 800], ['chase', 'The Getaway', 844, 390], ['street', 'Moving Day', 844, 390], ['roofs', 'The Rooftops', 768, 1024],
  ['laundry', 'The Laundromat', 1000, 752], ['tide', 'High Tide', 390, 844], ['party', 'Block Party', 1000, 752], ['duel', 'The Showdown', 360, 640],
] as const) {
  test(`after winning ${name} at ${width} by ${height}, everybody shows down to the boots`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, name);
    await expect.poll(() => page.evaluate((level) => {
      const { world } = (window as unknown as Hook).town[level]!;
      if (world?.status === 'running' && world.tick > 5) world.status = 'won';
      return document.body.dataset.phase;
    }, id), { timeout: 60_000, intervals: [100] }).toBe('won');
    await showsEverybody(page);
    // The sound button never sits on a level or a card.
    expect(await page.evaluate(() => {
      const mute = document.getElementById('mute')!.getBoundingClientRect();
      return [...document.querySelectorAll('#stamps button, #cards button')].filter((b) => { const r = b.getBoundingClientRect(); return r.left < mute.right && r.right > mute.left && r.top < mute.bottom && r.bottom > mute.top; }).length;
    })).toBe(0);
  });
}

test('between lives of the first level, everybody shows down to the boots', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 752 });
  await open(page, 'The Landlord');
  await page.waitForFunction(() => (window as unknown as Hook).deadCrew.world!.tick > 60);
  await page.evaluate(() => { const { player } = (window as unknown as Hook).deadCrew.world!; player.hp = 1; player.safeTicks = 0; (window as unknown as Hook).deadCrew.world!.status = 'dead'; });
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'nextLife', { timeout: 20_000 });
  await showsEverybody(page);
});
