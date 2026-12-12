import { test, expect } from '@playwright/test';

// The production flag remains disabled. Enable only this page and drive the
// normal signed-in client entry through a controlled transport acknowledgement.
test('a delayed hit acknowledgement pins a moving drone where the player tagged it', async ({ page }) => {
  await page.route('**/clientParlorPatrolFlag.js', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace('PARLOR_PATROL_ENABLED = false', 'PARLOR_PATROL_ENABLED = true');
    await route.fulfill({ response, body });
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await expect(page.locator('html[data-poorup-client]')).toBeAttached();
  await page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const patrol = await import('/clientNightShift.js');
    state.account = { account: { id: 'test' } };
    const noop = () => {};
    patrol.configureNightShift({ stopHomeHelicopter: noop, stopHomeClock: noop, renderPatrolHud: noop,
      startHomeClock: noop, scheduleHomeHelicopter: noop, parlorNotice: noop, unlockAchievement: noop, playPatrolHitSound: noop,
      emitServer(event, payload, callback) {
        const now = Date.now();
        const base = { success: true, runToken: 'run', serverTime: now, wave: 1, endsAt: now + 60000, score: 0, hearts: 3, misses: 0, ended: false, paused: false };
        if (event === 'start-patrol-run') {
          callback({ ...base, revision: 1, targets: [] });
          window.offerHitPositionTarget = () => {
            const serverTime = Date.now();
            const target = { id: 'hit-position', kind: 'drone', direction: 'right', lane: 32, duration: 5700, spawnedAt: serverTime - 1400, actionableAt: serverTime - 400, expiresAt: serverTime + 4300, wave: 1 };
            patrol.applyPatrolState({ ...base, revision: 2, serverTime, targets: [target] });
          };
        }
        if (event === 'hit-patrol-target') {
          window.deliverPatrolHit = () => callback({ ...base, revision: 3, score: 85, targets: [] });
        }
      } });
    patrol.startNightShift();
  });
  await expect(page.locator('#night-shift')).toBeVisible();
  await page.evaluate(() => window.offerHitPositionTarget());
  const target = page.locator('[data-target-id="hit-position"]');
  await expect(target).toHaveCSS('pointer-events', 'auto');
  await expect.poll(() => target.evaluate(element => {
    const rect = element.getBoundingClientRect();
    const center = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return center === element && rect.left > 0;
  })).toBe(true);
  await target.evaluate(element => element.addEventListener('pointerdown', () => {
    window.patrolTagLeft = element.getBoundingClientRect().left - element.parentElement.getBoundingClientRect().left;
  }, { capture: true, once: true }));
  await target.click({ force: true });
  await expect.poll(() => page.evaluate(() => typeof window.deliverPatrolHit)).toBe('function');
  await expect(target).not.toHaveClass(/is-popping/);
  await expect.poll(() => target.evaluate(element =>
    Math.abs(element.getBoundingClientRect().left - element.parentElement.getBoundingClientRect().left - window.patrolTagLeft)
  )).toBeGreaterThan(45);
  const position = await target.evaluate(element => {
    const tagged = window.patrolTagLeft;
    const beforeAck = element.getBoundingClientRect().left - element.parentElement.getBoundingClientRect().left;
    window.deliverPatrolHit();
    return { tagged, beforeAck, wreck: parseFloat(element.style.left) };
  });
  await expect(page.locator('#home-patrol-score')).toHaveText('085');
  expect(Math.abs(position.wreck - position.tagged), JSON.stringify(position)).toBeLessThan(2);
});
