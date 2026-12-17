#!/usr/bin/env node
// Compare normal desktop Profile editor interactions through real app pages
// and isolated local servers. All designs and the test account are disposable.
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
  out: { type: 'string', default: 'qa-artifacts/desktop-profile-editor' },
  width: { type: 'string', multiple: true },
  renderer: { type: 'string', multiple: true },
} });
assert(values.before, 'Pass --before with the exact clean baseline checkout.');
const before = resolve(values.before), after = resolve(values.after), output = resolve(values.out);
assert.notEqual(before, after, 'Baseline and candidate need separate checkouts');
const git = (checkout, args) => execFileSync('git', args, { cwd: checkout, encoding: 'utf8' }).trim();
const baseline = git(before, ['rev-parse', 'HEAD']), candidate = git(after, ['rev-parse', 'HEAD']);
for (const checkout of [before, after]) {
  assert.equal(git(checkout, ['status', '--porcelain', '--untracked-files=no']), '', 'Capture from committed source trees; ignored build outputs can remain');
}
const viewports = [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }].filter(v => !values.width || values.width.includes(String(v.width)));
const renderers = ['react', 'legacy'].filter(r => !values.renderer || values.renderer.includes(r));
assert(viewports.length > 0 && renderers.length > 0, 'Choose a requested desktop width and renderer');

const stamp = '2026-12-03T17:00:00Z';
const username = 'qa_grid_editor';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];

async function openProfileEditor({ server, contexts, viewport, label, renderer }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  contexts.push(context);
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
  await page.locator('#home-alias').fill('MARLOWE');
  await page.locator('#home-profile-tab').click();
  await expect(page.locator('#profile-panel-designs')).toBeVisible();
  return page;
}

