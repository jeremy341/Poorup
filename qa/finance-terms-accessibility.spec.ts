import type { FixtureContract } from './types/clientState.js';
import type { Locator } from '@playwright/test';
import { openApp } from './support/open-app.ts';
import { test, expect } from '@playwright/test';
test('finance tabs retain keyboard focus and loan terms match the offer', async ({ page }, info) => {
  await openApp(page, '/');
  await page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const { configureTradeUi, openFinancingModal } = await import('/clientTradeUi.js');
    state.phase = 'playing'; state.settings.playerFinance = true;
    state.players = [{ id: 'p1', serverId: 'p1', name: 'LENDER', cash: 1500 }, { id: 'p2', serverId: 'p2', name: 'BORROWER', cash: 1500 }];
    state.owners = { 1: 'p2' }; state.mortgaged = {}; state.serverTiles = [];
    window.financeOffers = [];
    configureTradeUi({ emitServer: (event: string, payload: Record<string, unknown>) => window.financeOffers.push({ event, payload }), createRequestId: () => 'qa' });
    openFinancingModal('loan');
  });
  const loan = page.locator('#financing-tab-loan');
  const equity = page.locator('#financing-tab-equity');
  await loan.focus(); await loan.press('ArrowRight');
  await expect(equity).toBeFocused(); await expect(equity).toHaveAttribute('aria-selected', 'true');
  await expect(loan).toHaveAttribute('tabindex', '-1');
  await expect(page.locator('#financing-mode-panel')).toHaveAttribute('aria-labelledby', 'financing-tab-equity');
  await equity.press('Home'); await expect(loan).toBeFocused();
  const duration = page.locator('#finance-loan-duration');
  const rate = page.locator('#finance-loan-rate');
  const fields: [Locator, string][] = [[duration, '5'], [rate, '15']];
  for (const [field, value] of fields) {
    await field.focus(); await field.press('Control+A'); await field.press('Backspace');
    await expect(field).toHaveValue('');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#financing-send')).toBeDisabled();
    await field.pressSequentially(value);
    await expect(field).toHaveValue(value);
    await expect(field).toHaveAttribute('aria-invalid', 'false');
  }
  await duration.fill('21');
  await expect(page.locator('#financing-send')).toBeDisabled();
  await duration.fill('5');
  await expect(page.locator('#financing-preview')).toContainText('5 ROUNDS');
  await expect(page.locator('#financing-preview')).toContainText('15%');
  await page.locator('#financing-send').click();
  expect(await page.evaluate(() => window.financeOffers.at(-1)!.payload)).toMatchObject({ durationRounds: 5, premiumRate: 15 });
  await loan.focus();
  if (process.env.FINANCE_SCREENSHOTS) await page.screenshot({ path: `${process.env.FINANCE_SCREENSHOTS}/after-${info.project.name}.png` });
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= document.documentElement.clientHeight)).toBe(true);
});

for (const mode of ['legacy', 'react']) test(`${mode}: a late loan acknowledgement never closes a newly opened financing dialog`, async ({ page }) => {
  await openApp(page, `/?client=${mode}`);
  await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
  await page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const { configureTradeUi, openFinancingModal } = await import('/clientTradeUi.js');
    state.phase = 'playing';
    state.settings.playerFinance = true;
    state.players = [{ id: 'p1', serverId: 'p1', name: 'LENDER', cash: 1500 }, { id: 'p2', serverId: 'p2', name: 'BORROWER', cash: 1500 }];
    state.owners = { 1: 'p2' };
    state.mortgaged = {};
    state.serverTiles = [];
    const requests: Window['financeAcknowledgements']['requests'] = [];
    const notices: string[] = [];
    const railUpdates: boolean[] = [];
    configureTradeUi({
      emitServer: (event: string, _payload: unknown, respond: Ack) => requests.push({ event, respond } as Window['financeAcknowledgements']['requests'][number]),
      announceActionStatus: (message: string) => notices.push(message),
      createRequestId: () => 'qa',
      renderRightRail: () => railUpdates.push(true),
    });
    window.financeAcknowledgements = { requests, notices, railUpdates, open: () => openFinancingModal('loan') };
    window.financeAcknowledgements.open();
  });
  const modal = page.locator('#financing-modal');
  const rate = page.locator('#finance-loan-rate');
  const send = page.locator('#financing-send');
  const submit = async (count: number) => {
    await send.click();
    expect(await page.evaluate(() => window.financeAcknowledgements.requests.map(({ event }) => event))).toEqual(Array(count).fill('propose-player-contract'));
  };
  const reply = (index: number, response: unknown) => page.evaluate(({ index, response }) => {
    window.financeAcknowledgements.requests[index]!.respond(response);
  }, { index, response });
  await submit(1);
  await page.locator('#financing-close').click();
  await expect(modal).toHaveAttribute('aria-hidden', 'true');
  await page.evaluate(() => window.financeAcknowledgements.open());
  await expect(modal).toHaveAttribute('aria-hidden', 'false');
  await rate.fill('19');
  await rate.focus();
  await reply(0, { success: true });
  await expect(modal).toHaveAttribute('aria-hidden', 'false', { timeout: 1000 });
  await expect(rate).toBeFocused();
  await expect(rate).toHaveValue('19');
  expect(await page.evaluate(() => window.financeAcknowledgements.railUpdates.length)).toBe(1);
  await submit(2);
  await reply(1, { success: false, error: 'Rejected test offer.' });
  await expect(modal).toHaveAttribute('aria-hidden', 'false');
  expect(await page.evaluate(() => window.financeAcknowledgements.notices)).toContain('Rejected test offer.');
  await submit(3);
  await reply(2, { success: true });
  await expect(modal).toHaveAttribute('aria-hidden', 'true');
  expect(await page.evaluate(() => window.financeAcknowledgements.railUpdates.length)).toBe(2);
});

