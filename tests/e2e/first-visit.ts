import type { Page } from '@playwright/test';

/** Playwright looking at a page counts as a user action, which unlocks sound. This keeps it locked until a real press, as for a player. */
export const silentUntilPressed = (page: Page) => page.addInitScript(() => {
  let pressed = false;
  for (const type of ['pointerdown', 'click', 'keydown']) window.addEventListener(type, (e) => { if (e.isTrusted) pressed = true; }, { capture: true });
  const Real = window.AudioContext;
  window.AudioContext = class extends Real {
    constructor() { super(); if (!pressed) void super.suspend(); }
    get state() { return pressed ? super.state : 'suspended'; }
    resume() { return pressed ? super.resume() : Promise.resolve(); }
  };
});
