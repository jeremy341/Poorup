/* global window, document */
import { test, expect } from '@playwright/test';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { RoomManager } from '../server/gameLogic.js';
import { captureScreenshot } from './visual-capture/screenshot.mjs';

async function fixture(page, renderer) {
  const source = await readFile(new URL('./visual-capture/ipad-modal-fixture.browser.js', import.meta.url), 'utf8');
  await page.route('**/qa/items-fixture.js', route => route.fulfill({ contentType: 'text/javascript', body: source }));
  await page.goto(renderer ? '/?client=' + renderer : '/');
  await page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    state.players = [{ id: 'p1', serverId: 'visual-host', clientId: state.clientId, name: 'HOST', cash: 1500, color: '#d74438', textColor: '#d74438' }, { id: 'p2', serverId: 'visual-guest', clientId: 'other', name: 'GUEST', cash: 1200, color: '#286ea1', textColor: '#286ea1' }];
    document.querySelector('#view-home').classList.add('is-hidden'); document.querySelector('#view-game').classList.remove('is-hidden');
  });
  await page.addScriptTag({ url: '/qa/items-fixture.js', type: 'module' });
  await page.evaluate(() => window.__installIpadModalCapture());
}
async function shot(page, info, id, label, selector) {
  if (!process.env.POORUP_VISUAL_CAPTURE_DIR) return;
  await captureScreenshot(page, info, { group: 'items', surfaceId: id, label });
  const file = path.join(process.env.POORUP_VISUAL_CAPTURE_DIR, info.project.name, 'items', `${id}.detail.png`);
  await mkdir(path.dirname(file), { recursive: true }); await page.locator(selector).screenshot({ path: file, animations: 'disabled' });
}
async function noPageOverflow(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.documentElement.scrollHeight <= innerHeight + 1)).toBe(true);
}
// A started two-seat room with item rewards on unless itemRewards is false. Seat 0 is the host.
function startedItemRoom({ host, guest, rulesProfile, itemRewards = true }) {
  const room = new RoomManager().createRoom({ rulesProfile, socketId: host, clientId: host, nickname: 'HOST' });
  room.addOrReconnectPlayer({ socketId: guest, clientId: guest, nickname: 'GUEST' });
  if (itemRewards) room.setRoomSetting('itemRewards', true);
  expect(room.startGame().success).toBe(true);
  const game = room.game;
  return { game, owner: game.players[0], other: game.players[1] };
}
// The data-deal-action values of a detail card's buttons, in DOM order.
const dealActionNames = locator => locator.evaluateAll(buttons => buttons.map(button => button.dataset.dealAction));
// Each catalog icon is present in the sprite and sits inside its row's glyph frame.
async function expectIconsInFrames(card, spriteText, ids) {
  for (const id of ids) {
    expect(spriteText).toContain(`id="${id}"`);
    const glyph = card.locator(`.wallet-item-row:has(use[href$="#${id}"]) .holding-item-glyph`);
    const svg = glyph.locator('svg'); await expect(svg).toBeVisible();
    const frame = await glyph.boundingBox(), icon = await svg.boundingBox();
    expect(icon.x).toBeGreaterThanOrEqual(frame.x - 1); expect(icon.y).toBeGreaterThanOrEqual(frame.y - 1);
    expect(icon.x + icon.width).toBeLessThanOrEqual(frame.x + frame.width + 1);
    expect(icon.y + icon.height).toBeLessThanOrEqual(frame.y + frame.height + 1);
  }
}

test('a host can enable item rewards independently and preserve the choice between presets', async ({ page }, info) => {
  await page.goto('/'); await page.locator('#home-alias').fill('ITEMHOST');
  await page.locator('#open-create-btn').click(); await page.locator('#room-create-visibility-selector [data-vis=private]').click(); const code = ('I' + Math.random().toString(36).slice(2, 7)).toUpperCase();
  await page.locator('#room-create-code').fill(code); await page.locator('#room-create-btn').click(); await page.locator('#setup-start-btn').click();
  const profile = page.locator('[data-setting=rulesProfile]'), toggle = page.locator('[data-setting=itemRewards]');
  await expect(profile).toHaveValue('standard'); await expect(toggle).toBeEnabled(); await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click(); await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await profile.selectOption('advanced'); await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await profile.selectOption('standard'); await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await shot(page, info, 'item-setting', 'Item rewards can be independently enabled', '#right-rail-lobby'); await noPageOverflow(page);
});

