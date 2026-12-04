#!/usr/bin/env node
// Run real two-seat auctions and compare deterministic desktop captures with
// the same renderer, fixture and server entry point on both revisions.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const baseline = process.env.POORUP_AUCTION_BASELINE;
const output = process.env.POORUP_AUCTION_EVIDENCE;
const modes = (process.env.POORUP_AUCTION_CLIENTS || 'react,legacy').split(',');
assert(output, 'set POORUP_AUCTION_EVIDENCE outside the checkout');
assert(modes.every(mode => ['react', 'legacy'].includes(mode)));
const widths = process.env.POORUP_AUCTION_WIDTH ? [Number(process.env.POORUP_AUCTION_WIDTH)] : [1920, 2560];
assert(widths.every(width => width === 1920 || width === 2560), 'desktop sizes only');
const browserFixture = await readFile(new URL('../visual-capture/ipad-modal-fixture.browser.js', import.meta.url), 'utf8');
const surfaces = [
  { label: 'auction-open', bid: 0, leader: false, remaining: 4500 },
  { label: 'auction-leader-clock-low', bid: 140, leader: true, remaining: 1800 },
  { label: 'auction-syncing', bid: 140, leader: true, remaining: null },
];

async function withMatch({ checkout, mode, viewport }, exercise) {
  const match = await serverFixture({ checkout, dice: [2,3], neutralMarket: true });
  const errors = [];
  const intents = [];
  const prepare = async (alias) => {
    const page = await browser.newPage({ viewport, locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'UTC' });
    page.on('pageerror', error => errors.push(error.message));
    page.on('websocket', ws => ws.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string' || !/^42\d*\["(?:decline-property|auction-bid)"/.test(payload)) return;
      const [name, data] = JSON.parse(payload.slice(payload.indexOf('[')));
      intents.push({ alias, name, data: name === 'auction-bid' ? data.amount : data.tileIndex });
    }));
    await page.goto(match.url + '/?client=' + mode);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(alias);
    return page;
  };
  let host, guest;
  try {
    host = await prepare('AUCTIONHOST');
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis=private]').click();
    await host.locator('#room-create-code').fill('BIDQA1');
    await expect(host.locator('#room-create-code-status')).toHaveText('READY');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();
    const auctionSetting = host.locator('[data-setting=auction]');
    if (await auctionSetting.getAttribute('aria-pressed') !== 'true') await auctionSetting.click();
    await expect(auctionSetting).toHaveAttribute('aria-pressed', 'true');
    guest = await prepare('AUCTIONGUEST');
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill('BIDQA1');
    await guest.locator('#join-nickname').fill('AUCTIONGUEST');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('AUCTIONGUEST');
    await host.locator('#lobby-start-btn').click();
    await expect(host.locator('#roll-btn')).toContainText(/roll dice/i);
    const result = await exercise(host, guest, intents);
    assert.deepEqual(errors, [], 'no desktop page errors');
    return result;
  } finally {
    await Promise.all([host?.close(), guest?.close()]);
    await match.close();
  }
}

async function evidence({ checkout, mode, viewport, revision }) {
  return withMatch({ checkout, mode, viewport }, async (host, _guest, intents) => {
    const fixtureUrl = new URL('/qa/auction-desktop-fixture.js', host.url()).href;
    await host.route(fixtureUrl, route => route.fulfill({ contentType: 'text/javascript', body: browserFixture }));
    await host.addScriptTag({ url: fixtureUrl, type: 'module' });
    await host.evaluate(async () => { await window.__installIpadModalCapture(); });
    await host.mouse.move(0, 0);
    const screenshots = [];
    for (const scenario of surfaces) {
      await host.evaluate(async ({ bid, leader, remaining }) => {
        const { state } = window.__ipadModalCapture;
        const [ui, surfaces] = await Promise.all([import('/clientAuctionUi.js'), import('/clientSurfaces.js')]);
        const now = Date.now;
        const offset = state.serverTimeOffset;
        const fixed = 1_800_000_000_000;
        try {
          Date.now = () => fixed;
          state.serverTimeOffset = 0;
          state.settings.auction = true;
          state.auction = { id: 'auction-fixture', tileIndex: 5, bid, leaderId: leader ? state.players[1].id : null,
            deadline: remaining === null ? null : fixed + remaining };
          ui.renderAuction();
          surfaces.openSurface('#auction-modal', '#auction-close');
        } finally {
          Date.now = now;
          state.serverTimeOffset = offset;
        }
      }, scenario);
      await expect(host.locator('#auction-modal')).toBeVisible();
      await expect(host.locator('#auction-timer')).toHaveText(scenario.remaining === null ? 'SYNCING' : (scenario.remaining / 1000).toFixed(1) + 's');
      await expect(host.locator('#auction-close')).toBeFocused();
      await host.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      const relative = revision + '/' + mode + '/' + viewport.width + 'x' + viewport.height;
      const file = relative + '/' + scenario.label + '.png';
      await mkdir(resolve(output, relative), { recursive: true });
      const png = await host.screenshot({ path: resolve(output, file), animations: 'disabled', caret: 'hide' });
      const semantics = await host.locator('#auction-card').evaluate(node => ({
        visible: node.getBoundingClientRect().width > 0,
        readable: node.innerText.trim(),
        status: node.querySelector('#auction-status').textContent,
        buttons: Array.from(node.querySelectorAll('button'), button => ({
          label: button.innerText.trim(), disabled: button.getAttribute('aria-disabled'), title: button.title,
        })),
        focused: document.activeElement?.id,
      }));
      screenshots.push({ label: scenario.label, file, sha256: createHash('sha256').update(png).digest('hex'), semantics });
      await host.evaluate(async () => {
        window.__ipadModalCapture.closeAuction();
        const { renderAuction } = await import('/clientAuctionUi.js');
        renderAuction();
      });
      await expect(host.locator('#auction-modal')).toBeHidden();
    }
    assert.deepEqual(intents, [], 'capture fixture never emits a game action');
    return screenshots;
  });
}

