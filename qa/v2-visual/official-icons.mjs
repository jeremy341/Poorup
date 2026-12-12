import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { serverFixture } from '../client-parity/fixture.mjs';

// Real client entry, real multiplayer room. Use the same sprite renderer as the
// official client; no potentially stale screenshots or duplicate artwork here.
async function visibleArt(page, selector, name, count) {
  const elements = page.locator(selector + ' > [data-sprite="' + name + '"]');
  await expect(elements).toHaveCount(count);
  for (const element of await elements.all()) {
    await expect(element.locator('svg')).toBeVisible({timeout: 3000});
    assert.equal(await element.evaluate(async el => {
      const { spriteHTML } = await import('/clientSprites.js');
      const reference = document.createElement('template');
      reference.innerHTML = spriteHTML(el.dataset.sprite, Number(el.dataset.size));
      return el.firstElementChild.isEqualNode(reference.content.firstElementChild);
    }), true, name + ' must use the official sprite, size and theme color');
  }
}

async function shot(page, width, surface) {
  if (!process.env.POORUP_QA_ARTIFACTS) return;
  await mkdir(process.env.POORUP_QA_ARTIFACTS, {recursive:true});
  await page.screenshot({path:join(process.env.POORUP_QA_ARTIFACTS, width + '-' + surface + '.png')});
}

const server = await serverFixture({dice:[2,3]});
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.POORUP_QA_BROWSER || undefined});
  for (const [width, height] of [[1920,1080], [2560,1440]]) {
    const host = await browser.newContext({viewport:{width,height}, reducedMotion:'reduce'});
    const guest = await browser.newContext({viewport:{width,height}, reducedMotion:'reduce'});
    try {
      const page = await host.newPage(), peer = await guest.newPage();
      await page.goto(server.url + '/?client=react&design=parlor');
      await expect(page.locator('html')).toHaveAttribute('data-poorup-preview','parlor');
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client','react');
      await visibleArt(page, '#quick-table-btn', 'crown', 1);
      await shot(page, width, 'entry');

      const code = 'AR' + width;
      await page.locator('#home-alias').fill('ALEX');
      await page.locator('#open-create-btn').click();
      await page.locator('[data-vis="private"]').click();
      await page.locator('#room-create-code').fill(code);
      await page.locator('#room-create-btn').click();
      await page.locator('#setup-start-btn').click();
      await visibleArt(page, '#right-rail-lobby .right-rail-head', 'diamond', 1);
      await peer.goto(server.url + '/?client=react');
      await peer.locator('#home-alias').fill('MORGAN');
      await peer.locator('#open-join-btn').click();
      await peer.locator('#room-join').fill(code);
      await peer.locator('#join-nickname').fill('MORGAN');
      await peer.locator('#join-room-submit').click();
      await peer.locator('#setup-grid [data-app="1"]').click();
      await peer.locator('#setup-start-btn').click();
      await page.getByText('MORGAN',{exact:true}).first().waitFor();
      await page.locator('#lobby-start-btn').click();
      await expect(page.locator('#board-grid [data-tile]')).toHaveCount(40);
      const pieces = page.locator('#token-layer .piece[data-parlor-piece="classic-avatar"]');
      await expect(pieces).toHaveCount(2);
      await expect(peer.locator('#token-layer .piece > svg')).toHaveCount(2);
      await expect(peer.locator('#token-layer .piece[data-parlor-piece]')).toHaveCount(0);
      assert.equal(await pieces.evaluateAll(async tokens => {
        const { state } = await import('/clientState.js');
        const { avatarHTML } = await import('/clientSprites.js');
        const players = state.players.filter(player => !player.bankrupt && !player.spectating);
        return tokens.every(token => {
          const index = players.findIndex(player => String(player.id) === token.dataset.player);
          if (index < 0) return false;
          const original = document.createElement('template');
          original.innerHTML = avatarHTML(players[index], 3, index);
          return token.firstElementChild?.isEqualNode(original.content.firstElementChild)
            && getComputedStyle(token).borderTopWidth === '2px';
        });
      }), true, 'each board piece uses the original avatar and chip frame');
      const classicGrid = page.locator('#board-grid[data-parlor-board-art]');
      const currentGrid = peer.locator('#board-grid');
      await expect(classicGrid).toHaveCount(1);
      await expect(currentGrid).not.toHaveAttribute('data-parlor-board-art', '');
      for (const [kind, suffix] of [
        ['chest', 'board-icons/treasure-chest.svg'],
        ['surprise', 'board-icons/surprise.svg'],
        ['airport', 'airport-plane.svg'],
        ['passing', 'passing-by-bars.svg'],
      ]) {
        const image = classicGrid.locator(`[data-parlor-art="board-${kind}"] img[src$="${suffix}"]`).first();
        await expect(image).toBeVisible();
        await expect.poll(() => image.evaluate(node => node.naturalWidth)).toBeGreaterThan(0);
        await expect(currentGrid.locator(`[data-sprite="board-${kind}"] svg`).first()).toBeVisible();
      }

      await visibleArt(page, '.rail-left .section-title', 'diamond', 2);
      await visibleArt(page, '#chat-toggle', 'diamond', 1);
      await visibleArt(page, '#right-rail-game .right-rail-head', 'diamond', 1);
      // Compare font stacks to the unstyled client in the same live match.
      const fontSelector = [
        '.topnav-wordmark', '#hud-name', '#roll-label', '#hud-cash',
        '.turn-coach-text', '.board-feed-line', '.tile-name', '.tile-price',
      ];
      async function boardFonts(current) {
        return current.evaluate(async selectors => {
          await document.fonts.ready;
          return selectors.map(selector => {
            const element = document.querySelector(selector);
            if (!element) throw new Error('Missing board text: ' + selector);
            return [selector, getComputedStyle(element).fontFamily];
          });
        }, fontSelector);
      }
      const fonts = await boardFonts(page);
      assert.deepEqual(fonts, await boardFonts(peer));
      const families = Object.fromEntries(fonts);
      assert.match(families['#hud-name'], /Jersey 15/);
      assert.match(families['#roll-label'], /Silkscreen/);
      assert.match(families['.tile-name'], /Pixelify Sans/);
      await shot(page, width, 'board');
      console.log(width + 'x' + height + ': official entry, lobby, player, chat and holdings artwork; board font stacks matched the original');
    } finally { await host.close(); await guest.close(); }
  }
} finally { await browser?.close(); await server.close(); }