for (const mode of ['legacy', 'react']) test(`${mode}: delayed counteroffer acknowledgements preserve the current editor`, async ({ page }) => {
  await openApp(page, `/?client=${mode}`);
  await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
  await page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const { configureTradeUi, openFinancingModal } = await import('/clientTradeUi.js');
    const { openFinancingNegotiation } = await import('/clientFinancingUi.js');
    state.phase = 'playing';
    state.settings.playerFinance = true;
    state.players = [{ id: 'p1', serverId: 'p1', name: 'BORROWER', cash: 1500 }, { id: 'p2', serverId: 'p2', name: 'LENDER', cash: 1500 }];
    state.owners = { 1: 'p1' }; state.mortgaged = {}; state.serverTiles = [];
    const requests: Window['financeAcknowledgements']['requests'] = [];
    const railUpdates: boolean[] = [];
    configureTradeUi({
      emitServer: (event: string, payload: Record<string, unknown>, respond: Ack) => requests.push({ event, payload, respond } as Window['financeAcknowledgements']['requests'][number]),
      renderRightRail: () => railUpdates.push(true),
      createRequestId: () => 'qa',
    });
    const offer = (id: string) => ({ id, kind: 'loan', fromPlayerId: 'p2', toPlayerId: 'p1', amount: 100, premiumRate: 10, durationRounds: 5, rulesVersion: 2 });
    const open = (id: string) => {
      if (state.playerContractOffer?.id !== id) state.playerContractOffer = offer(id);
      openFinancingNegotiation(id);
    };
    window.counterAck = { requests, railUpdates, open, builder: () => openFinancingModal('loan'), state };
    open('A');
  });

  const dialog = page.locator('#financing-modal');
  const amount = page.locator('#negotiation-amount');
  const send = async (contractId: string, submittedAmount: number) => {
    await page.locator('#financing-negotiate-send').click();
    expect(await page.evaluate(() => {
      const { event, payload } = window.counterAck.requests.at(-1)!;
      return { event, payload };
    })).toMatchObject({ event: 'counter-player-contract', payload: { contractId, amount: submittedAmount } });
  };
  const open = (id: string) => page.evaluate(id => window.counterAck.open(id), id);
  const close = () => page.locator('#financing-close').click();
  const reply = (index: number) => page.evaluate(index => window.counterAck.requests[index]!.respond({ success: true }), index);
  const selections = () => page.evaluate(() => {
    const { state, railUpdates } = window.counterAck;
    return [state.playerContractOffer?.id ?? null, state.negotiationContractId, railUpdates.length];
  });

  await send('A', 100);
  await close();
  await open('B');
  await amount.fill('137');
  await amount.focus();
  await reply(0);
  await expect(dialog).toHaveAttribute('aria-hidden', 'false', { timeout: 1000 });
  await expect(amount).toBeFocused();
  await expect(amount).toHaveValue('137');
  expect(await selections()).toEqual(['B', 'B', 1]);

  await send('B', 137);
  await close();
  await open('B');
  await amount.fill('148');
  await reply(1);
  await expect(dialog).toHaveAttribute('aria-hidden', 'false');
  await expect(amount).toHaveValue('148');
  expect(await selections()).toEqual(['B', 'B', 2]);

  await send('B', 148);
  await reply(2);
  await expect(dialog).toHaveAttribute('aria-hidden', 'true');
  expect(await selections()).toEqual([null, null, 3]);

  await open('C');
  await send('C', 100);
  await close();
  await page.evaluate(() => window.counterAck.builder());
  const rate = page.locator('#finance-loan-rate');
  await rate.fill('19');
  await rate.focus();
  await reply(3);
  await expect(dialog).toHaveAttribute('aria-hidden', 'false');
  await expect(rate).toBeFocused();
  await expect(rate).toHaveValue('19');
  expect(await selections()).toEqual([null, null, 4]);
});

