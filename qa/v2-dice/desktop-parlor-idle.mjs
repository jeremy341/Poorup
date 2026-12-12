import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { expect } from '@playwright/test';
import { serverFixture } from '../client-parity/fixture.mjs';

const fixture = await serverFixture();
const origin = fixture.url;
const parlor = process.env.POORUP_DICE_PARLOR === '1';
const output = process.env.POORUP_DICE_ARTIFACTS;
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_BIN || undefined, args:['--disable-gpu']});
  for (const [width, height] of [[1920,1080],[2560,1440]]) for (const oldHud of [false,true]) {
    const ctx = await browser.newContext({viewport:{width,height}, reducedMotion:'reduce'});
    try {
      const page = await ctx.newPage();
      const requests = [];
      const errors = [];
      page.on('request', request => requests.push(new URL(request.url()).pathname));
      page.on('pageerror', error => errors.push(error.message));
      const design = parlor ? '&design=parlor' : '';
      const dice = oldHud ? '&dice=legacy' : parlor ? '' : '&dice=three';
      await page.goto(origin+'/?client=react'+design+dice);
      if (parlor) await expect(page.locator('html')).toHaveAttribute('data-poorup-preview','parlor');
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client','react');
      const code = 'DIC'+(width === 1920?'19':'25')+(oldHud?'A':'B');
      await page.locator('#home-alias').fill('JUNE');
      await page.locator('#open-create-btn').click();
      await page.locator('#room-create-visibility-selector [data-vis="private"]').click();
      await page.locator('#room-create-code').fill(code);
      await page.locator('#room-create-btn').click();
      await page.locator('#setup-start-btn').click();
      // A separate browser context supplies an independent client ID.
      const guestCtx = await browser.newContext({viewport:{width,height}});
      try {
        const second = await guestCtx.newPage();
        await second.goto(origin+'/');
        await second.locator('#home-alias').fill('ELI');
        await second.locator('#open-join-btn').click();
        await second.locator('#room-join').fill(code);
        await second.locator('#join-nickname').fill('ELI');
        await second.locator('#join-room-submit').click();
        await second.locator('#setup-grid [data-app="1"]').click();
        await second.locator('#setup-start-btn').click();
        await expect(page.locator('#player-list')).toContainText('ELI');
        await page.locator('#lobby-start-btn').click();
        await expect(page.locator('#roll-btn')).toBeEnabled();
        if (oldHud) {
          await expect(page.locator('.poorup-dice-stage')).toHaveCount(0);
          await expect(page.locator('#hud-dice')).toBeVisible();
        } else {
          await expect(page.locator('#view-game')).toHaveAttribute('data-poorup-dice-hud','board');
          await expect(page.locator('.poorup-dice-stage')).toHaveCount(1);
          await expect(page.locator('.poorup-dice-stage')).toBeHidden();
          await expect(page.locator('#hud-dice')).toBeHidden();
          if (output && width === 1920) {
            await mkdir(output,{recursive:true});
            await page.evaluate(() => document.fonts.ready);
            await page.mouse.move(1,height-1);
            await page.screenshot({path:join(output,'Poorup-Parlor-Desktop.png'),animations:'disabled',timeout:8500});
          }
          await page.locator('#roll-btn').click();
          await expect(page.locator('.poorup-dice-stage')).toHaveAttribute('data-phase','instant');
          await expect(page.locator('.poorup-dice-face')).toHaveCount(2);
          await expect(page.locator('#hud-dice')).toBeHidden();
          await expect(page.locator('.dice-roll-total[role=status]')).toHaveAttribute('aria-label',/Dice total: \d/);
          await expect(page.locator('.poorup-dice-stage')).toBeHidden();
          await expect(page.locator('#hud-dice')).toBeHidden();
        }
        assert.ok(!requests.some(url=>url.includes('three-dice')||url.endsWith('/renderer.js')));
        if (oldHud) assert.ok(!requests.some(url=>url.startsWith('/dice/')));
        assert.deepEqual(errors,[]);
        console.log(JSON.stringify({width,height,legacyOptOut:oldHud,desktopStage:!oldHud,passed:true}));
      } finally { await guestCtx.close(); }
    } finally { await ctx.close(); }
  }
} finally { await browser?.close(); await fixture.close(); }
