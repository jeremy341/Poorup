#!/usr/bin/env node
// Normal keyboard use through the actual two-player loopback app. Only
// untouched desktop views with new focus/stack states are captured here.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const inert = locator => expect.poll(() => locator.evaluate(el => Boolean(el.closest('[inert]'))));
const baseline = process.env.POORUP_FOCUS_BASELINE;
const output = process.env.POORUP_FOCUS_EVIDENCE;
const widths = process.env.POORUP_FOCUS_WIDTH ? [Number(process.env.POORUP_FOCUS_WIDTH)] : [1920,2560];
const modes = (process.env.POORUP_FOCUS_MODES || 'react,legacy').split(',');
assert(widths.every(width => width === 1920 || width === 2560));
assert(modes.every(mode => ['react','legacy'].includes(mode)));

function createSeat({ browser, width, height, contexts, errors, actions, server }) {
  return async function seat(alias, renderer) {
    const context = await browser.newContext({
      viewport: { width, height }, locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'UTC', serviceWorkers: 'block',
    });
    contexts.push(context);
    await context.route('**/*', route => new URL(route.request().url()).origin === server.url ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on('pageerror', err => errors.push({ alias, message: err.message }));
    page.on('websocket', ws => ws.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string' || !/^42\d*\["(?:roll-dice|send-chat|decline-property|purchase-property|auction-bid|auction-pass|start-game|leave-room|declare-bankruptcy)"/.test(payload)) return;
      const [event, data] = JSON.parse(payload.slice(payload.indexOf('[')));
      actions.push({ alias, event, text: event === 'send-chat' ? data?.text : null });
    }));
    await page.goto(server.url + '/?client=' + renderer);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(alias);
    return page;
  };
}

function createCapture({ width, height, directory, captures, mode }) {
  return async function capture(page, label, selector) {
    if (!output) return;
    const target = page.locator(selector);
    await page.bringToFront();
    await expect(target).toBeVisible();
    await page.mouse.move(0,0);
    const semantic = await target.evaluate(async el => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const r = el.getBoundingClientRect();
      return { bounds: [r.x, r.y, r.width, r.height], text: el.innerText, focus: document.activeElement?.id };
    });
    const data = await page.screenshot({ animations: 'disabled', caret: 'hide' });
    const file = `${directory}/${label}.png`;
    await writeFile(resolve(output, file), data);
    captures.push({ width, height, mode, label, semantic, file, sha256: createHash('sha256').update(data).digest('hex') });
  };
}

