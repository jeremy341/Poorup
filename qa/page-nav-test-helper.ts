import type { Locator } from '@playwright/test';

// Use the same entry point as a player: on narrow screens open the page navigation
// disclosure before selecting a destination; on wide screens the tabs are inline.
export async function clickPageNav(destination: Locator): Promise<void> {
  const menuToggle = destination.locator("xpath=ancestor::header[1]").locator("[data-nav-toggle]");
  if (await menuToggle.isVisible() && await menuToggle.getAttribute("aria-expanded") !== "true") {
    await menuToggle.click();
  }
  await destination.click();
}
