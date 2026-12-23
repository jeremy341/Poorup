import type { Page, TestInfo } from '@playwright/test';
import { openApp } from './support/open-app.ts';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { test, expect } from '@playwright/test';

async function prepareBoard(page: Page, mode?: string) {
  await openApp(page, mode ? '/?client=' + mode : '/');
  await page.evaluate(async () => {
    const [{ state }, data, board, popup, deeds] = await Promise.all([
      import('/clientState.js'), import('/clientBoardData.js'), import('/clientBoardRender.js'),
      import('/clientPopupUi.js'), import('/clientDeedDetailUi.js'),
    ]);
    data.setBoardVariant('standard-40');
    Object.assign(state, {
      phase: 'playing', roomCode: 'DEEDS', boardVariant: 'standard-40',
      players: [
        { id: 'p1', serverId: 'host', name: 'HOST', cash: 1500, pos: 0, color: '#d74438', textColor: '#d74438' },
        { id: 'p2', serverId: 'guest', name: 'GUEST', cash: 1500, pos: 0, color: '#286ea1', textColor: '#286ea1' },
      ],
      owners: { 1: 'p1', 3: 'p2', 5: 'p1', 12: 'p1' },
      houses: {}, mortgaged: {}, serverTiles: [], highlight: null,
      selectedTile: null, pendingDebt: null,
    });
    document.querySelector('#view-home')!.classList.add('is-hidden');
    document.querySelector('#view-game')!.classList.remove('is-hidden');
    board.buildBoard(popup.onTileClick);
    board.renderBoardState();
    window.__deedRequests = [];
    deeds.configureDeedDetail({
      emitServer(event: string, payload: unknown) { window.__deedRequests.push({ event, payload }); },
      renderAll() {},
    });
    window.__ownedDeedNavigation = { state, board };
  });
}

async function activateOwnedTile(page: Page, index: number, activation: string) {
  const tile = page.locator(`#board-grid .tile[data-tile="${index}"]`);
  if (activation === 'click') await tile.click();
  else { await tile.focus(); await page.keyboard.press(activation); }
  return tile;
}

async function expectOwnedDeedOpened(page: Page) {
  await expect(page.locator('#deed-modal')).toBeVisible();
  await expect(page.locator('#popup')).toBeHidden();
  await expect(page.locator('#deed-detail-mortgage')).toBeVisible();
  await expect(page.locator('#deed-detail-close')).toBeFocused();
  await expect(page.locator('#log-drawer')).toHaveClass(/is-open/);
}

async function expectPlayerOwnedActions(page: Page) {
  await expect(page.locator('#deed-detail-buy')).toBeVisible();
  await expect(page.locator('#deed-detail-trade-deed')).toBeVisible();
  await expect(page.locator('#deed-detail-bank-sale')).toHaveCount(0);
}

async function captureOwnedDeedCard(page: Page, testInfo: TestInfo) {
  const output = process.env.POORUP_OWNED_DEED_CAPTURE_DIR;
  if (!output) return;
  await mkdir(output, { recursive: true });
  await page.locator('#deed-card-detail').screenshot({ path: path.join(output, `${testInfo.project.name}.png`), animations: 'disabled' });
}

async function closeOwnedDeed(page: Page, activation: string) {
  if (activation === 'Space') await page.keyboard.press('Escape');
  else await page.locator('#deed-detail-close').click();
  await expect(page.locator('#deed-modal')).toBeHidden();
}

test('owned board deeds open management directly and return focus without an intermediate inspector', async ({ page }, testInfo) => {
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await prepareBoard(page);
  await page.evaluate(async () => (await import('/clientLogDrawer.js')).toggleLogDrawerFromButton());
  const activations: [number, string][] = [[1, 'click'], [5, 'Enter'], [12, 'Space']];
  for (const [index, activation] of activations) {
    const tile = await activateOwnedTile(page, index, activation);
    await expectOwnedDeedOpened(page);
    if (index === 1) {
      await expectPlayerOwnedActions(page);
      await captureOwnedDeedCard(page, testInfo);
    }
    expect(await page.evaluate(() => window.__deedRequests)).toEqual([]);
    await closeOwnedDeed(page, activation);
    await expect(tile).toBeFocused();
    await expect(page.locator('#log-drawer')).toHaveClass(/is-open/);
    expect(await page.evaluate(() => window.__ownedDeedNavigation.state.highlight)).toBeNull();
  }

  for (const index of [3, 6]) {
    await page.locator(`#board-grid .tile[data-tile="${index}"]`).click();
    await expect(page.locator('#popup')).toBeVisible();
    await expect(page.locator('#deed-modal')).toBeHidden();
    await expect(page.locator('#pop-manage')).toHaveCount(0);
    await page.locator('#pop-close').click();
  }

  await page.evaluate(() => { window.__ownedDeedNavigation.state.owners[3] = 'p1'; });
  await page.locator('#board-grid .tile[data-tile="3"]').click();
  await expect(page.locator('#deed-modal')).toBeVisible();
  await expect(page.locator('#popup')).toBeHidden();
  await page.locator('#deed-detail-close').click();

  await page.evaluate(() => { window.__ownedDeedNavigation.state.mortgaged[12] = true; });
  await page.locator('#board-grid .tile[data-tile="12"]').click();
  await expect(page.locator('#deed-detail-mortgage')).toContainText('UNMORTGAGE');
  await page.locator('#deed-detail-mortgage').click();
  expect(await page.evaluate(() => window.__deedRequests)).toEqual([
    { event: 'manage-property', payload: { tileIndex: 12, action: 'unmortgage' } },
  ]);
  await page.locator('#deed-detail-close').click();
  await page.locator('#board-grid .tile[data-tile="0"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#deed-modal')).toBeHidden();
  await expect(page.locator('#popup')).toBeHidden();
  expect(pageErrors).toEqual([]);
});

