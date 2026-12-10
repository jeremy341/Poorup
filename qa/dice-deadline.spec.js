import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

test.use({ reducedMotion: 'no-preference' });

const { stylesheet } = JSON.parse(readFileSync(new URL('../public/dist/manifest.json', import.meta.url), 'utf8'));
const legacyTotal = '.dice-roll-total';
const stage = '.poorup-dice-stage';

async function startRoll(page, mode) {
  const time = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(+time + 1000));
  await page.route('**/dice-deadline-fixture', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><link rel="stylesheet" href="${stylesheet}"><main id="view-game"><div class="board-area" style="position:relative;width:400px;height:400px"><div id="mount" style="width:100%;height:100%"></div></div></main>`,
  }));
  await page.route('**/dice/renderer.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: 'export const createDiceRenderer = () => ({ build: () => ({contacts: []}), draw: (_, elapsed) => elapsed >= 800 ? [5, 3] : null, dispose() {} });',
  }));
  await page.goto('/dice-deadline-fixture');
  await page.evaluate(async mode => {
    const { mountDicePresentation } = await import('/dice/entry.js');
    const { createDiceRollAnnouncer } = await import('/typed-client/gameplay/diceEffects.js');
    const nativeContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
      if (kind === 'webgl2' && this.classList.contains('poorup-dice-canvas')) return mode === 'instant' ? null : {};
      return nativeContext.call(this, kind, ...args);
    };
    if (mode === 'stalled') {
      // Model a renderer that never gets its next frame before pawn movement.
      const raf = window.requestAnimationFrame.bind(window);
      const schedule = window.setTimeout.bind(window);
      window.requestAnimationFrame = fn => raf(fn.name === 'step' ? () => {} : fn);
      window.setTimeout = (fn, delay, ...args) => schedule(fn.name === 'finishDrawing' ? () => {} : fn, delay, ...args);
    }
    const overlay = mountDicePresentation({
      enabled: true, mount: document.querySelector('#mount'), legacyRoot: document.querySelector('#view-game'),
    });
    const status = await overlay.prepare();
    if (status !== (mode === 'instant' ? 'unavailable' : 'ready')) throw Error('Dice fixture did not prepare: ' + status);
    const game = { started: true, startedAt: 16000, turnOrder: ['alex', 'morgan'], diceRollSequence: 0 };
    const envelope = { room: { roomCode: 'TEST82' }, game, serverTime: 20000 };
    overlay.receive(envelope);
    const presentation = { gameStartedAt: 16000, id: 1, dice: [5, 3], actorId: 'morgan', startedAt: 20000, readyAt: 23100 };
    overlay.receive({ ...envelope, game: { ...game, diceRollSequence: 1, presentation } });
    const announce = createDiceRollAnnouncer(() => document, () => window);
    window.setTimeout(() => announce(8), 800);
  }, mode);
}

for (const mode of ['stalled', 'settled', 'instant']) {
  test(`dice deadline keeps exactly one result: ${mode}`, async ({ page }) => {
    await startRoll(page, mode);
    await page.clock.runFor(1000);
    await expect(page.locator(stage)).toHaveAttribute('data-phase', mode === 'stalled' ? 'flight' : mode);
    await expect(page.locator(legacyTotal)).toHaveAttribute('aria-label', 'Dice total: 8');
    await expect(page.locator(legacyTotal)).toHaveCSS('clip-path', 'inset(50%)');

    await page.clock.runFor(300);
    await expect(page.locator(stage)).toBeHidden();
    await expect(page.locator(legacyTotal)).toHaveClass(/is-visible/);
    // Playwright's "visible" check alone considers a clipped 1px badge visible.
    await expect(page.locator(legacyTotal)).toHaveCSS('clip-path', mode === 'stalled' ? 'none' : 'inset(50%)');
    if (mode === 'stalled') expect((await page.locator(legacyTotal).boundingBox()).width).toBeGreaterThan(1);

    await page.clock.runFor(500);
    await expect(page.locator(legacyTotal)).not.toHaveClass(/is-visible/);
  });
}
