import { expect, type Page, type Response } from '@playwright/test';

// The renderer loader binds the app asynchronously. Fixture setup must not
// change renderer hooks or state before the app has installed its defaults.
export async function openApp(page: Page, url = '/', options?: Parameters<Page['goto']>[1]): Promise<Response | null> {
  const response = await page.goto(url, options);
  await expect(page.locator('html')).toHaveAttribute('data-poorup-client', /^(legacy|react)$/);
  return response;
}
