import { openApp } from './support/open-app.mjs';
import { test, expect } from '@playwright/test';

test('finance deal entry keeps loan, legacy-equity, and rent-share ledger paths distinct', async ({ page }) => {
  await openApp(page, '/');
  await page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const trade = await import('/clientTradeUi.js');
    state.phase = 'playing';
    state.roundNumber = 2;
    state.settings = { ...state.settings, rulesProfile: 'advanced', playerFinance: true };
    state.players = [
      { id: 'p1', serverId: 'p1', name: 'INVESTOR', cash: 1500 },
      { id: 'p2', serverId: 'p2', name: 'OWNER', cash: 1200 },
      { id: 'p3', serverId: 'p3', name: 'BUYER', cash: 900 },
    ];
    state.owners = { 1: 'p2' };
    state.mortgaged = {};
    state.serverTiles = [{ index: 1, equityShares: [
      { holderId: 'p1', contractId: 'legacy-share', share: 35, control: 'shared' },
      { holderId: 'p3', contractId: 'other-share', share: 20, control: 'controlling' },
    ] }];
    state.playerContracts = { active: [
      { id: 'active-loan', kind: 'loan', status: 'active', fromPlayerId: 'p2', toPlayerId: 'p1', fromPlayerName: 'OWNER', toPlayerName: 'INVESTOR', amount: 100, totalDue: 150, remaining: 125, dueRound: 5, durationRounds: 3 },
      { id: 'due-loan', kind: 'loan', status: 'due', fromPlayerId: 'p2', toPlayerId: 'p1', fromPlayerName: 'OWNER', toPlayerName: 'INVESTOR', amount: 100, totalDue: 150, remaining: 125, dueRound: 1, cureRound: 4, durationRounds: 3 },
      { id: 'legacy-share', kind: 'equity', status: 'active', fromPlayerId: 'p1', toPlayerId: 'p2', fromPlayerName: 'INVESTOR', toPlayerName: 'OWNER', amount: 175, equityShare: 35, propertyIndex: 1, equityControl: 'shared', expiresRound: 20 },
      { id: 'other-share', kind: 'equity', status: 'active', fromPlayerId: 'p3', toPlayerId: 'p2', fromPlayerName: 'BUYER', toPlayerName: 'OWNER', amount: 100, equityShare: 20, propertyIndex: 1, expiresRound: null },
      { id: 'rent-share', kind: 'equity', rentShareVersion: 1, rulesVersion: 2, status: 'active', fromPlayerId: 'p1', toPlayerId: 'p2', fromPlayerName: 'INVESTOR', toPlayerName: 'OWNER', amount: 100, equityShare: 25, propertyIndex: 1, durationRounds: 3, expiresRound: 8 },
    ] };
    trade.configureTradeUi({ emitServer() {}, say() {}, renderChat() {}, renderRightRail() {}, record() {}, createRequestId: () => 'finance-entry-test' });
    window.__financeEntry = { trade, state };
    trade.openFinancingContract('active-loan');
  });

  const card = page.locator('#financing-card');
  await expect(card).toHaveAttribute('data-client-renderer', 'react');
  await expect(card.locator('.financing-ledger-parties')).toContainText('OWNER');
  await expect(card.locator('.financing-ledger-parties')).toContainText('INVESTOR');
  await expect(card.locator('.financing-ledger-balance')).toContainText('Balance remaining');
  await expect(card.locator('.financing-ledger-balance')).toContainText('$125');
  await expect(card.locator('#financing-repay-active-loan')).toHaveAttribute('max', '125');
  await expect(card.locator('.financing-repayment-progress')).toContainText('$25');

  await page.evaluate(() => window.__financeEntry.trade.openFinancingContract('due-loan'));
  await expect(card.locator('.financing-surface-kicker')).toContainText('DUE');
  await expect(card.locator('.financing-surface-kicker')).toContainText('CURE IN 2 ROUNDS');
  await expect(card.locator('.financing-default-amount')).toContainText('BALANCE LEFT');
  await expect(card.locator('.financing-repayment-progress')).toBeVisible();
  await expect(card.locator('#financing-repay-due-loan')).toHaveAttribute('max', '125');

  await page.evaluate(() => window.__financeEntry.trade.openFinancingContract('legacy-share'));
  await expect(card.locator('.financing-ledger-balance')).toContainText('Legacy economic share');
  await expect(card.locator('.financing-ledger-balance')).toContainText('35%');
  await expect(card.locator('.financing-ledger-ownership')).toContainText('OWNER · 45%');
  await expect(card.locator('.financing-ledger-ownership')).toContainText('INVESTOR · 35%');
  await expect(card.locator('.financing-ledger-ownership')).toContainText('BUYER · 20%');
  await expect(card.locator('.equity-transfer-composer')).toContainText('TRANSFER YOUR SALVADOR SHARE · 35% AVAILABLE');
  await expect(card.locator('.equity-transfer-composer select option')).toHaveText(['SELECT A PLAYER', 'OWNER', 'BUYER']);
  await expect(card.locator('.financing-ledger-action')).not.toContainText('REPAY CONTRACT');

  await page.evaluate(() => window.__financeEntry.trade.openFinancingContract('rent-share'));
  await expect(card.locator('.financing-ledger-balance')).toContainText('Rent share');
  await expect(card.locator('.financing-ledger-balance')).toContainText('25%');
  await expect(card.locator('.financing-ledger-ownership')).toHaveCount(0);
  await expect(card.locator('.financing-ledger-action')).not.toContainText('REPAY CONTRACT');
});
