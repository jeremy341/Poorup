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

async function captureFlightInPage(label) {
  const { state } = window.__ipadModalCapture;
  const [flight, board] = await Promise.all([import('/clientFlightUi.js'), import('/clientBoardRender.js')]);
  const [local, other] = state.players;
  const unable = label === 'flight-no-affordable-destination';
  local.pos = 5;
  local.cash = unable ? 5 : 90;
  state.flights = { enabled: true, defaultFare: 100, maxFee: 200, options: [
    { tileIndex: 15, fare: 35, basis: 'arrival', payeeId: other.serverId, affordable: !unable },
    { tileIndex: 25, fare: unable ? 100 : 0, basis: unable ? 'default' : 'arrival',
      payeeId: unable ? null : local.serverId, affordable: !unable },
    { tileIndex: 35, fare: 100, basis: 'default', payeeId: null, affordable: false },
  ] };
  state.fixtureFinishFlight = null;
  flight.configureFlightUi({
    emitServer: (_event, _payload, ack) => { state.fixtureFinishFlight = ack; },
    notice: () => {}, renderAll: () => {},
  });
  board.renderBoardState();
  flight.openFlightDesk();
  if (label === 'flight-paid-selection') document.querySelector('[data-flight-tile="15"]').click();
  if (label === 'flight-booking') document.querySelector('#flight-go').click();
}
async function closeFlightCapture(f) {
  f.state.fixtureFinishFlight?.({ success: true });
  const { closeFlightDesk } = await import('/clientFlightUi.js');
  closeFlightDesk();
}