for (const renderer of ['legacy', 'react']) {
  test('wallet restores item focus and scroll through a refresh in ' + renderer, async ({ page }) => {
    await fixture(page, renderer);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await page.evaluate(() => {
      const f = window.__ipadModalCapture;
      f.state.players[0].items = Array.from({ length: 35 }, (_, index) => ({
        itemId: 'focus-' + index, catalogId: 'silver-keepsake', name: 'Silver Keepsake',
        description: 'A collectible.', quantity: 1, sellValue: 600, canUse: false, canSell: true,
      }));
      f.wallet.configureWalletUi({
        emitServer: (event, payload, acknowledge) => acknowledge({ success: false, error: 'Sale declined.' }),
        renderRightRail() {}, renderHud() {}, refreshWalletSnapshot() {},
      });
      f.openWallet('items');
      f.wallet.submitWalletItemAction('sell', 'focus-0');
    });
    const card = page.locator('#wallet-card');
    await expect(card.getByRole('status')).toHaveText('Sale declined.');
    const list = card.locator('.wallet-items-list');
    const sell = card.locator('[data-wallet-item-action="sell"][data-wallet-item-id="focus-10"]');
    const scroll = await list.evaluate((element) => {
      element.scrollTop = 200;
      return element.scrollTop;
    });
    expect(scroll).toBeGreaterThan(0);
    await sell.evaluate(button => button.focus({ preventScroll: true }));
    await page.evaluate(() => window.__ipadModalCapture.wallet.renderWalletModalIfOpen());
    await expect(sell).toBeFocused();
    expect(await list.evaluate(element => element.scrollTop)).toBe(scroll);

    await page.evaluate(() => {
      const { state, wallet } = window.__ipadModalCapture;
      state.players[0].items = state.players[0].items.filter(item => item.itemId !== 'focus-10');
      wallet.renderWalletModalIfOpen();
    });
    await expect(sell).toHaveCount(0);
    await expect(card.getByRole('status')).toBeFocused();
    expect(await list.evaluate(element => element.scrollTop)).toBe(scroll);
  });
}

test('a timed-out item sale shares its receipt with retry and retires it after acknowledgment', async ({ page }) => {
  await page.clock.install();
  await fixture(page, 'react');
  await page.evaluate(() => {
    const { state, wallet, openWallet } = window.__ipadModalCapture;
    const item = { itemId: 'retry-item', catalogId: 'silver-keepsake', name: 'Silver Keepsake',
      description: 'A collectible.', quantity: 2, sellValue: 600, canUse: false, canSell: true };
    state.players[0].items = [item];
    const receipts = [];
    let serial = 0;
    window.__walletRetryReceipts = receipts;
    wallet.configureWalletUi({
      createRequestId: () => `wallet-receipt-${++serial}`,
      emitServer(event, payload, acknowledge) {
        receipts.push([event, payload.itemId, payload.requestId]);
        if (receipts.length > 1) {
          item.quantity--;
          acknowledge({ success: true, cashReceived: 600 });
        }
      },
      renderRightRail() {}, renderHud() {}, refreshWalletSnapshot() {},
    });
    openWallet('items');
  });
  const card = page.locator('#wallet-card');
  const sell = card.locator('[data-wallet-item-action="sell"][data-wallet-item-id="retry-item"]');
  await sell.click();
  await expect(card.getByRole('status')).toHaveText('PROCESSING…');
  await page.clock.fastForward(8_100);
  await expect(card.getByRole('status')).toContainText('Retry to check the same request.');
  await sell.click();
  await expect(card.getByRole('status')).toHaveText('Sold for $600.');
  await sell.click();
  const receipts = await page.evaluate(() => window.__walletRetryReceipts);
  expect(receipts).toEqual([
    ['sell-item', 'retry-item', 'wallet-receipt-1'],
    ['sell-item', 'retry-item', 'wallet-receipt-1'],
    ['sell-item', 'retry-item', 'wallet-receipt-2'],
  ]);
});

