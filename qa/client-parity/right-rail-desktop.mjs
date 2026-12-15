#!/usr/bin/env node
// Desktop-only parity at the real loopback entry point. The live journey
// does not modify client state, use test endpoints, or forge server replies.
// Static forecasts/due debt and other rare display cases are separate fixtures.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const baseline = process.env.POORUP_RAIL_BASELINE;
const output = process.env.POORUP_RAIL_EVIDENCE;
const runs = new Set((process.env.POORUP_RAIL_RUN || 'live,capture,links').split(','));
const modes = (process.env.POORUP_RAIL_MODES || 'react,legacy').split(',');
const widths = process.env.POORUP_RAIL_WIDTH ? [Number(process.env.POORUP_RAIL_WIDTH)] : [1920, 2560];
assert(widths.every(width => width === 1920 || width === 2560));
assert(modes.every(mode => ['legacy', 'react'].includes(mode)));
assert(output || !runs.has('capture'), 'Provide an evidence directory for native PNGs');

const read = page => page.evaluate(async () => {
  const { state } = await import('/clientState.js');
  const alex = state.players.find(player => player.name === 'ALEX');
  const morgan = state.players.find(player => player.name === 'MORGAN');
  const contract = state.playerContracts.active.find(c => c.fromPlayerId === alex?.serverId && c.toPlayerId === morgan?.serverId);
  return {
    alex: alex?.cash, morgan: morgan?.cash,
    bankRemaining: alex?.bankLoan?.remaining ?? null,
    contractRemaining: contract?.remaining ?? null,
    ownsAirport: state.players.some(player => player.name === 'ALEX' && state.owners[5] === player.id),
    pendingBuy: state.pendingBuyTile, busy: Boolean(state.presentationBusy),
  };
});

async function withTable(browser, { checkout, width, hostRenderer, guestRenderer = hostRenderer, enableAddons = false }, run) {
  const height = width === 1920 ? 1080 : 1440;
  const match = await serverFixture({ checkout, dice: [2,3], neutralMarket: true });
  const errors = [];
  const intents = [];
  const economyReads = [];
  const pages = [];
  const context = await browser.newContext({ viewport: { width, height }, locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.route('**/*', route => new URL(route.request().url()).origin === match.url ? route.continue() : route.abort());
  let phase = 'start';
  const step = next => { phase = next; };
  async function seat(alias, mode) {
    // Separate contexts make seats independent, including guest identity. Reuse
    // the first context for the host, and apply the same loopback guard to both.
    const seatContext = pages.length ? await browser.newContext({
      viewport: { width, height }, locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'UTC', serviceWorkers: 'block',
    }) : context;
    if (seatContext !== context) await seatContext.route('**/*', route => new URL(route.request().url()).origin === match.url ? route.continue() : route.abort());
    const page = await seatContext.newPage();
    pages.push(page);
    page.on('pageerror', err => errors.push(err.message));
    page.on('websocket', ws => ws.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string' || !/^42\d*\["(?:propose-player-contract|respond-player-contract|repay-player-contract|take-bank-loan|repay-bank-loan|purchase-property|get-economy-snapshot)"/.test(payload)) return;
      const [event, data] = JSON.parse(payload.slice(payload.indexOf('[')));
      if (event === 'get-economy-snapshot') { economyReads.push(alias); return; }
      intents.push({ alias, event, data });
    }));
    await page.goto(match.url + '/?client=' + mode);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(alias);
    return page;
  }
  try {
    const host = await seat('ALEX', hostRenderer);
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis=private]').click();
    await host.locator('#room-create-code').fill('RAIL01');
    await expect(host.locator('#room-create-code-status')).toHaveText('READY');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();
    if (enableAddons) {
      await host.locator('select[data-setting="startingCash"]').selectOption('500');
      const toggle = async (name, enabled) => {
        const control = host.locator('[data-setting=' + name + ']');
        if ((await control.getAttribute('aria-pressed') === 'true') !== enabled) await control.click();
        await expect(control).toHaveAttribute('aria-pressed', String(enabled));
      };
      for (const name of ['bankLoans', 'playerFinance', 'market', 'casino']) await toggle(name, true);
      await toggle('auction', false);
      await host.locator('select[data-setting="bankLoanSeverity"]').selectOption('predatory');
    }

    const guest = await seat('MORGAN', guestRenderer);
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill('RAIL01');
    await guest.locator('#join-nickname').fill('MORGAN');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('MORGAN');
    await host.locator('#lobby-start-btn').click();
    await expect(host.locator('#roll-btn')).toContainText(/roll dice/i);
    await expect(guest.locator('#tab-holdings')).toBeVisible();
    const result = await run({ host, guest, step, intents, economyReads, height });
    assert.deepEqual(errors, [], 'no desktop page errors');
    return result;
  } catch (error) {
    console.error(width, hostRenderer, 'failed at', phase, 'after intents', intents.map(item => item.event));
    throw error;
  } finally {
    await Promise.all([...new Set([context, ...pages.map(page => page.context())])].map(ctx => ctx.close()));
    await match.close();
  }
}

