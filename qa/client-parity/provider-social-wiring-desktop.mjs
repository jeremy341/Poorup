#!/usr/bin/env node
// Enter the ordinary localhost desktop site. Admin reads are fulfilled in the
// browser and every write is rejected. One separately labeled table setting
// refusal replaces its localhost acknowledgement and sends no setting change.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 14_000 });
const baseline = process.env.POORUP_PROVIDER_SOCIAL_BASELINE;
const output = process.env.POORUP_PROVIDER_SOCIAL_EVIDENCE;
const widths = process.env.POORUP_PROVIDER_SOCIAL_WIDTH ? [Number(process.env.POORUP_PROVIDER_SOCIAL_WIDTH)] : [1920, 2560];
const modes = (process.env.POORUP_PROVIDER_SOCIAL_MODES || 'react,legacy').split(',');
assert(widths.every(width => width === 1920 || width === 2560));
assert(modes.every(mode => ['react', 'legacy'].includes(mode)));

const stamp = '2026-12-03T08:20:00Z';
const selected = {
  id: 'loopback-board-read', label: 'Local roster fixture', baseUrl: 'https://never-contacted.invalid/v1/?fixture=true',
  model: 'offline-reference', protocol: 'chat', readOnly: false, keyConfigured: true, source: 'profile',
  lastTest: { ok: true, protocol: 'chat', latencyMs: 8, testedAt: stamp },
  apiKey: 'fixture-redaction-marker-not-a-credential',
};
const standby = { ...selected, id: 'loopback-second-read', label: 'Second roster fixture' };
const retryMessage = 'Try the local <em>roster</em> read again.';
const denialMessage = 'The local fixture declined this setting <em>only</em>.';
const aliasMessage = 'Create an alias on Home before making a table.';
const warning = '[data-admin-provider-test-status]';
const readyBadge = '[data-admin-provider-state]';
const toast = (page, title) => page.locator('#toast-stack .parlor-toast').filter({ hasText: title });
const polite = page => page.locator('#system-announcer');
const assertive = page => page.locator('#error-announcer');