test('real catalog items show their value and exercise server-owned effects', async ({ page }, info) => {
  const { game, owner } = startedItemRoom({ host: 'ui-host', guest: 'ui-guest' });
  game.currentPlayerId = owner.id; game.roundNumber = 5; owner.inJail = true;
  game.applyCard(owner, { action: 'jailFree' });
  game.applyCard(owner, { action: 'itemReward', catalogId: 'parlor-bond', itemName: 'a Parlor Bond' });
  game.applyCard(owner, { action: 'itemReward', catalogId: 'silver-keepsake', itemName: 'a Silver Keepsake' });
  const initialCash = owner.cash, initialItems = game.summaryItems(owner, owner.id);
  expect(initialItems).toHaveLength(3); expect(new Set(initialItems.map(item => item.itemId)).size).toBe(3);
  await page.exposeFunction('__itemAction', ({ event, payload }) => {
    const result = game[event === 'use-item' ? 'useItem' : 'sellItem']('ui-host', payload);
    return { result, items: game.summaryItems(owner, owner.id), cash: owner.cash };
  });
  await fixture(page);
  await page.evaluate(({ items, ownerId, round }) => {
    const f = window.__ipadModalCapture; f.state.players[0].serverId = ownerId; f.state.players[0].clientId = f.state.clientId;
    f.state.players[0].items = items; f.state.settings.itemRewards = true; f.state.roundNumber = round;
    let seq = 0;
    f.wallet.configureWalletUi({ emitServer: (event, payload, ack) => window.__itemAction({ event, payload }).then(({ result, items, cash }) => { f.state.players[0].items = items; f.state.players[0].cash = cash; ack(result); }), createRequestId: () => `ui-item-${++seq}`, refreshWalletSnapshot: () => {}, renderRightRail: () => {}, renderHud: () => {} });
    f.openWallet('items');
  }, { items: initialItems, ownerId: owner.id, round: game.roundNumber });
  const card = page.locator('#wallet-card');
  for (const [name, value] of [['PRISON KEY', '$25'], ['PARLOR BOND', '$400'], ['SILVER KEEPSAKE', '$600']]) {
    const row = card.locator('.wallet-item-row').filter({ hasText: name }); await expect(row).toContainText(value);
  }
  await expect(card.locator('.wallet-item-row')).toHaveCount(3); await expect(card).not.toContainText(/REWARD \d+/);
  const asset = await page.evaluate(async () => { const response = await fetch('/assets/item-icons.svg'); return { ok: response.ok, text: await response.text() }; });
  expect(asset.ok).toBe(true);
  await expectIconsInFrames(card, asset.text, ['prison-key', 'parlor-bond', 'silver-keepsake']);
  await expect(card.locator('[data-wallet-item-action=trade], [data-wallet-item-action=exchange]')).toHaveCount(0);
  const bondRow = card.locator('.wallet-item-row').filter({ hasText: 'PARLOR BOND' });
  await expect(bondRow.locator('[data-wallet-item-action=use]')).toBeDisabled(); await expect(bondRow).toContainText('ROUND 7');
  await shot(page, info, 'real-items', 'Three real item types with server-owned values', '#wallet-card');
  await bondRow.locator('[data-wallet-item-select]').click(); await expect(card.locator('.wallet-item-detail')).toContainText('$800');
  await shot(page, info, 'bond-details', 'Bond value, maturity and details', '#wallet-card');
  await card.locator('.wallet-item-row').filter({ hasText: 'SILVER KEEPSAKE' }).locator('[data-wallet-item-action=sell]').click();
  await expect.poll(() => owner.cash).toBe(initialCash + 600); await expect(card.locator('.wallet-item-row')).toHaveCount(2);
  await card.locator('.wallet-item-row').filter({ hasText: 'PRISON KEY' }).locator('[data-wallet-item-action=use]').click();
  await expect.poll(() => owner.inJail).toBe(false); await expect(card.locator('.wallet-item-row')).toHaveCount(1);
  game.roundNumber = 7; const readyItems = game.summaryItems(owner, owner.id);
  await page.evaluate(items => { const f = window.__ipadModalCapture; f.state.players[0].items = items; f.state.roundNumber = 7; f.wallet.renderWalletModalIfOpen(); }, readyItems);
  await expect(card.locator('[data-wallet-item-action=use]')).toBeEnabled();
  await shot(page, info, 'bond-mature', 'Mature bond with its redeem and sell choices', '#wallet-card');
  await card.locator('[data-wallet-item-action=use]').click(); await expect.poll(() => owner.cash).toBe(initialCash + 1400);
  await expect(card).toContainText('NO ITEMS THIS ROUND'); await noPageOverflow(page);
});

test('a long real inventory remains scrollable and keyboard reachable', async ({ page }, info) => {
  const { game, owner } = startedItemRoom({ host: 'scroll-host', guest: 'scroll-guest' });
  game.currentPlayerId = owner.id; game.roundNumber = 5;
  for (let n = 0; n < 12; n++) game.applyCard(owner, { action: 'itemReward', catalogId: n % 2 ? 'parlor-bond' : 'silver-keepsake' });
  const items = game.summaryItems(owner, owner.id); expect(new Set(items.map(item => item.itemId)).size).toBe(12);
  await fixture(page); await page.evaluate(items => { const f = window.__ipadModalCapture; f.state.players[0].items = items; f.state.roundNumber = 5; f.openWallet('items'); }, items);
  const card = page.locator('#wallet-card'), rows = card.locator('.wallet-item-row'); await expect(rows).toHaveCount(12);
  await expect(card).not.toContainText(/REWARD \d+/);
  const last = rows.last().locator('[data-wallet-item-select]'); await last.focus(); await last.scrollIntoViewIfNeeded(); await expect(last).toBeFocused(); await expect(last).toBeInViewport();
  await shot(page, info, 'real-items-scroll', 'Real catalog items remain accessible in a long inventory', '#wallet-card'); await noPageOverflow(page);
});