for (const mode of ['legacy', 'react']) test(`${mode}: delayed repayment preserves another loan's draft and refreshes the same loan`, async ({ page }) => {
  await openApp(page, `/?client=${mode}`);
  await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
  await page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const { configureTradeUi } = await import('/clientTradeUi.js');
    const { openFinancingContract, closeFinancingModal } = await import('/clientFinancingUi.js');
    state.phase = 'playing';
    state.settings.playerFinance = true;
    state.players = [{ id: 'p1', serverId: 'p1', name: 'BORROWER', cash: 1500 }, { id: 'p2', serverId: 'p2', name: 'LENDER', cash: 1500 }];
    state.owners = { 1: 'p1' }; state.mortgaged = {}; state.serverTiles = [];
    state.playerContracts = { active: [
      { id: 'a', kind: 'loan', status: 'active', fromPlayerId: 'p2', toPlayerId: 'p1', amount: 100, totalDue: 125, remaining: 125 },
      { id: 'b', kind: 'loan', status: 'active', fromPlayerId: 'p2', toPlayerId: 'p1', amount: 80, totalDue: 90, remaining: 90 },
    ] };
    const requests: Window['financeAcknowledgements']['requests'] = [];
    const railUpdates: boolean[] = [];
    configureTradeUi({
      emitServer: (event: string, payload: Record<string, unknown>, respond: Ack) => requests.push({ event, payload, respond } as Window['financeAcknowledgements']['requests'][number]),
      renderRightRail: () => railUpdates.push(true),
      createRequestId: () => 'qa',
    });
    const open = (id: string) => { closeFinancingModal(); openFinancingContract(id); };
    window.repayAck = { requests, railUpdates, open, state, oldInput: null };
    open('a');
  });
  const a = page.locator('#financing-repay-a');
  const b = page.locator('#financing-repay-b');
  const open = (id: string) => page.evaluate(id => window.repayAck.open(id), id);
  const submitA = async (amount: number) => {
    await a.fill(String(amount));
    await page.locator("[data-financing-repay='a']").click();
    expect(await page.evaluate(() => {
      const { event, payload } = window.repayAck.requests.at(-1)!;
      return { event, payload };
    })).toEqual({ event: 'repay-player-contract', payload: { contractId: 'a', amount, requestId: 'qa' } });
  };
  const reply = (index: number, remaining: number) => page.evaluate(({ index, remaining }) => {
    const { requests, state } = window.repayAck;
    state.playerContracts.active = state.playerContracts.active.map((loan: FixtureContract) => loan.id === 'a' ? { ...loan, remaining } : loan);
    requests[index]!.respond({ success: true, contract: { remaining } });
  }, { index, remaining });

  await submitA(27);
  await open('b');
  await b.fill('19');
  await b.focus();
  await b.evaluate(input => { window.repayAck.oldInput = input; });
  await reply(0, 98);
  await expect(b).toHaveValue('19', { timeout: 1000 });
  await expect(b).toBeFocused();
  expect(await b.evaluate(input => window.repayAck.oldInput === input)).toBe(true);
  await expect(page.locator('#financing-card')).not.toContainText('Repaid $27');
  expect(await page.evaluate(() => window.repayAck.railUpdates.length)).toBe(1);

  await open('a');
  await expect(a).toHaveAttribute('max', '98');
  await expect(page.locator('#financing-card')).toContainText('Repaid $27');
  await submitA(30);
  await open('a');
  await reply(1, 68);
  await expect(a).toHaveAttribute('max', '68');
  await expect(page.locator('#financing-card')).toContainText('Repaid $30');
  expect(await page.evaluate(() => window.repayAck.railUpdates.length)).toBe(2);
});
