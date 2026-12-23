import { test, expect } from '@playwright/test';

test.describe('account rights surface', () => {
  test('keeps deletion controls inside Profile and out of Home', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('[data-account-delete]')).toHaveCount(0);
    await page.getByRole('button', { name: 'PROFILE', exact: true }).first().click();
    await page.locator('[data-profile-tab="account"]').click();
    await expect(page.locator('#account-rights-content')).toHaveCount(1);
    await expect(page.locator('[data-account-delete]')).toHaveCount(0);
  });
});

// Real server, throwaway account: the data desk must send what was typed.
for (const renderer of ['react', 'legacy']) {
  test(`${renderer}: deleting an account and cancelling the deletion work from the forms`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1920x1080', 'One browser project proves the account flow.');
    const user = `rights${Math.floor(Math.random() * 900000 + 100000)}`;
    const pass = `Pw-${Math.random().toString(36).slice(2, 10)}!9`;
    await page.goto(`/?client=${renderer}`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await page.evaluate(async () => { (await import('/clientAccountIdentity.js')).openAccountModal('register'); });
    await page.locator('#account-username-input').fill(user);
    await page.locator('#account-password-input').fill(pass);
    await page.locator('#account-display-input').fill('RIGHTSQA');
    await expect(page.locator('#account-username-status')).toContainText('available');
    await page.locator('#account-form').evaluate((form: HTMLFormElement) => form.requestSubmit());
    await expect(page.locator('#account-modal')).toBeHidden();
    await page.getByRole('button', { name: 'PROFILE', exact: true }).first().click();
    await page.locator('[data-profile-tab="account"]').click();

    await page.locator('#account-rights-content [data-account-delete]').click();
    await page.locator('#account-rights-phrase').fill('DELETE ACCOUNT');
    await page.locator('#account-rights-password').fill(pass);
    await page.locator('#account-rights-form button[type=submit]').click();
    await expect(page.locator('#account-modal')).toBeHidden();

    await page.locator('#account-rights-content [data-account-cancel-deletion]').click();
    await page.locator('#account-rights-password').fill(pass);
    await page.locator('#account-rights-form button[type=submit]').click();
    await expect(page.locator('#account-modal')).toBeHidden();
    await expect(page.locator('#account-rights-content [data-account-delete]')).toBeVisible();
  });
}