async function checkRailRouting(host, choose, step, economyReads) {
  step('rail tabs, wallet and desk routing');
  await expect(choose(host)).toHaveAttribute('aria-labelledby', 'tab-holdings');
  await host.locator('[data-wallet-open=account]').click();
  await expect(host.locator('#wallet-modal')).toBeVisible();
  await host.locator('#wallet-modal-close').click();
  await expect(host.locator('[data-wallet-open=account]')).toBeFocused();
  await host.locator('#tab-holdings').press('End');
  await expect(host.locator('#tab-activity')).toBeFocused();
  await expect(choose(host)).toHaveAttribute('aria-labelledby', 'tab-activity');
  await expect(choose(host)).toContainText('ACTIVITY DATA VERIFIED');
  await expect(choose(host).locator('.market-row')).toHaveCount(11);
  await host.locator('[data-market-desk]').click();
  await expect(host.locator('#market-modal')).toBeVisible();
  await host.locator('#market-modal-close').click();
  await expect(host.locator('[data-market-desk]')).toBeFocused();
  await host.locator('#activity-mode-indexes').press('ArrowRight');
  await expect(host.locator('#activity-mode-predictions')).toBeFocused();
  await expect(choose(host)).toContainText('PREDICTIONS ARE QUIET');
  await host.locator('#activity-mode-predictions').press('End');
  await expect(host.locator('#activity-mode-casino')).toBeFocused();
  await host.locator('[data-casino-desk]').click();
  await expect(host.locator('#casino-modal')).toBeVisible();
  await host.locator('#casino-modal-close').click();
  await expect(host.locator('[data-casino-desk]')).toBeFocused();
  assert.ok(economyReads.filter(name => name === 'ALEX').length >= 3, 'entering and switching Activity refreshes the actual server snapshot');
  await host.locator('#tab-activity').press('ArrowLeft');
  await expect(choose(host)).toHaveAttribute('aria-labelledby', 'tab-deals');
}

