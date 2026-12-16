#!/usr/bin/env node
// Run the same normal account journey through real local servers at each
// supported desktop size. Both renderers use fresh, disposable account stores.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { expect as playwrightExpect } from '@playwright/test';
import { repo, serverFixture } from '../client-parity/fixture.mjs';

const expect = playwrightExpect.configure({ timeout: 12_000 });
const { values } = parseArgs({ options: {
  before: { type: 'string' },
  after: { type: 'string', default: repo },
  out: { type: 'string', default: 'qa-artifacts/desktop-account-migration' },
  width: { type: 'string', multiple: true },
  renderer: { type: 'string', multiple: true },
} });
assert(values.before, 'Pass --before with a clean checkout of the baseline.');
const before = resolve(values.before), after = resolve(values.after), output = resolve(values.out);
assert.notEqual(before, after, 'Baseline and candidate need separate checkouts');
const revision = checkout => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: checkout, encoding: 'utf8' }).trim();
for (const checkout of [before, after]) {
  const clean = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: checkout, encoding: 'utf8' });
  assert.equal(clean.trim(), '', 'Capture from committed source trees; ignored build outputs can remain');
}
const viewports = [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }].filter(v => !values.width || values.width.includes(String(v.width)));
const renderers = ['react', 'legacy'].filter(r => !values.renderer || values.renderer.includes(r));
assert(viewports.length > 0 && renderers.length > 0, 'Choose a supported desktop width and renderer');

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];
const stamp = '2026-12-02T18:09:00Z';
const username = 'qa_alex_card';
const password = 'QA Account Fixture Only 27';

async function shot(page, key, viewport, renderer, label) {
  const file = `${viewport.width}x${viewport.height}-${renderer}-${label}-${key}.png`;
  await page.mouse.move(1, viewport.height - 1);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter(img => img.complete && img.naturalWidth).map(img => img.decode().catch(() => undefined)));
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  await page.screenshot({ path: join(output, file), animations: 'disabled', caret: 'hide' });
  captures.push({ ...viewport, label, renderer, state: key, file });
}

async function dismissNotice(page, message) {
  const toast = page.locator('#toast-stack .parlor-toast', { hasText: message });
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(toast).toHaveCount(0);
}

async function cookieAccount(page) {
  return page.evaluate(async () => {
    const response = await fetch('/account/session', { credentials: 'include' });
    if (!response.ok) return null;
    const { account } = await response.json();
    return account && { username: account.username, displayName: account.displayName, privacy: account.privacy };
  });
}

function accountControls(page) {
  const form = page.locator('#account-form');
  return {
    form,
    modal: page.locator('#account-modal'),
    submit: form.locator('button[type=submit]'),
    user: form.locator('#account-username-input'),
    pass: form.locator('#account-password-input'),
    display: form.locator('#account-display-input'),
    status: form.locator('#account-username-status'),
    notice: form.locator('#account-form-error'),
    create: page.locator('#account-register-btn'),
    login: page.locator('#account-login-btn'),
    signedIn: page.locator('#account-signed-state'),
    edit: page.locator('#account-edit-btn'),
  };
}

async function verifyRegistrationAndInitialLogin(scenario) {
  const { page, label, renderer, viewport, controls } = scenario;
  const { form, modal, submit, user, pass, display, status, create, signedIn } = controls;
  await create.click();
  await expect(modal).toBeVisible();
  await expect(user).toBeFocused();
  await expect(status).toContainText('Enter a username');
  await expect(submit).toBeDisabled();
  await shot(page, 'register-empty', viewport, renderer, label);
  await user.fill('ab');
  await expect(status).toContainText('Use 3–16');
  await expect(user).toHaveAttribute('aria-invalid', 'true');
  await shot(page, 'register-invalid', viewport, renderer, label);
  await user.fill(username);
  await display.fill('ALEX');
  await expect(status).toContainText('Username is available');
  await expect(submit).toBeEnabled();
  await shot(page, 'register-available', viewport, renderer, label);
  await page.locator('#account-tab-login').click();
  await expect(user).toBeFocused();
  await expect(pass).toHaveAttribute('autocomplete', 'current-password');
  await expect(display).toHaveCount(0);
  await shot(page, 'login-empty', viewport, renderer, label);
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await expect(create).toBeFocused();
  await create.click();
  await user.fill(username);
  await display.fill('ALEX');
  await pass.fill(password);
  await expect(status).toContainText('Username is available');
  await submit.click();
  await expect(modal).toBeHidden();
  await expect(signedIn).toBeVisible();
  await dismissNotice(page, 'Account created. Your identity is saved.');
  await expect.poll(() => cookieAccount(page)).toMatchObject({ username, displayName: 'ALEX' });
}

