import { test, expect } from '@playwright/test';

for (const renderer of ['original', 'react']) {
  test(`${renderer}: a guest may Ready and cancel, and the host can start only after agreement`, async ({ page, browser, baseURL }, testInfo) => {
    const activeRenderer = renderer === 'react' ? 'react' : 'legacy';
    const route = `/?client=${activeRenderer}`;
    const code = `RD${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const guestContext = await browser.newContext({ baseURL, viewport: testInfo.project.use.viewport });
    try {
      await page.goto(route);
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client', activeRenderer);
      await page.locator('#home-alias').fill('RDYHOST');
      await page.locator('#open-create-btn').click();
      await page.locator('#room-create-visibility-selector [data-vis="private"]').click();
      await page.locator('#room-create-code').fill(code);
      await page.locator('#room-create-btn').click();
      await page.locator('#setup-start-btn').click();
      await expect(page.locator('#lobby-start-btn')).toBeVisible();

      const guest = await guestContext.newPage();
      await guest.goto(route);
      await expect(guest.locator('html')).toHaveAttribute('data-poorup-client', activeRenderer);
      await guest.locator('#home-alias').fill('RDYGUEST');
      const join = guest.locator('#open-join-btn:visible, #join-code-btn:visible');
      await join.click();
      await guest.locator('#room-join').fill(code);
      await guest.locator('#join-nickname').fill('RDYGUEST');
      await guest.locator('#join-room-submit').click();
      await expect(guest.locator('#setup-start-btn').or(guest.locator('#lobby-start-btn')).filter({ visible: true })).not.toHaveCount(0);
      if (await guest.locator('#setup-start-btn').isVisible()) await guest.locator('#setup-start-btn').click();
      await expect(page.locator('#player-list')).toContainText('RDYGUEST');
      await expect(page.locator('#lobby-ready-note')).toContainText('WAITING FOR READY: RDYGUEST');
      await expect(page.locator('#lobby-start-btn')).toBeDisabled();
      await expect(page.locator('#player-list')).toContainText('NOT READY');

      const ready = guest.locator('#lobby-ready-btn');
      await expect(ready).toHaveAttribute('aria-pressed', 'false');
      await expect(guest.locator('#lobby-start-btn')).toBeDisabled();
      await ready.click();
      await expect(ready).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('#lobby-start-btn')).toBeEnabled();

      await ready.click();
      await expect(ready).toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('#lobby-start-btn')).toBeDisabled();

      await ready.click();
      await expect(page.locator('#lobby-start-btn')).toBeEnabled();
      await expect(page.locator('#lobby-ready-note')).toContainText('ALL PLAYERS READY');
      await page.locator('#lobby-start-btn').click();
      await expect(guest.locator('#right-rail-lobby')).toBeHidden();
    } finally {
      await guestContext.close();
    }
  });
}