async function liveRail({ host, guest, step, intents, economyReads }) {
  const choose = page => page.locator('#right-rail-body');
  const status = host.locator('#error-announcer');
  const waitOn = (page, values) => expect.poll(() => read(page)).toMatchObject(values);
  const fees = host.locator('.finance-bank');
  await waitOn(host, { alex: 500, morgan: 500 });

  await checkRailRouting(host, choose, step, economyReads);

  step('live contract is listed under Outgoing, then repaid directly from Active');
  await host.locator('[data-finance-open=loan]').click();
  await host.locator('#finance-amount').fill('480');
  await host.locator('#finance-loan-rate').fill('0');
  await host.locator('#financing-send').click();
  const offer = guest.locator('#deal-detail-modal');
  await expect(offer).toBeVisible();
  await host.locator('#deals-filter-needs-you').press('End');
  await expect(host.locator('#deals-filter-outgoing')).toBeFocused();
  await expect(choose(host).locator('[data-deal-view^="contract:"]')).toContainText('CONTRACT SENT TO MORGAN');
  await offer.locator('[data-deal-action=accept]').click();
  await waitOn(host, { alex: 20, morgan: 980, contractRemaining: 480 });
  await guest.locator('#tab-deals').click();
  await guest.locator('#deals-filter-needs-you').press('ArrowRight');
  await expect(guest.locator('#deals-filter-active')).toBeFocused();
  await expect(choose(guest)).toContainText('$480 REMAINING');
  await guest.locator('[data-contract-repay-amount]').fill('20');
  await guest.locator('[data-player-contract-repay]').press('Enter');
  await Promise.all([waitOn(host, { alex: 40, morgan: 960, contractRemaining: 460 }), waitOn(guest, { alex: 40, morgan: 960, contractRemaining: 460 })]);
  await expect(choose(guest)).toContainText('$460 REMAINING');

  step('live bank details persist across tabs; rejection restores repayment control');
  await host.locator('#deals-filter-outgoing').press('Home');
  await expect(fees).not.toHaveAttribute('open', '');
  await fees.locator('summary').press('Enter');
  await expect(fees).toHaveJSProperty('open', true);
  await expect.poll(() => host.evaluate(async () => (await import('/clientState.js')).state.financeBankOpen)).toBe(true);
  await host.locator('#tab-holdings').click();
  await host.locator('#tab-deals').click();
  await expect(fees).toHaveJSProperty('open', true);
  await host.locator('[data-bank-offer-open]').press('Enter');
  const bankModal = host.locator('#bank-loan-modal');
  await expect(bankModal).toBeVisible();
  await expect(bankModal.locator('[data-bank-offer-cancel]')).toBeFocused();
  await bankModal.locator('[data-bank-offer-confirm]').click();
  await expect(bankModal).toBeHidden();
  await waitOn(host, { alex: 340, bankRemaining: 450 });
  const bankRepay = host.locator('[data-bank-action=repay]');
  await expect(host.locator('[data-bank-repay-amount]')).toHaveValue('450');
  await bankRepay.press('Enter');
  await expect(status).toHaveText(/need \$450/i);
  await expect(bankRepay).toBeEnabled();
  await expect(bankRepay).not.toHaveAttribute('aria-busy', 'true');
  await waitOn(host, { alex: 340, bankRemaining: 450 });
  await host.locator('[data-bank-repay-amount]').fill('50');
  // Two click attempts before the ACK must send only one repayment packet.
  await bankRepay.evaluate(button => { button.click(); button.click(); });
  await waitOn(host, { alex: 290, bankRemaining: 400 });
  await expect(host.locator('[data-bank-repay-amount]')).toHaveValue('400');

  step('live holding appears after normal board purchase');
  await host.locator('#roll-btn').filter({ hasText: /roll dice/i }).click();
  await waitOn(host, { pendingBuy: 5, busy: false });
  await host.locator('#choice-buy:visible,#hud-choice-buy:visible').first().press('Enter');
  await waitOn(host, { ownsAirport: true, alex: 90 });
  await host.locator('#tab-holdings').click();
  await expect(host.locator('#right-rail-count')).toHaveText('1 DEEDS · 0 ITEMS');
  await expect(choose(host).getByRole('button', { name: 'Manage ACC AIRPORT' })).toBeVisible();

  const summary = intents.map(({ alias, event, data }) => ({
    alias, event, amount: data?.amount ?? null, tile: data?.tileIndex ?? null,
  }));
  assert.deepEqual(summary, [
    { alias: 'ALEX', event: 'propose-player-contract', amount: 480, tile: null },
    { alias: 'MORGAN', event: 'respond-player-contract', amount: null, tile: null },
    { alias: 'MORGAN', event: 'repay-player-contract', amount: 20, tile: null },
    { alias: 'ALEX', event: 'take-bank-loan', amount: null, tile: null },
    { alias: 'ALEX', event: 'repay-bank-loan', amount: 450, tile: null },
    { alias: 'ALEX', event: 'repay-bank-loan', amount: 50, tile: null },
    { alias: 'ALEX', event: 'purchase-property', amount: null, tile: 5 },
  ]);
  const repayments = intents.filter(entry => entry.event.startsWith('repay-'));
  assert.ok(repayments.every(({ data }) => typeof data.requestId === 'string' && data.requestId));
  assert.equal(new Set(repayments.map(({ data }) => data.requestId)).size, 3);
  assert.match(repayments[0].data.contractId, /^contract_/);
  const { alex, morgan, contractRemaining, bankRemaining, ownsAirport } = await read(host);
  return { intents: summary, alex, morgan, contractRemaining, bankRemaining, ownsAirport };
}

