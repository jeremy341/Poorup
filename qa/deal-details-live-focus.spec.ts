import { test, expect } from '@playwright/test';
import { openApp } from './support/open-app.ts';

for (const renderer of ['legacy', 'react']) {
  test(`outgoing deal keeps its keyboard focus while the other player rolls (${renderer})`, async ({ page: host, browser }) => {
    const guestContext = await browser.newContext();
    try {
      const guest = await guestContext.newPage();
      const code = `F${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      await openApp(host, `/?client=${renderer}`);
      await host.locator('#home-alias').fill('FOCUS HOST');
      await host.locator('#open-create-btn').click();
      await host.locator('#room-create-visibility-selector [data-vis="private"]').click();
      await host.locator('#room-create-code').fill(code);
      await host.locator('#room-create-btn').click();
      await host.locator('#setup-start-btn').click();
      await openApp(guest, new URL(`/?client=${renderer}`, host.url()).href);
      await guest.locator('#join-code-btn').click();
      await guest.locator('#room-join').fill(code);
      await guest.locator('#join-nickname').fill('FOCUS GUEST');
      await guest.locator('#join-room-submit').click();
      const enterParlor = guest.locator('#setup-start-btn:enabled');
      const ready = guest.locator('#lobby-ready-btn');
      await expect(enterParlor.or(ready).filter({ visible: true })).toBeVisible();
      if (await enterParlor.isVisible()) await enterParlor.click();
      await ready.click();
      await host.locator('#lobby-start-btn').click();
      await expect(host.locator('#view-game')).toBeVisible();
      await expect(guest.locator('#view-game')).toBeVisible();

      const [roller, sender, rollerName] = await host.locator('#roll-btn').isEnabled()
        ? [host, guest, 'FOCUS HOST'] : [guest, host, 'FOCUS GUEST'];
      await sender.getByRole('button', { name: `Trade with ${rollerName}` }).click();
      await sender.locator('#trade-my-cash').fill('100');
      await sender.locator('#trade-send').click();

      await roller.locator('#offer-close').click();
      await sender.locator('#tab-deals').click();
      await sender.locator('#deals-filter-outgoing').click();
      const outgoing = sender.locator('[data-deal-view^="trade:"]');
      await outgoing.click();
      const tradeId = (await outgoing.getAttribute('data-deal-view'))!.slice('trade:'.length);
      const adjust = sender.locator('#deal-detail-card [data-deal-action="adjust"]');
      await expect(sender.locator('#deal-detail-close')).toBeFocused();
      await sender.keyboard.press('Tab'); // Cancel trade
      await sender.keyboard.press('Tab'); // Adjust
      await expect(adjust).toBeFocused();

      await sender.evaluate(async (id) => {
        const { socket } = await import('/clientSocketAdapter.js');
        window.seenRollWithPendingTrade = false;
        const observeRoll = ({ game }: { game: { lastDice?: number[]; pendingTrade?: { id?: string } | null } }) => {
          if (!game.lastDice?.some(die => die > 0) || game.pendingTrade?.id !== id) return;
          window.seenRollWithPendingTrade = true;
          socket!.off('update-state', observeRoll);
        };
        socket!.on('update-state', observeRoll);
      }, tradeId);
      await roller.locator('#roll-btn').click();
      await expect.poll(() => sender.evaluate(() => window.seenRollWithPendingTrade)).toBe(true);
      await expect(sender.locator('#deal-detail-modal')).toBeVisible();
      await expect(adjust).toBeFocused({ timeout: 1500 });
    } finally {
      await guestContext.close();
    }
  });
}