async function verifyHomeAndCreateTable({ alias, rooms, host, menuBtn, keys, home, roomTab, capture, setPhase }) {
  setPhase('typing suppresses ordinary single-key shortcuts');
  await alias.fill('');
  await alias.press('c');
  await alias.press('j');
  await alias.press('l');
  await expect(alias).toHaveValue(/cjl/i);
  await expect(rooms).toBeHidden();
  await expect(host.locator('#log-drawer')).not.toHaveClass(/is-open/);
  await alias.fill('ALEX');

  setPhase('turn off saved shortcuts through Settings, then re-enable');
  await menuBtn.click();
  await expect(keys).toHaveText('KEYS: ON');
  await keys.click();
  if (await keys.isVisible()) await host.keyboard.press('Escape');
  await home.focus();
  await host.keyboard.press('c');
  await expect(rooms).toBeHidden();
  await menuBtn.click();
  await expect(keys).toHaveText('KEYS: OFF');
  await keys.click();
  if (await keys.isVisible()) await host.keyboard.press('Escape');
  await home.focus();
  await host.keyboard.press('c');
  await expect(rooms).toBeVisible();
  await expect(roomTab('create')).toHaveAttribute('aria-selected','true');
  await expect(roomTab('create')).toHaveAttribute('tabindex','0');
  await expect(roomTab('join')).toHaveAttribute('tabindex','-1');
  await inert(home).toBe(true);

  setPhase('native room tab arrows, Escape and modal focus wrap');
  await roomTab('create').focus();
  await host.keyboard.press('End');
  await expect(roomTab('join')).toHaveAttribute('aria-selected','true');
  await expect(roomTab('join')).toHaveAttribute('tabindex','0');
  await expect(roomTab('create')).toHaveAttribute('tabindex','-1');
  await host.keyboard.press('Escape');
  await expect(rooms).toBeHidden();
  await inert(home).toBe(false);
  await host.locator('#open-join-btn').click();
  await expect(host.locator('#room-join')).toBeFocused();
  await host.keyboard.press('Escape');
  await expect(rooms).toBeHidden();
  await expect(host.locator('#open-join-btn')).toBeFocused();

  await host.locator('#open-create-btn').click();
  await host.locator('[data-vis=private]').click();
  await host.locator('#room-create-code').fill('FOCUS1');
  await expect(host.locator('#room-create-code-status')).toHaveText('READY');
  const create = host.locator('#room-create-btn');
  const closeRooms = host.locator('#rooms-close');
  await closeRooms.focus();
  await host.keyboard.press('Shift+Tab');
  await expect(create).toBeFocused();
  await capture(host, 'create-dialog-keyboard-wrap', '#rooms-card');
  await host.keyboard.press('Tab');
  await expect(closeRooms).toBeFocused();
  await create.click();
  await host.locator('#setup-start-btn').click();
  const auctionSetting = host.locator('[data-setting=auction]');
  if (await auctionSetting.getAttribute('aria-pressed') !== 'true') await auctionSetting.click();
  await expect(auctionSetting).toHaveAttribute('aria-pressed','true');
}

async function verifyChatAndLeavePrompt({ host, actions, guest, capture, setPhase }) {
  setPhase('normal game chat typing never rolls or opens table log');
  const input = host.locator('#chat-input');
  const chatToggle = host.locator('#chat-toggle');
  if ((await chatToggle.getAttribute('aria-expanded')) !== 'true') await chatToggle.click();
  await expect(input).toBeVisible();
  await input.focus();
  await expect(input).toBeFocused();
  await host.keyboard.type('r l');
  await expect(input).toHaveValue('r l');
  await expect(host.locator('#log-drawer')).not.toHaveClass(/is-open/);
  assert.equal(actions.filter(item => item.event === 'roll-dice').length, 0);
  await host.keyboard.press('Enter');
  await expect(guest.locator('#chat-body')).toContainText(/r l/i);
  assert.deepEqual(actions.filter(item => item.event === 'send-chat'), [{ alias: 'ALEX', event: 'send-chat', text: 'r l' }]);

  setPhase('visibly painted leave prompt wraps focus without leaving the room');
  const brand = host.locator('#brand-home');
  const confirm = host.locator('#confirm-modal');
  const accept = host.locator('#confirm-accept');
  const cancel = host.locator('#confirm-cancel');
  await brand.click();
  await expect(confirm).toContainText('Leave active round?');
  await expect(cancel).toBeFocused();
  await host.keyboard.press('Shift+Tab');
  await expect(accept).toBeFocused();
  assert.equal(await accept.evaluate(el => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }), true, 'the screenshot shows a genuinely frontmost confirmation');
  await capture(host, 'leave-confirmation-keyboard-wrap', '#confirm-card');
  await host.keyboard.press('Tab');
  await expect(cancel).toBeFocused();
  await host.keyboard.press('Escape');
  await expect(confirm).toBeHidden();
  await expect(brand).toBeFocused();
  assert.equal(actions.filter(item => item.event === 'leave-room').length, 0);
  return { confirm, accept, cancel };
}

