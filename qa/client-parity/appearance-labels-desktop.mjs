#!/usr/bin/env node
// Normal controls in a disposable, loopback-only game. The fixture fixes the
// dice faces so both boards land on the same deed, but never changes authority.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const baseline = process.env.POORUP_APPEARANCE_BASELINE;
const target = process.env.POORUP_APPEARANCE_EVIDENCE;
const output = target ? resolve(target) : null;
const screenshots = [];
const room = 'LABEL8';
const tile = page => page.locator('#board-grid .tile[data-tile="3"]');
const preset = (page, index) => page.locator(`#setup-grid [data-app="${index}"]`);
const active = page => page.locator('#setup-active-card');
const storage = page => page.evaluate(() => localStorage.getItem('poorup.active-design.v1'));
const normalized = page => page.evaluate(async () => {
  const { state } = await import('/clientState.js');
  const { TILE_COUNT } = await import('/clientBoardData.js');
  return {
    board:state.boardVariant,
    tileCount:TILE_COUNT,
    owner:state.players.find(seat => seat.id === state.owners[3])?.name,
    cash:state.players.find(seat => seat.name === 'WREN')?.cash,
    mortgaged:Boolean(state.mortgaged[3]),
  };
});
async function capture(page, element, label) {
  if (!output) return;
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(2, 2);
  await page.keyboard.press('Tab');
  await element.focus();
  await expect(element).toBeFocused();
  await page.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))));
  const bytes = await page.screenshot({ animations:'disabled', caret:'hide' });
  await writeFile(resolve(output, label + '.png'), bytes);
  screenshots.push({ file:label + '.png', sha256:createHash('sha256').update(bytes).digest('hex') });
}

