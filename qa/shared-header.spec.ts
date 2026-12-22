import { test, expect } from '@playwright/test';
import { clickPageNav } from './page-nav-test-helper.ts';

test('shared page headers keep active navigation and audio behavior', async ({ page }) => {
  await page.goto('/');
  await page.locator('#home-alias').fill('HEADERGUEST');
  const home = page.locator('#view-home > header');
  await expect(home.locator('[data-settings-toggle], [data-settings-menu]')).toHaveCount(0);
  await expect(home.locator('[data-shortcut-toggle]')).toHaveCount(0);
  await expect(home.locator('[data-global-nav] [data-about-link]')).toHaveCount(0);
  const narrow = await home.locator('[data-nav-toggle]').isVisible();
  const navX = narrow ? null : (await home.locator('[data-global-nav]').boundingBox())!.x;

  for (const view of ['profile', 'rankings', 'social', 'rules']) {
    await clickPageNav(home.locator(`[data-home-tab="${view}"], [data-top-surface="${view}"]`));
    const header = page.locator(`#view-${view} > header`);
    await expect(header).toBeVisible();
    await expect(header.locator('[data-global-nav] [aria-current="page"]')).toHaveCount(1);
    await expect(header.locator('[data-global-nav] [aria-current="page"]')).toContainText(view.toUpperCase());
    await expect(header.locator('[data-page-back]')).toBeVisible();
    await expect(header.locator('[data-global-you-name]')).toContainText('HEADERGUEST');
    await expect(header.locator('[data-settings-toggle], [data-settings-menu]')).toHaveCount(0);
    await expect(header.locator('[data-shortcut-toggle]')).toHaveCount(0);
    await expect(header.locator('[data-global-nav] [data-about-link]')).toHaveCount(0);
    if (narrow) {
      await expect(header.locator('[data-nav-toggle]')).toBeVisible();
      await expect(header.locator('[data-nav-toggle]')).toHaveAttribute('aria-expanded', 'false');
      await expect(header.locator('[data-global-nav]')).toBeHidden();
    } else expect(Math.abs((await header.locator('[data-global-nav]').boundingBox())!.x - navX!)).toBeLessThanOrEqual(1);
    const canonical = page.locator('#sound-toggle-btn');
    const before = await canonical.getAttribute('aria-pressed');
    await header.locator(`#${view}-sound-toggle-btn`).click();
    await expect(canonical).not.toHaveAttribute('aria-pressed', before!);
    await header.locator('[data-page-back]').click();
    await expect(home).toBeVisible();
  }
});

test('single-key shortcuts and the KEYS switch are gone; About stays in the footer', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('body')).not.toContainText('KEYS:');
  await page.locator('#view-home').click({ position: { x: 4, y: 200 } });
  for (const key of ['b', 'c', 'j', 'p', 'l', 'r', ' ', 'h']) await page.keyboard.press(key);
  await expect(page.locator('#rooms-modal')).toBeHidden();
  await expect(page.locator('#view-profile')).toBeHidden();
  expect(await page.evaluate(() => window.localStorage.getItem('poorup.shortcuts.v1'))).toBeNull();
  await clickPageNav(page.locator('#home-profile-tab'));
  const profile = page.locator('#view-profile > header');
  await expect(profile.locator('[data-shortcut-toggle]')).toHaveCount(0);
  await clickPageNav(profile.locator('[data-home-tab="play"]'));
  await expect(page.locator('#view-home')).toBeVisible();
  await page.locator('#view-home .ticker a[href="/about"]').click();
  await expect(page).toHaveURL(/\/about$/);

  const about = page.locator('#view-about > header');
  await expect(about).toBeVisible();
  await expect(about.locator('[data-global-nav] [data-about-link]')).toHaveCount(0);
  await about.locator('[data-page-back]').click();
  await expect(page.locator('#view-home')).toBeVisible();
  expect(await page.locator('[id]').evaluateAll(elements => {
    const ids = elements.map(element => element.id);
    return ids.length === new Set(ids).size;
  })).toBe(true);
});
