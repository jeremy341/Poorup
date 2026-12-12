import { test, expect } from '@playwright/test';

test('a reduced-motion guest helicopter tag gives brief feedback without leaving a flash in the next run', async ({ page }) => {
  // Enable the otherwise dormant feature on this test page only.
  await page.route('**/clientParlorPatrolFlag.js', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace('PARLOR_PATROL_ENABLED = false', 'PARLOR_PATROL_ENABLED = true');
    await route.fulfill({ response, body });
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');

  const start = page.getByRole('button', { name: 'Start Night Shift (Shift+P)' });
  const shift = page.locator('#night-shift');
  const impact = shift.locator('[data-night-home-effect="home-impact"]');
  const smoke = shift.locator('[data-night-home-effect="home-smoke"]');
  const tagHelicopter = async () => {
    await start.click();
    await expect(shift).toBeVisible();
    await shift.getByRole('button', { name: 'Tag Night Shift helicopter, wave 1' }).first().click();
    await expect(page.locator('#home-patrol-score')).toHaveText('125');
    await expect(impact).toHaveCSS('opacity', '1');
    await expect(smoke).toHaveCSS('opacity', '1');
  };

  await tagHelicopter();
  await expect(impact).toHaveCSS('opacity', '0');
  await expect(smoke).toHaveCSS('opacity', '0');
  await shift.getByRole('button', { name: 'Exit mode' }).click();
  await start.click();
  await expect(shift).toBeVisible();
  await expect(impact).toHaveCSS('opacity', '0');
  await expect(smoke).toHaveCSS('opacity', '0');
});