test('an owner can sell an item during another player’s turn', async ({ page }, info) => {
  const { game, owner, other } = startedItemRoom({ host: 'seller', guest: 'other' });
  game.currentPlayerId = other.id;
  game.applyCard(owner, { action: 'itemReward', catalogId: 'silver-keepsake' });
  const before = owner.cash, items = game.summaryItems(owner, owner.id); expect(items[0].canSell).toBe(true);
  await page.exposeFunction('__offturnSale', ({ itemId, requestId }) => {
    const result = game.sellItem('seller', { itemId, requestId });
    return { result, items: game.summaryItems(owner, owner.id), cash: owner.cash };
  });
  await fixture(page);
  await page.evaluate(({ items, ownerId }) => {
    const f = window.__ipadModalCapture; f.state.players[0].serverId = ownerId; f.state.players[0].clientId = f.state.clientId; f.state.players[0].items = items;
    f.wallet.configureWalletUi({ emitServer: (_event, payload, ack) => window.__offturnSale(payload).then(({ result, items, cash }) => { f.state.players[0].items = items; f.state.players[0].cash = cash; ack(result); }), createRequestId: () => 'offturn-ui-sale', refreshWalletSnapshot: () => {}, renderRightRail: () => {}, renderHud: () => {} });
    f.openWallet('items');
  }, { items, ownerId: owner.id });
  const sell = page.locator('#wallet-card [data-wallet-item-action=sell]'); await expect(sell).toBeEnabled(); await expect(sell).toContainText('$600');
  await shot(page, info, 'offturn-sale', 'Selling an item during another player’s turn', '#wallet-card');
  await sell.click(); await expect.poll(() => owner.cash).toBe(before + 600); await expect(page.locator('#wallet-card')).toContainText('NO ITEMS THIS ROUND');
  await noPageOverflow(page);
});

test('an older loan can be negotiated into a current offer without moving cash before acceptance', async ({ page }, info) => {
  const { game, owner: borrower, other: lender } = startedItemRoom({ host: 'borrower', guest: 'lender', rulesProfile: 'advanced', itemRewards: false });
  game.currentPlayerId = lender.id;
  const proposed = game.proposePlayerContract('lender', { toPlayerId: borrower.id, kind: 'loan', amount: 100, premiumRate: 15, durationRounds: 3 });
  expect(proposed.success).toBe(true); const legacy = proposed.contract; delete legacy.rulesVersion;
  const originalId = legacy.id, before = [borrower.cash, lender.cash];
  await page.exposeFunction('__legacyCounter', payload => game.counterPlayerContract('borrower', payload));
  await fixture(page);
  await page.evaluate(({ legacy, borrowerId, lenderId }) => {
    const f = window.__ipadModalCapture, s = f.state; s.players[0].clientId = s.clientId; s.players[0].serverId = borrowerId; s.players[1].serverId = lenderId;
    s.playerContractOffer = { ...legacy, fromPlayerName: 'GUEST', toPlayerName: 'HOST' };
    f.deal.configureDealUi({ openFinancingNegotiation: (id, trigger) => f.trade.openFinancingNegotiation(id, trigger) });
    f.trade.configureTradeUi({ emitServer: (_event, payload, ack) => window.__legacyCounter(payload).then(ack), createRequestId: () => 'legacy-ui-counter', renderRightRail: () => {} });
    f.deal.openDealDetails('contract', legacy.id);
  }, { legacy, borrowerId: borrower.id, lenderId: lender.id });
  const card = page.locator('#deal-detail-card'); await expect(card).toContainText('earlier rules');
  await expect(card.locator('[data-deal-action=back]')).toHaveCount(0); await expect(card.locator('[data-deal-action=decline]')).toBeVisible();
  const negotiate = card.locator('[data-deal-action=negotiate]'); await expect(negotiate).toBeVisible(); await expect(negotiate).toHaveClass(/cta-red/);
  await expect(card.locator('[data-deal-action=accept]')).toHaveCount(0);
  await shot(page, info, 'legacy-negotiate', 'Older loan with a red Negotiate action', '#deal-detail-card');
  await card.locator('#deal-detail-close').click(); await expect(page.locator('#deal-detail-modal')).toBeHidden();
  expect(game.pendingPlayerContract.id).toBe(originalId);
  await page.evaluate(id => window.__ipadModalCapture.deal.openDealDetails('contract', id), originalId);
  await card.locator('[data-deal-action=negotiate]').click(); await expect(page.locator('#financing-modal')).toBeVisible();
  await page.locator('#negotiation-amount').fill('120'); await page.locator('#financing-negotiate-send').click();
  await expect.poll(() => game.pendingPlayerContract?.rulesVersion).toBe(2);
  const revised = game.pendingPlayerContract; expect(revised.id).not.toBe(originalId); expect(revised.amount).toBe(120);
  expect([borrower.cash, lender.cash]).toEqual(before);
  expect(game.respondPlayerContract('borrower', true, 'self-accept', revised.id).success).toBe(false);
  expect(game.respondPlayerContract('lender', true, 'other-accept', revised.id).success).toBe(true);
  expect([borrower.cash, lender.cash]).toEqual([before[0] + 120, before[1] - 120]); await noPageOverflow(page);
});

