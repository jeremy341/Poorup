import { test, expect } from '@playwright/test';

// The Social surface and the player card have two renderers over one view model.
// Prove each client uses its own, and that a redraw still replaces the controls.
for (const client of ['react', 'legacy']) {
  test(`${client} draws Social and the player card`, async ({ page }) => {
    await page.goto(`/?client=${client}`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', client);
    await page.evaluate(async () => (await import('/clientSocialSurfaces.js')).openSocialSurface('friends'));
    const social = page.locator('#social-page-content');
    await expect(social.locator('[data-social-guest-gate]')).toBeVisible();
    await expect(social.locator('[data-social-guest-content]')).toHaveJSProperty('inert', true);
    const owned = client === 'react' ? 1 : 0;
    await expect(page.locator('#social-page-content[data-client-renderer="react"]')).toHaveCount(owned);

    await page.evaluate(async () => {
      const [{ state }, surfaces, views] = await Promise.all([
        import('/clientState.js'), import('/clientSurfaces.js'), import('/clientSocialSurfaces.js'),
      ]);
      state.selectedPlayer = { id: 'seat-2', accountId: 'account-2', displayName: 'VESPER' };
      state.selectedPlayerRelationship = 'none';
      state.selectedPlayerView = 'profile';
      views.renderPlayerSurface();
      surfaces.openSurface('#player-modal', '#player-modal-close');
    });
    const card = page.locator('#player-card');
    await expect(card.locator('#player-modal-title')).toHaveText('VESPER');
    await expect(page.locator('#player-card[data-client-renderer="react"]')).toHaveCount(owned);

    // A pending button edited by the controller is replaced by the next paint.
    const invite = card.locator('[data-player-action="invite"]');
    await invite.evaluate(button => { button.disabled = true; button.querySelector('.t-label').textContent = 'PROCESSING…'; });
    await page.evaluate(async () => (await import('/clientSocialSurfaces.js')).renderPlayerSurface());
    await expect(invite).toBeEnabled();
    await expect(invite).toHaveText('INVITE TO ROOM');
  });
}
