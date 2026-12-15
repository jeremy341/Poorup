#!/usr/bin/env node
// Real four-guest room: one YES from the initiator, one NO, one abstention.
// Use the actual 30-second timer and normal restore receiver. No vote state injection.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { expect as baseExpect } from '@playwright/test';
import { chromium } from 'playwright';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 14_000 });
const { values } = parseArgs({ options: {
  checkout: { type: 'string', default: '.' }, output: { type: 'string' },
  width: { type: 'string' }, height: { type: 'string' },
} });
assert(values.output);
const viewport = { width: Number(values.width), height: Number(values.height) };
assert([[1920, 1080], [2560, 1440]].some(([w, h]) => w === viewport.width && h === viewport.height));
const output = resolve(values.output);
await mkdir(output, { recursive: true });
const server = await serverFixture({ checkout: resolve(values.checkout), dice: [2, 3], neutralMarket: true });
const room = 'WAIT29', targetAlias = 'SABLE PINE';
let browser, unavailableBundles = 0;
const errors = [], warnings = [], captures = [];

try {
  browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
  async function configureRoutes(context, fallback) {
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== server.url) return url.protocol === 'data:' || url.protocol === 'blob:' ? route.continue() : route.abort();
      if (fallback && url.pathname === '/client-v2-dist/entry.js') {
        unavailableBundles++;
        return route.abort();
      }
      return route.continue();
    });
  }

  async function seat(alias, fallback) {
    const context = await browser.newContext({ viewport, locale: 'en-US', timezoneId: 'UTC', deviceScaleFactor: 1, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await configureRoutes(context, fallback);
    const page = await context.newPage();
    page.setDefaultTimeout(14_000);
    page.on('pageerror', error => errors.push([alias, error.message]));
    page.on('console', message => {
      if (message.type() === 'warning' && message.text().includes('React client could not start')) warnings.push(alias);
    });
    await page.goto(`${server.url}/?client=react`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', fallback ? 'legacy' : 'react');
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.evaluate(async () => document.fonts.ready);
    await page.locator('#home-alias').fill(alias);
    await page.evaluate(async () => {
      const { socket } = await import('/clientSocketAdapter.js');
      const notices = [], ballots = [];
      socket.on('room-votekick-update', ({ vote }) => {
        if (vote) notices.push({ status: vote.status, yes: vote.yesCount, no: vote.noCount });
      });
      socket.onAnyOutgoing((event, packet) => {
        if (event === 'room-votekick-start') ballots.push({ event, target: typeof packet.targetPlayerId === 'string', request: typeof packet.requestId === 'string' });
        if (event === 'room-votekick-cast') ballots.push({ event, choice: packet.choice, vote: typeof packet.voteId === 'string', request: typeof packet.requestId === 'string' });
      });
      window.__liveVoteExpiry = { notices, ballots };
    });
    return { page, alias, fallback };
  }
  const [initiator, voter, abstainer, target] = await Promise.all([
    seat('MOSS BANK', false), seat('TERRA SAND', true), seat('REED HILL', false), seat(targetAlias, false),
  ]);
  const all = [initiator, voter, abstainer, target], host = initiator.page;
  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('Evening Ballot');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(room);
  await host.locator('#room-create-btn').click();
  await host.locator('#setup-start-btn').click();
  for (const [index, seat] of all.slice(1).entries()) {
    await seat.page.locator('#open-join-btn').click();
    await seat.page.locator('#room-join').fill(room);
    await seat.page.locator('#join-nickname').fill(seat.alias);
    await seat.page.locator('#join-room-submit').click();
    await seat.page.locator(`#setup-grid [data-app="${index + 1}"]`).click();
    await seat.page.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list').getByText(seat.alias, { exact: true })).toBeVisible();
  }
  await host.locator('#lobby-start-btn').click();
  await expect(host.locator('#roll-btn')).toBeEnabled();

  const panel = page => page.locator('#room-votekick-host');
  const flag = (page, suffix) => panel(page).locator(`[data-votekick-${suffix}]`);
  const ballots = page => page.evaluate(() => window.__liveVoteExpiry.ballots);
  async function confirm() {
    await host.locator('#player-list [data-player-id]').filter({ hasText: targetAlias }).click();
    await host.locator('[data-player-action="vote-kick"]').click();
    if (await host.locator('#player-modal-close').isVisible()) await host.locator('#player-modal-close').click();
    await expect(panel(host)).toContainText('Remove ' + targetAlias + '?');
  }
  async function awaitVote(status, yes, no) {
    await Promise.all(all.map(async ({ page }) => {
      await page.waitForFunction(({status, yes, no}) => window.__liveVoteExpiry.notices
        .some(notice => notice.status === status && notice.yes === yes && notice.no === no),
      { status, yes, no }, { timeout: 36_000 });
      const result = await page.evaluate(async () => {
        const { emitServer } = await import('/clientSocketAdapter.js');
        return new Promise(resolve => emitServer('restore-session', {}, resolve));
      });
      assert.equal(result.success, true);
      await expect(flag(page, 'label')).toHaveText(status.toUpperCase());
      await expect(flag(page, 'yes')).toHaveText(String(yes));
      await expect(flag(page, 'no')).toHaveText(String(no));
    }));
  }
  async function shot(page, name) {
    await page.mouse.move(8, 8);
    await panel(page).screenshot({ path: resolve(output, name + '.png'), animations: 'disabled', caret: 'hide' });
    captures.push(name);
  }
  await confirm();
  await panel(host).locator('[data-votekick-action=cancel]').click();
  await expect(panel(host)).toBeHidden();
  assert.deepEqual(await ballots(host), []);
  await confirm();
  await panel(host).locator('[data-votekick-action=start]').click();
  await awaitVote('open', 1, 0);
  await expect(panel(host)).toHaveAttribute('data-client-renderer', 'react');
  await expect(panel(voter.page)).not.toHaveAttribute('data-client-renderer', 'react');
  await expect(flag(target.page, 'choice')).toHaveCount(0);
  await expect(flag(target.page, 'note')).toContainText('This vote is about you');
  await expect(flag(host, 'needed')).toHaveText('2');

  const no = voter.page.locator('[data-votekick-choice=no]');
  await no.focus();
  const liveSeconds = async () => Number((await flag(voter.page, 'expiry').innerText()).slice(0, -1));
  const firstSeconds = await liveSeconds();
  await expect.poll(liveSeconds).toBeLessThan(firstSeconds);
  await expect(no).toBeFocused();
  await no.click();
  await expect(flag(voter.page, 'note')).toHaveText('You voted NO.');
  await expect(flag(voter.page, 'note')).toBeFocused();
  await awaitVote('open', 1, 1);
  await expect(no).toBeDisabled();
  await expect(flag(voter.page, 'expiry')).toHaveText('20s');
  await expect(flag(voter.page, 'expiry')).toHaveAttribute('aria-label', '20 seconds remaining');
  await shot(voter.page, '01-original-vote-receipt-and-countdown');

  await awaitVote('expired', 1, 1);
  await expect(flag(host, 'consequence')).toHaveText('Vote closed without removing the player.');
  await expect(flag(host, 'status')).toHaveAttribute('aria-live', 'polite');
  await expect(flag(host, 'status')).toHaveText('Vote closed without removing the player.');
  await expect(flag(host, 'expiry')).toHaveCount(0);
  await expect(flag(host, 'choice')).toHaveCount(0);
  await shot(host, '02-react-expired-vote-keeps-the-seat');
  for (const seat of all) {
    await seat.page.locator('[data-votekick-action=dismiss]').click();
    await expect(panel(seat.page)).toBeHidden();
    await expect(seat.page.locator('#player-list').getByText(targetAlias, { exact: true })).toBeVisible();
  }
  const wire = await Promise.all(all.map(({ page }) => ballots(page)));
  assert.deepEqual(wire, [[{ event: 'room-votekick-start', target: true, request: true }],
    [{ event: 'room-votekick-cast', choice: 'no', vote: true, request: true }], [], []]);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, [voter.alias]);
  assert.equal(unavailableBundles, 1);
  await writeFile(resolve(output, 'trace.json'), JSON.stringify({
    viewport, captures, room, wire, unavailableBundles, targetVoted: false, targetStayed: true, liveExpired: true,
    expiry: { status: 'expired', yes: 1, no: 1, needed: 2, eligible: 3 },
    heldFocusDuringCountdown: true, movedFocusToReceipt: true, originalAndReact: true, announcementPreserved: true,
    errors,
  }, null, 2) + '\n');
  console.log(`PASS ${viewport.width}x${viewport.height}: real four-seat vote, original countdown and receipt, server expiration and restored focus.`);
} finally {
  await browser?.close();
  await server.close();
}