for (const renderer of ['legacy', 'react']) {
  test('loan negotiation does not submit different terms from invalid visible input in ' + renderer, async ({ page }) => {
    const { game, owner: borrower, other: lender } = startedItemRoom({ host: 'borrower', guest: 'lender', rulesProfile: 'advanced' });
    game.currentPlayerId = lender.id;
    const proposed = game.proposePlayerContract('lender', { toPlayerId: borrower.id, kind: 'loan', amount: 100, premiumRate: 15, durationRounds: 3 });
    expect(proposed.success).toBe(true);
    const original = game.playerContractSummary(borrower.id).pending;
    const before = [borrower.cash, lender.cash];
    await page.exposeFunction('__validationCounter', payload => game.counterPlayerContract('borrower', payload));
    await fixture(page, renderer);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await page.evaluate(({ original, borrowerId, lenderId }) => {
      const f = window.__ipadModalCapture, s = f.state;
      s.players[0].clientId = s.clientId;
      s.players[0].serverId = borrowerId;
      s.players[1].serverId = lenderId;
      s.playerContractOffer = original;
      f.deal.configureDealUi({ openFinancingNegotiation: (id, trigger) => f.trade.openFinancingNegotiation(id, trigger) });
      f.trade.configureTradeUi({ emitServer: (_event, payload, ack) => window.__validationCounter(payload).then(ack),
        createRequestId: () => 'loan-validation-counter', renderRightRail() {} });
      f.deal.openDealDetails('contract', original.id);
    }, { original, borrowerId: borrower.id, lenderId: lender.id });
    await page.locator('#deal-detail-card [data-deal-action=negotiate]').click();
    const amount = page.locator('#negotiation-amount'), duration = page.locator('#negotiation-duration');
    const premium = page.locator('#negotiation-premium'), preview = page.locator('#negotiation-preview');
    const send = page.locator('#financing-negotiate-send');
    for (const [field, invalid, valid] of [[duration, '21', '4'], [amount, '', '120'], [amount, '100001', '120'], [premium, '12.5', '0']]) {
      await field.fill(invalid);
      await expect(field).toHaveValue(invalid);
      await expect(send).toBeDisabled({ timeout: 1200 });
      await expect(preview).toContainText('Enter valid loan terms');
      expect(game.pendingPlayerContract.id).toBe(original.id);
      await field.fill(valid);
      await expect(send).toBeEnabled();
    }
    await expect(preview).toContainText('$120');
    await expect(preview).toContainText('4 ROUNDS');
    await send.click();
    await expect.poll(() => game.pendingPlayerContract?.id).not.toBe(original.id);
    expect(game.pendingPlayerContract).toMatchObject({ amount: 120, durationRounds: 4, premiumRate: 0 });
    expect([borrower.cash, lender.cash]).toEqual(before);
  });
}

for (const renderer of ['legacy', 'react']) {
  test('a late loan acknowledgement preserves a newer deal in ' + renderer, async ({ page }) => {
    const { game, owner: borrower, other: lender } = startedItemRoom({ host: 'borrower', guest: 'lender', rulesProfile: 'advanced' });
    const offer = amount => {
      const proposed = game.proposePlayerContract('lender', { toPlayerId: borrower.id, kind: 'loan', amount, premiumRate: 10, durationRounds: 3 });
      expect(proposed.success).toBe(true);
      return game.playerContractSummary(borrower.id).pending;
    };
    const first = offer(100);
    await page.exposeFunction('__acceptLoanForAck', ({ accept, requestId, contractId }) => game.respondPlayerContract('borrower', accept, requestId, contractId));
    await fixture(page, renderer);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.evaluate(async ({ borrowerId, lenderId }) => {
      const { state, deal } = window.__ipadModalCapture;
      const { renderRightRail } = await import('/clientRailRender.js');
      document.querySelector('#view-home').classList.add('is-hidden');
      document.querySelector('#view-game').classList.remove('is-hidden');
      state.phase = 'playing';
      state.tab = 'deals';
      state.players[0].serverId = borrowerId;
      state.players[1].serverId = lenderId;
      deal.configureDealUi({
        emitServer: async (event, payload, acknowledge) => {
          if (event !== 'respond-player-contract') throw new Error('Unexpected deal event: ' + event);
          const response = await window.__acceptLoanForAck(payload);
          window.__releaseLoanAck = () => acknowledge(response);
        },
        renderRightRail,
      });
    }, { borrowerId: borrower.id, lenderId: lender.id });
    const showInRail = pending => page.evaluate(async pending => {
      const { state } = window.__ipadModalCapture;
      state.playerContractOffer = pending;
      state.playerContracts = { ...state.playerContracts, pending };
      const { renderRightRail } = await import('/clientRailRender.js');
      renderRightRail();
    }, pending);
    await showInRail(first);
    await page.locator('[data-deal-view="contract:' + first.id + '"]').click();
    const modal = page.locator('#deal-detail-modal');
    const card = modal.locator('#deal-detail-card');
    await card.locator('[data-deal-action=accept]').click();
    await expect.poll(() => page.evaluate(() => typeof window.__releaseLoanAck)).toBe('function');
    expect(game.pendingPlayerContract).toBeNull();

    await card.locator('#deal-detail-close').click();
    await expect(modal).toBeHidden();
    const second = offer(200);
    await showInRail(second);
    await page.locator('[data-deal-view="contract:' + second.id + '"]').click();
    const negotiate = card.locator('[data-deal-action=negotiate]');
    await expect(card).toContainText('$200 ADVANCE');
    await expect(card.locator('#deal-detail-close')).toBeFocused();
    await negotiate.focus();

    await page.evaluate(() => window.__releaseLoanAck());
    await expect(modal).toBeVisible();
    await expect(card).toContainText('$200 ADVANCE');
    await expect(negotiate).toBeFocused();
  });
}