async function captureCasinoInPage(label) {
  const f = window.__ipadModalCapture;
  const { configureCasinoUi } = await import('/clientCasinoUi.js');
  const ready = label === 'casino-desk-ready';
  f.state.economy.casino = { enabled: true, maxBet: ready ? 500 : 250, entryFee: ready ? 0 : 15,
    lastResult: ready ? null : { resultColor: 'red', pocket: 7, net: 5 } };
  f.state.fixtureFinishCasino = null;
  configureCasinoUi({
    createRequestId: () => 'casino-desktop-fixture',
    renderRightRail: () => {},
    emitServer: (_event, _payload, ack) => {
      if (label === 'casino-desk-pending') {
        f.state.fixtureFinishCasino = ack;
        return;
      }
      ack({ success: true, result: { transactionId: 'fixture-casino-receipt', spinId: 'fixture-casino-spin',
        resultColor: 'black', pocket: 20, net: 15,
        presentation: { reelSeed: 'desktop-casino-fixture', targetIndex: 32, durationMs: 4200, revealDeadline: Date.now() + 4200 },
      } });
    },
  });
  f.openCasino();
  if (ready) return;
  const form = document.querySelector('[data-casino-desk-form]');
  form.querySelector('input[value="black"]').click();
  form.querySelector('input[name=casino-desk-stake]').value = '30';
  form.requestSubmit();
  if (label === 'casino-reel-presenting') {
    // Capture the real animation at the same time in both builds; action,
    // input locking and elapsed motion are independently tested in a live game.
    const animation = document.querySelector('.casino-reel-track').getAnimations()[0];
    animation.pause();
    animation.currentTime = 900;
    await animation.ready;
  }
}
function closeCasinoCapture(f) {
  f.state.fixtureFinishCasino?.({ success: false });
  f.closeCasino();
}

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
  ['finance-ledger', 'finance-loan-ledger', '#financing-modal', f => {
    const [buyer, lender] = f.state.players;
    f.state.playerContracts = { active: [{
      id: 'fixture-active-loan', kind: 'loan', status: 'active', fromPlayerId: lender.serverId,
      toPlayerId: buyer.serverId, fromPlayerName: lender.name, toPlayerName: buyer.name,
      amount: 300, totalDue: 345, remaining: 245, dueRound: 10, premiumRate: 15,
      collateralTileIndices: [1], collateralCreditVersion: 1, collateralCreditQuotes: [{ name: 'SALVADOR', value: 60 }],
    }] };
    f.trade.openFinancingContract('fixture-active-loan');
  }, f => { f.closeFinancing(); f.state.playerContracts = { active: [] }; }],
  ['finance-ledger', 'finance-loan-due', '#financing-modal', f => {
    const [buyer, lender] = f.state.players;
    f.state.playerContracts = { active: [{
      id: 'fixture-loan-due', kind: 'loan', status: 'due', fromPlayerId: lender.serverId,
      toPlayerId: buyer.serverId, fromPlayerName: lender.name, toPlayerName: buyer.name,
      amount: 300, totalDue: 345, remaining: 245, dueRound: 7, cureRound: 9, premiumRate: 15,
      collateralTileIndices: [1], collateralCreditVersion: 1, collateralCreditQuotes: [{ name: 'SALVADOR', value: 60 }],
    }] };
    f.trade.openFinancingContract('fixture-loan-due');
  }, f => { f.closeFinancing(); f.state.playerContracts = { active: [] }; }],
  ['finance-ledger', 'finance-loan-counteroffer', '#financing-modal', f => {
    const [buyer, lender] = f.state.players;
    f.state.playerContractOffer = {
      id: 'fixture-counteroffer', kind: 'loan', rulesVersion: 2, status: 'pending', counterDepth: 0,
      fromPlayerId: lender.serverId, toPlayerId: buyer.serverId, fromPlayerName: lender.name, toPlayerName: buyer.name,
      amount: 300, premiumRate: 15, durationRounds: 3, collateralTileIndices: [1],
    };
    f.trade.openFinancingNegotiation('fixture-counteroffer');
  }, f => { f.closeFinancing(); f.state.playerContractOffer = null; }],
  ['finance-ledger', 'finance-legacy-share-transfer', '#financing-modal', f => {
    const [lender, buyer] = f.state.players;
    const owner = f.state.owners[1];
    f.state.owners[1] = buyer.id;
    f.state.fixturePreviousOwner = owner;
    f.state.playerContracts = { active: [{
      id: 'fixture-transfer', kind: 'equity', status: 'active', fromPlayerId: lender.serverId,
      toPlayerId: buyer.serverId, fromPlayerName: lender.name, toPlayerName: buyer.name,
      amount: 300, equityShare: 35, propertyIndex: 1, equityControl: 'passive',
    }] };
    f.state.serverTiles = f.state.serverTiles.map(tile => Number(tile.index) === 1 ? {
      ...tile, equityShares: [{ holderId: lender.serverId, contractId: 'fixture-transfer', share: 35, control: 'passive' }],
    } : tile);
    f.trade.openFinancingContract('fixture-transfer');
    document.querySelector('.equity-transfer-composer summary').click();
  }, f => {
    f.closeFinancing();
    f.state.owners[1] = f.state.fixturePreviousOwner;
    f.state.playerContracts = { active: [] };
    f.state.serverTiles = f.state.serverTiles.map(tile => Number(tile.index) === 1 ? { ...tile, equityShares: [] } : tile);
  }],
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
  ['deed', 'deed-owned', '#deed-modal', f => {
    f.state.houses[1] = 0;
    f.state.mortgaged[1] = false;
    f.state.serverTiles = f.state.serverTiles.map(tile => Number(tile.index) === 1 ? {
      ...tile, houseCount: 0, currentRent: 10, propertyActions: {
        buildHouse: { enabled: false, reason: 'Finish the color set first.' },
        tradeDeed: { enabled: true }, mortgage: { enabled: true, cost: 30 },
      },
    } : tile);
    f.openDeed(1);
  }, f => f.closeDeed()],
  ['deed', 'deed-developed', '#deed-modal', f => {
    f.state.houses[1] = 2;
    f.state.mortgaged[1] = false;
    f.state.serverTiles = f.state.serverTiles.map(tile => Number(tile.index) === 1 ? {
      ...tile, houseCount: 2, currentRent: 150, houseCost: 50, propertyActions: {
        buildHouse: { enabled: true }, sellHouse: { enabled: true, cost: 25 },
        mortgage: { enabled: false, reason: 'You cannot mortgage this property right now.' },
      },
    } : tile);
    f.openDeed(1);
  }, f => f.closeDeed()],
  ['deed', 'deed-mortgaged', '#deed-modal', f => {
    f.state.houses[1] = 0;
    f.state.mortgaged[1] = true;
    f.state.serverTiles = f.state.serverTiles.map(tile => Number(tile.index) === 1 ? {
      ...tile, houseCount: 0, currentRent: 0, propertyActions: {
        buildHouse: { enabled: false, reason: 'Unmortgage this deed before building on it.' },
        tradeDeed: { enabled: true }, unmortgage: { enabled: true, cost: 33 },
      },
    } : tile);
    f.openDeed(1);
  }, f => f.closeDeed()],
  ['deed', 'deed-rival', '#deed-modal', async f => {
    f.state.owners[1] = f.state.players[1].id;
    f.state.mortgaged[1] = false;
    f.state.serverTiles = f.state.serverTiles.map(tile => Number(tile.index) === 1 ? {
      ...tile, houseCount: 0, currentRent: 10,
    } : tile);
    const { openDeedDetail } = await import('/clientDeedDetailUi.js');
    openDeedDetail(1);
  }, f => f.closeDeed()],
  ['deed', 'deed-airport-fees', '#deed-modal', f => {
    f.state.flights = { enabled: true, defaultFare: 100, maxFee: 200, options: [] };
    f.state.serverTiles = f.state.serverTiles.map(tile => Number(tile.index) === 5 ? {
      ...tile, departureFee: 80, arrivalFee: 120, currentRent: 25,
      propertyActions: { tradeDeed: { enabled: true }, mortgage: { enabled: true, cost: 100 } },
    } : tile);
    f.openDeed(5);
    document.querySelector('.deed-detail-airport-details summary').click();
  }, f => f.closeDeed()],
  ['deed', 'deed-utility', '#deed-modal', f => {
    f.state.serverTiles = f.state.serverTiles.map(tile => Number(tile.index) === 12 ? {
      ...tile, currentRent: null, propertyActions: { tradeDeed: { enabled: true }, mortgage: { enabled: true, cost: 75 } },
    } : tile);
    f.openDeed(12);
  }, f => f.closeDeed()],
  ['flight', 'flight-quoted-destinations', '#flight-modal', null, closeFlightCapture],
  ['flight', 'flight-paid-selection', '#flight-modal', null, closeFlightCapture],
  ['flight', 'flight-no-affordable-destination', '#flight-modal', null, closeFlightCapture],
  ['flight', 'flight-booking', '#flight-modal', null, closeFlightCapture],
  ['casino', 'casino-desk-ready', '#casino-modal', null, closeCasinoCapture],
  ['casino', 'casino-desk-pending', '#casino-modal', null, closeCasinoCapture],
  ['casino', 'casino-reel-presenting', '#casino-modal', null, closeCasinoCapture],
  ['casino', 'casino-reel-reduced-motion', '#casino-modal', null, closeCasinoCapture],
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
  await guest.locator('#join-code-btn').click();
  await guest.locator('#room-join').fill(roomCode);
  await guest.locator('#join-nickname').fill('UXGUEST');
  await guest.locator('#join-room-submit').click();
  await guest.locator('#setup-grid [data-app="1"]').click();
  await guest.locator('#setup-start-btn').click();
  await expect(host.locator('#player-list')).toContainText('UXGUEST');
  await guest.locator('#lobby-ready-btn').click();
  await expect(host.locator('#lobby-start-btn')).toBeEnabled();
  await host.locator('#lobby-start-btn').click();
  await expect(host.locator('#roll-btn')).toContainText(/roll dice/i);
  const fixtureUrl = new URL('/qa/economy-desktop-fixture.js', host.url()).href;
  await host.route(fixtureUrl, route => route.fulfill({ contentType: 'text/javascript', body: browserFixture }));
  await host.addScriptTag({ url: fixtureUrl, type: 'module' });
  await host.evaluate(async () => {
    await window.__installIpadModalCapture();
  });
}

