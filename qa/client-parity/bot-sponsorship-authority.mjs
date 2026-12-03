#!/usr/bin/env node
// Play ordinary desktop turns against the real No-AI house bot. Only dice
// are seeded; the browser takes every player action through visible controls.
import assert from 'node:assert/strict';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const state = page => page.evaluate(async () => {
  const { state: s } = await import('/clientState.js');
  const bot = s.players.find(player => player.bot);
  return {
    active: s.players[s.turnIndex]?.name,
    cash: s.players.find(player => player.name === 'ALEX')?.cash,
    botCash: bot?.cash,
    botId: bot?.serverId,
    botBrain: bot?.botBrain,
    round: s.roundNumber,
    board: s.boardVariant,
    offer: s.pendingBuyTile,
    busy: s.presentationBusy,
    sponsor: s.sponsorship && {
      needed: s.sponsorship.amountNeeded,
      reserved: s.sponsorship.totalContributed,
      contributors: s.sponsorship.contributions.map(entry => entry.sponsorId)
    },
    owner: s.players.find(player => player.id === s.owners[s.boardVariant === 'metro-52' ? 10 : 21])?.name,
    contractCount: s.playerContracts?.active?.length
  };
});

const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
async function play({ width, height, renderer, board, dice, ownDeeds, sponsoredDeed, need }) {
  const fixture = await serverFixture({ dice });
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  let step = 'lobby';
  try {
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(fixture.url + '/?client=' + renderer);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill('ALEX');
    await page.locator('#open-create-btn').click();
    await page.locator('[data-vis="private"]').click();
    await page.locator('#room-create-code').fill('BOT450');
    await expect(page.locator('#room-create-code-status')).toHaveText('READY');
    await page.locator('#room-create-btn').click();
    await page.locator('#setup-start-btn').click();
    await page.locator('select[data-setting=boardVariant]').selectOption(board);
    await page.locator('select[data-setting=startingCash]').selectOption('500');
    await page.locator('select[data-setting=botBrain]').selectOption('no-ai');
    await page.locator('select[data-setting=botDifficulty]').selectOption('house');
    for (const [key, active] of [['auction', false], ['playerFinance', true]]) {
      const setting = page.locator('[data-setting=' + key + ']');
      if (((await setting.getAttribute('aria-pressed')) === 'true') !== active) await setting.click();
      await expect(setting).toHaveAttribute('aria-pressed', String(active));
    }
    await page.locator('[data-step=bots][data-dir="1"]').click();
    await page.locator('#lobby-start-btn').click();
    const update = fields => expect.poll(() => state(page), { timeout: 25_000 }).toMatchObject(fields);
    const roll = () => page.locator('#roll-btn').filter({ hasText: /roll dice/i }).click();
    const end = () => page.locator('#roll-btn').filter({ hasText: /end turn/i }).click();
    await update({ board, active: 'ALEX', cash: 500, botCash: 500, botBrain: 'no-ai' });

    for (const [turn, deed] of ownDeeds.entries()) {
      step = 'buy ' + deed;
      await roll();
      await update({ offer: deed, busy: false });
      await page.locator('#choice-buy:visible,#hud-choice-buy:visible').first().click();
      await update({ offer: null });
      await end();
      await update({ active: 'ALEX', round: turn + 2, busy: false });
    }
    step = 'house bot gift';
    await roll();
    await update({ offer: sponsoredDeed, busy: false });
    const before = await state(page);
    await page.locator('#hud-choice-sponsor').click();
    const funding = page.locator('#sponsorship-card');
    const form = funding.locator('[data-sponsorship-request-form]');
    await form.locator('[name=mode][value=gift]').check();
    await form.locator('[type=submit]').click();
    await update({ sponsor: { needed: 0, reserved: need, contributors: [before.botId] }, botCash: before.botCash - need });
    const guard = page.locator('#confirm-modal');
    if (await guard.isVisible()) await guard.locator('#confirm-cancel').click();
    const accept = funding.locator('[data-sponsorship-action=accept]');
    // The existing bot broadcast updates the game snapshot, but not the open
    // modal. A normal reload replays the pending interaction and refreshes it.
    if (!(await accept.isEnabled())) {
      step = 'restore the funded modal';
      await page.reload({ waitUntil: 'domcontentloaded' });
      await update({ sponsor: { needed: 0, reserved: need, contributors: [before.botId] } });
      console.log(board, 'reloaded to refresh the already-open funding modal');
    }
    await expect(accept).toBeEnabled();
    await accept.click();
    await update({ sponsor: null, owner: 'ALEX', cash: 0, botCash: before.botCash - need, contractCount: 0 });
    assert.ok(before.botCash - need >= 180, 'the bot retains its reserve');
    assert.deepEqual(errors, []);
    console.log(`PASS ${board} ${renderer} ${width}×${height}: the No-AI bot reserved exactly $${need}, and the purchase made no contract`);
  } catch (error) {
    console.error(step, await state(page).catch(() => null), errors);
    throw error;
  } finally {
    await context.close();
    await fixture.close();
  }
}

try {
  await play({ width: 1920, height: 1080, renderer: 'react', board: 'standard-40', dice: [2,3,4,6,5,6,1,3,2,3],
    ownDeeds: [5,16], sponsoredDeed: 21, need: 100 });
  await play({ width: 2560, height: 1440, renderer: 'legacy', board: 'metro-52', dice: [2,3,1,3,2,3],
    ownDeeds: [5], sponsoredDeed: 10, need: 20 });
} finally {
  await browser.close();
}
