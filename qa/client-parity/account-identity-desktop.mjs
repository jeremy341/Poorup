#!/usr/bin/env node
// Normal sign-in, editable identity, local sound preference and a real table.
// A single disposable account only; no recovery, deletion or outbound email.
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
const server = await serverFixture({ checkout: resolve(values.checkout), dice: [1, 2], neutralMarket: true });
const captures = [], errors = [], warnings = [];
const username = 'qa_willow', initialName = 'WILLOW PIER', editedName = 'WILLOW BEAM', guestName = 'IRON QUAY', room = 'LAMP38';
const password = 'local-only-' + randomBytes(15).toString('hex');
const notice = { refused: 'Username or password is incorrect.', login: 'Signed in. Your identity is ready.', edit: 'Account name updated.', logout: 'Signed out. Guest mode is active.' };
let browser, missingBundle = 0;

try {
  browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
  async function seat(label, { react = false, fallback = false } = {}) {
    const context = await browser.newContext({ viewport, locale: 'en-US', timezoneId: 'UTC', deviceScaleFactor: 1, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await context.route('**/*', route => {
      const target = new URL(route.request().url());
      if (target.origin !== server.url) return target.protocol === 'data:' || target.protocol === 'blob:' ? route.continue() : route.abort();
      if (fallback && target.pathname === '/client-v2-dist/entry.js') {
        missingBundle++;
        return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(14_000);
    page.on('pageerror', err => errors.push([label, err.message]));
    page.on('console', message => {
      if (message.type() === 'warning' && message.text().includes('React client could not start')) warnings.push(label);
    });
    const sources = [];
    page.on('response', response => {
      const path = new URL(response.url()).pathname;
      if (['/main.js', '/clientAccountIdentity.js'].includes(path)) sources.push([path, response.status()]);
    });
    async function ready() {
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client', react && !fallback ? 'react' : 'legacy');
      await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
      await page.evaluate(async () => document.fonts.ready);
      assert.deepEqual(sources.splice(0).sort(), [['/clientAccountIdentity.js', 200], ['/main.js', 200]]);
      await page.evaluate(() => import('/clientSocketAdapter.js').then(({ socket }) => {
        const loginWires = [], gameWires = [];
        window.__identityWire = { loginWires, gameWires };
        socket.onAnyOutgoing((event, packet) => {
          if (['account-register', 'account-login', 'account-update'].includes(event)) loginWires.push({ event, legacyCredential: Object.hasOwn(packet, 'sessionToken') });
          if (['start-game', 'roll-dice', 'purchase-property', 'end-turn'].includes(event)) gameWires.push({ event, legacyCredential: Object.hasOwn(packet, 'sessionToken') });
        });
      }));
    }
    await page.goto(`${server.url}/${react ? '?client=react' : ''}`);
    await ready();
    return { context, page, ready };
  }
  async function capture(page, name, selector) {
    await page.mouse.move(8, 8);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.locator(selector).screenshot({ path: resolve(output, `${name}.png`), animations: 'disabled', caret: 'hide' });
    captures.push(name);
  }
  const model = page => page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const { socket } = await import('/clientSocketAdapter.js');
    const cached = JSON.parse(localStorage.getItem('poorup.account.session.v1'));
    return {
      username: state.account?.account?.username || null, name: state.account?.account?.displayName || null,
      cachedUsername: cached?.account?.username || null,
      secretCached: Boolean(cached && (Object.hasOwn(cached, 'sessionToken') || Object.hasOwn(cached, 'logoutToken'))),
      legacyBearer: Boolean(state.account?.sessionToken), connected: socket.connected,
      sessionGeneration: (await import('/clientAccountIdentity.js')).getAccountAuthGeneration(),
      alias: state.alias, history: state.account?.account?.privacy?.history || null, sound: state.sound,
      phase: state.phase, room: state.roomCode, position: state.players[0]?.pos, busy: state.presentationBusy,
      cash: Object.fromEntries(state.players.map(player => [player.name, player.cash])),
      propertyOwner: state.players.find(player => player.id === state.owners[3])?.name,
    };
  });
  const stateIs = (page, fields) => expect.poll(() => model(page)).toMatchObject(fields);
  const toast = (page, text) => page.locator('.parlor-toast', { hasText: text });
  const submit = page => page.locator('#account-form button[type=submit]');
  const primary = (page, name) => page.getByRole('button', { name, exact: true }).and(page.locator('#roll-btn'));
  const trace = page => page.evaluate(() => window.__identityWire);
  const sessionProjection = page => page.evaluate(async () => {
    const response = await fetch('/account/session', { credentials: 'same-origin' });
    if (!response.ok) return null;
    const { account } = await response.json();
    return { username: account.username, name: account.displayName, history: account.privacy?.history };
  });
  async function accountPanel(page) {
    await page.locator('#home-profile-tab').click();
    await page.locator('#profile-tab-account').click();
  }
  async function appearance(page, number) {
    await page.locator(`#setup-grid [data-app="${number}"]`).click();
    await page.locator('#setup-start-btn').click();
    await expect(page.locator('#setup-wrap')).toHaveAttribute('aria-hidden', 'true');
  }
  async function dismissToast(page, text) {
    const item = toast(page, text);
    if (await item.isVisible()) await item.getByRole('button', { name: 'Dismiss notification' }).click();
  }

  const original = await seat('original registration');
  await accountPanel(original.page);
  await original.page.locator('#account-register-btn').click();
  await original.page.locator('#account-username-input').fill(username);
  await original.page.locator('#account-display-input').fill(initialName);
  await expect(original.page.locator('#account-username-status')).toContainText('Username is available');
  await original.page.locator('#account-password-input').fill(password);
  await submit(original.page).click();
  await expect(original.page.locator('#account-modal')).toBeHidden();
  await expect.poll(() => sessionProjection(original.page)).toMatchObject({ username, name: initialName });
  await expect(original.page.locator('#account-panel-badge')).toHaveText('ACCOUNT ACTIVE');
  await original.page.locator('#account-logout-btn').click();
  await expect(toast(original.page, notice.logout)).toBeVisible();
  await expect.poll(() => sessionProjection(original.page)).toBeNull();
  await original.context.close();

  const react = await seat('React sign-in and game', { react: true });
  const host = react.page;
  await accountPanel(host);
  const before = await model(host);
  await host.locator('#account-login-btn').click();
  await expect(host.locator('#account-card .account-modal-body')).toHaveAttribute('data-client-renderer', 'react');
  await host.locator('#account-username-input').fill(username);
  await host.locator('#account-password-input').fill(password + '-incorrect');
  await submit(host).click();
  await expect(host.locator('#account-form-error')).toHaveText(notice.refused);
  await expect(host.locator('#error-announcer')).toHaveText(notice.refused);
  await expect(submit(host)).toBeEnabled();
  await stateIs(host, { username: null, cachedUsername: null, sessionGeneration: before.sessionGeneration + 1 });
  assert.equal(await sessionProjection(host), null);
  await capture(host, '01-react-ordinary-bad-password-feedback', '#account-form-error');

  await host.locator('#account-password-input').fill(password);
  await submit(host).click();
  await expect(host.locator('#account-modal')).toBeHidden();
  await expect(toast(host, notice.login)).toBeVisible();
  await expect(host.locator('#account-display-name')).toHaveText(initialName);
  await expect.poll(() => sessionProjection(host)).toMatchObject({ username, name: initialName });
  await stateIs(host, { username, name: initialName, cachedUsername: username, secretCached: false, legacyBearer: false });
  assert((await react.context.cookies()).some(cookie => cookie.name === 'poorup_session' && cookie.httpOnly));
  await capture(host, '02-react-sign-in-success-toast', '.parlor-toast:has-text("Signed in. Your identity is ready.")');
  await dismissToast(host, notice.login);

  await host.locator('#profile-sound-toggle-btn').click();
  await expect(host.locator('#profile-sound-toggle-btn')).toHaveAttribute('aria-pressed', 'true');
  await host.locator('#account-edit-btn').click();
  await expect(host.locator('#account-username-input')).toHaveAttribute('readonly', '');
  await host.locator('#account-display-input').fill(editedName);
  await host.locator('select[name="historyVisibility"]').selectOption('private');
  await submit(host).click();
  await expect(host.locator('#account-modal')).toBeHidden();
  await expect(toast(host, notice.edit)).toBeVisible();
  await expect.poll(() => sessionProjection(host)).toEqual({ username, name: editedName, history: 'private' });
  await stateIs(host, { username, name: editedName, alias: editedName, history: 'private', sound: true, secretCached: false, legacyBearer: false });
  const identityWire = (await trace(host)).loginWires;
  assert.deepEqual(identityWire, [
    { event: 'account-login', legacyCredential: false }, { event: 'account-login', legacyCredential: false },
    { event: 'account-update', legacyCredential: false },
  ]);

  await host.reload({ waitUntil: 'domcontentloaded' });
  await react.ready();
  await accountPanel(host);
  await expect(host.locator('#profile-sound-toggle-btn')).toHaveAttribute('aria-pressed', 'true');
  await expect(host.locator('#account-display-name')).toHaveText(editedName);
  await expect.poll(() => sessionProjection(host)).toEqual({ username, name: editedName, history: 'private' });
  await host.locator('#account-edit-btn').click();
  await expect(host.locator('#account-display-input')).toHaveValue(editedName);
  await expect(host.locator('select[name="historyVisibility"]')).toHaveValue('private');
  await capture(host, '03-react-reopened-display-name-and-history-preference', '#account-card');
  await host.locator('#account-modal-close').click();
  await expect(host.locator('#account-modal')).toBeHidden();
  await host.locator('#profile-back-btn').click();

  const { page: guest } = await seat('original gameplay fallback', { react: true, fallback: true });
  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('Willow Landing');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(room);
  await host.locator('#room-create-btn').click();
  await appearance(host, 2);
  await guest.locator('#home-alias').fill(guestName);
  await guest.locator('#open-join-btn').click();
  await guest.locator('#room-join').fill(room);
  await guest.locator('#join-nickname').fill(guestName);
  await guest.locator('#join-room-submit').click();
  await appearance(guest, 3);
  await expect(guest.locator('#player-list').getByText(editedName, { exact: true })).toBeVisible();
  await host.locator('#lobby-start-btn').click();
  await primary(host, 'Roll Dice').click();
  await stateIs(host, { room, position: 3, busy: false });
  await host.locator('#hud-choice-buy:visible,#choice-buy:visible').first().click();
  const cash = { [editedName]: 1440, [guestName]: 1500 };
  for (const page of [host, guest]) await stateIs(page, { phase: 'playing', room, propertyOwner: editedName, cash });
  await capture(guest, '04-original-table-shows-new-account-name-after-purchase', '#player-list');
  await primary(host, 'End Turn').click();
  await expect(primary(guest, 'Roll Dice')).toBeEnabled();
  const gameWire = (await trace(host)).gameWires;
  assert.deepEqual(gameWire.map(({ event }) => event), ['start-game', 'roll-dice', 'purchase-property', 'end-turn']);
  assert(gameWire.every(packet => !packet.legacyCredential));
  await stateIs(guest, { username: null, history: null });
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, ['original gameplay fallback']);
  assert.equal(missingBundle, 1);

  const summary = {
    viewport, captures, errors, servedSameEntry: true, missingBundle,
    normalOriginalRegistrationAndLogout: true, realtimeBadPasswordRefusal: true, oneValidLogin: true,
    httpOnlyCookieVerified: true, noStoredCredentials: true, editAfterLoginVerified: true,
    freshReloadRetainedSoundAndHistory: true, accountDisplayNameUsedByBothRenderers: true,
    settledPropertyOwner: editedName, settledCash: cash, nextTurnReached: true, identityWire, gameWire,
  };
  await writeFile(resolve(output, 'trace.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(`PASS ${viewport.width}x${viewport.height}: real sign-in refusal and success, private preference and edited account identity survive reload, and the next real table uses that identity.`);
} finally {
  await browser?.close();
  await server.close();
}
