import { expect } from '@playwright/test';

// The renderer loader binds the app asynchronously. Fixture setup must not
// change renderer hooks or state before the app has installed its defaults.
export async function openApp(page, url = '/', options) {
  const response = await page.goto(url, options);
  await expect(page.locator('html')).toHaveAttribute('data-poorup-client', /^(legacy|react)$/);
  return response;
}