async function verifyAccountEditing(scenario) {
  const { page, label, renderer, viewport, controls } = scenario;
  const { form, modal, user, display, edit } = controls;
  await edit.click();
  await expect(modal).toBeVisible();
  await expect(display).toBeFocused();
  await expect(user).toHaveAttribute('readonly', '');
  await expect(user).toHaveValue(username);
  await shot(page, 'edit-original', viewport, renderer, label);
  await display.fill('ALEX TABLE');
  await form.locator('[name=historyVisibility]').selectOption('private');
  await form.locator('[name=achievementsVisibility]').selectOption('private');
  await form.locator('[name=friendRequestsVisibility]').selectOption('friends');
  await form.locator('[name=roomInvitesVisibility]').selectOption('nobody');
  await controls.submit.click();
  await expect(modal).toBeHidden();
  await dismissNotice(page, 'Account name updated.');
  await expect.poll(() => cookieAccount(page)).toMatchObject({
    username, displayName: 'ALEX TABLE',
    privacy: { history: 'private', achievements: 'private', friendRequests: 'friends', roomInvites: 'nobody' },
  });
  await edit.click();
  await expect(display).toHaveValue('ALEX TABLE');
  await expect(form.locator('[name=historyVisibility]')).toHaveValue('private');
  await expect(display).toBeFocused();
  await shot(page, 'edit-saved', viewport, renderer, label);
  await page.locator('#account-modal-close').click();
  await expect(modal).toBeHidden();
  await expect(edit).toBeFocused();
}

async function verifyLogoutAndSignInRecovery(scenario) {
  const { page, label, renderer, viewport, controls } = scenario;
  const { signedIn, login, user, pass, submit, notice, edit, form, display } = controls;
  await page.locator('#account-logout-btn').click();
  await expect(signedIn).toBeHidden();
  await dismissNotice(page, 'Signed out. Guest mode is active.');
  await expect.poll(() => cookieAccount(page)).toBeNull();
  await login.click();
  await user.fill(username);
  await pass.fill('incorrect fixture password');
  await submit.click();
  await expect(notice).toContainText(/password|credentials/i);
  await expect(submit).toBeEnabled();
  await shot(page, 'login-rejected', viewport, renderer, label);
  await pass.fill(password);
  await submit.click();
  await expect(controls.modal).toBeHidden();
  await expect(signedIn).toBeVisible();
  await dismissNotice(page, 'Signed in. Your identity is ready.');
  await expect.poll(() => cookieAccount(page)).toMatchObject({ username, displayName: 'ALEX TABLE' });
  await edit.click();
  await expect(form.locator('[name=roomInvitesVisibility]')).toHaveValue('nobody');
  await expect(form.locator('[name=friendRequestsVisibility]')).toHaveValue('friends');
  await expect(display).toBeFocused();
  await shot(page, 'edit-after-sign-in', viewport, renderer, label);
}

async function run(checkout, label, viewport, renderer) {
  const server = await serverFixture({ checkout });
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === server.url ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(stamp));
    page.on('pageerror', err => errors.push({ label, viewport, renderer, error: err.message }));
    await page.goto(server.url + '/?client=' + renderer, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
    await page.locator('#home-alias').fill('ALEX');
    await page.locator('#home-nav [data-home-tab="profile"]').click();
    await expect(page.locator('#view-profile')).toBeVisible();
    await page.locator('[data-profile-tab=account]').click();

    const scenario = { page, label, renderer, viewport, controls: accountControls(page) };
    await verifyRegistrationAndInitialLogin(scenario);
    await verifyAccountEditing(scenario);
    await verifyLogoutAndSignInRecovery(scenario);
    console.log(`PASS ${label} ${renderer} ${viewport.width}x${viewport.height}: register, validate, settle requests, edit all privacy settings, sign out, reject incorrect login, sign back in and restore preferences`);
  } finally {
    await context.close();
    await server.close();
  }
}
try {
  for (const viewport of viewports) {
    for (const renderer of renderers) {
      await run(before, 'before', viewport, renderer);
      await run(after, 'after', viewport, renderer);
    }
  }
  assert.deepEqual(errors, [], 'Browser emitted application errors');
  await writeFile(join(output, 'account-coverage.json'), JSON.stringify({ before: revision(before), after: revision(after), stamp, captures, errors }, null, 2));
} finally {
  await browser.close();
}