async function checkSurfaceLinks(browser, { checkout, width, mode }) {
  const match = await serverFixture({ checkout });
  const errors = [];
  const page = await browser.newPage({ viewport: { width, height: width === 1920 ? 1080 : 1440 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await page.route('**/*', route => new URL(route.request().url()).origin === match.url ? route.continue() : route.abort());
  page.on('pageerror', err => errors.push(err.message));
  const routes = [['rules=book','rules'], ['surface=rankings','rankings'], ['surface=social','social']];
  try {
    for (const [query, name] of routes) {
      await page.goto(match.url + '/?client=' + mode + '&' + query);
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
      await expect(page.locator('#view-' + name)).toBeVisible();
      await expect(page.locator('#' + name + '-page-content')).not.toBeEmpty();
    }
    assert.deepEqual(errors, [], 'deep links reopen without an entry-point error');
  } finally {
    await page.close();
    await match.close();
  }
}

const cases = [
  ['holdings', 'holdings-inventory-and-deeds', '#tab-holdings', '.holdings-deeds', 'ACC AIRPORT', '3 DEEDS · 3 ITEMS'],
  ['deals', 'deals-needs-you', '#tab-deals', '.player-contracts', 'TRADE FROM MORGAN', '2 NEED YOU · 2 ACTIVE'],
  ['deals', 'deals-active-credit', '#tab-deals', '.player-contracts', 'RENT SHARE HELD', '1 NEED YOU · 2 ACTIVE', '#deals-filter-active'],
  ['deals', 'deals-outgoing', '#tab-deals', '.player-contracts', 'CONTRACT SENT TO MORGAN', '1 NEED YOU · 2 ACTIVE', '#deals-filter-outgoing'],
  ['deals', 'deals-bank-credit-offer', '#tab-deals', '.finance-bank', 'REVIEW $300 CREDIT', '1 NEED YOU · 2 ACTIVE'],
  ['activity', 'activity-indexes-verified', '#tab-activity', '.activity-surface', 'ACTIVITY DATA VERIFIED', 'ROUND INDEX'],
  ['activity', 'activity-indexes-offline', '#tab-activity', '.activity-surface', 'ACTIVITY DATA STALE', 'OFF'],
  ['activity', 'activity-predictions-open', '#tab-activity', '.prediction-surface', 'MARKET RALLY', '2 TICKETS', '#activity-mode-predictions'],
  ['activity', 'activity-predictions-quiet', '#tab-activity', '.economy-empty', 'PREDICTIONS ARE QUIET', '0 TICKETS', '#activity-mode-predictions'],
  ['activity', 'activity-casino-settled', '#tab-activity', '.casino-surface', 'LAST SPIN · BLACK 20 · +$15', 'VIRTUAL MONEY', '#activity-mode-casino'],
  ['observer', 'spectator-observer-rail', '#tab-holdings', '.spectator-rail', 'SPECTATOR MODE', '3 DEEDS · 3 ITEMS'],
];

async function seedRail(label) {
  const [{ state }, bindings, events, { renderRightRail }] = await Promise.all([
    import('/clientState.js'), import('/clientRailBindings.js'), import('/clientRailEvents.js'), import('/clientRailRender.js'),
  ]);
  // Static capture only: keep precise fixture projections when the real DOM
  // tab bindings ask to refresh. The independent live journey uses real ACKs.
  bindings.configureRailBindings({ refreshEconomySnapshot() {} });
  events.configureRailEvents({ refreshEconomySnapshot() {} });
  const [me, them] = state.players;
  Object.assign(state.settings, { trading: true, playerFinance: true, bankLoans: label.includes('credit') });
  me.cash = 1234;
  me.visualCash = 1234;
  me.items = { 'prison-key': { quantity: 2 }, keepsake: { quantity: 1 } };
  me.spectating = label.startsWith('spectator');
  state.owners = { 1: me.id, 5: me.id, 26: me.id, 3: them.id };
  state.mortgaged = { 1: true };
  state.houses = {};
  state.tab = 'holdings';
  state.dealsFilter = 'needs-you';
  state.activityMode = 'indexes';
  state.financeBankOpen = false;
  const debt = { id: 'rail-due', kind: 'loan', status: 'due', remaining: 275, dueRound: 7, cureRound: 8,
    fromPlayerId: them.serverId, fromPlayerName: them.name, toPlayerId: me.serverId, toPlayerName: me.name };
  const rentShare = { id: 'rail-rent-share', kind: 'equity', status: 'active', equityShare: 15, expiresRound: 12, rentShareVersion: 1,
    fromPlayerId: me.serverId, fromPlayerName: me.name, toPlayerId: them.serverId, toPlayerName: them.name };
  const contract = { id: 'rail-contract', kind: 'loan', status: 'pending', amount: 380, premiumRate: 10, durationRounds: 4,
    fromPlayerId: me.serverId, fromPlayerName: me.name, toPlayerId: them.serverId, toPlayerName: them.name };
  state.playerContracts = { active: [debt, rentShare], pending: label.endsWith('outgoing') ? contract : null };
  state.playerContractOffer = label.endsWith('needs-you') ? { ...contract, fromPlayerId: them.serverId, fromPlayerName: them.name,
    toPlayerId: me.serverId, toPlayerName: me.name, kind: 'hybrid', conversionShare: 15, propertyIndex: 5 } : null;
  state.serverTiles = state.serverTiles.map(tile => Number(tile.index) === 3 ? {
    ...tile, equityShares: [{ holderId: me.serverId, share: 15, contractId: rentShare.id, rentShareVersion: 1 }],
  } : tile);
  state.offers = label.endsWith('needs-you') ? [
    { id: 'rail-direct-trade', from: them.serverId, to: me.serverId, fromPlayerName: them.name, wantDeeds: [1], wantCash: 125 },
  ] : [];
  state.pendingTrade = label.endsWith('outgoing') ? { id: 'rail-outgoing-trade', fromPlayerId: me.serverId,
    toPlayerId: them.serverId, toPlayerName: them.name, giveCash: 55, givePropertyIndexes: [1] } : null;
  me.bankLoan = label === 'deals-active-credit' ? { status: 'active', remaining: 240, dueRound: 8, cureRound: 9, collateralName: 'ACC AIRPORT' } : null;
  me.bankLoanOffer = label === 'deals-bank-credit-offer' ? { available: true, principal: 300, premium: 150,
    totalDue: 450, dueRound: 10, cureRound: 11, severity: 'predatory', collateralName: 'ACC AIRPORT',
    collateralCreditVersion: 1, collateralCreditQuotes: [{ name: 'ACC AIRPORT', value: 200 }] } : null;
  state.economySnapshotStatus = label.endsWith('offline') ? 'stale' : 'fresh';
  state.economy = {
    market: { enabled: !label.endsWith('offline'), round: 7, complexity: 'derivatives', margin: { balance: 150, maintenance: 31 },
      shorts: { reservedCash: 75, positions: { brazil: { quantity: 2 } } }, options: [{ status: 'open' }],
      quotes: { brazil: 92, ghana: 107, japan: 111 }, positions: { brazil: { quantity: 3, realizedPnl: 12 } } },
    predictions: label.endsWith('predictions-open') ? [
      { title: 'MARKET RALLY', status: 'open', lockRound: 8, stake: 40 },
      { title: 'TOURISM OUTLOOK', status: 'locked', lockRound: 7, stake: 25 },
    ] : [],
    casino: { enabled: true, lastResult: { resultColor: 'black', pocket: 20, net: 15 } },
  };
  renderRightRail();
}

async function captureRail({ host, step, height }, { revision, width, mode }) {
  const snapshots = [];
  const dir = `${revision}/${mode}/${width}x${height}`;
  await mkdir(resolve(output, dir), { recursive: true });
  for (const [group, label, tab, target, copy, count, filter] of cases) {
    step(label);
    await host.evaluate(seedRail, label);
    await host.locator(tab).click();
    if (filter) await host.locator(filter).click();
    const visible = host.locator(target);
    await expect(visible).toBeVisible();
    await expect(visible).toContainText(copy);
    await expect(host.locator('#right-rail-count')).toHaveText(count);
    if (filter) await expect(host.locator(filter)).toBeFocused();
    if (label === 'holdings-inventory-and-deeds') {
      await expect(host.locator('[data-wallet-open=items]')).toHaveText('ITEMS 3');
      await expect(host.locator('.holdings-deeds .prop-list [data-deed-open]')).toHaveCount(3);
    }
    if (label === 'deals-active-credit' || label === 'deals-bank-credit-offer') {
      await host.locator('.finance-bank summary').click();
      await expect(host.locator('.finance-bank')).toHaveJSProperty('open', true);
    }
    if (label === 'deals-outgoing') await expect(visible).toContainText('TRADE TO MORGAN');
    if (label === 'spectator-observer-rail') await expect(visible.locator('[data-spectator-leave]')).toBeVisible();
    await host.mouse.move(0, 0);
    const semantic = await visible.evaluate(async node => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = node.getBoundingClientRect();
      return { text: node.innerText, rect: [rect.x, rect.y, rect.width, rect.height], focus: document.activeElement?.id };
    });
    const data = await host.screenshot({ animations: 'disabled', caret: 'hide' });
    const file = `${dir}/${label}.png`;
    await writeFile(resolve(output, file), data);
    snapshots.push({ group, label, width, height, mode, semantic, file, sha256: createHash('sha256').update(data).digest('hex') });
  }
  return snapshots;
}

const browser = await chromium.launch({
  executablePath: process.env.POORUP_QA_BROWSER || undefined, headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
try {
  for (const width of widths) {
    const completed = [];
    const images = [];
    if (runs.has('live')) {
      for (const hostRenderer of modes) {
        const guestRenderer = hostRenderer === 'react' ? 'legacy' : 'react';
        const options = { width, hostRenderer, guestRenderer, enableAddons: true };
        const after = await withTable(browser, options, liveRail);
        const before = baseline ? await withTable(browser, { ...options, checkout: baseline }, liveRail) : null;
        if (before) assert.deepEqual(after, before);
        completed.push({ width, hostRenderer, guestRenderer, before, after });
        console.log(width, hostRenderer, 'live right rail matched', JSON.stringify(after));
      }
    }
    if (runs.has('links')) {
      for (const mode of modes) {
        await checkSurfaceLinks(browser, { width, mode });
        if (baseline) await checkSurfaceLinks(browser, { checkout: baseline, width, mode });
        console.log(width, mode, 'Rules, Rankings, and Social entry links matched');
      }
    }
    if (runs.has('capture')) {
      for (const mode of modes) {
        const options = { width, hostRenderer: mode };
        const capture = revision => task => captureRail(task, { revision, width, mode });
        const after = await withTable(browser, options, capture('after'));
        const before = baseline ? await withTable(browser, { ...options, checkout: baseline }, capture('before')) : [];
        const differences = [];
        for (const [i, image] of after.entries()) {
          if (!before[i]) continue;
          assert.equal(image.label, before[i].label);
          assert.deepEqual(image.semantic, before[i].semantic, image.label);
          if (image.sha256 !== before[i].sha256) differences.push(image.label);
        }
        images.push(...before, ...after);
        console.log(width, mode, 'image capture', after.length, 'PNG differences:', differences.join(',') || 'none');
      }
    }
    if (output) {
      await mkdir(output, { recursive: true });
      if (completed.length) await writeFile(resolve(output, 'live-' + width + '.json'), JSON.stringify(completed, null, 2));
      if (images.length) await writeFile(resolve(output, 'capture-' + width + '.json'), JSON.stringify(images, null, 2));
    }
  }
} finally {
  await browser.close();
}
