#!/usr/bin/env node
// Desktop screenshot parity of existing economy surfaces. A normal local
// two-player room supplies the page shell; fixture values are injected only
// to make the individual dialogs deterministic. This is not a live payment
// or contract-authority test.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { chromium } from 'playwright';
import { expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const output = process.env.POORUP_ECONOMY_CAPTURE_DIR;
const mode = process.env.POORUP_ECONOMY_CLIENT || 'react';
const groups = new Set((process.env.POORUP_ECONOMY_CAPTURE_GROUPS || 'bank,wallet,market,finance,trade,sponsorship').split(','));
assert(output, 'set POORUP_ECONOMY_CAPTURE_DIR outside the checkout');
assert(['legacy', 'react'].includes(mode));
const browserFixture = await readFile(new URL('../visual-capture/ipad-modal-fixture.browser.js', import.meta.url), 'utf8');

const scenarios = [
  ['bank', 'bank-offer', '#bank-loan-modal', f => f.openBank(), f => f.closeBank()],
  ['bank', 'bank-loan-stale-terms', '#bank-loan-modal', f => {
    f.bank.configureBankLoanUi({
      getOffer: () => ({ available: true, principal: 300, premium: 45, totalDue: 345, dueRound: 8,
        cureRound: 9, collateralName: 'SALVADOR', collateralCreditVersion: 1, collateralCreditQuotes: [{ name: 'SALVADOR', value: 60 }] }),
      createRequestId: () => 'stale-bank-offer',
      emitServer: (_event, _payload, ack) => { queueMicrotask(() => ack({ success: false, error: 'The offer changed; refresh the table.' })); },
    });
    f.openBank();
    document.querySelector('[data-bank-offer-confirm]').click();
  }, f => f.closeBank()],
  ['wallet', 'wallet-account', '#wallet-modal', f => f.openWallet('account'), f => f.closeWallet()],
  ['wallet', 'wallet-inventory', '#wallet-modal', f => {
    f.openWallet('items');
    document.querySelector('[data-wallet-item-select]').click();
  }, f => f.closeWallet()],
  ['wallet', 'wallet-empty-inventory', '#wallet-modal', f => {
    f.state.players[0].items = [];
    f.openWallet('items');
  }, f => f.closeWallet()],
  ['market', 'market-overview', '#market-modal', f => f.openMarket(), f => f.closeMarket()],
  ['market', 'market-advanced-orders', '#market-modal', f => {
    f.openMarket();
    document.querySelector('.market-advanced-settings summary').click();
  }, f => f.closeMarket()],
  ['market', 'market-option-orders-fixture-only', '#market-modal', f => {
    Object.assign(f.state.economy.market, {
      pricingPolicy: { serverOwned: true }, options: [{ id: 'fixture-call', instrumentId: 'brazil', status: 'open' }],
    });
    f.openMarket();
    document.querySelector('.market-advanced-settings summary').click();
  }, f => f.closeMarket()],
  ['finance', 'finance-loan', '#financing-modal', f => f.trade.openFinancingModal('loan', 1), f => f.closeFinancing()],
  ['finance', 'finance-collateral-picker', '#financing-modal', f => {
    f.trade.openFinancingModal('loan', 1);
    document.querySelector('[data-collateral-trigger]').click();
  }, f => f.closeFinancing()],
  ['finance', 'finance-rent-share', '#financing-modal', f => f.trade.openFinancingModal('equity', 1), f => f.closeFinancing()],
  ['trade', 'trade-builder', '#trade-modal', f => f.openTradeBuilder(), f => f.closeTradeBuilder()],
  ['trade', 'trade-offer-review', '#offer-modal', f => f.openTradeOffer(), f => f.closeTradeOffer()],
  ['trade', 'trade-deal-details', '#deal-detail-modal', f => f.openPendingDeal(), f => f.closePendingDeal()],
  ['trade', 'loan-deal-details', '#deal-detail-modal', f => {
    const [buyer, lender] = f.state.players;
    f.state.playerContractOffer = {
      id: 'fixture-loan', kind: 'loan', rulesVersion: 2, status: 'pending',
      fromPlayerId: lender.serverId, toPlayerId: buyer.serverId,
      fromPlayerName: lender.name, toPlayerName: buyer.name,
      amount: 300, premiumRate: 15, durationRounds: 3, collateralTileIndices: [1],
    };
    f.deal.openDealDetails('contract', 'fixture-loan');
  }, f => { f.deal.closeDealDetails(); f.state.playerContractOffer = null; }],
  ['sponsorship', 'sponsorship-request', '#sponsorship-modal', f => f.openFundingRequest(), f => f.closeFunding()],
  ['sponsorship', 'sponsorship-buyer', '#sponsorship-modal', f => f.openFundingActive(), f => f.closeFunding()],
  ['sponsorship', 'sponsorship-sponsor', '#sponsorship-modal', f => {
    const [local, other] = f.state.players;
    const funding = { ...f.sponsorshipOffer, id: 'fixture-investment', requestId: 'fixture-investment',
      buyerId: other.serverId, buyerName: other.name, mode: 'equity', sharePct: 15, durationRounds: 4,
      contributions: [], totalContributed: 0, amountNeeded: 200 };
    assertLocalPlayer(local);
    f.state.sponsorship = funding;
    f.sponsorship.openSponsorshipModal(funding);
    function assertLocalPlayer(player) { if (player.serverId === funding.buyerId) throw Error('fixture needs a different buyer'); }
  }, f => f.closeFunding()],
];

async function reachBoard(host, guest, server, roomCode) {
  async function visit(page, alias) {
    await page.goto(server.url + '/?client=' + mode);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(alias);
  }
  await visit(host, 'UXHOST');
  await host.locator('#open-create-btn').click();
  await host.locator('[data-vis=private]').click();
  await host.locator('#room-create-code').fill(roomCode);
  await host.locator('#room-create-btn').click();
  await host.locator('#setup-start-btn').click();
  await visit(guest, 'UXGUEST');
  await guest.locator('#open-join-btn').click();
  await guest.locator('#room-join').fill(roomCode);
  await guest.locator('#join-nickname').fill('UXGUEST');
  await guest.locator('#join-room-submit').click();
  await guest.locator('#setup-grid [data-app="1"]').click();
  await guest.locator('#setup-start-btn').click();
  await expect(host.locator('#player-list')).toContainText('UXGUEST');
  await host.locator('#lobby-start-btn').click();
  await expect(host.locator('#roll-btn')).toContainText(/roll dice/i);
  const fixtureUrl = new URL('/qa/economy-desktop-fixture.js', host.url()).href;
  await host.route(fixtureUrl, route => route.fulfill({ contentType: 'text/javascript', body: browserFixture }));
  await host.addScriptTag({ url: fixtureUrl, type: 'module' });
  await host.evaluate(async () => {
    await window.__installIpadModalCapture();
  });
}

async function capture(browser, width, height, index) {
  const viewport = { width, height };
  const host = await browser.newPage({ viewport, locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'UTC' });
  const guest = await browser.newPage({ viewport, locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'UTC' });
  const server = await serverFixture({ neutralMarket: true, dice: [2,3] });
  const errors = [];
  host.on('pageerror', error => errors.push(error.message));
  try {
    await reachBoard(host, guest, server, 'ECOFIX' + index);
    await host.mouse.move(0, 0);
    const captures = [];
    for (const [group, label, selector, open, close] of scenarios) {
      if (!groups.has(group)) continue;
      await host.evaluate(`(${open})(window.__ipadModalCapture)`);
      await expect(host.locator(selector)).toBeVisible();
      if (label === 'bank-loan-stale-terms') await expect(host.locator('[data-bank-offer-status]')).toHaveText('The offer changed; refresh the table.');
      const directory = path.join(output, mode, width + 'x' + height);
      await mkdir(directory, { recursive: true });
      const filename = path.join(directory, label + '.png');
      const image = await host.screenshot({ path: filename, animations: 'disabled', caret: 'hide' });
      const semantic = await host.locator(selector).evaluate(node => ({
        visible: node.getBoundingClientRect().width > 0,
        content: node.innerText.trim(),
        activeId: document.activeElement?.id,
        controls: Array.from(node.querySelectorAll('button,input,select'), el => [el.getAttribute('aria-label') || el.textContent.trim(), el.disabled]),
      }));
      captures.push({ group, label, file: path.relative(output, filename), sha256: createHash('sha256').update(image).digest('hex'), semantic });
      await host.evaluate(`(${close})(window.__ipadModalCapture)`);
      await expect(host.locator(selector)).not.toBeVisible();
    }
    assert.deepEqual(errors, [], 'no desktop page errors');
    return { viewport, captures };
  } finally { await host.close(); await guest.close(); await server.close(); }
}

const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
try {
  const desktop = [];
  for (const [index, [width, height]] of [[1920,1080],[2560,1440]].entries()) desktop.push(await capture(browser, width, height, index));
  await mkdir(output, { recursive: true });
  await writeFile(path.join(output, 'manifest-' + mode + '.json'), JSON.stringify({ mode, desktop }, null, 2) + '\n');
  console.log(`${mode}: ${desktop.reduce((total, { captures }) => total + captures.length, 0)} desktop screenshots`);
} finally { await browser.close(); }