async function verifyAuctionFocus({ roll, host, guest, confirm, cancel, accept, actions, setPhase }) {
  setPhase('actual auction, nested Escape, trapping and neutral focus return');
  await roll.click();
  const startAuction = host.locator('#choice-auction:visible,#hud-choice-auction:visible').first();
  await expect(startAuction).toBeVisible();
  await expect.poll(() => host.evaluate(async () => (await import('/clientState.js')).state.presentationBusy)).toBe(false);
  await Promise.all([host.evaluate(() => document.fonts.ready), guest.evaluate(() => document.fonts.ready)]);
  await startAuction.click();
  const auction = host.locator('#auction-modal');
  await expect(auction).toBeVisible();
  await expect(host.locator('#auction-close')).toBeFocused();
  await host.keyboard.press('Escape');
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('Leave the auction?');
  await expect(cancel).toBeFocused();
  await expect(auction).toHaveJSProperty('inert', true);
  await inert(host.locator('#game-main')).toBe(true);
  await host.keyboard.press('Shift+Tab');
  await expect(accept).toBeFocused();
  // Existing paint order leaves the auction above this logical focus owner.
  // The visible leave prompt above is the gallery example, not this stack.
  await host.keyboard.press('Tab');
  await expect(cancel).toBeFocused();
  await host.keyboard.press('Escape');
  await expect(confirm).toBeHidden();
  await expect(auction).toBeVisible();
  await expect(auction).toHaveJSProperty('inert', false);
  await expect(host.locator('#auction-close')).toBeFocused();
  await host.keyboard.press('Escape');
  await expect(cancel).toBeFocused();
  await accept.press('Enter');
  await expect(confirm).toBeHidden();
  await expect(auction).toBeHidden();
  await expect(roll).toBeFocused();
  await expect(roll).toContainText(/auction/i);
  assert.equal(actions.filter(item => ['auction-bid','auction-pass','purchase-property'].includes(item.event)).length, 0);
  await roll.press('Enter');
  await expect(auction).toBeVisible();
  await expect(host.locator('#auction-close')).toBeFocused();
  assert.equal(actions.filter(item => item.event === 'decline-property').length, 1);
  await expect(guest.locator('#auction-modal')).toBeHidden({ timeout: 10000 });
  await expect(auction).toBeHidden();
  await expect.poll(() => host.evaluate(async () => !(await import('/clientState.js')).state.auction)).toBe(true);
}

