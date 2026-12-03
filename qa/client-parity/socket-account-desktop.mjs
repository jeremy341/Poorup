#!/usr/bin/env node
// A fresh synthetic account signs in and out across two actual tabs. A third,
// independent guest plays and settles the round with the existing socket path.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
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
const captures = [], errors = [];
const room = 'BUOY39', username = 'qa_beacon', displayName = 'MINT HARBOR', guestName = 'LARCH POINT';
const password = 'local-only-' + randomBytes(15).toString('hex');
let browser;

try {
  browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
  async function context() {
    const ctx = await browser.newContext({ viewport, locale: 'en-US', timezoneId: 'UTC', deviceScaleFactor: 1, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await ctx.route('**/*', route => {
      const target = new URL(route.request().url());
      return target.origin === server.url || target.protocol === 'data:' || target.protocol === 'blob:' ? route.continue() : route.abort();
    });
    return ctx;
  }
  async function seat(ctx, label, mode = 'legacy') {
    const page = await ctx.newPage();
    page.setDefaultTimeout(14_000);
    page.on('pageerror', error => errors.push([label, error.message]));
    const sources = [];
    page.on('response', response => {
      const path = new URL(response.url()).pathname;
      if (['/main.js', '/clientSocketAdapter.js', '/clientSocketListeners.js'].includes(path)) sources.push([path, response.status()]);
    });
    await page.goto(`${server.url}/${mode === 'react' ? '?client=react' : ''}`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.evaluate(async () => document.fonts.ready);
    assert.deepEqual(sources.sort(), [['/clientSocketAdapter.js', 200], ['/clientSocketListeners.js', 200], ['/main.js', 200]]);
    await page.evaluate(async () => {
      const { state } = await import('/clientState.js');
      const { socket } = await import('/clientSocketAdapter.js');
      const proof = { state, socket, connections: [socket.id], received: [], socialReads: [] };
      window.__accountSocketProof = proof;
      socket.on('connect', () => proof.connections.push(socket.id));
      socket.onAny((event, packet) => {
        if (event === 'account-sync') proof.received.push({ event, ownsPacket: packet.account?.id === state.account?.account?.id });
        if (event === 'achievement-unlocked') proof.received.push({ event, isFirstDeed: packet?.achievementId === 'first-deed' });
      });
      socket.onAnyOutgoing((event, packet) => {
        if (event === 'get-social-data') proof.socialReads.push(!Object.hasOwn(packet, 'sessionToken'));
      });
    });
    return page;
  }
  const model = page => page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const { socket } = await import('/clientSocketAdapter.js');
    const { canApplyAccountSocialUpdate } = await import('/clientAccountIdentity.js');
    const proof = window.__accountSocketProof;
    const cached = JSON.parse(localStorage.getItem('poorup.account.session.v1'));
    return {
      username: state.account?.account?.username || null, wins: state.account?.account?.stats?.wins || 0,
      oldCredentialPresent: Boolean(state.account?.sessionToken),
      cachedUsername: cached?.account?.username || null,
      cachedCredentials: Boolean(cached && (Object.hasOwn(cached, 'sessionToken') || Object.hasOwn(cached, 'logoutToken'))),
      privateReady: canApplyAccountSocialUpdate(), notifications: state.social.notifications.length,
      firstDeed: state.unlockedAchievements.has('first-deed'),
      originalState: state === proof.state, originalSocket: socket === proof.socket,
      connections: new Set(proof.connections).size, listenerCount: socket.listeners('update-state').length,
      room: state.roomCode, status: state.connectionStatus, phase: state.phase, position: state.players[0]?.pos, busy: state.presentationBusy,
      owner: state.players.find(player => player.id === state.owners[5])?.name, winner: state.gameOver?.winnerName || null,
      cash: Object.fromEntries(state.players.map(player => [player.name, player.cash])),
      received: proof.received, socialReads: proof.socialReads,
      unrelatedStorage: localStorage.getItem('poorup-qa-unrelated'),
    };
  });
  const stateIs = (page, fields) => expect.poll(() => model(page)).toMatchObject(fields);
  const accountBadge = page => page.locator('#account-panel-badge');
  const firstDeed = page => page.locator('[data-achievement-id="first-deed"]');
  const primary = (page, name) => page.getByRole('button', { name, exact: true }).and(page.locator('#roll-btn'));
  const sessionStatus = page => page.evaluate(async () => (await fetch('/account/session', { credentials: 'same-origin' })).status);
  async function accountPanel(page) {
    await page.locator('#home-profile-tab').click();
    await page.locator('#profile-tab-account').click();
  }
  async function capture(page, name, selector) {
    await page.bringToFront();
    await page.mouse.move(8, 8);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.locator(selector).screenshot({ path: resolve(output, `${name}.png`), animations: 'disabled', caret: 'hide' });
    captures.push(name);
  }
  async function appearance(page, number) {
    await page.locator(`#setup-grid [data-app="${number}"]`).click();
    await page.locator('#setup-start-btn').click();
    await expect(page.locator('#setup-wrap')).toHaveAttribute('aria-hidden', 'true');
  }

  const accountContext = await context();
  const owner = await seat(accountContext, 'account owner', 'react');
  const watcher = await seat(accountContext, 'second account tab');
  const guest = await seat(await context(), 'separate guest');
  await accountPanel(owner);
  await accountPanel(watcher);
  await expect(accountBadge(watcher)).toHaveText('LOCAL ONLY');
  await owner.evaluate(() => localStorage.setItem('poorup-qa-unrelated', 'keep'));
  for (const [page, listeners] of [[owner, 1], [watcher, 2], [guest, 2]]) {
    await stateIs(page, { username: null, connections: 1, listenerCount: listeners, originalState: true, originalSocket: true });
  }

  await owner.locator('#account-register-btn').click();
  await owner.locator('#account-username-input').fill(username);
  await owner.locator('#account-display-input').fill(displayName);
  await expect(owner.locator('#account-username-status')).toContainText('Username is available');
  await owner.locator('#account-password-input').fill(password);
  await owner.locator('#account-form button[type=submit]').click();
  await expect(owner.locator('#account-modal')).toBeHidden();
  for (const page of [owner, watcher]) {
    await expect(accountBadge(page)).toHaveText('ACCOUNT ACTIVE');
    await stateIs(page, { username, connections: 2, originalState: true, originalSocket: true, oldCredentialPresent: false, cachedUsername: username, cachedCredentials: false });
  }
  await expect.poll(() => sessionStatus(watcher)).toBe(200);
  const hasHttpOnlyCookie = async () => (await accountContext.cookies()).some(cookie => cookie.name === 'poorup_session' && cookie.httpOnly);
  assert.equal(await hasHttpOnlyCookie(), true);
  await capture(watcher, '01-original-tab-receives-cookie-ready-identity', '#account-signed-state .account-identity-row');

  // A normal Social visit consumes the real cookie-authenticated ACK. Staying
  // in the same process, the second tab will receive the later account snapshot.
  await watcher.locator('#view-profile [data-top-surface="social"]').click();
  await expect(watcher.locator('#view-social')).toBeVisible();
  await stateIs(watcher, { privateReady: true });
  assert((await model(watcher)).socialReads.length > 0);
  assert((await model(watcher)).socialReads.every(Boolean));
  await watcher.locator('#view-social [data-home-tab="profile"]').click();
  await watcher.locator('#profile-tab-achievements').click();
  await expect(firstDeed(watcher)).toHaveAttribute('aria-label', /FIRST DEED, LOCKED\./);

  await owner.locator('#profile-back-btn').click();
  await owner.locator('#open-create-btn').click();
  await owner.locator('#room-create-name').fill('Beacon Wharf');
  await owner.locator('[data-vis="private"]').click();
  await owner.locator('#room-create-code').fill(room);
  await owner.locator('#room-create-btn').click();
  await appearance(owner, 0);
  await guest.locator('#home-alias').fill(guestName);
  await guest.locator('#open-join-btn').click();
  await guest.locator('#room-join').fill(room);
  await guest.locator('#join-nickname').fill(guestName);
  await guest.locator('#join-room-submit').click();
  await appearance(guest, 1);
  await expect(owner.locator('#player-list').getByText(guestName, { exact: true })).toBeVisible();
  await owner.locator('#lobby-start-btn').click();
  await primary(owner, 'Roll Dice').click();
  await stateIs(owner, { room, position: 5, busy: false });
  await owner.locator('#hud-choice-buy:visible,#choice-buy:visible').first().click();
  for (const page of [owner, guest]) {
    await stateIs(page, { phase: 'playing', room, owner: displayName, cash: { [displayName]: 1300, [guestName]: 1500 }, originalState: true });
  }
  await primary(owner, 'End Turn').click();
  await expect(primary(guest, 'Roll Dice')).toBeEnabled();
  await guest.locator('#game-retire-btn').click();
  await guest.locator('#bank-retire-confirm').click();
  await expect(guest.locator('#bank-retire-confirm')).toHaveText('Confirm Retire');
  await expect(guest.locator('#bank-retire-cancel')).toBeFocused();
  await guest.locator('#bank-retire-confirm').click();
  for (const page of [owner, guest]) {
    await expect(page.locator('#gameover-modal')).toBeVisible();
    await stateIs(page, { winner: displayName });
  }
  await stateIs(watcher, { username, wins: 1, firstDeed: true, connections: 2, received: expect.arrayContaining([
    { event: 'account-sync', ownsPacket: true }, { event: 'achievement-unlocked', isFirstDeed: true },
  ]) });
  await expect(firstDeed(watcher)).toHaveAttribute('aria-label', /FIRST DEED, UNLOCKED/);
  await capture(watcher, '02-original-tab-receives-private-first-deed', '[data-achievement-id="first-deed"]');
  await stateIs(guest, { username: null, firstDeed: false, received: [], connections: 1 });

  await owner.locator('#go-home').click();
  await expect(owner.locator('#view-home')).toBeVisible();
  await accountPanel(owner);
  await owner.locator('#profile-tab-achievements').click();
  await expect(firstDeed(owner)).toHaveAttribute('aria-label', /FIRST DEED, UNLOCKED/);
  await watcher.locator('#profile-tab-account').click();
  await watcher.locator('#account-logout-btn').click();
  const signout = owner.locator('.parlor-toast', { hasText: 'This account session ended in another tab.' });
  await expect(signout).toBeVisible();
  await expect(firstDeed(owner)).toHaveAttribute('aria-label', /FIRST DEED, LOCKED/);
  await capture(owner, '03-react-tab-clears-record-on-other-tab-signout', '.parlor-toast:has-text("This account session ended in another tab.")');
  for (const [page, listeners] of [[owner, 1], [watcher, 2]]) {
    await stateIs(page, {
      username: null, cachedUsername: null, cachedCredentials: false, firstDeed: false, privateReady: false,
      notifications: 0, connections: 2, listenerCount: listeners, originalState: true, originalSocket: true, unrelatedStorage: 'keep',
    });
  }
  await expect(accountBadge(watcher)).toHaveText('LOCAL ONLY');
  await expect.poll(() => sessionStatus(owner)).toBe(401);
  assert.equal(await hasHttpOnlyCookie(), false);
  assert.deepEqual(errors, []);
  const summary = {
    viewport, captures, errors, servedSameEntry: true, mode: ['react owner', 'original second tab', 'original independent guest'],
    httpOnlyCookieVerified: true, noStoredCredentials: true, existingSocketsAfterReady: 2, separateGuestSockets: 1,
    privateSocialAckWithoutBearer: true, sameStateAndSocketObjects: true,
    gameWinner: displayName, firstDeedVerifiedInOtherTab: true, statsArrivedThroughAccountSync: true,
    guestDidNotReceivePrivateAccountOrAchievement: true, crossTabSignoutClearedAccountRecords: true,
    cookieClearedAfterSignout: true, unrelatedStoragePreserved: true,
  };
  await writeFile(resolve(output, 'trace.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(`PASS ${viewport.width}x${viewport.height}: real cookie readiness in the second tab, private settled achievement/snapshot, and cross-tab logout with guest privacy.`);
} finally {
  await browser?.close();
  await server.close();
}