async function live({ checkout, mode, viewport }) {
  return withMatch({ checkout, mode, viewport }, async (host, guest, intents) => {
    await host.locator('#roll-btn').filter({ hasText: /roll dice/i }).click();
    const offer = host.locator('#choice-auction:visible,#hud-choice-auction:visible').first();
    await expect(offer).toBeVisible();
    await expect.poll(() => host.evaluate(async () => (await import('/clientState.js')).state.presentationBusy)).toBe(false);
    // Let the browser settle overlays before starting the server's real 5s clock.
    await Promise.all([host.evaluate(() => document.fonts.ready), guest.evaluate(() => document.fonts.ready)]);
    await offer.click();
    const open = page => expect(page.locator('#auction-modal')).toBeVisible();
    await Promise.all([open(host), open(guest)]);
    await expect(host.locator('#auction-card-title')).toHaveText('ACC AIRPORT');
    const start = Number((await guest.locator('#auction-bid').innerText()).replace(/[$,]/g, ''));
    const raise = guest.locator('#auction-card [data-bid="20"]');
    await raise.press('Enter');
    await expect(raise).toBeFocused();
    await expect(host.locator('#auction-leader')).toHaveText('AUCTIONGUEST');
    await expect.poll(async () => Number((await host.locator('#auction-bid').innerText()).replace(/[$,]/g, ''))).toBe(start + 20);
    // The authoritative cooldown is 300ms after an accepted bid. Wait on
    // the visible 5s clock rather than racing the next bid against the ACK.
    await expect.poll(async () => parseFloat(await host.locator('#auction-timer').innerText())).toBeLessThanOrEqual(4.5);
    const raiseBack = host.locator('#auction-card [data-bid="100"]');
    await raiseBack.press('Enter');
    await expect(raiseBack).toBeFocused();
    await expect(guest.locator('#auction-leader')).toHaveText('AUCTIONHOST');
    await expect.poll(async () => Number((await guest.locator('#auction-bid').innerText()).replace(/[$,]/g, ''))).toBe(start + 120);
    const settlement = async page => page.evaluate(async () => {
      const { state } = await import('/clientState.js');
      return { owner: state.players.find(player => player.id === state.owners[5])?.name, auction: !!state.auction,
        cash: Object.fromEntries(state.players.map(player => [player.name, player.cash])) };
    });
    const expected = { owner: 'AUCTIONHOST', auction: false, cash: { AUCTIONHOST: 1500 - start - 120, AUCTIONGUEST: 1500 } };
    await Promise.all([expect.poll(() => settlement(host)).toEqual(expected), expect.poll(() => settlement(guest)).toEqual(expected)]);
    await Promise.all([expect(host.locator('#auction-modal')).toBeHidden(), expect(guest.locator('#auction-modal')).toBeHidden()]);
    assert.deepEqual(intents, [
      { alias: 'AUCTIONHOST', name: 'decline-property', data: 5 },
      { alias: 'AUCTIONGUEST', name: 'auction-bid', data: start + 20 },
      { alias: 'AUCTIONHOST', name: 'auction-bid', data: start + 120 },
    ]);
    return { ...expected, intents };
  });
}

const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
try {
  const runs = [];
  for (const width of widths) {
    const height = width === 1920 ? 1080 : 1440;
    for (const mode of modes) {
      const viewport = { width, height };
      const after = await evidence({ mode, viewport, revision: 'after' });
      const before = baseline ? await evidence({ checkout: baseline, mode, viewport, revision: 'before' }) : null;
      if (before) assert.deepEqual(after.map(x => x.semantics), before.map(x => x.semantics), 'same focus, announcements, and controls');
      const compare = after.map((shot, index) => ({ label: shot.label, exact: before ? shot.sha256 === before[index].sha256 : null }));
      const liveAfter = await live({ mode, viewport });
      const liveBefore = baseline ? await live({ checkout: baseline, mode, viewport }) : null;
      if (liveBefore) assert.deepEqual(liveAfter, liveBefore, 'same settlement and outgoing commands');
      const result = { mode, viewport, before, after, compare, liveBefore, liveAfter };
      runs.push(result);
      await writeFile(resolve(output, 'manifest-' + mode + '-' + width + '.json'), JSON.stringify(result, null, 2) + '\n');
      console.log(mode, width, 'live auction passed', compare);
    }
  }
  await writeFile(resolve(output, 'manifest.json'), JSON.stringify({ runs }, null, 2) + '\n');
} finally { await browser.close(); }