async function shot(page, key, viewport, label, renderer) {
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

async function stored(page) {
  return page.evaluate(() => ({
    profiles: JSON.parse(localStorage.getItem('poorup.profiles.v1') || '[]'),
    active: localStorage.getItem('poorup.active-design.v1'),
  }));
}

async function expectEditorRenderer(target, label, renderer) {
  if (label === 'after' && renderer === 'react') await expect(target).toHaveAttribute('data-client-renderer', 'react');
  else await expect(target).not.toHaveAttribute('data-client-renderer', 'react');
}

async function verifyDraftCanvas({ page, viewport, label, renderer }) {
  const canvas = page.locator('#face-canvas');
  const library = page.locator('#profile-library-list');
  const draftTile = library.locator('.profile-library-tile.is-draft');
  const name = page.locator('#profile-name');
  const preview = page.locator('#profile-preview-name');
  const cell = (x, y) => canvas.locator(`[data-x="${x}"][data-y="${y}"]`);
  const color = (x, y) => cell(x, y).evaluate(node => node.style.backgroundColor);

  await expect(canvas.locator('.face-cell')).toHaveCount(64);
  await expect(canvas.locator('[tabindex="0"]')).toHaveCount(1);
  for (const root of [canvas, library]) await expectEditorRenderer(root, label, renderer);
  await expect(draftTile).toContainText('UNSAVED DRAFT · LIVE PREVIEW');
  await expect(draftTile).toContainText('UNTITLED DESIGN');
  await name.fill('night grid');
  await expect(preview).toHaveText('NIGHT GRID');
  await expect(draftTile).toContainText('NIGHT GRID');
  await page.locator('#profile-swatches [data-color="#286ea1"]').click();
  await expect(page.locator('#profile-color-picker')).toHaveValue('#286ea1');

  await page.locator('#face-clear-btn').click();
  await expect(page.locator('#profile-preview-av svg rect')).toHaveCount(0);
  await page.locator('#face-palette [data-ink="#f0d9ac"]').click();
  const first = await cell(0, 0).boundingBox(), fourth = await cell(3, 0).boundingBox();
  assert(first && fourth, 'paint cells visible on the real desktop canvas');
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(fourth.x + fourth.width / 2, fourth.y + fourth.height / 2, { steps: 3 });
  await page.mouse.up();
  assert.deepEqual(await Promise.all([0, 1, 2, 3].map(x => color(x, 0))), Array(4).fill('rgb(240, 217, 172)'));
  await cell(3, 0).focus();
  await page.keyboard.press('ArrowDown');
  await expect(cell(3, 1)).toBeFocused();
  await expect(cell(3, 1)).toHaveAttribute('tabindex', '0');
  await expect(canvas.locator('[tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press('Enter');
  assert.equal(await color(3, 1), 'rgb(240, 217, 172)');
  await expect(page.locator('#profile-preview-av svg rect')).toHaveCount(5);
  await shot(page, 'draft-painted', viewport, label, renderer);
}

async function verifyDraftSave({ page, viewport, label, renderer }) {
  const canvas = page.locator('#face-canvas');
  const name = page.locator('#profile-name');
  const save = page.locator('#profile-library-save-btn');
  const status = page.locator('#profile-save-status');
  const cell = (x, y) => canvas.locator(`[data-x="${x}"][data-y="${y}"]`);
  const color = (x, y) => cell(x, y).evaluate(node => node.style.backgroundColor);

  await page.locator('#face-tool-erase').click();
  await cell(3, 0).click();
  assert.equal(await color(3, 0), '');
  await expect(page.locator('#profile-preview-av svg rect')).toHaveCount(4);
  await page.locator('#profile-color-picker').fill('#153c65');
  await page.locator('#face-color-picker').fill('#64acbf');
  await expect(page.locator('#face-tool-paint')).toHaveClass(/is-active/);
  await expect(cell(3, 1)).toHaveAttribute('tabindex', '0');
  await cell(5, 2).focus();
  await page.keyboard.press(' ');
  assert.equal(await color(5, 2), 'rgb(100, 172, 191)');
  await shot(page, 'draft-custom-color-and-erase', viewport, label, renderer);

  await save.click();
  await expect(status).toHaveText('Saved "NIGHT GRID" as a new design.');
  await expect(page.locator('.profile-library-tile.is-draft')).toHaveCount(0);
  const firstDesign = (await stored(page)).profiles[0];
  assert.equal(firstDesign.designName, 'NIGHT GRID');
  assert.equal(firstDesign.color, '#153c65');
  assert.equal(firstDesign.avatarGrid[0][3], null);
  assert.equal(firstDesign.avatarGrid[2][5], '#64acbf');
  assert.equal((await stored(page)).active, firstDesign.id);
  const tile = design => page.locator('.profile-library-tile').filter({ has: page.getByText(design, { exact: true }) });
  await expect(tile('NIGHT GRID')).toHaveClass(/is-active.*is-editing/);
  await shot(page, 'saved-active-design', viewport, label, renderer);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
  await page.locator('#open-profile-btn').click();
  await expect(name).toHaveValue('NIGHT GRID');
  assert.equal(await color(5, 2), 'rgb(100, 172, 191)');
  await name.fill('discard me');
  await page.locator('#profile-cancel-btn').click();
  await expect(page.locator('#view-home')).toBeVisible();
  assert.equal((await stored(page)).profiles[0].designName, 'NIGHT GRID');
  await page.locator('#home-profile-tab').click();
  await expect(name).toHaveValue('NIGHT GRID');
}

async function verifyDesignLibrary({ page, viewport, label, renderer }) {
  const name = page.locator('#profile-name');
  const newDesign = page.locator('#profile-library-new-btn');
  const save = page.locator('#profile-library-save-btn');
  const status = page.locator('#profile-save-status');
  const modal = page.locator('#confirm-modal');
  const tile = design => page.locator('.profile-library-tile').filter({ has: page.getByText(design, { exact: true }) });

  await newDesign.click();
  await name.fill('empty face');
  await page.locator('#face-clear-btn').click();
  await expect(page.locator('#profile-preview-av svg rect')).toHaveCount(0);
  await save.click();
  await expect(status).toHaveText('Saved "EMPTY FACE" as a new design.');
  const secondDesign = (await stored(page)).profiles[1];
  assert(secondDesign.avatarGrid.flat().some(Boolean), 'saving a blank face uses the built-in fallback');
  await expect(tile('EMPTY FACE')).toHaveClass(/is-active.*is-editing/);
  await shot(page, 'saved-blank-face-fallback', viewport, label, renderer);

  await tile('NIGHT GRID').locator('[data-profile-select]').click();
  await expect(tile('NIGHT GRID').locator('[data-profile-select]')).toHaveAttribute('aria-pressed', 'true');
  await expect(tile('EMPTY FACE')).toHaveClass(/is-editing/);
  await tile('NIGHT GRID').locator('[data-profile-delete]').click();
  await expect(modal).toBeVisible();
  await expect(modal).toContainText('Delete “NIGHT GRID”? This cannot be undone.');
  await expect(page.locator('#confirm-cancel')).toBeFocused();
  await shot(page, 'delete-saved-design-confirmation', viewport, label, renderer);
  await page.locator('#confirm-cancel').click();
  await expect(modal).toBeHidden();
  assert.equal((await stored(page)).profiles.length, 2);
  await tile('NIGHT GRID').locator('[data-profile-delete]').click();
  await page.locator('#confirm-accept').click();
  await expect(modal).toBeHidden();
  await expect(tile('NIGHT GRID')).toHaveCount(0);
  assert.equal((await stored(page)).active, secondDesign.id);
  await expect(tile('EMPTY FACE').locator('[data-profile-select]')).toHaveAttribute('aria-pressed', 'true');
  await shot(page, 'library-after-active-design-deleted', viewport, label, renderer);

  for (const design of ['COBALT DOG', 'LOBBY FOX', 'HEART TILE']) {
    await newDesign.click();
    await name.fill(design);
    await save.click();
    await expect(status).toHaveText(`Saved "${design}" as a new design.`);
  }
  await expect(save).toBeDisabled();
  await expect(newDesign).toBeDisabled();
  await expect(newDesign).toHaveText('MAX 4 DESIGNS');
  assert.equal((await stored(page)).profiles.length, 4);
  await shot(page, 'library-at-four-design-limit', viewport, label, renderer);

  await page.locator('#profile-delete-btn').click();
  await expect(modal).toContainText('Delete “HEART TILE”?');
  await page.locator('#confirm-accept').click();
  await expect(page.locator('#view-home')).toBeVisible();
  assert.deepEqual((await stored(page)).profiles.map(design => design.designName), ['EMPTY FACE', 'COBALT DOG', 'LOBBY FOX']);
  assert.equal((await stored(page)).active, secondDesign.id);
  await page.locator('#home-profile-tab').click();
  await expect(page.locator('#profile-hero-name')).toBeFocused();
  const designs = page.locator('#profile-tab-designs'), history = page.locator('#profile-tab-history');
  await designs.focus();
  await expect(designs).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(history).toBeFocused();
  await expect(history).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(designs).toBeFocused();
  await expect(page.locator('#profile-panel-designs')).toBeVisible();
  return secondDesign;
}

async function accountAppearance(page) {
  return page.evaluate(async () => {
    const response = await fetch('/account/session', { credentials: 'include' });
    if (!response.ok) return null;
    const { account } = await response.json();
    return account && { username: account.username, color: account.color, avatarGrid: account.avatarGrid };
  });
}

async function waitForProfileWrite(page) {
  return page.waitForResponse(response => new URL(response.url()).pathname === '/account/profile' && response.request().method() === 'POST' && response.ok());
}

async function verifySignedInDesign({ page, username, viewport, label, renderer }) {
  await page.locator('#profile-tab-account').click();
  await page.locator('#account-register-btn').click();
  await page.locator('#account-username-input').fill(username);
  await page.locator('#account-display-input').fill('MARLOWE');
  await page.locator('#account-password-input').fill('QA Desktop Fixture Only 23');
  await expect(page.locator('#account-username-status')).toContainText('Username is available');
  await page.locator('#account-form button[type=submit]').click();
  await expect(page.locator('#account-signed-state')).toBeVisible();
  const toast = page.locator('#toast-stack .parlor-toast', { hasText: 'Account created.' });
  await toast.getByRole('button', { name: 'Dismiss notification' }).click();
  const cookieAppearance = () => accountAppearance(page);
  await expect.poll(cookieAppearance).toMatchObject({ username });
  await page.locator('#profile-tab-designs').click();
  await page.locator('#profile-library-new-btn').click();
  await page.locator('#profile-name').fill('ACCOUNT FACE');
  await page.locator('#profile-color-picker').fill('#49789a');
  await page.locator('#face-clear-btn').click();
  await page.locator('#face-color-picker').fill('#5c2277');
  await page.locator('#face-canvas [data-x="4"][data-y="2"]').click();
  const faceWrite = waitForProfileWrite(page);
  await page.locator('#profile-library-save-btn').click();
  const response = await faceWrite;
  assert.deepEqual(Object.keys(response.request().postDataJSON()).sort(), ['avatarGrid', 'color']);
  await expect(page.locator('#profile-save-status')).toHaveText('Saved "ACCOUNT FACE" as a new design.');
  const savedAccountDesign = (await stored(page)).profiles.find(design => design.designName === 'ACCOUNT FACE');
  assert.equal(savedAccountDesign.avatarGrid[2][4], '#5c2277');
  await expect.poll(cookieAppearance).toMatchObject({ username, color: '#49789a', avatarGrid: savedAccountDesign.avatarGrid });
  await expect(page.locator('#profile-hero-state')).toContainText('ACCOUNT PLAYER');
  await shot(page, 'signed-in-design-synced', viewport, label, renderer);
}

async function run(checkout, label, viewport, renderer) {
  const server = await serverFixture({ checkout });
  const contexts = [];
  const options = { server, contexts, viewport, label, renderer };
  try {
    const page = await openProfileEditor(options);
    await verifyDraftCanvas({ page, viewport, label, renderer });
    await verifyDraftSave({ page, viewport, label, renderer });
    await verifyDesignLibrary({ page, viewport, label, renderer });
    const accountPage = await openProfileEditor(options);
    await verifySignedInDesign({ page: accountPage, username, viewport, label, renderer });
    console.log(`PASS ${label} ${renderer} ${viewport.width}x${viewport.height}: pointer and keyboard painting, chosen ink, save/reload/cancel, blank fallback, select/delete/cap, keyboard profile tabs, signed-in face persistence`);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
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
  assert.equal(git(before, ['rev-parse', 'HEAD']), baseline);
  assert.equal(git(after, ['rev-parse', 'HEAD']), candidate);
  await writeFile(join(output, 'profile-coverage.json'), JSON.stringify({
    before: baseline, after: candidate, fixture: 'synthetic local profiles and disposable account on loopback',
    browser: 'Chromium', browserVersion: browser.version(), day: stamp, captures, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
