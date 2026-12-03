#!/usr/bin/env node
// Owner-only data controls through the regular app on a disposable loopback
// server. No existing records, real email addresses, or purge actions are used.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const baseline = process.env.POORUP_RIGHTS_BASELINE;
const output = process.env.POORUP_RIGHTS_EVIDENCE;
const widths = process.env.POORUP_RIGHTS_WIDTH ? [Number(process.env.POORUP_RIGHTS_WIDTH)] : [1920,2560];
const modes = (process.env.POORUP_RIGHTS_MODES || 'react,legacy').split(',');
assert(widths.every(width => width === 1920 || width === 2560));
assert(modes.every(mode => ['react','legacy'].includes(mode)));

const accountState = page => page.evaluate(async () => {
  const response = await fetch('/account/session', { credentials: 'same-origin' });
  if (!response.ok) return null;
  const { account } = await response.json();
  return account ? { username: account.username, pending: Boolean(account.accountDeactivated) } : null;
});

const user = 'qa_rights';
const displayName = 'QA Rights Ledger';
const testerPassword = () => 'qa-only-' + randomBytes(15).toString('hex');

async function run(browser, { checkout, revision, width, mode }) {
  const height = width === 1920 ? 1080 : 1440;
  const server = await serverFixture({ checkout });
  const errors = [];
  const contexts = [];
  const captures = [];
  const password = testerPassword();
  const directory = `${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output, directory), { recursive: true });
  let phase = 'entry';

  async function seat(renderer) {
    const context = await browser.newContext({
      viewport: { width, height }, locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'UTC',
      serviceWorkers: 'block', acceptDownloads: true,
    });
    contexts.push(context);
    await context.route('**/*', route => new URL(route.request().url()).origin === server.url ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on('pageerror', err => errors.push(err.message));
    await page.goto(server.url + '/?client=' + renderer);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-profile-tab').click();
    await page.locator('#profile-tab-account').click();
    return page;
  }

  async function capture(page, label, selector) {
    if (!output) return;
    const target = page.locator(selector);
    await expect(target).toBeVisible();
    await page.bringToFront();
    await target.scrollIntoViewIfNeeded();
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
  }

  async function signin(page, register) {
    await page.locator(register ? '#account-register-btn' : '#account-login-btn').click();
    await expect(page.locator('#account-modal')).toBeVisible();
    await page.locator('#account-username-input').fill(user);
    if (register) {
      await page.locator('#account-display-input').fill(displayName);
      await expect(page.locator('#account-username-status')).toContainText('Username is available');
    }
    await page.locator('#account-password-input').fill(password);
    await page.locator('#account-form button[type=submit]').click();
    await expect(page.locator('#account-modal')).toBeHidden();
    await expect.poll(() => accountState(page)).toEqual({ username: user, pending: false });
    await expect(page.locator('#account-panel-badge')).toHaveText('ACCOUNT ACTIVE');
    const toast = page.locator('#toast-stack .parlor-toast', { hasText: register ? 'Account created.' : 'Signed in.' });
    if (await toast.count()) await toast.getByRole('button', { name: 'Dismiss notification' }).click();
  }

  async function verifyDownload(page) {
    const pending = page.waitForEvent('download');
    await page.locator('[data-account-export]').click();
    const download = await pending;
    assert.equal(download.suggestedFilename(), 'poorup-account-export-' + user + '.json');
    assert.equal(await download.failure(), null);
    const stream = await download.createReadStream();
    assert.ok(stream);
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString('utf8');
    const data = JSON.parse(text);
    assert.equal(data.schemaVersion, 1);
    assert.equal(data.profile.username, user);
    assert.equal(data.profile.displayName, displayName);
    assert.equal(data.recoveryEmail.address, null);
    assert.ok(!text.includes(password), 'password absent from fake account download');
    assert.ok(!/"(?:passwordHash|sessionToken|sessionTokenHash|recoveryToken)"\s*:/.test(text), 'session/credential keys absent');
    await download.delete();
  }

  // Set/revert the temporary pending state with this test account's ordinary
  // authenticated endpoint, exactly as the existing Profile parity fixture
  // does. The actual form's known baseline selector behavior is kept below.
  const lifecycleFixture = (page, event, fields) => page.evaluate(async ({ event, fields }) => {
    const { emitServer } = await import('/clientSocketAdapter.js');
    return await new Promise(done => emitServer(event, fields, done));
  }, { event, fields });

  try {
    const owner = await seat(mode);
    const root = owner.locator('#account-rights-content');
    const badge = owner.locator('#account-panel-badge');
    const status = owner.locator('#account-rights-status');
    const modal = owner.locator('#account-modal');
    const dialog = owner.locator('.account-rights-dialog');
    const pass = owner.locator('#account-rights-password');
    const phrase = owner.locator('#account-rights-phrase');
    const send = owner.locator('#account-rights-form button[type=submit]');
    await expect(root.locator('[data-account-delete]')).toHaveCount(0);

    phase = 'local owner registration and actual file download';
    await signin(owner, true);
    await expect(root).toContainText('Manage your account data');
    await expect(root.locator('[data-admin-console]')).toHaveCount(0);
    await verifyDownload(owner);
    await expect(status).toHaveText('ACCOUNT EXPORT READY');
    await capture(owner, 'owner-export-ready', '#account-rights-content');

    phase = 'revoke only another signed-in disposable browser session';
    const peer = await seat(mode === 'react' ? 'legacy' : 'react');
    await signin(peer, false);
    await owner.locator('[data-account-revoke-sessions]').press('Enter');
    await expect(status).toHaveText('OTHER SESSIONS REVOKED');
    await expect.poll(() => accountState(owner)).toEqual({ username: user, pending: false });
    // Inspect the status in the owner tab before switching to the other
    // browser. Clicking the non-interactive heading leaves neutral focus.
    await root.locator('h3').click();
    await capture(owner, 'owner-other-sessions-revoked', '#account-rights-content');
    await peer.reload({ waitUntil: 'domcontentloaded' });
    await expect.poll(() => accountState(peer)).toBeNull();
    await peer.locator('#home-profile-tab').click();
    await peer.locator('#profile-tab-account').click();
    await expect(peer.locator('#account-panel-badge')).toHaveText('LOCAL ONLY');
    await expect(peer.locator('[data-account-export]')).toBeHidden();

    phase = 'recovery form entry and ordinary close, no message sent';
    const recovery = owner.locator('[data-recovery-email]');
    await recovery.click();
    await expect(modal).toBeVisible();
    await expect(dialog).toContainText('Set recovery email');
    await expect(owner.locator('#account-rights-email')).toHaveAttribute('type','email');
    await expect(pass).toBeFocused();
    await capture(owner, 'recovery-email-form', '.account-rights-dialog');
    await owner.locator('#account-rights-close').click();
    await expect(modal).toBeHidden();
    await expect(recovery).toBeFocused();

    phase = 'deliberately preserve the known baseline form-selector refusal';
    const deletion = owner.locator('[data-account-delete]');
    await deletion.click();
    await expect(dialog).toContainText('30-day recovery period');
    await expect(pass).toBeFocused();
    await capture(owner, 'deletion-request-form', '.account-rights-dialog');
    await pass.fill(password);
    await phrase.fill('DELETE ACCOUNT');
    await send.click();
    await expect(owner.locator('#account-rights-form-error')).toHaveText('Type DELETE ACCOUNT to continue.');
    await expect(send).toBeEnabled();
    await expect(badge).toHaveText('ACCOUNT ACTIVE');
    await expect.poll(() => accountState(owner)).toEqual({ username: user, pending: false });
    await pass.fill('');
    await phrase.fill('');
    await capture(owner, 'baseline-phrase-selector-refusal', '.account-rights-dialog');
    await owner.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await expect(deletion).toBeFocused();

    phase = 'real server snapshot for the temporary pending account, verified export and cancel dialog';
    const request = await lifecycleFixture(owner, 'account-delete-request', {
      currentPassword: password, typedPhrase: 'DELETE ACCOUNT', requestId: 'rights-desktop-fixture',
    });
    assert.equal(request.success, true, request.error);
    await expect(badge).toHaveText('DELETION PENDING');
    await expect(root).toContainText('Your account is restricted');
    await expect(root.locator('[data-account-delete]')).toHaveCount(0);
    await expect(root.locator('[data-recovery-email]')).toHaveCount(0);
    await verifyDownload(owner);
    const cancel = owner.locator('[data-account-cancel-deletion]');
    await cancel.click();
    await expect(modal).toBeVisible();
    await expect(dialog).toContainText('Restore your account before the scheduled purge');
    await expect(phrase).toHaveCount(0);
    await expect(pass).toBeFocused();
    await capture(owner, 'cancel-pending-deletion-form', '.account-rights-dialog');
    await owner.locator('#account-rights-close').click();
    await expect(modal).toBeHidden();
    await expect(cancel).toBeFocused();
    const restored = await lifecycleFixture(owner, 'account-delete-cancel', { currentPassword: password, requestId: request.requestId });
    assert.equal(restored.success, true, restored.error);
    await expect(badge).toHaveText('ACCOUNT ACTIVE');
    await expect.poll(() => accountState(owner)).toEqual({ username: user, pending: false });
    await expect(deletion).toBeVisible();
    await expect(root.locator('[data-account-cancel-deletion]')).toHaveCount(0);

    assert.deepEqual(errors, [], 'no app errors during owner data controls');
    return { behavior: { ownerExport: true, pendingExport: true, otherSessionRevoked: true, ownerKeepsSession: true,
      recoveryDismissal: true, deletionDismissal: true, originalFormRefusal: 'Type DELETE ACCOUNT to continue.',
      pendingCancellationFixture: true }, captures };
  } catch (error) {
    console.error(width, mode, revision, phase, 'page errors:', errors);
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
        assert.equal(before.captures.length, after.captures.length);
        for (const [i, image] of after.captures.entries()) {
          const prior = before.captures[i];
          assert.equal(image.label, prior.label);
          assert.deepEqual(image.semantic, prior.semantic);
          if (image.sha256 !== prior.sha256) variants.push(image.label);
        }
      }
      comparisons.push({ width, mode, before, after, variants });
      console.log(width, mode, 'live account rights workflow passed;', after.captures.length, 'before/after states, PNG differences:', variants.join(',') || 'none');
    }
    if (output) await writeFile(resolve(output, 'rights-' + width + '.json'), JSON.stringify(comparisons, null, 2) + '\n');
  }
} finally {
  await browser.close();
}