async function openCaptureScenario(host, group, label, open) {
  if (group === 'casino') {
    await host.emulateMedia({ reducedMotion: label === 'casino-reel-presenting' ? 'no-preference' : 'reduce' });
    await host.evaluate(captureCasinoInPage, label);
    // Keep the already-paused Web Animation, but suppress unrelated
    // motion that only exists in the non-reduced page background.
    if (label === 'casino-reel-presenting') await host.emulateMedia({ reducedMotion: 'reduce' });
    return;
  }
  if (group === 'flight') {
    await host.evaluate(captureFlightInPage, label);
    return;
  }
  await host.evaluate(`(${open})(window.__ipadModalCapture)`);
}

async function verifyFlightCapture(host, label) {
  const labels = { 'flight-quoted-destinations': 'FLY · FREE', 'flight-paid-selection': 'FLY · $35',
    'flight-no-affordable-destination': 'PICK AN AIRPORT', 'flight-booking': 'BOOKING…' };
  await expect(host.locator('#flight-go')).toHaveText(labels[label]);
  await expect(host.locator('[role="radio"]')).toHaveCount(3);
  if (label === 'flight-no-affordable-destination' || label === 'flight-booking')
    await expect(host.locator('#flight-go')).toBeDisabled();
}

async function verifyCasinoCapture(host, label) {
  const submit = host.locator('[data-casino-desk-form] button[type=submit]');
  if (label === 'casino-desk-pending') await expect(submit).toHaveText('PROCESSING…');
  if (label === 'casino-reel-presenting' || label === 'casino-reel-reduced-motion') {
    const reel = host.locator('[data-casino-reel]');
    await expect(reel).toHaveAttribute('data-reel-state', label === 'casino-reel-presenting' ? 'presenting' : 'skipped');
    await expect(reel.locator('.casino-reel-card.is-target')).toHaveAttribute('data-pocket', '20');
  }
}

