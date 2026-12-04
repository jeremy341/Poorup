#!/usr/bin/env node
// Exercise the real loopback app with two disposable guests. Capture only
// new states: the restored table preference and the inspected property's X.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const baseline = process.env.POORUP_SHORTCUTS_BASELINE;
const output = process.env.POORUP_SHORTCUTS_EVIDENCE;
const widths = process.env.POORUP_SHORTCUTS_WIDTH ? [Number(process.env.POORUP_SHORTCUTS_WIDTH)] : [1920, 2560];
const modes = (process.env.POORUP_SHORTCUTS_MODES || 'react,legacy').split(',');
assert(widths.every(width => width === 1920 || width === 2560));
assert(modes.every(mode => mode === 'react' || mode === 'legacy'));
const offTitle = 'Single-key shortcuts are off. Click to turn them on.';
const onTitle = 'Single-key shortcuts are on (B, C, P, J, L, R, Space). Click to turn them off.';
const preference = 'poorup.shortcuts.v1';
const roomCode = 'KEYS41';

async function run(browser, { checkout, revision, width, mode }) {
  const height = width === 1920 ? 1080 : 1440;
  const server = await serverFixture({ checkout, dice: [2,3], neutralMarket: true });
  const errors = [], actions = [], contexts = [], captures = [];
  let phase = 'entry';
  const directory = `${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output, directory), { recursive: true });

  async function seat(alias, renderer) {
    const context = await browser.newContext({
      viewport: { width, height }, deviceScaleFactor: 1, locale: 'en-US',
      timezoneId: 'UTC', reducedMotion: 'reduce', serviceWorkers: 'block',
    });
    contexts.push(context);
    await context.route('**/*', route =>
      new URL(route.request().url()).origin === server.url ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on('pageerror', err => errors.push({ alias, message: err.message }));
    page.on('websocket', ws => ws.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string' || !/^42\d*\["(?:start-game|roll-dice|purchase-property|end-turn|leave-room)"[,]?/.test(payload)) return;
      actions.push({ alias, event: JSON.parse(payload.slice(payload.indexOf('[')))[0] });
    }));
    await page.goto(server.url + '/?client=' + renderer);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(alias);
    return page;
  }

  async function recordPolite(page) {
    const node = page.locator('#system-announcer');
    await expect(node).toHaveAttribute('aria-live', 'polite');
    await expect(node).toHaveAttribute('role', 'status');
    await node.evaluate(el => {
      window.shortcutAnnouncements = [];
      new MutationObserver(() => {
        if (el.textContent?.startsWith('Single-key shortcuts ')) window.shortcutAnnouncements.push(el.textContent);
      }).observe(el, { childList: true, characterData: true, subtree: true });
    });
  }

  const announce = page => expect.poll(() => page.evaluate(() => window.shortcutAnnouncements));
  const saved = page => page.evaluate(key => localStorage.getItem(key), preference);
  const eventCount = event => actions.filter(item => item.event === event).length;
  async function verifyToggles(page, enabled) {
    const suffix = enabled ? 'ON' : 'OFF';
    const title = enabled ? onTitle : offTitle;
    const values = await page.locator('[data-shortcut-toggle]').evaluateAll(nodes =>
      nodes.map(node => [node.querySelector('.t-label')?.textContent, node.title]));
    assert.equal(values.length, 7);
    assert.deepEqual(values, Array.from({ length: 7 }, () => ['KEYS: ' + suffix, title]));
  }

  async function capture(page, label, selector) {
    const node = page.locator(selector);
    await page.bringToFront();
    await expect(node).toBeVisible();
    await page.mouse.move(0, 0);
    const semantic = await node.evaluate(async el => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const r = el.getBoundingClientRect();
      return { bounds: [r.x, r.y, r.width, r.height], markup: el.outerHTML, focus: document.activeElement?.id };
    });
    const file = output ? `${directory}/${label}.png` : null;
    const bytes = output ? await page.screenshot({ animations: 'disabled', caret: 'hide' }) : null;
    if (bytes) await writeFile(resolve(output, file), bytes);
    captures.push({ label, semantic, file, sha256: bytes ? createHash('sha256').update(bytes).digest('hex') : null });
  }

  try {
    phase = 'toggle from the keyboard, sync all copies and announce';
    const host = await seat('KEYSTEAD', mode);
    const home = host.locator('#home-main');
    const rooms = host.locator('#rooms-modal');
    const settings = host.locator('#home-menu-btn');
    const homeKeys = host.locator('#home-shortcut-toggle-btn');
    await recordPolite(host);
    await verifyToggles(host, true);
    assert.equal(await saved(host), null);
    await settings.press('Enter');
    await expect(homeKeys).toBeVisible();
    await homeKeys.press('Space');
    await expect(homeKeys).toHaveText('KEYS: OFF');
    await verifyToggles(host, false);
    await announce(host).toEqual(['Single-key shortcuts off.']);
    assert.equal(await saved(host), 'off');
    if (await homeKeys.isVisible()) await host.keyboard.press('Escape');
    await home.focus();
    await host.keyboard.press('c');
    await expect(rooms).toBeHidden();

    phase = 'make a normal private room while single-key shortcuts are off';
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis=private]').click();
    await host.locator('#room-create-code').fill(roomCode);
    await expect(host.locator('#room-create-code-status')).toHaveText('READY');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();

    const guest = await seat('SECOND', mode === 'react' ? 'legacy' : 'react');
    await verifyToggles(guest, true);
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill(roomCode);
    await guest.locator('#join-nickname').fill('SECOND');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('SECOND');
    await host.locator('#lobby-start-btn').click();
    const roll = host.locator('#roll-btn');
    const panel = host.locator('#panel-menu');
    const panelToggle = host.locator('#panels-btn');
    const tableKeys = host.locator('#game-shortcut-toggle-btn');
    await expect(roll).toHaveText(/roll dice/i);
    await expect(roll).toBeEnabled();
    await expect(guest.locator('#roll-btn')).toBeDisabled();

    phase = 'ordinary reload reclaims the seat and restores keys OFF';
    await host.reload();
    await expect(host.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect(host.locator('#topnav-room')).toHaveText(roomCode);
    await expect(roll).toBeEnabled();
    await host.locator('#game-main').focus();
    await host.keyboard.press('r');
    await expect(roll).toHaveText(/roll dice/i);
    assert.equal(eventCount('roll-dice'), 0);
    assert.equal(await saved(host), 'off');
    await recordPolite(host);
    await panelToggle.press('Enter');
    await expect(panel).toBeVisible();
    await expect(tableKeys).toHaveText('KEYS: OFF');
    await tableKeys.focus();
    await expect(tableKeys).toBeFocused();
    await capture(host, 'table-keys-off-after-reload', '#panel-menu');
    await host.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(panelToggle).toBeFocused();
    await verifyToggles(host, false);

    phase = 'focus and activate the actual generated Close button without enabling shortcuts';
    const tile = host.locator('#board-grid [data-tile="11"]');
    await tile.press('Enter');
    const popup = host.locator('#popup');
    const close = host.getByRole('button', { name: 'Close property details', exact: true });
    await expect(popup).toBeVisible();
    await expect(close).toBeFocused();
    await expect(close).toHaveAttribute('type', 'button');
    await expect(close).toHaveAttribute('title', 'Close property details');
    await expect(close.locator('svg')).toHaveAttribute('aria-hidden', 'true');
    await expect(close.locator('use')).toHaveAttribute('href', '#ui-close');
    await capture(host, 'inspected-property-close-focus', '#popup-card');
    await host.keyboard.press('Enter');
    await expect(popup).toBeHidden();
    await expect(tile).toBeFocused();
    assert.equal(eventCount('roll-dice'), 0);

    phase = 'turn keys back on, announce and roll exactly once';
    await panelToggle.press('Enter');
    await tableKeys.press('Space');
    await expect(tableKeys).toHaveText('KEYS: ON');
    await verifyToggles(host, true);
    await announce(host).toEqual(['Single-key shortcuts on.']);
    assert.equal(await saved(host), 'on');
    if (await tableKeys.isVisible()) await host.keyboard.press('Escape');
    await host.locator('#game-main').focus();
    await host.keyboard.press('r');
    const buy = host.locator('#choice-buy:visible,#hud-choice-buy:visible').first();
    await expect(buy).toBeEnabled();
    await expect.poll(() => host.evaluate(async () => {
      const { state } = await import('/clientState.js');
      return { busy: state.busy, presentation: state.presentationBusy, pending: state.pendingBuyTile };
    })).toEqual({ busy: false, presentation: false, pending: 5 });
    await buy.click();
    const purchase = page => page.evaluate(async () => {
      const { state } = await import('/clientState.js');
      const owner = state.players.find(player => player.id === state.owners[5]);
      return { owner: owner?.name, cash: owner?.cash };
    });
    for (const page of [host, guest]) {
      await expect.poll(() => purchase(page)).toEqual({ owner: 'KEYSTEAD', cash: 1300 });
    }
    const react = mode === 'react' ? host : guest;
    await expect(react.locator('#react-board-tiles [data-tile="5"]')).toHaveClass(/(?:^|\s)is-owned(?:$|\s)/);
    assert.deepEqual(actions, ['start-game', 'roll-dice', 'purchase-property'].map(event => ({ alias: 'KEYSTEAD', event })));
    assert.equal(await saved(guest), null);
    assert.deepEqual(errors, []);
    return {
      width, height, mode, captures, actions,
      verified: ['home keyboard toggle and announcement', 'all seven labels/titles', 'corresponding keys off',
        'table reload keeps the setting, guest remains independent', 'close labels, activation and focus return',
        'single enabled key emits one real roll', 'one purchase visible to both seats'],
    };
  } catch (error) {
    console.error(`${revision} ${mode} ${width} failed at: ${phase}`, { actions, errors });
    throw error;
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await server.close();
  }
}

const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const reports = [];
try {
  for (const width of widths) for (const mode of modes) {
    const after = await run(browser, { revision: 'after', width, mode });
    if (baseline) {
      const before = await run(browser, { checkout: resolve(baseline), revision: 'before', width, mode });
      assert.deepEqual(after.actions, before.actions);
      assert.deepEqual(after.captures.map(({ label, semantic }) => ({ label, semantic })),
        before.captures.map(({ label, semantic }) => ({ label, semantic })), `${width} ${mode} markup, focus and geometry`);
      reports.push({ before, after });
    } else reports.push({ after });
    console.log(`PASS ${width} ${mode}: settings, polite status, reconnect, close button and real keyboard roll`);
  }
  if (output) await writeFile(resolve(output, 'shortcuts-desktop.json'), JSON.stringify(reports, null, 2) + '\n');
} finally { await browser.close(); }