for (const mode of ['legacy', 'react']) test(`${mode}: deed replies do not change a reopened card's notice or focus`, async ({ page }) => {
  await prepareBoard(page, mode);
  await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
  await page.evaluate(async () => {
    const deeds = await import('/clientDeedDetailUi.js');
    const requests: Window['__deedAcknowledgements']['requests'] = [];
    const announcements: string[] = [];
    deeds.configureDeedDetail({
      emitServer: (event: string, payload: Record<string, unknown>, respond: Ack) => requests.push({ event, payload, respond } as Window['__deedAcknowledgements']['requests'][number]),
      announceActionStatus: (message: string) => announcements.push(message),
      renderAll: deeds.renderDeedDetail,
    });
    window.__deedAcknowledgements = { requests, announcements };
  });
  const modal = page.locator('#deed-modal');
  const mortgage = page.locator('#deed-detail-mortgage');
  const close = page.locator('#deed-detail-close');
  const notice = modal.locator('.action-status[aria-live="off"]');
  const open = async () => {
    await activateOwnedTile(page, 1, 'click');
    await expect(modal).toBeVisible();
    await expect(close).toBeFocused();
  };
  const submit = async (count: number) => {
    await mortgage.click();
    expect(await page.evaluate(() => window.__deedAcknowledgements.requests.map(({ event, payload }) => ({ event, payload }))))
      .toEqual(Array(count).fill({ event: 'manage-property', payload: { tileIndex: 1, action: 'mortgage' } }));
  };
  const reply = (index: number, response: unknown) => page.evaluate(({ index, response }) => {
    window.__deedAcknowledgements.requests[index]!.respond(response);
  }, { index, response });

  await open();
  await submit(1);
  await close.click();
  await open();
  // Model the moment after a rerender dropped focus, while the new visit is open.
  await close.blur();
  await reply(0, { success: false, error: 'Prior deed action refused.' });
  if (mode === 'react') await expect(notice).toHaveCount(0, { timeout: 1000 });
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  expect(await page.evaluate(() => window.__deedAcknowledgements.announcements)).toEqual(['Prior deed action refused.']);

  await submit(2);
  await reply(1, { success: false, error: 'Current deed action refused.' });
  await expect(mortgage).toBeFocused();
  if (mode === 'react') await expect(notice).toHaveText('Current deed action refused.');
  expect(await page.evaluate(() => window.__deedAcknowledgements.announcements.at(-1))).toBe('Current deed action refused.');

  await submit(3);
  await close.click();
  await open();
  await submit(4);
  await reply(3, { success: false, error: 'New visit action refused.' });
  await reply(2, { success: true });
  if (mode === 'react') await expect(notice).toHaveText('New visit action refused.');
});

for (const mode of ['legacy', 'react']) test(`${mode}: airport fee disclosure lasts one deed visit and its steppers send fee edits`, async ({ page }) => {
  await prepareBoard(page, mode);
  await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
  await page.evaluate(async () => {
    const [{ state }, flight, deeds] = await Promise.all([
      import('/clientState.js'), import('/clientFlightUi.js'), import('/clientDeedDetailUi.js'),
    ]);
    state.flights = { enabled: true, defaultFare: 100, maxFee: 200, options: [] };
    state.serverTiles = [{ index: 5, departureFee: 100, arrivalFee: 200 }];
    window.__feeRequests = [];
    flight.configureFlightUi({
      emitServer: (event: string, payload: unknown, respond: Ack) => { window.__feeRequests.push({ event, payload }); respond({ success: true }); },
      renderAll: () => {
        state.serverTiles = [{ index: 5, departureFee: 110, arrivalFee: 200 }];
        deeds.renderDeedDetail();
      },
    });
  });
  const card = page.locator('#deed-card-detail');
  const details = card.locator('.deed-detail-airport-details');
  await activateOwnedTile(page, 5, 'click');
  if (mode === 'react') await expect(card).toHaveAttribute('data-client-renderer', 'react');
  await expect(details).not.toHaveAttribute('open');
  await details.locator('summary').press('Enter');
  await expect(card.locator('[data-airport-fee="arrival"][data-delta="10"]')).toBeDisabled();
  await card.locator('[data-airport-fee="departure"][data-delta="10"]').click();
  await expect(card.locator('.fee-value').first()).toHaveText('$110');
  await expect(details).toHaveAttribute('open', '');
  await card.locator('[data-airport-fee="departure"][data-delta="10"]').click();
  expect(await page.evaluate(() => window.__feeRequests)).toEqual([
    { event: 'set-airport-fees', payload: { tileIndex: 5, departure: 110 } },
    { event: 'set-airport-fees', payload: { tileIndex: 5, departure: 120 } },
  ]);
  await page.locator('#deed-detail-close').click();
  await activateOwnedTile(page, 5, 'click');
  await expect(details).not.toHaveAttribute('open');
});
