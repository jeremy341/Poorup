import { test, expect } from '@playwright/test';

test('a guest helicopter tag places full-size smoke below the impact flash', async ({ page }) => {
  // Enable the otherwise dormant feature on this test page only.
  await page.route('**/clientParlorPatrolFlag.js', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace('PARLOR_PATROL_ENABLED = false', 'PARLOR_PATROL_ENABLED = true');
    await route.fulfill({ response, body });
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start Night Shift (Shift+P)' }).click();
  const shift = page.locator('#night-shift');
  await shift.getByRole('button', { name: 'Tag Night Shift helicopter, wave 1' }).first().click();
  await expect(page.locator('#home-patrol-score')).toHaveText('125');

  const bounds = effect => effect.evaluate(el => ({
    width: el.offsetWidth,
    height: el.offsetHeight,
    centerX: el.offsetLeft + el.offsetWidth / 2,
    centerY: el.offsetTop + el.offsetHeight / 2,
  }));
  const impact = await bounds(shift.locator('[data-night-home-effect="home-impact"]'));
  const smoke = await bounds(shift.locator('[data-night-home-effect="home-smoke"]'));
  expect(impact).toMatchObject({ width: 64, height: 64 });
  expect(smoke).toMatchObject({ width: 80, height: 64 });
  expect(smoke.centerX).toBe(impact.centerX);
  expect(smoke.centerY).toBeGreaterThan(impact.centerY);
});
