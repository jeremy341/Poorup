#!/usr/bin/env node
// Compare setup and lobby controls through two real local guest seats.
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
  out: { type: 'string', default: 'qa-artifacts/desktop-lobby-controls' },
  width: { type: 'string', multiple: true },
  renderer: { type: 'string', multiple: true },
} });
assert(values.before, 'Pass --before with the exact clean baseline checkout.');
const before = resolve(values.before), after = resolve(values.after), output = resolve(values.out);
assert.notEqual(before, after, 'Baseline and candidate need separate checkouts');
const revision = checkout => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: checkout, encoding: 'utf8' }).trim();
const baseline = revision(before), candidate = revision(after);
for (const checkout of [before, after]) {
  const clean = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: checkout, encoding: 'utf8' });
  assert.equal(clean.trim(), '', 'Capture from committed source trees; ignored build outputs can remain');
}
const viewports = [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }].filter(v => !values.width || values.width.includes(String(v.width)));
const renderers = ['react', 'legacy'].filter(r => !values.renderer || values.renderer.includes(r));
assert(viewports.length > 0 && renderers.length > 0, 'Choose a requested desktop width and renderer');

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const captures = [];
const errors = [];
const stamp = '2026-12-02T18:09:00Z';
const code = 'TSLOBB';

async function run(checkout, label, viewport, renderer) {
  const server = await serverFixture({ checkout });
  const contexts = [];
  async function pageFor(alias, { packets = [], customDesign = false } = {}) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
    contexts.push(context);
    if (customDesign) {
      // A local saved design without a published active choice still takes
      // the normal first-table route. Use a fabricated profile, not an account.
      await context.addInitScript(() => {
        if (window.location.protocol !== 'http:') return;
        const avatarGrid = Array.from({ length: 8 }, (_, y) => Array.from(
          { length: 8 }, (_, x) => (x + y) % 2 ? '#6aa6a5' : '#173246',
        ));
        localStorage.setItem('poorup.profiles.v1', JSON.stringify([{
          id: 'pf_qachecker', designName: 'CHECKER', color: '#6aa6a5', avatarGrid,
        }]));
      });
    }
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === server.url ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(stamp));
    page.on('pageerror', err => errors.push({ label, viewport, renderer, alias, error: err.message }));
    page.on('websocket', socket => socket.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string' || !/^42\d*\[/.test(payload)) return;
      const [event, data] = JSON.parse(payload.slice(payload.indexOf('[')));
      if (event === 'set-setting') packets.push(data);
    }));
    await page.goto(server.url + '/?client=' + renderer, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
    await page.locator('#home-alias').fill(alias);
    return page;
  }
  async function shot(page, key) {
    const file = `${viewport.width}x${viewport.height}-${renderer}-${label}-${key}.png`;
    await page.bringToFront();
    await page.mouse.move(1, viewport.height - 1);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].filter(img => img.complete && img.naturalWidth).map(img => img.decode().catch(() => undefined)));
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    });
    await page.screenshot({ path: join(output, file), animations: 'disabled', caret: 'hide' });
    captures.push({ ...viewport, label, renderer, state: key, file });
  }
  const rail = page => page.locator('#lobby-settings-body');
  const field = (page, setting) => rail(page).locator(`[data-setting="${setting}"]`);
  const start = page => page.locator('#lobby-start-btn');
  const seatCount = page => page.locator('#player-list [data-player-id]');
  const seatStep = (page, key, delta) => rail(page).locator(`[data-step="${key}"][data-dir="${delta}"]`);
  const seatValue = (page, key) => seatStep(page, key, -1).locator('..').locator('.stepper-val');
  try {
    const packets = [];
    const host = await pageFor('ALEX', { packets });
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis="private"]').click();
    await host.locator('#room-create-name').fill('Parity table');
    await host.locator('#room-create-code').fill(code);
    await host.locator('#room-create-btn').click();
    await expect(host.locator('#setup-wrap')).toBeVisible();
    await expect(host.locator('#topnav-turn-label')).toHaveText('SETUP');
    await expect(host.locator('#setup-active-card')).toContainText('ACTIVE DESIGN');
    await expect(start(host)).toBeDisabled();
    await expect(start(host)).toHaveText('Finish Setup First');
    await expect(field(host, 'boardVariant')).toBeDisabled();
    await shot(host, 'setup-presets');

    await host.locator('#setup-tab-custom').click();
    await expect(host.locator('#setup-tab-custom')).toHaveAttribute('aria-selected', 'true');
    await expect(host.locator('#setup-grid')).toContainText('No custom designs yet.');
    await shot(host, 'setup-custom-empty');
    await host.locator('#setup-tab-preset').click();
    await expect(host.locator('#setup-tab-preset')).toHaveAttribute('aria-selected', 'true');
    await host.locator('#setup-grid [data-app="1"]').click();
    await expect(host.locator('#setup-active-card')).toContainText('THIS TABLE ONLY');
    await expect(host.locator('#setup-reset-btn')).toBeVisible();
    await expect(host.locator('#setup-make-active-btn')).toBeVisible();
    await shot(host, 'setup-table-only');
    await host.locator('#setup-reset-btn').click();
    await expect(host.locator('#setup-active-card')).not.toContainText('THIS TABLE ONLY');
    await expect(host.locator('#setup-start-btn')).toBeEnabled();
    await host.locator('#setup-grid [data-app="2"]').click();
    await host.locator('#setup-make-active-btn').click();
    await expect(host.locator('#setup-active-card')).not.toContainText('THIS TABLE ONLY');
    await expect(host.locator('#setup-reset-btn')).toBeHidden();
    await expect(host.locator('#setup-start-btn')).toBeEnabled();
    assert.equal(await host.evaluate(() => localStorage.getItem('poorup.active-design.v1')), '2');
    await shot(host, 'setup-promoted');
    await host.locator('#setup-start-btn').click();
    await expect(host.locator('#setup-wrap')).toBeHidden();
    await expect(start(host)).toBeEnabled();

    const guest = await pageFor('MORGAN');
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill(code);
    await guest.locator('#join-nickname').fill('MORGAN');
    await guest.locator('#join-room-submit').click();
    await expect(guest.locator('#setup-wrap')).toBeVisible();
    await expect(guest.locator('#setup-start-btn')).toBeEnabled();
    await expect(guest.locator('#setup-grid [data-app="2"]')).toBeDisabled();
    await expect(guest.locator('#setup-grid [data-app="2"]')).toContainText('TAKEN');
    await shot(guest, 'setup-guest-taken-choice');
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(guest.locator('#setup-wrap')).toBeHidden();
    await expect(host.locator('#topnav-online')).toHaveText('2 ONLINE');
    await expect(seatCount(host)).toHaveCount(2);
    await expect(seatCount(guest)).toHaveCount(2);
    await expect(field(host, 'rulesProfile')).toHaveValue('standard');
    await expect(field(host, 'boardVariant')).toHaveValue('standard-40');
    await expect(start(guest)).toBeDisabled();
    await expect(start(guest)).toHaveText('Host Starts Round');
    await expect(rail(guest)).toContainText('HOST CONTROLS THIS TABLE');
    await expect(field(guest, 'rulesProfile')).toBeDisabled();
    await expect(seatStep(guest, 'maxPlayers', 1)).toBeDisabled();
    await shot(host, 'host-standard');
    await shot(guest, 'guest-locked-standard');

    // The existing interactive controls broadcast to the independent guest, so
    // checking the peer verifies these are not only local optimistic edits.
    await field(host, 'rulesProfile').selectOption('advanced');
    await expect(field(guest, 'rulesProfile')).toHaveValue('advanced');
    await field(host, 'boardVariant').selectOption('metro-52');
    await expect(field(guest, 'boardVariant')).toHaveValue('metro-52');
    const max = Number(await seatValue(host, 'maxPlayers').textContent());
    await seatStep(host, 'maxPlayers', 1).click();
    await expect(seatValue(guest, 'maxPlayers')).toHaveText(String(max + 1));
    await seatStep(host, 'bots', 1).click();
    await expect(seatValue(guest, 'bots')).toHaveText('1');
    await expect(seatCount(guest)).toHaveCount(3);
    await seatStep(host, 'bots', -1).click();
    await expect(seatValue(guest, 'bots')).toHaveText('0');
    await expect(seatCount(guest)).toHaveCount(2);
    await field(host, 'startingCash').selectOption('2500');
    await expect(field(guest, 'startingCash')).toHaveValue('2500');

    const auctionWasOn = await field(host, 'auction').getAttribute('aria-pressed') === 'true';
    await field(host, 'auction').click();
    await expect(field(guest, 'auction')).toHaveAttribute('aria-pressed', String(!auctionWasOn));
    await field(host, 'botBrain').selectOption('no-ai');
    await expect(field(guest, 'botBrain')).toHaveValue('no-ai');
    await field(host, 'marketComplexity').selectOption('derivatives');
    await expect(field(guest, 'marketComplexity')).toHaveValue('derivatives');
    for (const page of [host, guest]) await rail(page).evaluate(node => { node.scrollTop = 0; });
    await shot(host, 'host-metro-settings');
    await shot(guest, 'guest-locked-metro-settings');
    await rail(host).evaluate(node => { node.scrollTop = node.scrollHeight; });
    await shot(host, 'host-advanced-controls');

    await start(host).click();
    await expect(host.locator('#right-rail-lobby')).toBeHidden();
    await expect(guest.locator('#right-rail-lobby')).toBeHidden();
    await expect(host.locator('#right-rail-game')).toBeVisible();
    await expect(guest.locator('#right-rail-game')).toBeVisible();
    await expect(host.locator('#roll-btn')).toBeVisible();
    await expect(host.locator('#player-list [data-player-id]').first()).toContainText('$2,500');
    await expect(guest.locator('#player-list [data-player-id]').first()).toContainText('$2,500');
    await expect(host.locator('#topnav-turn-label')).toHaveText('ALEX');
    assert.deepEqual(packets.filter(p => p.key === 'startingCash').map(p => p.value), [2500]);
    await shot(host, 'started-metro');

    const collector = await pageFor('CASEY', { customDesign: true });
    await collector.locator('#open-create-btn').click();
    await collector.locator('[data-vis="private"]').click();
    await collector.locator('#room-create-name').fill('Custom design fixture');
    await collector.locator('#room-create-code').fill('TSFACE');
    await collector.locator('#room-create-btn').click();
    await expect(collector.locator('#setup-wrap')).toBeVisible();
    await expect(collector.locator('#setup-start-btn')).toBeEnabled();
    await expect(collector.locator('#setup-tab-custom')).toHaveAttribute('aria-selected', 'true');
    const card = collector.locator('#setup-grid [data-app="pf_qachecker"]');
    await expect(card).toContainText('CHECKER');
    await expect(card).toContainText('ACTIVE DESIGN');
    await expect(collector.locator('#setup-active-card')).toContainText('CHECKER');
    await shot(collector, 'setup-saved-custom');
    await collector.locator('#setup-tab-preset').click();
    await collector.locator('#setup-grid [data-app="1"]').click();
    await expect(collector.locator('#setup-active-card')).toContainText('THIS TABLE ONLY');
    await collector.locator('#setup-tab-custom').click();
    await card.click();
    await expect(collector.locator('#setup-active-card')).toContainText('CHECKER');
    await expect(collector.locator('#setup-active-card')).not.toContainText('THIS TABLE ONLY');
    console.log(`PASS ${label} ${renderer} ${viewport.width}x${viewport.height}: preset/custom/override/active setup, taken guest appearance, host-only settings, guest replication, stepper seat changes, and authoritative start`);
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
  assert.equal(revision(before), baseline);
  assert.equal(revision(after), candidate);
  await writeFile(join(output, 'lobby-coverage.json'), JSON.stringify({ before: baseline, after: candidate, stamp, captures, errors }, null, 2));
} finally {
  await browser.close();
}