test('an older loan at its counter limit remains dismissible but cannot be updated', async ({ page }) => {
  await fixture(page, 'react');
  await page.evaluate(() => {
    const { state, deal } = window.__ipadModalCapture;
    state.players[0].clientId = state.clientId;
    state.settings.playerFinance = true;
    state.playerContractOffer = {
      id: 'legacy-capped', kind: 'loan', counterDepth: '2', lastProposerId: 'visual-guest',
      fromPlayerId: 'visual-guest', toPlayerId: 'visual-host',
      fromPlayerName: 'GUEST', toPlayerName: 'HOST', amount: 100, durationRounds: 3,
    };
    deal.openDealDetails('contract', 'legacy-capped');
  });
  const card = page.locator('#deal-detail-card');
  await expect(card).toContainText('This earlier-rules offer has reached the negotiation limit.');
  await expect(card.locator('[data-deal-action=accept], [data-deal-action=negotiate]')).toHaveCount(0);
  await expect(card.locator('[data-deal-action=decline]')).toBeEnabled();
});

test('an offer with Player Finance disabled explains unavailable actions and keeps a red Decline', async ({ page }, info) => {
  await fixture(page);
  await page.evaluate(() => { const f = window.__ipadModalCapture, s = f.state; s.players[0].clientId = s.clientId; s.settings.playerFinance = false; s.playerContractOffer = { id: 'disabled-offer', kind: 'loan', rulesVersion: 2, status: 'pending', fromPlayerId: 'visual-guest', toPlayerId: 'visual-host', fromPlayerName: 'GUEST', toPlayerName: 'HOST', amount: 100, premiumRate: 15, durationRounds: 3 }; f.deal.openDealDetails('contract', 'disabled-offer'); });
  const card = page.locator('#deal-detail-card'); await expect(card.locator('[data-deal-action=back]')).toHaveCount(0);
  for (const action of ['accept', 'negotiate']) {
    const control = card.locator(`[data-deal-action=${action}]`);
    await expect(control).toBeDisabled();
    await expect(control).toHaveAttribute('aria-describedby', 'deal-unavailable-reason');
    await expect(control).toHaveAttribute('title', /Player Finance is off/);
  }
  await expect(card.locator('[data-deal-action=decline]')).toHaveClass(/cta-red/);
  await shot(page, info, 'offer-disabled', 'Finance-off offer has a red Decline action', '#deal-detail-card');
  await card.locator('#deal-detail-close').click(); await expect(page.locator('#deal-detail-modal')).toBeHidden(); await noPageOverflow(page);
});