async function live(browser, checkout, stage, viewport, hostMode, guestMode, variant) {
  const match = await serverFixture({ checkout, dice:[1,2] });
  const tileCount = variant === 'metro-52' ? 52 : 40;
  const contexts=[], errors=[], sent=[];
  const pageFor = async (label, mode) => {
    const context = await browser.newContext({ viewport, deviceScaleFactor:1, reducedMotion:'reduce' });
    contexts.push(context);
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', err => errors.push(err.message));
    page.on('websocket', socket => {
      if (new URL(socket.url()).pathname !== '/socket.io/') return;
      socket.on('framesent', ({ payload }) => {
        if (typeof payload !== 'string' || !/^42\d*\["(?:purchase-property|manage-property)"/.test(payload)) return;
        const [event, value] = JSON.parse(payload.slice(payload.indexOf('[')));
        sent.push({ seat:label, event, index:value.tileIndex, action:value.action || null });
      });
    });
    await page.goto(match.url + '/?client=' + mode);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(label);
    return page;
  };
  const labels = [];
  const verify = async (pair, cash, mortgaged) => {
    const expected = 'RIO, price $60, owned by WREN' + (mortgaged ? ', mortgaged' : '');
    for (const page of pair) {
      await expect.poll(() => normalized(page)).toEqual({board:variant, tileCount, owner:'WREN', cash, mortgaged});
      await expect(tile(page)).toHaveAccessibleName(expected);
    }
    labels.push(expected);
  };

  try {
    const host = await pageFor('WREN', hostMode);
    const oldPreference = await storage(host);
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis="private"]').click();
    await host.locator('#room-create-name').fill('Tile label proof');
    await host.locator('#room-create-code').fill(room);
    await host.locator('#room-create-btn').click();
    await expect(host.locator('#setup-wrap')).toBeVisible();
    await expect(active(host)).toContainText('ACTIVE DESIGN');

    await host.locator('#setup-tab-custom').click();
    await expect(host.locator('#setup-tab-custom')).toHaveAttribute('aria-selected', 'true');
    await expect(host.locator('#setup-grid')).toContainText('No custom designs yet.');
    await host.locator('#setup-tab-preset').click();
    await expect(host.locator('#setup-tab-preset')).toHaveAttribute('aria-selected', 'true');
    await preset(host, 2).click();
    await expect(active(host)).toContainText('THIS TABLE ONLY');
    assert.equal(await storage(host), oldPreference);

    const reset = host.locator('#setup-reset-btn');
    const promote = host.locator('#setup-make-active-btn');
    await expect(reset).toBeVisible();
    await expect(promote).toBeVisible();
    await capture(host, reset, `${stage}-${viewport.width}-${hostMode}-table-design`);
    await reset.click();
    await expect(active(host)).toContainText('ACTIVE DESIGN');
    await expect(reset).toBeHidden();
    await preset(host, 2).click();
    await promote.click();
    await expect(active(host)).not.toContainText('THIS TABLE ONLY');
    assert.equal(await storage(host), '2');
    await host.locator('#setup-start-btn').click();

    const guest = await pageFor('DANA', guestMode);
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill(room);
    await guest.locator('#join-nickname').fill('DANA');
    await guest.locator('#join-room-submit').click();
    await expect(guest.locator('#setup-wrap')).toBeVisible();
    await expect(preset(guest, 2)).toBeDisabled();
    await expect(preset(guest, 2)).toContainText('TAKEN');
    await preset(guest, 1).click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('DANA');

    const lobbyBoard = page => page.locator('select[data-setting="boardVariant"]');
    if (variant !== 'standard-40') await lobbyBoard(host).selectOption(variant);
    await expect(lobbyBoard(guest)).toHaveValue(variant);
    await host.locator('#lobby-start-btn').click();
    for (const page of [host,guest]) {
      await expect(page.locator('#board-grid .tile[data-tile]')).toHaveCount(tileCount);
      await expect(tile(page)).toHaveAccessibleName('RIO, price $60');
    }
    labels.push('RIO, price $60');
    await host.locator('#roll-btn').filter({ hasText:/roll dice/i }).click();
    const buy = host.locator('#choice-buy:visible,#hud-choice-buy:visible').first();
    await expect(buy).toBeVisible();
    await expect.poll(() => host.evaluate(async () => (await import('/clientState.js')).state.presentationBusy)).toBe(false);
    await buy.click();
    await verify([host,guest], 1440, false);
    await host.getByRole('button', { name:'Manage RIO' }).click();
    const mortgage = host.locator('#deed-detail-mortgage');
    await expect(mortgage).toContainText('MORTGAGE +$30');
    await mortgage.press('Enter');
    await verify([host,guest], 1470, true);
    await expect(mortgage).toHaveText('UNMORTGAGE $33');
    await capture(guest, tile(guest), `${stage}-${viewport.width}-${guestMode}-mortgaged-deed`);
    await mortgage.press('Enter');
    await verify([host,guest], 1437, false);
    assert.deepEqual(sent, [
      { seat:'WREN', event:'purchase-property', index:3, action:null },
      { seat:'WREN', event:'manage-property', index:3, action:'mortgage' },
      { seat:'WREN', event:'manage-property', index:3, action:'unmortgage' },
    ]);
    assert.deepEqual(errors, []);
    return { viewport, variant, modes:{host:hostMode,guest:guestMode},
      setup:['empty custom tab', 'table-only override', 'reset', 'active promotion', 'taken preset on guest'],
      labels, sent, final:await normalized(host) };
  } catch (error) {
    console.error(`${stage} ${viewport.width} ${variant}: ${JSON.stringify({ sent, errors })}`);
    throw error;
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await match.close();
  }
}

if (output) await mkdir(output, { recursive:true });
const browser = await chromium.launch({ executablePath:process.env.POORUP_QA_BROWSER || undefined });
const runs = [];
try {
  const layouts = [
    [{ width:1920,height:1080 }, 'react', 'legacy', 'standard-40'],
    [{ width:2560,height:1440 }, 'legacy', 'react', 'metro-52'],
  ];
  for (const layout of layouts) {
    const before = baseline ? await live(browser, resolve(baseline), 'before', ...layout) : null;
    const after = await live(browser, undefined, 'after', ...layout);
    if (before) assert.deepEqual(after, before);
    runs.push({ before, after });
    console.log(JSON.stringify({ before, after }));
  }
  if (output) await writeFile(resolve(output,'receipt.json'), JSON.stringify({ runs,screenshots }, null, 2) + '\n');
} finally { await browser.close(); }