async function verifyDeedCapture(host, label) {
  await expect(host.locator('#deed-card-title')).toBeVisible();
  await expect(host.locator('[aria-label="Rent schedule"] .deed-detail-row').first()).toBeVisible();
  if (label === 'deed-airport-fees') await expect(host.getByRole('group', {name: 'DEPARTURE fee'})).toBeVisible();
  if (label === 'deed-mortgaged') await expect(host.locator('.deed-detail-mortgage-status')).toContainText('RENT PAUSED');
}

async function verifyCapture(host, group, label, selector) {
  await expect(host.locator(selector)).toBeVisible();
  if (group === 'flight') await verifyFlightCapture(host, label);
  if (group === 'casino') await verifyCasinoCapture(host, label);
  if (group === 'deed') await verifyDeedCapture(host, label);
  if (label === 'bank-loan-stale-terms')
    await expect(host.locator('[data-bank-offer-status]')).toHaveText('The offer changed; refresh the table.');
}

async function captureScreenshot(host, selector, label, directory) {
  await mkdir(directory, { recursive: true });
  const filename = path.join(directory, label + '.png');
  const pausedReel = label === 'casino-reel-presenting';
  const image = await host.screenshot({ path: filename, animations: pausedReel ? 'allow' : 'disabled', caret: 'hide' });
  // Playwright's animations:disabled would finish this particular reel.
  if (pausedReel) await expect(host.locator('[data-casino-reel]')).toHaveAttribute('data-reel-state', 'presenting');
  const semantic = await host.locator(selector).evaluate(node => ({
    visible: node.getBoundingClientRect().width > 0,
    content: node.innerText.trim(),
    activeId: document.activeElement?.id,
    controls: Array.from(node.querySelectorAll('button,input,select'), el => [el.getAttribute('aria-label') || el.textContent.trim(), el.disabled]),
  }));
  return { file: path.relative(output, filename), sha256: createHash('sha256').update(image).digest('hex'), semantic };
}

async function captureScenario(host, width, height, scenario, captures) {
  const [group, label, selector, open, close] = scenario;
  if (!groups.has(group)) return;
  await openCaptureScenario(host, group, label, open);
  await verifyCapture(host, group, label, selector);
  const directory = path.join(output, mode, width + 'x' + height);
  const screenshot = await captureScreenshot(host, selector, label, directory);
  captures.push({ group, label, ...screenshot });
  await host.evaluate(`(${close})(window.__ipadModalCapture)`);
  await expect(host.locator(selector)).not.toBeVisible();
}

async function captureScenarios(host, width, height) {
  const captures = [];
  for (const scenario of scenarios) await captureScenario(host, width, height, scenario, captures);
  return captures;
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
    const captures = await captureScenarios(host, width, height);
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
