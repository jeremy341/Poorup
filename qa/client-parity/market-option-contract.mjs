#!/usr/bin/env node
// Fixture only: the production viewer snapshot does not advertise options
// pricing. Check rendering and command construction without placing any order.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { expect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const fixture = await serverFixture();
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' });
  await page.goto(fixture.url + '/?client=react');
  await expect(page.locator('html')).toHaveAttribute('data-poorup-client', 'react');
  await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
  await page.evaluate(async () => {
    const [{ state }, desk] = await Promise.all([import('/clientState.js'), import('/clientMarketUi.js')]);
    state.phase = 'playing'; state.roomCode = 'VERIFY'; state.players[0].cash = 1500;
    state.economy.market = {
      enabled: true, complexity: 'derivatives', quotes: { brazil: 100 }, pricingPolicy: { serverOwned: true },
      options: [{ id: 'CALL-1', status: 'open', instrumentId: 'brazil' }, { id: 'PUT-2', status: 'open', instrumentId: 'brazil' },
        { id: 'UNRELATED', status: 'open', instrumentId: 'ghana' }, { id: 'CLOSED', status: 'closed', instrumentId: 'brazil' }],
    };
    window.fixtureMarketRequests = [];
    desk.configureMarketUi({
      createRequestId: prefix => 'fixture:' + prefix,
      emitServer: (event, payload, done) => {
        window.fixtureMarketRequests.push({ event, payload });
        done({ success: false, error: 'Fixture: not sent to server' });
      },
      announceActionStatus() {},
    });
    document.querySelector('#view-home').classList.add('is-hidden');
    document.querySelector('#view-game').classList.remove('is-hidden');
    desk.openMarketDesk();
  });
  const panel = page.locator('.market-advanced-settings');
  await panel.locator('summary').click();
  await expect(panel.locator('[data-market-advanced=exercise-option]')).toHaveCount(2);
  await expect(panel.locator('[data-market-option-id=UNRELATED],[data-market-option-id=CLOSED]')).toHaveCount(0);
  await page.locator('#market-desk-quantity').fill('2');
  await panel.locator('#market-desk-strike').fill('120');
  await panel.locator('#market-desk-premium').fill('4');
  await panel.locator('#market-desk-expiry').fill('8');
  await panel.locator('#market-desk-option-side').selectOption('put');
  await panel.locator('#market-desk-role').selectOption('buyer');
  await panel.locator('[data-market-advanced=open-option]').click();
  await panel.locator('[data-market-advanced=exercise-option][data-market-option-id=PUT-2]').click();
  await panel.locator('[data-market-advanced=close-position][data-market-option-id=CALL-1]').click();
  const expected = [
    { event: 'open-option', payload: { instrumentId: 'brazil', quantity: 2, side: 'put', role: 'buyer', strike: 120, premium: 4, expiryRounds: 8, requestId: 'fixture:market-open-option' }},
    { event: 'exercise-option', payload: { optionId: 'PUT-2', requestId: 'fixture:market-exercise' }},
    { event: 'close-position', payload: { optionId: 'CALL-1', requestId: 'fixture:market-close' }},
  ];
  assert.deepEqual(await page.evaluate(() => window.fixtureMarketRequests), expected);
  // A stale visible control cannot dispatch if the server policy has gone.
  await page.evaluate(async () => { const { state } = await import('/clientState.js'); delete state.economy.market.pricingPolicy; });
  await panel.locator('[data-market-advanced=open-option]').click();
  assert.deepEqual(await page.evaluate(() => window.fixtureMarketRequests), expected);
  await page.evaluate(async () => (await import('/clientMarketUi.js')).renderMarketDeskIfOpen());
  await expect(panel.locator('[data-market-advanced=open-option],[data-market-advanced=exercise-option],[data-market-advanced=close-position],#market-desk-strike')).toHaveCount(0);
  await page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    state.economy.market.complexity = 'constructor';
    (await import('/clientMarketUi.js')).renderMarketDeskIfOpen();
  });
  await expect(panel).toHaveCount(0, { timeout: 5000 });
  console.log('PASS options presentation, request shapes and policy removal (synthetic fixture; no live orders)');
} finally {
  await browser?.close();
  await fixture.close();
}
