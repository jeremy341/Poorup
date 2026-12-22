import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { serverFixture } from '../client-parity/fixture.mjs';

const server = await serverFixture({ dice: [2,3] });
let browser;

async function enterRoom(host, peer, code, variant) {
  await host.goto(server.url + '/?client=react&design=parlor');
  await expect(host.locator('html')).toHaveAttribute('data-poorup-preview', 'parlor');
  await expect(host.locator('html')).toHaveAttribute('data-poorup-client', 'react');
  await host.locator('#home-alias').fill('ALEX');
  await host.locator('#open-create-btn').click();
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(code);
  await host.locator('#room-create-btn').click();
  await host.locator('#setup-start-btn').click();
  const variantControl = host.locator('[data-setting="boardVariant"]');
  if (variant === 'metro-52') await variantControl.selectOption(variant);
  await expect(variantControl).toHaveValue(variant);

  await peer.goto(server.url + '/?client=react');
  await expect(peer.locator('html')).toHaveAttribute('data-poorup-client', 'react');
  await peer.locator('#home-alias').fill('MORGAN');
  await peer.locator('#join-code-btn').click();
  await peer.locator('#room-join').fill(code);
  await peer.locator('#join-nickname').fill('MORGAN');
  await peer.locator('#join-room-submit').click();
  await peer.locator('#setup-grid [data-app="1"]').click();
  await peer.locator('#setup-start-btn').click();
  await host.getByText('MORGAN', { exact: true }).first().waitFor();
  await peer.locator('#lobby-ready-btn').click();
  await expect(host.locator('#lobby-start-btn')).toBeEnabled();
  await host.locator('#lobby-start-btn').click();

  for (const page of [host, peer]) {
    await expect(page.locator('#right-rail-game')).toBeVisible();
    await expect(page.locator('#board-grid')).toHaveAttribute('data-board-variant', variant);
    await page.evaluate(() => document.fonts.ready);
  }
}

const comparedTiles = '#react-board-tiles > .tile';
const comparedArt = '#board-grid [data-parlor-art]';

async function verifyTileIdentity(host, peer, tileCount) {
  const tiles = comparedTiles;
  await expect(host.locator(tiles)).toHaveCount(tileCount);
  await expect(peer.locator(tiles)).toHaveCount(tileCount);
  const identity = page => page.locator(tiles).evaluateAll(tiles => tiles.map(tile => ({
    index: tile.dataset.tile, col: tile.style.gridColumn, row: tile.style.gridRow,
    name: tile.getAttribute('aria-label'), inspect: tile.getAttribute('aria-disabled'),
  })));
  assert.deepEqual(await identity(host), await identity(peer), 'layout and accessible names are unchanged');
}

async function verifyOfficialPhotos(special, tileCount) {
  const photos = 'img.board-icon-mark, img.airport-mark, img.parlor-passing-by-bars';
  const pictures = special.locator(photos);
  const assetCount = tileCount === 40 ? 11 : 15;
  await expect(pictures).toHaveCount(assetCount);
  await expect.poll(() => pictures.evaluateAll(images => images.every(img => img.complete && img.naturalWidth > 0))).toBe(true);
  const expectedSources = [
    '/assets/airport-plane.svg', '/assets/board-icons/surprise.svg',
    '/assets/board-icons/treasure-chest.svg', '/design-v2/board-art/passing-by-bars.svg',
  ];
  assert.deepEqual(await pictures.evaluateAll(images => [...new Set(images.map(img => img.getAttribute('src')))].sort()),
    expectedSources);
}

async function inspectMarks(leaves) {
  const { spriteHTML } = await import('/clientSprites.js');
  const sprites = {
    'board-power': ['bulb', 3],
    'board-water': ['faucet', 3],
    'board-vacation': ['palm', 4],
  };
  function fitsWithinTile(rect, tile) {
    const overflow = Math.max(tile.left - rect.left, rect.right - tile.right,
      tile.top - rect.top, rect.bottom - tile.bottom);
    return Math.min(rect.width, rect.height) > 0 && overflow <= 1;
  }
  function matchesOfficialMark(child, parlorArt) {
    if (sprites[parlorArt]) {
      const reference = document.createElement('template');
      reference.innerHTML = spriteHTML(...sprites[parlorArt]);
      return child.isEqualNode(reference.content.firstElementChild);
    }
    if (parlorArt !== 'board-prison') return true;
    return child.getAttribute('viewBox') === '0 0 16 10'
      && child.querySelectorAll('rect[fill="#d74438"]').length === 6;
  }
  function overlapsTileText(tileElement, rect) {
    return [...tileElement.querySelectorAll('.tile-name, .tile-price')].some(text => {
      const label = text.getBoundingClientRect();
      return rect.left < label.right - 1 && rect.right > label.left + 1
        && rect.top < label.bottom - 1 && rect.bottom > label.top + 1;
    });
  }
  return leaves.map(leaf => {
    const { parlorArt } = leaf.dataset, child = leaf.firstElementChild;
    const tileElement = leaf.closest('.tile');
    const rect = child.getBoundingClientRect(), tile = tileElement.getBoundingClientRect();
    return { parlorArt, fits: fitsWithinTile(rect, tile), same: matchesOfficialMark(child, parlorArt),
      overlapsText: overlapsTileText(tileElement, rect), decorative: leaf.getAttribute('aria-hidden') === 'true',
      one: leaf.children.length === 1 };
  });
}

