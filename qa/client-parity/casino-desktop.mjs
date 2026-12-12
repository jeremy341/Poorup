#!/usr/bin/env node
// Exercise the virtual-money game through an ordinary two-seat browser
// match. Outcome varies independently; each view must reflect its actual
// server receipt and cash exactly once.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const baseline = process.env.POORUP_CASINO_BASELINE;
const output = process.env.POORUP_CASINO_EVIDENCE;
const modes = (process.env.POORUP_CASINO_MODES || 'react,legacy').split(',');
const widths = process.env.POORUP_CASINO_WIDTH ? [Number(process.env.POORUP_CASINO_WIDTH)] : [1920, 2560];
assert(modes.every(mode => ['react','legacy'].includes(mode)));
assert(widths.every(width => width === 1920 || width === 2560));

const snapshot = page => page.evaluate(async () => {
  const { state } = await import('/clientState.js');
  const last = state.economy.casino?.lastResult;
  return { cash: state.players.find(p => p.name === 'ALEX')?.cash,
    last: last ? { color: last.color, resultColor: last.resultColor, pocket: last.pocket, net: last.net } : null,
  };
});

async function live(checkout, mode, width, height) {
  const match = await serverFixture({ checkout, neutralMarket: true });
  const commands = [];
  const errors = [];
  const results = [];
  const pages = [];
  let phase = 'lobby';
  const pageFor = async (alias) => {
    const page = await browser.newPage({ viewport: { width, height }, locale: 'en-US', reducedMotion: 'no-preference', timezoneId: 'UTC' });
    pages.push(page);
    page.on('pageerror', error => errors.push(error.message));
    page.on('websocket', ws => ws.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string' || !/^42\d*\["place-casino-bet"/.test(payload)) return;
      const [event, data] = JSON.parse(payload.slice(payload.indexOf('[')));
      commands.push({ alias, event, color: data.color, stake: data.stake, requestId: data.requestId });
    }));
    await page.goto(match.url + '/?client=' + mode);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(alias);
    return page;
  };

  try {
    const host = await pageFor('ALEX');
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis=private]').click();
    await host.locator('#room-create-code').fill('REELQA1');
    await expect(host.locator('#room-create-code-status')).toHaveText('READY');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();
    const settings = host.locator('[data-setting=casino]');
    if (await settings.getAttribute('aria-pressed') !== 'true') await settings.click();
    await expect(settings).toHaveAttribute('aria-pressed', 'true');
    const guest = await pageFor('MORGAN');
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill('REELQA1');
    await guest.locator('#join-nickname').fill('MORGAN');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('MORGAN');
    await host.locator('#lobby-start-btn').click();
    await expect.poll(() => snapshot(host)).toEqual({ cash: 1500, last: null });
    await host.locator('#tab-activity').click();
    await host.locator('#activity-mode-casino').click();
    const launch = host.locator('[data-casino-desk]');
    const modal = host.locator('#casino-modal');
    const form = host.locator('[data-casino-desk-form]');
    const reel = host.locator('[data-casino-reel]');
    await launch.click();
    await expect(modal).toBeVisible();

    async function spin({ color, stake, motion }) {
      phase = color + ' / ' + motion;
      const before = await snapshot(host);
      await host.emulateMedia({ reducedMotion: motion });
      const radio = form.locator(`input[value="${color}"]`);
      await radio.press('Space');
      await expect(radio).toBeChecked();
      await form.locator('[name=casino-desk-stake]').fill(String(stake));
      const submit = form.locator('button[type=submit]');
      await submit.press('Enter');
      await expect(reel).toBeVisible();
      if (motion === 'no-preference') {
        await expect(reel).toHaveAttribute('data-reel-state', 'presenting');
        await expect(submit).toBeDisabled();
        await reel.locator('[data-casino-skip]').press('Enter');
      }
      await expect(reel).toHaveAttribute('data-reel-state', 'skipped');
      await expect(reel).toHaveAttribute('aria-busy', 'false');
      await expect(submit).toBeEnabled();
      await expect(radio).toBeChecked();
      await expect(form.locator('[name=casino-desk-stake]')).toHaveValue(String(stake));
      await expect.poll(() => snapshot(host)).toMatchObject({ last: { color } });
      const { last } = await snapshot(host);
      const { pocket, resultColor, net } = last;
      assert(Number.isInteger(pocket) && pocket >= 0 && pocket <= 36, 'actual receipt gives a pocket');
      assert.equal(Math.abs(net), stake, 'receipt is one stake, without an active event fee');
      // The ACK contains the receipt. The authoritative cash can arrive in a
      // separate snapshot, so wait for both views to publish the same balance.
      const after = { last, cash: before.cash + net };
      await Promise.all([expect.poll(() => snapshot(host)).toEqual(after), expect.poll(() => snapshot(guest)).toEqual(after)]);
      const label = pocket === 0 ? '00' : String(pocket);
      await expect(reel.locator('.casino-reel-card.is-target')).toHaveAttribute('data-pocket', label);
      await expect(reel.locator('[data-casino-reel-result]')).toHaveText(`SETTLED · ${resultColor.toUpperCase()} ${pocket} · ${net > 0 ? '+' : '-'}$${stake}`);
      results.push({ color, stake, motion, pocket, resultColor, net, cashBefore: before.cash, cashAfter: after.cash });
    }

    await spin({ color: 'black', stake: 13, motion: 'no-preference' });
    await spin({ color: 'red', stake: 17, motion: 'reduce' });
    phase = 'close and reopen receipt';
    await host.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await launch.click();
    await expect(modal).toBeVisible();
    await expect(reel).toHaveCount(0);
    await expect(host.locator('#casino-card .economy-result')).toContainText('LAST SPIN');
    await host.locator('#casino-modal-close').click();
    await expect(modal).toBeHidden();
    const publicCommands = commands.map(({ alias, event, color, stake }) => ({ alias, event, color, stake }));
    assert.deepEqual(publicCommands, [
      { alias: 'ALEX', event: 'place-casino-bet', color: 'black', stake: 13 },
      { alias: 'ALEX', event: 'place-casino-bet', color: 'red', stake: 17 },
    ], 'reveal, skip, close and reopening never submit another action');
    assert(commands.every(command => typeof command.requestId === 'string' && command.requestId.length > 0));
    assert.notEqual(commands[0].requestId, commands[1].requestId);
    assert.deepEqual(errors, [], 'no desktop page errors');
    return { commands: publicCommands, spins: results };
  } catch (error) {
    console.error(mode, width, 'failed at', phase);
    throw error;
  } finally {
    await Promise.all(pages.map(page => page.close()));
    await match.close();
  }
}

const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
try {
  const results = [];
  for (const width of widths) {
    const height = width === 1920 ? 1080 : 1440;
    for (const mode of modes) {
      const after = await live(undefined, mode, width, height);
      const before = baseline ? await live(resolve(baseline), mode, width, height) : null;
      if (before) assert.deepEqual(after.commands, before.commands, 'identical commanded actions independent of receipt outcome');
      const result = { mode, width, height, before, after };
      results.push(result);
      if (output) {
        await mkdir(output, { recursive: true });
        await writeFile(resolve(output, 'live-' + mode + '-' + width + '.json'), JSON.stringify(result, null, 2) + '\n');
      }
      console.log(mode, width, 'real virtual-cash workflow passed', after.spins.map(spin => ({ motion: spin.motion, net: spin.net })));
    }
  }
  if (output) await writeFile(resolve(output, 'live.json'), JSON.stringify(results, null, 2) + '\n');
} finally { await browser.close(); }