async function run(browser, { checkout, revision, width, mode }) {
  const height = width === 1920 ? 1080 : 1440;
  const local = await serverFixture({ checkout });
  const localHost = new URL(local.url).host;
  const captures = [], contexts = [], errors = [], writes = [], forwardedSettings = [], rosterReads = [];
  const dir = `${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output, dir), { recursive: true });
  let phase = 'Admin entry and deferred roster read';

  function forwardCommand(serverSocket, payload) {
    if (typeof payload === 'string' && /^42\d*\[/.test(payload)) {
      const [event, data] = JSON.parse(payload.slice(payload.indexOf('[')));
      if (event === 'set-setting' || /friend-request|room-invite|send-chat/.test(event)) forwardedSettings.push([event, data?.key]);
      if (/friend-request|room-invite|send-chat/.test(event)) return;
    }
    serverSocket.send(payload);
  }

  async function observeSocket(ctx, admin) {
    await ctx.routeWebSocket('**/*', socket => {
      const target = new URL(socket.url());
      if (admin) return socket.close();
      if (target.protocol !== 'ws:' || target.host !== localHost || target.pathname !== '/socket.io/') return socket.close();
      const serverSocket = socket.connectToServer();
      socket.onMessage(payload => forwardCommand(serverSocket, payload));
    });
  }

  function replyToAdminRead({ route, url, json, http }) {
    switch (url.pathname) {
      case '/admin/analytics/balance':
        return json({ success: true, generatedAt: stamp, dataQuality: { fresh: true, empty: true } });
      case '/admin/ops/status':
        return json({ success: true, generatedAt: stamp, health: { state: 'healthy', checks: [] }, maintenance: { mode: 'normal', activeRounds: 0 } });
      case '/admin/ops/bots':
        return json({ success: true, generatedAt: stamp, totals: { botMatches: 0 } });
      case '/admin/ops/audit':
        return json({ success: true, entries: [] });
      case '/admin/ai/providers': {
        rosterReads.push({ hasExplicitToken: 'x-poorup-session-token' in http.headers(), method: http.method() });
        if (rosterReads.length === 1) return json({ success: false, error: retryMessage }, 429);
        return json({ success: true, active: selected, providers: [selected, standby] });
      }
      default:
        if (url.pathname.startsWith('/admin/ops/') || url.pathname.startsWith('/admin/ai/')) return route.abort();
        return route.continue();
    }
  }

  async function interceptAdminReads(ctx, admin) {
    await ctx.route('**/*', route => {
      const http = route.request(), url = new URL(http.url());
      if (url.origin !== local.url) return route.abort();
      if (!admin) return route.continue();
      if (http.method() !== 'GET') {
        writes.push([http.method(), url.pathname]);
        return route.abort();
      }
      if (url.pathname === '/socket.io/') return route.abort();
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      return replyToAdminRead({ route, url, json, http });
    });
  }

  async function entry(path, admin) {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1,
      locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce', serviceWorkers: 'block' });
    contexts.push(ctx);
    await observeSocket(ctx, admin);
    await interceptAdminReads(ctx, admin);
    const page = await ctx.newPage();
    await page.clock.setFixedTime(new Date(stamp));
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(local.url + path, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    return { page, ctx };
  }

  async function capture(page, label, selector, fixtureOnly) {
    if (!output) return;
    await page.bringToFront();
    const target = page.locator(selector);
    await expect(target).toBeVisible();
    await page.mouse.move(0, 0);
    const semantic = await target.evaluate(async el => {
      await document.fonts.ready;
      await Promise.all([...document.images].filter(img => img.complete && img.naturalWidth).map(img => img.decode().catch(() => undefined)));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const r = el.getBoundingClientRect();
      return { bounds: [r.x, r.y, r.width, r.height], text: el.innerText, focus: document.activeElement?.outerHTML.slice(0, 130),
        assertive: document.querySelector('#error-announcer')?.textContent,
        state: el.getAttribute('data-section-kind'), status: el.querySelector('[data-admin-provider-test-status]')?.textContent };
    });
    const bytes = await page.screenshot({ animations: 'disabled', caret: 'hide' });
    const file = `${dir}/${label}.png`;
    await writeFile(resolve(output, file), bytes);
    captures.push({ label, viewport: `${width}x${height}`, width, height, file, semantic, fixtureOnly,
      sha256: createHash('sha256').update(bytes).digest('hex') });
  }

  try {
    const admin = await entry(`/admin/analytics?tab=status&range=day&client=${mode}`, true);
    const page = admin.page;
    const panel = page.locator('[data-admin-provider-roster]');
    const status = panel.locator(warning);
    const newProfile = panel.locator('[data-admin-provider-new]');
    const label = panel.locator('[data-admin-provider-field="label"]');
    const password = panel.locator('[data-admin-provider-field="apiKey"]');
    const bots = page.locator('[data-admin-section="bots"]');
    const balance = page.locator('[data-admin-section="analytics"]');
    await expect(balance).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => page.evaluate(() => Object.isFrozen(window.__poorupAdminAiProvider) && typeof window.__poorupAdminAiProvider?.load === 'function')).toBe(true);
    assert.deepEqual(rosterReads, []);
    await bots.press('Enter');
    await expect(panel).toHaveAttribute('data-section-kind', 'error');
    await expect(panel.getByRole('alert')).toContainText('RATE LIMITED · RETRY');
    await expect(status).toHaveText(retryMessage);
    await expect(status.locator('em')).toHaveCount(0);
    await expect(status).toHaveAttribute('aria-live', 'polite');
    await expect(assertive(page)).toBeEmpty();
    assert.equal(rosterReads.length, 1);
    await capture(page, '01-fixture-provider-roster-rate-limit-and-retry', '[data-admin-provider-roster]', true);

    phase = 'keyboard retry, cancel activation without a request, retain untouched transport';
    await panel.locator('[data-section-retry]').press('Enter');
    await expect(panel).toHaveAttribute('data-section-kind', 'ready');
    await expect(panel.locator('.admin-provider-row')).toHaveCount(2);
    await expect(panel.locator('[data-admin-provider-active-url]')).toHaveText('never-contacted.invalid/v1');
    await expect(panel.locator(readyBadge)).toHaveText('READY');
    await expect(password).toHaveValue('');
    assert.equal(rosterReads.length, 2);
    assert(!((await page.content()).includes(selected.apiKey)));
    const activate = panel.locator('[data-admin-provider-action="activate"][data-profile-id="loopback-second-read"]');
    await activate.press('Enter');
    const confirm = page.locator('#confirm-modal');
    await expect(confirm).toHaveAccessibleName('Activate Second roster fixture?');
    await expect(confirm).toHaveAccessibleDescription(/New bot decisions in live games/);
    await expect(page.locator('#confirm-cancel')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(confirm).toBeHidden();
    assert.deepEqual(writes, []);

    phase = 'unsaved editor draft survives an ordinary re-entry; synthetic health event only changes the badge';
    await newProfile.press('Enter');
    await expect(label).toBeFocused();
    await expect(label).toHaveValue('');
    await label.fill('Unsaved localhost draft');
    await balance.press('Enter');
    assert.equal(rosterReads.length, 2);
    await bots.press('Enter');
    await expect.poll(() => rosterReads.length).toBe(3);
    await expect(panel).toHaveAttribute('data-section-kind', 'ready');
    await expect(label).toHaveValue('Unsaved localhost draft');
    await expect(password).toHaveValue('');
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('poorup-bot-provider-status', { detail: { state: 'quota-exhausted' } })));
    await expect(panel.locator(readyBadge)).toHaveText('CREDITS EXHAUSTED');
    await expect(panel.locator(readyBadge)).toHaveAttribute('data-state', 'error');
    await expect(panel.locator('[data-admin-provider-active-label]')).toHaveText(selected.label);
    assert.equal(rosterReads.length, 3);
    await capture(page, '02-fixture-provider-health-push-keeps-local-draft', '[data-admin-provider-roster]', true);
    assert.deepEqual(rosterReads, Array(3).fill({ hasExplicitToken: false, method: 'GET' }));
    assert.deepEqual(writes, []);
    await admin.ctx.close();

    phase = 'guest Social gate starts from normal host; no contact is made';
    const guest = (await entry(`/?client=${mode}`, false)).page;
    await expect(guest.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    assert.equal(await guest.evaluate(() => window.__poorupAdminAiProvider), undefined);
    await guest.locator('#home-social-tab').press('Enter');
    const guestGate = guest.locator('#social-page-content [data-social-guest-gate]');
    await expect(guestGate).toHaveAccessibleName('YOU DO NOT HAVE AN ACCOUNT');
    await expect(guest.locator('#social-page-content [data-social-guest-content]')).toHaveAttribute('inert', '');
    await guest.locator('[data-home-tab="play"]:visible').press('Enter');
    await expect(guestGate).toBeHidden();

    phase = 'ordinary no-alias room guard announces politely through the shared Social entry';
    const create = guest.locator('#room-create-btn');
    const rooms = guest.locator('#rooms-modal');
    const closeRooms = guest.locator('#rooms-close');
    await guest.locator('#open-create-btn').press('Enter');
    await expect(rooms).toBeVisible();
    await expect(closeRooms).toBeFocused();
    await create.press('Enter');
    const aliasToast = toast(guest, 'ALIAS');
    await expect(aliasToast).toHaveClass(/is-warning/);
    await expect(aliasToast.locator('.parlor-toast-body')).toHaveText(aliasMessage);
    await expect(polite(guest)).toHaveText(`ALIAS. ${aliasMessage}`);
    await expect(assertive(guest)).toBeEmpty();
    await expect(rooms).toBeVisible();
    await expect(create).toBeFocused();
    await capture(guest, '03-local-room-alias-warning-while-modal-stays-open', '#toast-stack', false);
    await guest.keyboard.press('Escape');
    await expect(rooms).toBeHidden();
    await aliasToast.getByRole('button', { name: 'Dismiss notification' }).press('Space');
    await expect(aliasToast).toHaveCount(0);

    phase = 'only a synthetic test acknowledgement declines one unsent local setting';
    await guest.locator('#home-alias').fill('CAFEBIRD');
    await guest.locator('#open-create-btn').press('Enter');
    await expect(closeRooms).toBeFocused();
    await guest.locator('#room-create-name').fill('WIRING FIXTURE');
    await guest.locator('[data-vis="private"]').press('Enter');
    await guest.locator('#room-create-code').fill('WIRE20');
    await expect(guest.locator('#room-create-code-status')).toHaveText('READY');
    await create.click();
    // The local setup can appear optimistically before the room has a seat.
    // Wait for that real acknowledgement before clicking the setup control.
    await expect.poll(() => guest.evaluate(async () => {
      const { state } = await import('/clientState.js');
      return { stage: state.phase, code: state.roomCode, pending: state.roomEntryPending, hasSeat: Boolean(state.roomPlayerId) };
    })).toEqual({ stage: 'setup', code: 'WIRE20', pending: false, hasSeat: true });
    await guest.locator('#setup-grid [data-app="0"]').click();
    await guest.locator('#setup-start-btn').click();
    const auctions = guest.locator('#lobby-settings-body [data-setting="auction"]');
    await expect(auctions).toBeEnabled();
    await expect(guest.locator('#lobby-start-btn')).toBeEnabled();
    const before = await auctions.getAttribute('aria-pressed');
    // Observe outgoing frames on the existing connected socket (nothing here calls an endpoint).
    await guest.evaluate(async message => {
      const { socket } = await import('/clientSocketAdapter.js');
      const emit = socket.emit;
      window.__poorupSettingReadFixture = [];
      socket.emit = function (event, ...args) {
        if (event !== 'set-setting' || args[0]?.key !== 'auction') return emit.apply(this, [event, ...args]);
        const callback = args.at(-1);
        if (typeof callback !== 'function') throw Error('Expected the ordinary setting acknowledgement');
        const { key, value, clientId } = args[0];
        window.__poorupSettingReadFixture.push({ key, value, hasClientId: typeof clientId === 'string' && clientId.startsWith('client-') });
        queueMicrotask(() => callback({ success: false, error: message }));
        return this;
      };
    }, denialMessage);
    const outgoingCount = forwardedSettings.length;
    await auctions.press('Enter');
    const refusal = toast(guest, 'TABLE SETTINGS');
    await expect(refusal).toHaveClass(/is-error/);
    await expect(refusal.locator('.parlor-toast-body')).toHaveText(denialMessage);
    await expect(refusal.locator('em')).toHaveCount(0);
    await expect(refusal.locator('.parlor-toast-glyph')).toHaveAttribute('aria-hidden', 'true');
    await expect(assertive(guest)).toHaveText(`TABLE SETTINGS. ${denialMessage}`);
    await expect(assertive(guest)).toHaveAttribute('aria-live', 'assertive');
    assert(!((await polite(guest).textContent()).includes(denialMessage)));
    await expect(guest.locator('#toast-stack')).not.toHaveAttribute('aria-live', /.+/);
    const localResult = await guest.evaluate(() => window.__poorupSettingReadFixture);
    assert.deepEqual(localResult, [{ key: 'auction', value: before !== 'true', hasClientId: true }]);
    assert.equal(forwardedSettings.length, outgoingCount);
    assert.deepEqual(forwardedSettings.filter(([event]) => /friend-request|room-invite|send-chat/.test(event)), []);
    const dismissRefusal = refusal.getByRole('button', { name: 'Dismiss notification' });
    await dismissRefusal.focus();
    await expect(dismissRefusal).toBeFocused();
    await capture(guest, '04-fixture-table-setting-refusal-stays-assertive', '#toast-stack', true);
    await guest.keyboard.press('Enter');
    await expect(refusal).toHaveCount(0);
    await expect(auctions).toBeEnabled();
    assert.deepEqual(errors, []);
    return { captures, proof: { rosterReads, writes, adminCancel: true, localDraftRetainedAcrossTabs: true, localResult,
      socialGuestInert: true, normalWarning: 'polite', syntheticRefusal: 'assertive only', dismissedWith: ['Space', 'Enter'], sentSocialActions: 0 } };
  } catch (error) {
    console.error(width, mode, revision, phase, { errors, writes, rosterReads, forwardedSettings });
    throw error;
  } finally {
    await Promise.all(contexts.map(ctx => ctx.close()));
    await local.close();
  }
}

const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined, headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  for (const width of widths) {
    const runs = [];
    for (const mode of modes) {
      const after = await run(browser, { revision: 'after', width, mode });
      const before = baseline ? await run(browser, { checkout: baseline, revision: 'before', width, mode }) : null;
      const variants = [];
      if (before) {
        assert.deepEqual(after.proof, before.proof);
        assert.equal(after.captures.length, before.captures.length);
        for (const [i, a] of after.captures.entries()) {
          const b = before.captures[i];
          assert.equal(a.label, b.label);
          assert.deepEqual(a.semantic, b.semantic, `${width} ${mode}: ${a.label}`);
          if (a.sha256 !== b.sha256) variants.push(a.label);
        }
      }
      runs.push({ width, mode, before, after, variants });
      console.log(width, mode, 'read-only provider wiring, Social session gate, polite and assertive notices passed;',
        after.captures.length, 'pairs; PNG differences:', variants.join(',') || 'none');
    }
    if (output) await writeFile(resolve(output, `provider-social-wiring-${width}.json`), JSON.stringify(runs, null, 2) + '\n');
  }
} finally { await browser.close(); }