async function run(browser, { checkout, revision, width, mode }) {
  const height = width === 1920 ? 1080 : 1440;
  const server = await serverFixture({ checkout, dice: [2,3], neutralMarket: true });
  const errors = [];
  const contexts = [];
  const actions = [];
  const captures = [];
  const directory = `${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output, directory), { recursive: true });
  let phase = 'entry';

  const seat = createSeat({ browser, width, height, contexts, errors, actions, server });

  const capture = createCapture({ width, height, directory, captures, mode });

  try {
    const host = await seat('ALEX', mode);
    const rooms = host.locator('#rooms-modal');
    const home = host.locator('#home-main');
    const alias = host.locator('#home-alias');
    const roomTab = key => host.locator('#rooms-tab-' + key);
    const menuBtn = host.locator('#home-menu-btn');
    const keys = host.locator('#home-shortcut-toggle-btn');

    await verifyHomeAndCreateTable({ alias, rooms, host, menuBtn, keys, home, roomTab, capture, setPhase: value => { phase = value; } });
    phase = 'two actual seats and Skip to game action, with fallback off turn';
    const guest = await seat('MORGAN', mode === 'react' ? 'legacy' : 'react');
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill('FOCUS1');
    await guest.locator('#join-nickname').fill('MORGAN');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('MORGAN');
    await host.locator('#lobby-start-btn').click();
    const roll = host.locator('#roll-btn');
    const guestRoll = guest.locator('#roll-btn');
    await expect(roll).toHaveText(/roll dice/i);
    await expect(roll).toBeEnabled();
    await expect(guestRoll).toBeDisabled();
    await host.locator('#skip-to-action').focus();
    await expect(host.locator('#skip-to-action')).toBeFocused();
    await capture(host, 'table-skip-link-keyboard-focus', '#skip-to-action');
    await host.keyboard.press('Enter');
    await expect(roll).toBeFocused();
    await guest.locator('#skip-to-action').press('Enter');
    await expect(guest.locator('#game-main')).toBeFocused();
    await capture(guest, 'waiting-seat-focus-fallback', '#game-main');

    const { confirm, accept, cancel } = await verifyChatAndLeavePrompt({ host, actions, guest, capture, setPhase: value => { phase = value; } });
    await verifyAuctionFocus({ roll, host, guest, confirm, cancel, accept, actions, setPhase: value => { phase = value; } });
    phase = 'real Results remains non-dismissible without a gameplay action';
    const result = host.locator('#gameover-modal');
    await host.locator('#game-retire-btn').click();
    const retireConfirm = host.locator('#bank-retire-confirm');
    await expect(retireConfirm).toBeVisible();
    await expect(host.locator('#bank-retire-cancel')).toBeFocused();
    await retireConfirm.press('Enter');
    // Both renderers deliberately return focus to Keep Playing after arming.
    // Wait for that asynchronous frame before activating the new button.
    await expect(host.locator('#bank-retire-cancel')).toBeFocused();
    await retireConfirm.press('Enter');
    await expect(result).toBeVisible();
    await expect(guest.locator('#gameover-modal')).toBeVisible();
    await expect(host.locator('#go-rematch')).toBeDisabled();
    const afterRetire = actions.length;
    const focused = await host.evaluate(() => document.activeElement?.id);
    await host.keyboard.press('Escape');
    await expect(result).toBeVisible();
    assert.equal(await host.evaluate(() => document.activeElement?.id), focused);
    assert.equal(actions.length, afterRetire, 'Results Escape sends no new game action');
    if (revision === 'before') {
      await expect.poll(() => errors).toEqual([{ alias: 'ALEX', message: "Cannot read properties of undefined (reading 'preventDefault')" }]);
    } else assert.deepEqual(errors, [], 'Results Escape and ordinary workflows produce no page errors');

    return { behavior: { typedKeys: true, settingsDisable: true, wrapAndReturn: true, selectedTabStop: true, skipAction: true,
      chatText: 'r l', auctionEscapeNeutral: true, resultsStillOpen: true, actions }, resultsErrorCount: errors.length, captures };
  } catch (error) {
    console.error(width, mode, revision, phase, 'actions:', actions, 'page errors:', errors);
    throw error;
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await server.close();
  }
}

const browser = await chromium.launch({
  executablePath: process.env.POORUP_QA_BROWSER || undefined, headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage'],
});
try {
  for (const width of widths) {
    const comparisons = [];
    for (const mode of modes) {
      const after = await run(browser, { revision: 'after', width, mode });
      const before = baseline ? await run(browser, { checkout: baseline, revision: 'before', width, mode }) : null;
      const variants = [];
      if (before) {
        assert.deepEqual(before.behavior, after.behavior);
        assert.equal(before.resultsErrorCount, 1);
        assert.equal(after.resultsErrorCount, 0);
        assert.equal(before.captures.length, after.captures.length);
        for (const [i, image] of after.captures.entries()) {
          const prior = before.captures[i];
          assert.equal(image.label, prior.label);
          assert.deepEqual(image.semantic, prior.semantic);
          if (image.sha256 !== prior.sha256) variants.push(image.label);
        }
      }
      comparisons.push({ width, mode, before, after, variants });
      console.log(width, mode, 'live keyboard/Results verified;', after.captures.length, 'before/after states, PNG differences:', variants.join(',') || 'none');
    }
    if (output) await writeFile(resolve(output, 'focus-' + width + '.json'), JSON.stringify(comparisons, null, 2) + '\n');
  }
} finally {
  await browser.close();
}
