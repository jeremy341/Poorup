import { test, expect } from '@playwright/test';

// Collects the Socket.IO frames a page sends so a test can prove what an action did NOT do.
function trackSentFrames(page) {
  const sent = [];
  page.on('websocket', socket => socket.on('framesent', frame => sent.push(String(frame.payload))));
  return sent;
}
const sentEvent = (sent, name) => sent.some(frame => frame.includes(`"${name}"`));

test.describe('Play Now and Quick Play', () => {
  test('Play Now opens Join Room and never joins, creates or queues anything', async ({ page }) => {
    const sent = trackSentFrames(page);
    await page.goto('/');
    await page.locator('#home-alias').fill('PLAYNOW');
    await expect(page.locator('#open-join-btn')).toHaveCount(0);
    await expect(page.locator('#play-now-btn')).toHaveText(/Play Now/);
    await expect(page.locator('#quick-play-btn')).toHaveText('Quick Play');
    sent.length = 0;
    await page.locator('#play-now-btn').click();
    await expect(page.locator('#rooms-modal')).toBeVisible();
    await expect(page.locator('#rooms-panel-join')).toBeVisible();
    await expect(page.locator('#room-join')).toBeFocused();
    await page.waitForTimeout(400);
    for (const event of ['create-room', 'join-room', 'list-rooms']) expect(sentEvent(sent, event), event).toBe(false);
    await page.keyboard.press('Escape');
    await expect(page.locator('#rooms-modal')).toBeHidden();
    await expect(page.locator('#view-home')).toBeVisible();
  });

  test('About Play Now opens the same Join Room modal without joining', async ({ page }) => {
    const sent = trackSentFrames(page);
    await page.goto('/about');
    await page.locator('#about-page-content [data-play-now]').click();
    await expect(page.locator('#view-home')).toBeVisible();
    await expect(page.locator('#rooms-modal')).toBeVisible();
    await expect(page.locator('#rooms-panel-join')).toBeVisible();
    await page.waitForTimeout(300);
    for (const event of ['create-room', 'join-room']) expect(sentEvent(sent, event), event).toBe(false);
  });

  test('Quick Play is the automatic path: it hosts a public table when none is open', async ({ page }) => {
    await page.goto('/');
    await page.locator('#home-alias').fill('QUICKGUEST');
    await page.locator('#quick-play-btn').click();
    await page.waitForFunction(() => [...document.querySelectorAll('#setup-wrap, #lobby-start-btn')].some(el => el.getClientRects().length > 0));
    await expect(page.locator('#view-game')).toBeVisible();
  });

  test('B, C, J, P, L, R and Space do nothing on the home screen', async ({ page }) => {
    await page.goto('/');
    await page.locator('#home-alias').fill('NOKEYS');
    await page.locator('#home-main').click({ position: { x: 4, y: 4 } });
    for (const key of ['b', 'c', 'j', 'p', 'l', 'r', 'Space']) await page.keyboard.press(key);
    await expect(page.locator('#rooms-modal')).toBeHidden();
    await expect(page.locator('#view-home')).toBeVisible();
    // Native activation still works: Tab to Play Now and press Enter.
    await page.locator('#play-now-btn').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#rooms-modal')).toBeVisible();
  });
});

test.describe('Lobby readiness', () => {
  test('guests press Ready; the host waits and sees who is pending', async ({ page, context }) => {
    const code = `RD${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    await page.goto('/');
    await page.locator('#home-alias').fill('RDYHOST');
    await page.locator('#open-create-btn').click();
    await page.locator('#room-create-visibility-selector [data-vis="private"]').click();
    await page.locator('#room-create-code').fill(code);
    await page.locator('#room-create-btn').click();
    await page.locator('#setup-start-btn').click();
    await expect(page.locator('#lobby-ready-btn')).toBeHidden();

    const guest = await context.newPage();
    await guest.goto('/');
    await guest.locator('#home-alias').fill('RDYGUEST');
    await guest.locator('#play-now-btn').click();
    await guest.locator('#room-join').fill(code);
    await guest.locator('#join-nickname').fill('RDYGUEST');
    await guest.locator('#join-room-submit').click();
    await guest.waitForFunction(() => [...document.querySelectorAll('#setup-wrap, #lobby-start-btn')].some(el => el.getClientRects().length > 0));
    if (await guest.locator('#setup-start-btn').isVisible()) await guest.locator('#setup-start-btn').click();

    // Host: Start Round is gated and the pending guest is named, as text.
    const guestSeat = page.locator('#player-list .player-row').filter({ has: page.getByText('RDYGUEST', { exact: true }) });
    await expect(guestSeat).toBeVisible();
    await expect(page.locator('#lobby-start-btn')).toBeDisabled();
    await expect(page.locator('#lobby-ready-note')).toContainText('WAITING FOR READY: RDYGUEST');
    await expect(guestSeat.getByText('NOT READY', { exact: true })).toBeVisible();

    // Guest: a labelled toggle with a pressed state, and a note.
    const ready = guest.locator('#lobby-ready-btn');
    await expect(ready).toBeVisible();
    await expect(ready).toHaveAttribute('aria-pressed', 'false');
    await expect(guest.locator('#lobby-start-btn')).toBeDisabled();
    await ready.click();
    await expect(ready).toHaveAttribute('aria-pressed', 'true');
    await expect(guest.locator('#lobby-ready-note')).toContainText('YOU ARE READY');

    // The guest can take it back.
    await ready.click();
    await expect(ready).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#lobby-start-btn')).toBeDisabled();
    await ready.click();
    await expect(page.locator('#lobby-start-btn')).toBeEnabled();
    await expect(page.locator('#lobby-ready-note')).toContainText('ALL PLAYERS READY');
    await expect(guestSeat.getByText('READY', { exact: true })).toBeVisible();

    await page.locator('#lobby-start-btn').click();
    await expect(page.locator('#view-game')).toBeVisible();
  });

  test('a solo table with a computer player starts without any Ready press', async ({ page }) => {
    await page.goto('/');
    await page.locator('#home-alias').fill('SOLOHOST');
    await page.locator('#play-vs-computer-btn').click();
    await expect(page.locator('#lobby-ready-btn')).toBeHidden();
    await page.waitForFunction(() => document.querySelector('#view-game') && !document.querySelector('#view-game').classList.contains('is-hidden'));
  });
});
