#!/usr/bin/env node
// Ordinary desktop match: buy, mortgage, redeem and start drafting a deed
// trade. The local server retains ownership and price authority.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const baseline = process.env.POORUP_DEED_BASELINE;
const output = process.env.POORUP_DEED_EVIDENCE;

async function live(checkout, mode, width, height) {
  const match = await serverFixture({ checkout, dice: [1,2], neutralMarket: true });
  const commands = [];
  const errors = [];
  const pages = [];
  const prepare = async alias => {
    const page = await browser.newPage({ viewport: { width, height }, locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'UTC' });
    pages.push(page);
    page.on('pageerror', error => errors.push(error.message));
    page.on('websocket', ws => ws.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string' || !/^42\d*\["(?:purchase-property|manage-property|propose-trade)"/.test(payload)) return;
      const [event, data] = JSON.parse(payload.slice(payload.indexOf('[')));
      commands.push({ alias, event, tileIndex: data.tileIndex, action: data.action ?? null });
    }));
    await page.goto(match.url + '/?client=' + mode);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(alias);
    return page;
  };
  const read = page => page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    return { owner: state.players.find(p => p.id === state.owners[3])?.name, mortgaged: !!state.mortgaged[3],
      cash: state.players.find(p => p.name === 'ALEX')?.cash };
  });
  const verify = async (host, guest, mortgaged, cash) => {
    const expected = { owner: 'ALEX', mortgaged, cash };
    await Promise.all([expect.poll(() => read(host)).toEqual(expected), expect.poll(() => read(guest)).toEqual(expected)]);
  };
  try {
    const host = await prepare('ALEX');
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis=private]').click();
    await host.locator('#room-create-code').fill('DEEDQA1');
    await expect(host.locator('#room-create-code-status')).toHaveText('READY');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();
    const guest = await prepare('MORGAN');
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill('DEEDQA1');
    await guest.locator('#join-nickname').fill('MORGAN');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('MORGAN');
    await host.locator('#lobby-start-btn').click();
    await host.locator('#roll-btn').filter({ hasText: /roll dice/i }).click();
    const buy = host.locator('#choice-buy:visible,#hud-choice-buy:visible').first();
    await expect(buy).toBeVisible();
    await expect.poll(() => host.evaluate(async () => (await import('/clientState.js')).state.presentationBusy)).toBe(false);
    await buy.click();
    await verify(host, guest, false, 1440);
    const holdings = host.getByRole('button', { name: 'Manage RIO' });
    await holdings.click();
    const deed = host.locator('#deed-modal');
    const mortgage = host.locator('#deed-detail-mortgage');
    await expect(deed).toBeVisible();
    await expect(host.locator('#deed-card-title')).toHaveText('RIO');
    if (mode === 'react') await expect(host.locator('#deed-card-detail')).toHaveAttribute('data-client-renderer', 'react');
    await expect(mortgage).toContainText('MORTGAGE +$30');
    await mortgage.press('Enter');
    await verify(host, guest, true, 1470);
    await expect(mortgage).toHaveText('UNMORTGAGE $33');
    // Legacy redraws on both receipt and snapshot; it can recreate the button.
    if (mode === 'react') await expect(mortgage).toBeFocused();
    await expect(host.locator('.deed-detail-mortgage-status')).toContainText('RENT PAUSED');
    await mortgage.press('Enter');
    await verify(host, guest, false, 1437);
    await expect(mortgage).toContainText('MORTGAGE +$30');
    if (mode === 'react') await expect(mortgage).toBeFocused();
    await host.locator('#deed-detail-trade-deed').click();
    await expect(host.locator('#trade-modal')).toBeVisible();
    await expect(host.locator('#trade-card [data-side="me"][data-deed="3"]')).toHaveClass(/(?:^|\s)is-selected(?:$|\s)/);
    await host.locator('#trade-close').click();
    await expect(host.locator('#trade-modal')).toBeHidden();
    assert.deepEqual(errors, [], 'no desktop page errors');
    assert.deepEqual(commands, [
      { alias: 'ALEX', event: 'purchase-property', tileIndex: 3, action: null },
      { alias: 'ALEX', event: 'manage-property', tileIndex: 3, action: 'mortgage' },
      { alias: 'ALEX', event: 'manage-property', tileIndex: 3, action: 'unmortgage' },
    ], 'drafting a trade does not send an offer');
    return { commands, final: await read(host) };
  } finally {
    await Promise.all(pages.map(page => page.close()));
    await match.close();
  }
}

const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
try {
  const results = [];
  for (const [width, height] of [[1920,1080],[2560,1440]]) {
    for (const mode of ['react','legacy']) {
      const after = await live(undefined, mode, width, height);
      const before = baseline ? await live(resolve(baseline), mode, width, height) : null;
      if (before) assert.deepEqual(after, before, 'identical authority, commands and cash on both revisions');
      const result = { mode, width, height, before, after };
      results.push(result);
      if (output) {
        await mkdir(output, { recursive: true });
        await writeFile(resolve(output, 'live-' + mode + '-' + width + '.json'), JSON.stringify(result, null, 2) + '\n');
      }
      console.log(mode, width, 'live deed workflow passed', after.final);
    }
  }
  if (output) await writeFile(resolve(output, 'live.json'), JSON.stringify(results, null, 2) + '\n');
} finally { await browser.close(); }
