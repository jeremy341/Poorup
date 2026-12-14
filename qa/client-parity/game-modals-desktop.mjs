#!/usr/bin/env node
// Compare the same modal state against the same renderer in an independent
// loopback match on each revision. The screenshots use demo claims/offers;
// real purchase, card reveal, payment, and retirement have separate tests.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const baseline = process.env.POORUP_MODAL_BASELINE;
const output = process.env.POORUP_MODAL_EVIDENCE;
const modes = (process.env.POORUP_MODAL_MODES || 'react,legacy').split(',');
const widths = process.env.POORUP_MODAL_WIDTH ? [Number(process.env.POORUP_MODAL_WIDTH)] : [1920, 2560];
const groups = new Set((process.env.POORUP_MODAL_GROUPS || 'purchase,payment,offer,result,card').split(','));
assert(output, 'set POORUP_MODAL_EVIDENCE outside the checkout');
assert(modes.every(mode => ['react','legacy'].includes(mode)));
assert(widths.every(width => width === 1920 || width === 2560));

const cases = [
  ['purchase', 'purchase-funding', '#hud-choice-row', '#hud-choice-sponsor'],
  ['purchase', 'purchase-auction-required', '#hud-choice-row', '#hud-choice-auction'],
  ['purchase', 'purchase-pass-card', '#choice-modal', '#choice-pass'],
  ['payment', 'payment-covered', '#bankruptcy-modal', '#bank-liquidate'],
  ['payment', 'payment-shortfall', '#bankruptcy-modal', '#bank-liquidate'],
  ['payment', 'payment-armed', '#bankruptcy-modal', '#bank-declare-cancel', '#bank-declare-cancel'],
  ['payment', 'retire-review', '#bankruptcy-modal', '#bank-retire-cancel', '#bank-retire-cancel'],
  ['payment', 'retire-armed', '#bankruptcy-modal', '#bank-retire-cancel', '#bank-retire-cancel'],
  ['offer', 'offer-inbox', '#offer-modal', '#offer-accept'],
  ['offer', 'offer-server-refusal', '#offer-modal', '[data-offer-review-status]'],
  ['result', 'result-host', '#gameover-modal', '#go-rematch', '#go-rematch'],
  ['result', 'result-guest-score-details', '#gameover-modal', '.go-final-scores'],
  ['card', 'surprise-card', '#card-modal', '#card-reveal-ok', '#card-reveal-ok'],
  ['card', 'treasure-card', '#card-modal', '#card-reveal-ok', '#card-reveal-ok'],
  ['card', 'card-gallery', '#card-gallery', '#card-gallery-grid .card-reveal-card', '#card-gallery-close'],
].filter(([group]) => groups.has(group));
assert(cases.length, 'At least one modal family is required');
const fixture = await readFile(new URL('../visual-capture/ipad-modal-fixture.browser.js', import.meta.url), 'utf8');

async function openCase(label) {
  const f = window.__ipadModalCapture;
  const [ui, board] = await Promise.all([import('/clientGameModalsUi.js'), import('/clientBoardData.js')]);
  const { state } = f;
  const [local, other] = state.players;
  const click = selector => document.querySelector(selector).click();
  state.pendingBuyTile = null;
  state.pendingDebt = null;
  state.settings.auction = false;
  state.settings.playerFinance = true;
  local.cash = 1450;
  function purchaseCase() {
    state.pendingBuyTile = 5;
    const tile = { ...board.STANDARD_TILES[5], canSeekSponsorship: label === 'purchase-funding' };
    if (label === 'purchase-pass-card') {
      ui.openChoiceModal(tile);
      return;
    }
    const forced = label === 'purchase-auction-required';
    state.settings.auction = forced;
    if (forced) local.cash = 35;
    ui.configureGameModals({ renderAll: ui.renderInlineChoice });
    ui.presentPurchaseChoice(tile);
    return;
  }
  function paymentCase() {
    if (label !== 'payment-covered') local.cash = 35;
    state.pendingDebt = { playerId: local.serverId, creditorId: other.id, amountRemaining: 310, reason: 'Airport rent is due' };
    click('#game-retire-btn');
    if (label === 'payment-armed') click('#bank-declare');
    return;
  }
  function retireCase() {
    click('#game-retire-btn');
    if (label === 'retire-armed') click('#bank-retire-confirm');
    return;
  }
  function offerCase() {
    const offer = { ...f.tradeOffer, id: label };
    state.offers = [offer];
    state.pendingTrade = offer;
    ui.openOfferModal(offer);
    if (label === 'offer-server-refusal') {
      ui.configureGameModals({
        emitServer: (_event, _payload, ack) => queueMicrotask(() => ack({ success: false, error: 'The other seat changed this offer.' })),
        announceActionStatus: () => {},
      });
      click('#offer-accept');
    }
    return;
  }
  function resultCase() {
    const away = label === 'result-guest-score-details';
    local.isHost = !away;
    state.hostId = away ? other.serverId : local.serverId;
    state.finalPlacements = away ? { [other.serverId]: 1, [local.serverId]: 2 } : { [local.serverId]: 1, [other.serverId]: 2 };
    local.finalNetWorth = 1_715;
    other.finalNetWorth = 1_920;
    local.bestTradeNet = 55;
    const winner = away ? other : local;
    ui.showGameOver(winner.name, winner.serverId, away ? 'round-limit' : null);
    if (away) click('.go-score-details summary');
    return;
  }
  if (label.startsWith('purchase-')) return purchaseCase();
  if (label.startsWith('payment-')) return paymentCase();
  if (label.startsWith('retire-')) return retireCase();
  if (label.startsWith('offer-')) return offerCase();
  if (label.startsWith('result-')) return resultCase();
  if (label === 'card-gallery') {
    ui.openCardGallery();
    return;
  }
  if (label === 'surprise-card') {
    const event = board.CHANCE_EVENTS.find(card => card.action === 'collect');
    const tile = board.STANDARD_TILES.find(entry => entry.kind === 'chance');
    ui.openCardReveal(tile, event);
    return;
  }
  const event = board.CHEST_EVENTS.find(card => card.action === 'pay');
  const tile = board.STANDARD_TILES.find(entry => entry.kind === 'chest');
  ui.openCardReveal(tile, event);
}