test('stale offer controls cannot act after finance or ownership changes', async ({ page }) => {
  await fixture(page);
  await page.evaluate(() => {
    const { state: s, deal } = window.__ipadModalCapture;
    s.players[0].clientId = s.clientId;
    s.settings.playerFinance = true;
    s.playerContractOffer = { id: 'stale', kind: 'loan', rulesVersion: 2, fromPlayerId: 'visual-guest', toPlayerId: 'visual-host', lastProposerId: 'visual-guest', counterDepth: 0, amount: 100 };
    window.__dealCalls = [];
    deal.configureDealUi({ emitServer: (...args) => window.__dealCalls.push(args[0]), openFinancingNegotiation: () => window.__dealCalls.push('editor'), announceActionStatus: () => {}, captureActionStatusNode: () => null, openConfirmModal: options => { window.__dealConfirm = options.onConfirm; } });
    deal.openDealDetails('contract', 'stale');
  });
  const card = page.locator('#deal-detail-card');
  await page.evaluate(() => { window.__ipadModalCapture.state.settings.playerFinance = false; });
  await card.locator('[data-deal-action=accept]').click();
  await card.locator('[data-deal-action=negotiate]').click();
  expect(await page.evaluate(() => window.__dealCalls)).toEqual([]);
  await card.locator('[data-deal-action=decline]').click();
  await page.evaluate(() => { window.__ipadModalCapture.state.playerContractOffer.lastProposerId = 'visual-host'; window.__dealConfirm(); });
  expect(await page.evaluate(() => window.__dealCalls)).toEqual([]);
  await card.locator('[data-deal-action=accept]').click();
  expect(await page.evaluate(() => window.__dealCalls)).toEqual([]);
});

test('pending equity transfers show the share purchase to both participants', async ({ page }) => {
  const room = new RoomManager().createRoom({ socketId: 'seller', clientId: 'seller', nickname: 'SELLER', rulesProfile: 'advanced' });
  room.addOrReconnectPlayer({ socketId: 'owner', clientId: 'owner', nickname: 'OWNER' });
  room.addOrReconnectPlayer({ socketId: 'buyer', clientId: 'buyer', nickname: 'BUYER' });
  room.setRoomSetting('playerFinance', true);
  expect(room.startGame().success).toBe(true);
  const game = room.game, [seller, owner, buyer] = game.players, tile = game.getTile(1);
  tile.ownerId = owner.id; owner.properties.push(tile.index);
  seller.cash = buyer.cash = 500;
  const source = {
    id: 'source-equity', kind: 'equity', fromPlayerId: seller.id, toPlayerId: owner.id,
    propertyIndex: tile.index, equityShare: 40, equityControl: 'passive', permanent: false,
    expiresRound: 5, amount: 100, status: 'active', createdRound: game.roundNumber,
  };
  game.playerContracts.push(source);
  seller.playerContractIds.push(source.id); owner.playerContractIds.push(source.id);
  tile.equityShares = [{ holderId: seller.id, share: 40, contractId: source.id, control: 'passive' }];
  game.currentPlayerId = seller.id;
  const proposal = game.proposeEquityShareTransfer('seller', {
    fromPlayerId: seller.id, toPlayerId: buyer.id, contractId: source.id,
    sharePct: 15, price: 60, requestId: 'equity-transfer-ui',
  });
  expect(proposal.success).toBe(true);
  await page.exposeFunction('__acceptEquityTransfer', ({ accept, requestId, contractId }) =>
    game.respondPlayerContract('buyer', accept, requestId, contractId));
  await fixture(page, 'react');
  const card = page.locator('#deal-detail-card');
  for (const [participant, status, expectedActions] of [
    [seller, 'AWAITING REVIEW', ['cancel', 'adjust']],
    [buyer, 'NEEDS YOU', ['decline', 'negotiate', 'accept']],
  ]) {
    const offer = game.playerContractSummary(participant.id).pending;
    await page.evaluate(({ viewerId, offer }) => {
      const { state, deal } = window.__ipadModalCapture;
      state.players[0].clientId = state.clientId; state.players[0].serverId = viewerId;
      state.settings.playerFinance = true;
      state.playerContractOffer = offer;
      state.playerContracts = { ...state.playerContracts, pending: offer };
      deal.configureDealUi({ emitServer: (event, payload, ack) => {
        window.__dealWire = { event, payload };
        window.__acceptEquityTransfer(payload).then(ack);
      } });
      deal.openDealDetails('contract', offer.id);
    }, { viewerId: participant.id, offer });
    await expect(card).toContainText('EQUITY TRANSFER · ' + status);
    for (const term of ['15% PASSIVE EQUITY SHARE', 'PROPERTY · SALVADOR', '$60 TRANSFER PRICE', 'SHARE EXPIRES AT START OF ROUND 5']) {
      await expect(card).toContainText(term);
    }
    await expect(card).not.toContainText(/ADVANCE|0 ROUNDS/);
    expect(await dealActionNames(card.locator('[data-deal-action]'))).toEqual(expectedActions);
    if (participant === seller) await card.locator('#deal-detail-close').click();
  }
  await card.locator('[data-deal-action=accept]').click();
  await expect.poll(() => [buyer.cash, seller.cash]).toEqual([440, 560]);
  expect(source.equityShare).toBe(25);
  expect(game.playerContracts.find(contract => contract.kind === 'equity' && contract.fromPlayerId === buyer.id))
    .toMatchObject({ equityShare: 15, expiresRound: 5 });
  expect(await page.evaluate(() => window.__dealWire)).toEqual({
    event: 'respond-player-contract',
    payload: { contractId: proposal.transfer.id, accept: true, requestId: 'accept-' + proposal.transfer.id },
  });
});

