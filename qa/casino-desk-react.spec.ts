import type { Page } from '@playwright/test';
import { test, expect } from '@playwright/test';
import { openApp } from './support/open-app.ts';

// The React casino desk must publish the same DOM as the legacy HTML desk, and
// a re-render must neither restart the reel nor send the bet again.
test.beforeEach(({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-1920x1080', 'Renderer contract, not a layout check');
  return page.setViewportSize({ width: 1920, height: 1080 });
});

async function openDesk(page: Page, renderer: string) {
  await openApp(page, `/?client=${renderer}`);
  await page.evaluate(async () => {
    for (const view of document.querySelectorAll('.view')) view.classList.toggle('is-hidden', view.id !== 'view-game');
    const [casino, { state }] = await Promise.all([import('/clientCasinoUi.js'), import('/clientState.js')]);
    state.phase = 'playing';
    state.economy.casino = { enabled: true, maxBet: 1250, entryFee: 15, lastResult: { resultColor: 'red', pocket: 7, net: -5 } };
    window.__bets = [];
    casino.configureCasinoUi({
      createRequestId: () => 'spec', renderRightRail: () => {},
      emitServer: (_event: string, payload: unknown, ack: Ack) => { window.__bets.push(payload); window.__ack = ack; },
    });
    window.__casino = casino;
    casino.openCasinoDesk();
  });
  await expect(page.locator('#casino-modal-close')).toBeFocused();
}

const markup = (page: Page) => page.locator('#casino-card').evaluate(card => {
  const describe = (node: Node): unknown => node.nodeType === 3 ? node.textContent : [
    (node as Element).tagName,
    Object.fromEntries([...(node as Element).attributes].map(a => [a.name, a.value]).sort()),
    (node as Element).tagName === 'INPUT' ? [(node as HTMLInputElement).value, (node as HTMLInputElement).checked, (node as HTMLInputElement).disabled] : null,
    ...[...node.childNodes].map(describe),
  ];
  return [...card.childNodes].map(describe);
});

async function spin(page: Page) {
  await page.locator('#casino-card .casino-choice-black').click();
  await page.locator('#casino-card [name=casino-desk-stake]').fill('30');
  await page.locator('#casino-card button[type=submit]').click();
}

const settle = (page: Page) => page.evaluate(() => window.__ack({ success: true, result: {
  spinId: 'spec-spin', resultColor: 'black', pocket: 20, net: 30,
  presentation: { reelSeed: 'spec', targetIndex: 32, durationMs: 4200, revealDeadline: Date.now() + 4200 },
} }));

test('casino desk, rejection and result match the legacy markup', async ({ page, context }) => {
  const legacy = await context.newPage();
  const pages: [Page, string][] = [[page, 'react'], [legacy, 'legacy']];
  for (const [target, renderer] of pages) await openDesk(target, renderer);
  await expect(page.locator('#casino-card')).toHaveAttribute('data-client-renderer', 'react');
  await expect(legacy.locator('#casino-card')).not.toHaveAttribute('data-client-renderer', 'react');
  const compare = async (step: string) => expect(await markup(page), step).toEqual(await markup(legacy));
  await compare('idle desk');
  for (const [target] of pages) await spin(target);
  await compare('pending bet');
  for (const [target] of pages) await target.evaluate(() => window.__ack({ success: false, error: 'Not enough cash.' }));
  await compare('rejected bet');
  // The next desk drops the rejection note, as rewriting the markup does.
  for (const [target] of pages) { await target.locator('#casino-card button[type=submit]').click(); await settle(target); }
  await expect(page.locator('#casino-card [data-casino-reel]')).toHaveAttribute('data-reel-state', 'skipped');
  await compare('settled result');
  await expect(page.locator('#casino-card .action-status')).toHaveCount(0);
});

for (const renderer of ['react', 'legacy']) {
  test(`${renderer}: a re-render keeps the running reel and sends nothing`, async ({ page }) => {
    await openDesk(page, renderer);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await spin(page);
    await settle(page);
    const reel = page.locator('#casino-card [data-casino-reel]');
    await expect(reel).toHaveAttribute('data-reel-state', 'presenting');
    const kept = await page.evaluate(() => {
      const read = () => document.querySelector('#casino-card .casino-reel-track')!;
      const track = read();
      const [animation] = track.getAnimations();
      window.__casino.renderCasinoDeskIfOpen();
      return read() === track && read().getAnimations()[0] === animation;
    });
    expect(kept).toBe(true);
    await expect(page.locator('#casino-card button[type=submit]')).toBeDisabled();
    await page.locator('#casino-card [data-casino-skip]').click();
    await expect(reel).toHaveAttribute('data-reel-state', 'skipped');
    expect(await page.evaluate(() => window.__bets.length)).toBe(1);
  });
}