async function closeCase({ selector }) {
  const { state } = window.__ipadModalCapture;
  const [ui, surface] = await Promise.all([import('/clientGameModalsUi.js'), import('/clientSurfaces.js')]);
  state.pendingBuyTile = null;
  state.pendingDebt = null;
  state.gameOver = null;
  state.card = null;
  if (selector === '#card-gallery') ui.closeCardGallery();
  else if (selector === '#hud-choice-row') ui.renderInlineChoice();
  else if (selector === '#offer-modal') ui.closeOfferWithoutResponse();
  else surface.closeSurface(selector, { force: true });
}

async function capture(browser, { checkout, revision, width, height, mode }) {
  const match = await serverFixture({ checkout, neutralMarket: true, dice: [2,3] });
  const errors = [];
  const pages = [];
  const create = async alias => {
    const page = await browser.newPage({ viewport: { width, height }, locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'UTC' });
    pages.push(page);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(match.url + '/?client=' + mode);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(alias);
    return page;
  };
  try {
    const host = await create('UXHOST');
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis=private]').click();
    await host.locator('#room-create-code').fill('MDLQA1');
    await expect(host.locator('#room-create-code-status')).toHaveText('READY');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();
    const guest = await create('UXGUEST');
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill('MDLQA1');
    await guest.locator('#join-nickname').fill('UXGUEST');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('UXGUEST');
    await host.locator('#lobby-start-btn').click();
    await expect(host.locator('#roll-btn')).toContainText(/roll dice/i);
    const url = new URL('/qa/game-modal-desktop-fixture.js', host.url()).href;
    await host.route(url, route => route.fulfill({ contentType: 'text/javascript', body: fixture }));
    await host.addScriptTag({ url, type: 'module' });
    await host.evaluate(async () => { await window.__installIpadModalCapture(); });
    await host.mouse.move(0,0);

    const states = [];
    const directory = `${revision}/${mode}/${width}x${height}`;
    await mkdir(resolve(output, directory), { recursive: true });
    for (const [group, label, selector, target, focus] of cases) {
      await host.evaluate(openCase, label);
      await expect(host.locator(selector)).toBeVisible();
      await expect(host.locator(target).first()).toBeVisible();
      if (focus) await expect(host.locator(focus)).toBeFocused();
      if (label === 'offer-server-refusal') await expect(host.locator(target)).toHaveText('The other seat changed this offer.');
      if (label === 'purchase-auction-required') await expect(host.locator('#hud-choice-buy')).toBeDisabled();
      if (label === 'result-guest-score-details') await expect(host.locator('#go-rematch')).toBeDisabled();
      await host.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      const file = `${directory}/${label}.png`;
      const png = await host.screenshot({ animations: 'disabled', caret: 'hide', path: resolve(output, file) });
      const semantics = await host.locator(selector).evaluate(node => ({
        text: node.innerText.trim(),
        active: document.activeElement?.id,
        controls: Array.from(node.querySelectorAll('button'), button => [button.innerText.trim(), button.disabled]),
      }));
      states.push({ group, label, file, sha256: createHash('sha256').update(png).digest('hex'), semantics });
      await host.evaluate(closeCase, { selector });
      await expect(host.locator(selector)).toBeHidden();
    }
    assert.deepEqual(errors, [], 'no desktop page errors');
    return states;
  } finally { await Promise.all(pages.map(page => page.close())); await match.close(); }
}

const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
try {
  const runs = [];
  for (const width of widths) {
    const height = width === 1920 ? 1080 : 1440;
    for (const mode of modes) {
      const after = await capture(browser, { revision: 'after', width, height, mode });
      const before = baseline ? await capture(browser, { checkout: resolve(baseline), revision: 'before', width, height, mode }) : null;
      if (before) assert.deepEqual(after.map(x => x.semantics), before.map(x => x.semantics), 'matched copy, focus and control state');
      const pairs = after.map((shot, index) => ({ label: shot.label, exact: before ? shot.sha256 === before[index].sha256 : null }));
      const run = { mode, viewport: { width, height }, before, after, pairs };
      runs.push(run);
      await writeFile(resolve(output, `manifest-${mode}-${width}.json`), JSON.stringify(run, null, 2) + '\n');
      console.log(mode, width, pairs.filter(shot => shot.exact).length, '/', pairs.length, 'exact');
    }
  }
  await writeFile(resolve(output, 'manifest.json'), JSON.stringify({ runs }, null, 2) + '\n');
} finally { await browser.close(); }
