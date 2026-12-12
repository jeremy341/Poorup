import { test, expect } from '@playwright/test';

test.skip(({ viewport }) => viewport?.width !== 2560, 'Regression uses the desktop header tab order.');

const destinations = {
  rankings: '[data-ranking-stage]',
  social: '[data-social-guest-gate]',
};

for (const client of ['legacy', 'react']) {
  for (const [view, initialFocus] of Object.entries(destinations)) {
    test.describe(client + ' ' + view, () => {
      test.beforeEach(async ({ page }) => {
        await page.goto('/?client=' + client);
        await expect(page.locator('html')).toHaveAttribute('data-poorup-client', client);
        await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
        // Schedule the real navigation focus, but let trusted input reach the page before
        // the next animation frame. Don't change or intercept the app's input handlers.
        const time = new Date();
        await page.clock.install({ time });
        await page.clock.pauseAt(new Date(time.getTime() + 1000));
      });

      async function clickWhileClockIsPaused(page, locator) {
        const box = await locator.boundingBox();
        expect(box).not.toBeNull();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      }

      async function openView(page) {
        const nav = page.locator('#view-home [data-home-tab="' + view + '"], #view-home [data-top-surface="' + view + '"]').first();
        await clickWhileClockIsPaused(page, nav);
        return page.locator('#view-' + view);
      }

      test('initial entry retains normal content focus', async ({ page }) => {
        const destination = await openView(page);
        await page.clock.runFor(34);
        await expect(destination.locator(initialFocus)).toBeFocused();
      });

      test('deferred page focus does not interrupt keyboard sound activation', async ({ page }) => {
        const destination = await openView(page);
        const sound = destination.getByRole('button', { name: 'Sound effects' });
        const isSoundFocused = () => sound.evaluate(button => button === document.activeElement);
        for (let i = 0; i < 20 && !(await isSoundFocused()); i++) await page.keyboard.press('Tab');
        await expect(sound).toBeFocused();

        await page.clock.runFor(34);
        await expect(sound).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(sound).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#sound-toggle-btn')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#music-toggle-btn')).toHaveAttribute('aria-pressed', 'false');
        expect(await page.evaluate(() => localStorage.getItem('poorup.sound.enabled.v1'))).toBe('1');
        await expect(sound).toBeFocused();

        await clickWhileClockIsPaused(page, sound);
        await expect(sound).toHaveAttribute('aria-pressed', 'false');
        await expect(page.locator('#sound-toggle-btn')).toHaveAttribute('aria-pressed', 'false');
        expect(await page.evaluate(() => localStorage.getItem('poorup.sound.enabled.v1'))).toBe('0');
      });

      test('leaving before the next frame keeps focus on Home and allows normal re-entry', async ({ page }) => {
        const destination = await openView(page);
        await clickWhileClockIsPaused(page, destination.locator('[data-page-back]'));
        const home = page.locator('#view-home');
        const alias = home.locator('#home-alias');
        await expect(home).toBeVisible();
        await clickWhileClockIsPaused(page, alias);
        await expect(alias).toBeFocused();
        await page.clock.runFor(34);
        await expect(alias).toBeFocused();
        await expect(destination).toBeHidden();

        await openView(page);
        await page.clock.runFor(34);
        await expect(destination.locator(initialFocus)).toBeFocused();
      });
    });
  }
}