async function verifyMarkDetails(special, tileCount) {
  const details = await special.evaluateAll(inspectMarks);
  assert.equal(details.length, tileCount === 40 ? 15 : 21);
  assert.deepEqual(details.filter(({ fits, same, overlapsText, decorative, one }) =>
    !fits || !same || overlapsText || !decorative || !one), []);
  return details.length;
}

async function verifyUnmodifiedPeer(host, peer) {
  const art = comparedArt;
  const plaques = '#board-grid :is(.tile-plate-start, .tile-district-plate, [data-sprite="board-tax"])';
  assert.ok(await host.locator(plaques).evaluateAll(plates => plates.every(plate =>
    getComputedStyle(plate).display === 'none')), 'the replaced plates cannot show over the detailed art');
  await expect(peer.locator(art)).toHaveCount(0);
  await expect(peer.locator('#board-grid [data-sprite="board-chest"] > svg').first()).toBeVisible();
  await expect(peer.locator(plaques).first()).toBeVisible();
  assert.equal(await peer.evaluate(() => performance.getEntriesByType('resource')
    .filter(entry => new URL(entry.name).pathname.startsWith('/design-v2/')).length), 0);
}

async function compareBoard(host, peer, tileCount) {
  await verifyTileIdentity(host, peer, tileCount);
  const special = host.locator(comparedArt);
  await verifyOfficialPhotos(special, tileCount);
  const markCount = await verifyMarkDetails(special, tileCount);
  await verifyUnmodifiedPeer(host, peer);
  return markCount;
}

const startTile = '#board-grid .tile[data-tile="0"]';

async function checkOldGo(page, peer) {
  const tile = page.locator(startTile);
  const heading = tile.locator('.go-big');
  await expect(tile).toHaveAttribute('data-parlor-go-occupied', '');
  await expect(heading).toHaveCSS('font-size', '26px');
  await expect(heading).toHaveCSS('position', 'static');
  await expect(heading.locator('.tile-plate-start')).toBeHidden();
  await expect(peer.locator(startTile + ' .go-big')).toHaveCSS('position', 'absolute');
  await expect(peer.locator(startTile + ' .tile-plate-start')).toBeVisible();
  assert.deepEqual(await tile.evaluate(node => {
    const labels = [...node.querySelectorAll('.go-big, .tile-name, .tile-price')];
    const text = labels.map(el => el.textContent.trim());
    const bounds = node.getBoundingClientRect();
    const position = labels.map(el => el.getBoundingClientRect());
    const chips = [...document.querySelectorAll('#token-layer .piece')].map(el => el.getBoundingClientRect());
    const inBounds = [...position, ...chips].every(rect => rect.left >= bounds.left - 1
      && rect.right <= bounds.right + 1 && rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1);
    const centred = position.every(rect => Math.abs((rect.left + rect.right - bounds.left - bounds.right) / 2) < 1);
    const clear = chips.every(rect => rect.bottom <= position[0].top);
    const ordered = position.every((rect, i) => !i || position[i - 1].bottom <= rect.top);
    return { text, chips: chips.length, inBounds, centred, clear, ordered };
  }), { text: ['GO', 'COLLECT', '$200'], chips: 2, inBounds: true, centred: true, clear: true, ordered: true });
}

async function checkGoRecentresAfterMove(host, peer) {
  const roll = page => page.locator('#roll-btn').filter({ hasText: /roll dice/i });
  const end = page => page.locator('#roll-btn').filter({ hasText: /end turn/i });
  await roll(host).click();
  const buy = host.locator('#choice-buy:visible, #hud-choice-buy:visible').first();
  await expect(buy).toBeVisible();
  await expect.poll(() => host.evaluate(async () => (await import('/clientState.js')).state.presentationBusy)).toBe(false);
  await buy.click();
  await end(host).click();
  await roll(peer).click();
  await expect(end(peer)).toBeEnabled();
  const tile = host.locator(startTile);
  await expect(host.locator(startTile + '[data-parlor-go-occupied]')).toHaveCount(0);
  assert.ok(await tile.evaluate(node => {
    const { top } = node.querySelector('.go-big').getBoundingClientRect();
    const { bottom } = node.querySelector('.tile-price').getBoundingClientRect();
    const bounds = node.getBoundingClientRect();
    return Math.abs(top + bottom - bounds.top - bounds.bottom) < 2;
  }), 'the empty GO stack returns to the centre after both players move');
}

try {
  browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
  for (const [width, height] of [[1920,1080], [2560,1440]]) {
    for (const [variant, count, prefix] of [['standard-40',40,'ST'], ['metro-52',52,'ME']]) {
      const display = { viewport: { width, height }, reducedMotion: 'reduce' };
      const host = await browser.newContext(display), peer = await browser.newContext(display);
      try {
        const page = await host.newPage(), other = await peer.newPage();
        await enterRoom(page, other, prefix + width, variant);
        const art = await compareBoard(page, other, count);
        await checkOldGo(page, other);
        if (process.env.POORUP_QA_ARTIFACTS) {
          await mkdir(process.env.POORUP_QA_ARTIFACTS, { recursive: true });
          await page.screenshot({
            path: join(process.env.POORUP_QA_ARTIFACTS, width + '-' + variant + '-detailed.png'),
          });
          await page.locator(startTile).screenshot({
            path: join(process.env.POORUP_QA_ARTIFACTS, width + '-' + variant + '-go.png'),
          });
        }
        if (width === 1920 && count === 40) await checkGoRecentresAfterMove(page, other);
        console.log(width + 'x' + height + ' ' + variant + ': ' + art + ' official marks, centred GO clear of chips; standard React unchanged');
      } finally { await host.close(); await peer.close(); }
    }
  }
} finally { await browser?.close(); await server.close(); }