test('trade actions put the primary action on the right for both roles', async ({ page }) => {
  await fixture(page);
  await page.evaluate(() => {
    const { state: s, deal } = window.__ipadModalCapture;
    s.players[0].clientId = s.clientId;
    s.pendingTrade = { id: 'order-trade', fromPlayerId: 'visual-guest', toPlayerId: 'visual-host' };
    deal.openDealDetails('trade', 'order-trade');
  });
  const actions = page.locator('#deal-detail-card [data-deal-action]');
  expect(await dealActionNames(actions)).toEqual(['decline', 'negotiate', 'accept']);
  await expect(actions.last()).toHaveClass(/cta-red/);
  await page.evaluate(() => {
    const { state: s, deal } = window.__ipadModalCapture;
    s.pendingTrade = { id: 'order-trade', fromPlayerId: 'visual-host', toPlayerId: 'visual-guest' };
    deal.renderDealDetailsIfOpen();
  });
  expect(await dealActionNames(actions)).toEqual(['cancel', 'adjust']);
  await expect(actions.last()).toHaveClass(/cta-red/);
});

test('deal details are informational for outsiders and missing identities', async ({ page }) => {
  await fixture(page);
  const cases = ['outsider', null].flatMap(identity => ['trade', 'contract'].flatMap(kind => [true, false].map(finance => ({ identity, kind, finance }))));
  for (const testCase of cases) {
    await page.evaluate(({ identity, kind, finance }) => {
      const { state: s, deal } = window.__ipadModalCapture;
      s.players[0].clientId = identity ? s.clientId : 'different-client';
      s.players[0].serverId = identity || 'visual-host';
      s.settings.playerFinance = finance;
      const offer = { id: 'spectator-offer', kind: 'loan', rulesVersion: 2, fromPlayerId: 'visual-guest', toPlayerId: 'visual-host', amount: 100 };
      if (kind === 'trade') s.pendingTrade = offer;
      else s.playerContractOffer = offer;
      deal.openDealDetails(kind, offer.id);
    }, testCase);
    const card = page.locator('#deal-detail-card');
    await expect(card).toContainText('OFFER DETAILS');
    await expect(card.locator('[data-deal-action]')).toHaveCount(0);
    await expect(card.locator('#deal-detail-close')).toBeEnabled();
    await card.locator('#deal-detail-close').click();
  }
});

test('trade negotiation limit is explained for both roles and blocks stale controls', async ({ page }) => {
  await fixture(page);
  await page.evaluate(() => {
    const { state: s, deal } = window.__ipadModalCapture;
    s.players[0].clientId = s.clientId;
    s.pendingTrade = { id: 'limited-trade', fromPlayerId: 'visual-guest', toPlayerId: 'visual-host', counterDepth: 0 };
    window.__tradeEditors = 0;
    deal.configureDealUi({ openTradeNegotiation: () => { window.__tradeEditors++; }, announceActionStatus: () => {}, captureActionStatusNode: () => null });
    deal.openDealDetails('trade', 'limited-trade');
  });
  const card = page.locator('#deal-detail-card');
  await page.evaluate(() => { window.__ipadModalCapture.state.pendingTrade.counterDepth = 2; });
  await card.locator('[data-deal-action=negotiate]').click();
  expect(await page.evaluate(() => window.__tradeEditors)).toBe(0);
  await page.evaluate(() => window.__ipadModalCapture.deal.renderDealDetailsIfOpen());
  const actions = card.locator('[data-deal-action]');
  expect(await dealActionNames(actions)).toEqual(['decline', 'negotiate', 'accept']);
  await expect(card.locator('[data-deal-action=negotiate]')).toBeDisabled();
  await expect(card.locator('[data-deal-action=negotiate]')).toHaveAttribute('aria-describedby', 'deal-unavailable-reason');
  await expect(card.locator('#deal-unavailable-reason')).toContainText('negotiation limit');
  await expect(card.locator('[data-deal-action=accept]')).toHaveClass(/cta-red/);
  await page.evaluate(() => {
    const { state: s, deal } = window.__ipadModalCapture;
    s.pendingTrade = { id: 'limited-trade', fromPlayerId: 'visual-host', toPlayerId: 'visual-guest', counterDepth: 2 };
    deal.renderDealDetailsIfOpen();
  });
  expect(await dealActionNames(actions)).toEqual(['adjust', 'cancel']);
  await expect(card.locator('[data-deal-action=adjust]')).toBeDisabled();
  await expect(card.locator('[data-deal-action=adjust]')).toHaveAttribute('aria-describedby', 'deal-unavailable-reason');
  await expect(card.locator('[data-deal-action=cancel]')).toHaveClass(/cta-red/);
});
