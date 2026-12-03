#!/usr/bin/env node
// Independent before/after private rooms. The local harness fixes only dice;
// players, ownership, cash and rent travel through the ordinary browser UI.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, expect as baseExpect } from '@playwright/test';
import { repo, serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const { values } = parseArgs({ options: {
  before: { type: 'string' }, after: { type: 'string', default: repo },
  out: { type: 'string', default: 'qa-artifacts/desktop-player-rail-money' }, width: { type: 'string' },
} });
assert.ok(values.before, 'Pass the clean baseline with --before');
const before = resolve(values.before), after = resolve(values.after), output = resolve(values.out);
assert.notEqual(before, after);
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const pinned = { before: git(before, 'rev-parse', 'HEAD'), after: git(after, 'rev-parse', 'HEAD') };
for (const rev of [before, after]) assert.equal(git(rev, 'status', '--porcelain', '--untracked-files=no'), '');
const cases = [
  { width: 1920, height: 1080, board: 'standard-40', index: 12, pair: [3, 4], rent: 28, hostRenderer: 'react' },
  { width: 2560, height: 1440, board: 'metro-52', index: 15, pair: [4, 6], rent: 40, hostRenderer: 'legacy' },
].filter(spec => !values.width || Number(values.width) === spec.width);
assert.ok(cases.length, 'Use 1920 or 2560');
await mkdir(output, { recursive: true });

const hostName = 'ION TREASURY', guestName = 'EMBER RENTER', code = 'RAIL7Q';
const actions = new Set(['start-game', 'roll-dice', 'decline-property', 'purchase-property', 'end-turn']);
const view = (page, index) => page.evaluate(async index => {
  const { state } = await import('/clientState.js');
  const ownerId = state.owners[index];
  return {
    active: state.players[state.turnIndex]?.name,
    owner: state.players.find(player => player.id === ownerId)?.name,
    cash: Object.fromEntries(state.players.map(player => [player.name, player.cash])),
    seatId: state.players[0]?.serverId,
    position: state.players[0]?.pos,
    offer: state.pendingBuyTile,
    busy: state.presentationBusy,
    board: state.boardVariant,
  };
}, index);
const captures = [], runs = [];
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });

async function play(checkout, revision, spec) {
  const { width, height, board, index, pair, rent, hostRenderer } = spec;
  const viewport = { width, height };
  const fixture = await serverFixture({ checkout, dice: [2, 3, 2, 3, ...pair, ...pair] });
  const errors = [], contexts = [];
  let phase = 'lobby';
  try {
    async function seat(renderer, name, locale) {
      const context = await browser.newContext({ viewport, locale, timezoneId: 'UTC', deviceScaleFactor: 1, reducedMotion: 'reduce' });
      contexts.push(context);
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        return url.origin === fixture.url || url.protocol === 'data:' || url.protocol === 'blob:'
          ? route.continue() : route.abort();
      });
      const page = await context.newPage();
      const sent = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('websocket', socket => {
        if (new URL(socket.url()).pathname !== '/socket.io/') return;
        socket.on('framesent', ({ payload }) => {
          if (typeof payload !== 'string' || !/^42\d*\[/.test(payload)) return;
          const [event] = JSON.parse(payload.slice(payload.indexOf('[')));
          if (actions.has(event)) sent.push(event);
        });
      });
      await page.goto(fixture.url + '/?client=' + renderer);
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
      await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
      await page.locator('#home-alias').fill(name);
      const money = await page.evaluate(async () => {
        const { formatMoney } = await import('/clientMoney.js');
        return { locale: Intl.NumberFormat().resolvedOptions().locale, fixed: [formatMoney(1378), formatMoney(-1234.5), formatMoney(NaN)] };
      });
      assert.equal(money.locale, locale);
      assert.deepEqual(money.fixed, ['$1,378', '-$1,234.5', '$0']);
      return { page, renderer, name, locale, sent };
    }
    const host = await seat(hostRenderer, hostName, 'en-US');
    await host.page.locator('#open-create-btn').click();
    await host.page.locator('[data-vis="private"]').click();
    await host.page.locator('#room-create-name').fill('Rail and Utility Receipt');
    await host.page.locator('#room-create-code').fill(code);
    await expect(host.page.locator('#room-create-code-status')).toHaveText('READY');
    await host.page.locator('#room-create-btn').click();
    await host.page.locator('#setup-start-btn').click();
    await host.page.locator('select[data-setting=boardVariant]').selectOption(board);
    const auction = host.page.locator('[data-setting=auction]');
    if (await auction.getAttribute('aria-pressed') === 'true') await auction.click();
    await expect(auction).toHaveAttribute('aria-pressed', 'false');

    const guest = await seat(hostRenderer === 'react' ? 'legacy' : 'react', guestName, 'de-DE');
    await guest.page.locator('#open-join-btn').click();
    await guest.page.locator('#room-join').fill(code);
    await guest.page.locator('#join-nickname').fill(guestName);
    await guest.page.locator('#join-room-submit').click();
    await guest.page.locator('#setup-grid [data-app="1"]').click();
    await guest.page.locator('#setup-start-btn').click();
    const seats = [host, guest];
    const row = (seat, name) => seat.page.getByRole('button', { name: `Open player card for ${name}`, exact: true });
    const checkRail = (seat, ownerCash, guestCash) => Promise.all([
      expect(row(seat, hostName).locator('.player-row-cash')).toHaveText('$' + ownerCash.toLocaleString(seat.locale)),
      expect(row(seat, guestName).locator('.player-row-cash')).toHaveText('$' + guestCash.toLocaleString(seat.locale)),
    ]);
    async function shot(key, seat) {
      const file = `${width}x${height}-${seat.renderer}-${revision}-${key}.png`;
      await seat.page.mouse.move(1, height - 1);
      await seat.page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      await seat.page.screenshot({ path: join(output, file), animations: 'disabled', caret: 'hide' });
      captures.push({ ...viewport, renderer: seat.renderer, locale: seat.locale, seat: seat === host ? 'host' : 'guest', revision, key, file });
    }
    for (const seat of seats) {
      const rail = seat.page.locator('#player-list');
      await expect(rail.locator('[data-player-id]')).toHaveCount(2);
      await expect(row(seat, hostName).locator('.player-row-tag-host')).toHaveText('HOST');
      await expect(row(seat, guestName).locator('.player-row-tag-host')).toHaveCount(0);
      if (seat.renderer === 'react') await expect(rail).toHaveAttribute('data-client-renderer', 'react');
      await checkRail(seat, 1500, 1500);
    }
    await expect(host.page.locator('#player-list [data-add-computer]')).toBeVisible();
    await expect(guest.page.locator('#player-list [data-add-computer]')).toHaveCount(0);
    for (const seat of seats) await shot('two-seats-host-marker-and-cash', seat);
    await host.page.locator('#lobby-start-btn').click();

    const sync = (page, fields) => expect.poll(() => view(page, index)).toMatchObject(fields);
    const both = fields => Promise.all(seats.map(({ page }) => sync(page, fields)));
    const roll = seat => seat.page.locator('#roll-btn').filter({ hasText: /roll dice/i }).click();
    const end = seat => seat.page.locator('#roll-btn').filter({ hasText: /end turn/i }).click();
    const cash = (owner, renter) => ({ [hostName]: owner, [guestName]: renter });
    await both({ board, active: hostName, cash: cash(1500, 1500) });
    phase = 'decline airport';
    for (const seat of seats) {
      await roll(seat);
      await sync(seat.page, { offer: 5, busy: false });
      await seat.page.locator('#choice-pass:visible,#hud-choice-pass:visible').first().click();
      await end(seat);
    }

    phase = 'buy the utility';
    await roll(host);
    await sync(host.page, { offer: index, position: index, busy: false });
    await host.page.locator('#choice-buy:visible,#hud-choice-buy:visible').first().click();
    await both({ owner: hostName, cash: cash(1350, 1500) });
    for (const seat of seats) {
      await checkRail(seat, 1350, 1500);
      await expect(seat.page.locator(`#board-grid [data-tile="${index}"].is-owned`)).toHaveAccessibleName(new RegExp(hostName, 'i'));
    }
    await end(host);

    phase = 'reconnect and pay rent';
    await sync(guest.page, { owner: hostName, active: guestName });
    const preReload = await view(guest.page, index);
    assert.ok(preReload.seatId);
    await guest.page.reload({ waitUntil: 'domcontentloaded' });
    await expect(guest.page.locator('html')).toHaveAttribute('data-poorup-client', guest.renderer);
    await sync(guest.page, { owner: hostName, active: guestName, cash: cash(1350, 1500), seatId: preReload.seatId });
    await roll(guest);
    await sync(guest.page, { position: index, offer: null, busy: false });
    const balances = cash(1350 + rent, 1500 - rent);
    await both({ owner: hostName, cash: balances });
    for (const seat of seats) {
      await checkRail(seat, 1350 + rent, 1500 - rent);
      const active = row(seat, guestName);
      await expect(active).toHaveClass(/is-active/);
      await expect(active.locator('.player-row-arrow svg')).toHaveCount(1);
      await expect(row(seat, hostName).locator('.player-row-tag-host')).toHaveCount(0);
      await shot('utility-rent-settled-on-player-rail', seat);
    }
    await end(guest);
    await both({ active: hostName });
    phase = 'wire receipts';
    assert.deepEqual(host.sent, ['start-game', 'roll-dice', 'decline-property', 'end-turn', 'roll-dice', 'purchase-property', 'end-turn']);
    assert.deepEqual(guest.sent, ['roll-dice', 'decline-property', 'end-turn', 'roll-dice', 'end-turn']);
    assert.deepEqual(errors, []);
    runs.push({ revision, ...spec, local: true, owner: hostName, balances, hostActions: host.sent, guestActions: guest.sent, sameGuestSeat: true });
    console.log(`PASS ${revision} ${board} ${width}×${height}: React/original roster and localized cash, reconnected payer, exactly $${rent} rent`);
  } catch (error) {
    console.error(revision, board, phase, errors);
    throw error;
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await fixture.close();
  }
}

try {
  for (const spec of cases) {
    await play(before, 'before', spec);
    await play(after, 'after', spec);
    const [prior, next] = runs.slice(-2);
    assert.deepEqual(next, { ...prior, revision: 'after' });
  }
  assert.equal(pinned.before, git(before, 'rev-parse', 'HEAD'));
  assert.equal(pinned.after, git(after, 'rev-parse', 'HEAD'));
  await writeFile(join(output, 'player-rail-money.json'), JSON.stringify({ ...pinned, browser: browser.version(), runs, captures }, null, 2) + '\n');
} finally {
  await browser.close();
}
