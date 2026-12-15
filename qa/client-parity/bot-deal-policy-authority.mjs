#!/usr/bin/env node
// Exercise the actual built-in policy from desktop controls. The local room
// explicitly uses No-AI; only dice are seeded and no room state is planted.
import assert from 'node:assert/strict';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const view = page => page.evaluate(async () => {
  const { state: s } = await import('/clientState.js');
  const bot = s.players.find(player => player.bot);
  return {
    board: s.boardVariant,
    hostCash: s.players.find(player => player.name === 'ALEX')?.cash,
    botCash: bot?.cash,
    botBrain: bot?.botBrain,
    botId: bot?.serverId,
    abandonedOffer: s.log.some(entry => String(entry).includes('declined the player contract.')),
    contract: s.playerContracts?.active?.map(({ amount, premiumRate, durationRounds, toPlayerId }) =>
      ({ amount, premiumRate, durationRounds, toPlayerId })),
    auction: s.auction && { bid: s.auction.bid },
    botOwnsAirport: s.owners[5] === bot?.id,
    offer: s.pendingBuyTile,
    busy: s.presentationBusy
  };
});

function observeBotActions(page, sent) {
  page.on('websocket', socket => socket.on('framesent', ({ payload }) => {
    if (typeof payload !== 'string' || !/^42\d*\["(?:propose-player-contract|auction-bid)"/.test(payload)) return;
    sent.push(JSON.parse(payload.slice(payload.indexOf('['))));
  }));
}

async function play({ board, width, height, renderer }) {
  const fixture = await serverFixture({ dice: [2, 3] });
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [], sent = [];
  let phase = 'lobby';
  try {
    page.on('pageerror', error => errors.push(error.message));
    observeBotActions(page, sent);
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === fixture.url || url.protocol === 'data:' || url.protocol === 'blob:'
        ? route.continue() : route.abort();
    });
    await page.goto(fixture.url + '/?client=' + renderer);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill('ALEX');
    await page.locator('#open-create-btn').click();
    await page.locator('[data-vis="private"]').click();
    await page.locator('#room-create-code').fill('DEALQA');
    await expect(page.locator('#room-create-code-status')).toHaveText('READY');
    await page.locator('#room-create-btn').click();
    await page.locator('#setup-start-btn').click();
    await page.locator('select[data-setting=boardVariant]').selectOption(board);
    await page.locator('select[data-setting=botBrain]').selectOption('no-ai');
    await page.locator('select[data-setting=botDifficulty]').selectOption('house');
    for (const key of ['playerFinance', 'auction']) {
      const setting = page.locator('[data-setting=' + key + ']');
      if (await setting.getAttribute('aria-pressed') !== 'true') await setting.click();
      await expect(setting).toHaveAttribute('aria-pressed', 'true');
    }
    await page.locator('[data-step=bots][data-dir="1"]').click();
    await page.locator('#lobby-start-btn').click();
    const update = fields => expect.poll(() => view(page)).toMatchObject(fields);
    await update({ board, hostCash: 1500, botCash: 1500, botBrain: 'no-ai', contract: [] });
    const { botId } = await view(page);
    assert.ok(botId);
    async function offer(rate) {
      await page.locator('#tab-deals').click();
      await page.locator('[data-finance-open=loan]').click();
      const card = page.locator('#financing-card');
      await card.locator('#finance-amount').fill('100');
      await card.locator('#finance-loan-rate').fill(String(rate));
      await card.locator('#finance-loan-duration').fill('3');
      await expect(card.locator('#financing-preview')).toContainText('$' + (100 + rate));
      await card.locator('#financing-send').click();
    }
    phase = 'bot rejects interest';
    await offer(35);
    await update({ abandonedOffer: true, hostCash: 1500, botCash: 1500, contract: [] });

    phase = 'bot accepts interest-free loan';
    await offer(0);
    await update({ hostCash: 1400, botCash: 1600, contract: [{ amount: 100, premiumRate: 0, durationRounds: 3, toPlayerId: botId }] });

    phase = 'bot bids at open auction';
    if (await page.locator('#financing-close').isVisible()) await page.locator('#financing-close').click();
    await page.locator('#roll-btn').filter({ hasText: /roll dice/i }).click();
    await update({ offer: 5, busy: false });
    await page.locator('#choice-auction:visible,#hud-choice-auction:visible').first().click();
    await expect(page.locator('#auction-modal')).toBeVisible();
    await update({ auction: { bid: 20 }, hostCash: 1400, botCash: 1600 });
    await update({ auction: null, botOwnsAirport: true, hostCash: 1400, botCash: 1580 });
    await expect(page.locator('#auction-modal')).toBeHidden();
    assert.deepEqual(sent.map(([event, payload]) => [event, payload.premiumRate]), [
      ['propose-player-contract', 35], ['propose-player-contract', 0]
    ], 'the browser did not place the bot bid');
    assert.deepEqual(errors, []);
    console.log(`PASS ${board} ${renderer} ${width}×${height}: No-AI bot refused 35%, signed 0%, then won the airport with its own $20 bid`);
  } catch (error) {
    console.error(board, phase, await view(page).catch(() => null), errors);
    throw error;
  } finally {
    await context.close();
    await fixture.close();
  }
}

try {
  await play({ board: 'standard-40', width: 1920, height: 1080, renderer: 'react' });
  await play({ board: 'metro-52', width: 2560, height: 1440, renderer: 'legacy' });
} finally {
  await browser.close();
}
