#!/usr/bin/env node
// Normal browser entry against a disposable loopback-only server. Fresh
// fixture credentials belong only to the fixture and are never captured.
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect as baseExpect } from '@playwright/test';

const expect = baseExpect.configure({ timeout: 15_000 });
const checkoutRoot = fileURLToPath(new URL('../..', import.meta.url));
const safeLoopback = fileURLToPath(new URL('./loopback-only.mjs', import.meta.url));
const baseline = process.env.POORUP_MAINTENANCE_UI_BASELINE;
const output = process.env.POORUP_MAINTENANCE_UI_EVIDENCE;
const widths = process.env.POORUP_MAINTENANCE_UI_WIDTH ? [Number(process.env.POORUP_MAINTENANCE_UI_WIDTH)] : [1920,2560];
const modes = (process.env.POORUP_MAINTENANCE_UI_MODES || 'react,legacy').split(',');
assert(widths.every(width => width === 1920 || width === 2560));
assert(modes.every(mode => ['react','legacy'].includes(mode)));

async function isolatedParlor(checkout = checkoutRoot, { withOperator = true } = {}) {
  const temp = await mkdtemp(resolve(tmpdir(), 'poorup-maint-ui-'));
  const password = withOperator ? 'desktop-fixture-' + randomBytes(18).toString('hex') : undefined;
  const token = 'desktop-fixture-' + randomBytes(24).toString('hex');
  // No parent POORUP_* environment, inherited app credentials or reused data.
  const env = {
    PATH: process.env.PATH, NODE_ENV: 'test', TZ: 'UTC', PORT: '0',
    POORUP_DATA_DIR: temp, POORUP_MAINTENANCE_TOKEN: token, POORUP_QA_DICE: '[2,3]',
    ...(password ? { POORUP_MAINTENANCE_PASSWORD: password } : {}),
  };
  const child = fork(resolve(checkout, 'server/server.js'), [], { cwd: checkout, env, execArgv: ['--import', safeLoopback], silent: true });
  const done = new Promise(finish => child.once('exit', finish));
  for (const stream of [child.stdout, child.stderr]) stream.resume();
  async function close() {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await done;
    await rm(temp, { recursive: true, force: true });
  }
  try {
    const address = await new Promise((ok, reject) => {
      const timeout = setTimeout(() => reject(new Error('Fixture did not bind')), 20000);
      child.on('message', data => {
        if (data.kind !== 'ready') return;
        clearTimeout(timeout);
        ok(data.address);
      });
      child.once('error', error => { clearTimeout(timeout); reject(error); });
      child.once('exit', () => { clearTimeout(timeout); reject(new Error('Fixture exited before ready')); });
    });
    assert.equal(address.address, '127.0.0.1');
    const origin = 'http://127.0.0.1:' + address.port;
    assert.equal((await fetch(origin + '/healthz', { signal: AbortSignal.timeout(3000) })).status, 200);
    async function release(body) {
      // Only a test-operator action against this owned ephemeral server.
      const res = await fetch(origin + '/internal/maintenance', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-poorup-maintenance-token': token },
        body: JSON.stringify(body), signal: AbortSignal.timeout(3000),
      });
      assert.equal(res.status, 200);
      const ack = await res.json();
      assert.equal(ack.success, true);
      assert.equal(ack.maintenance.mode, body.mode);
      if (typeof body.lockout === 'boolean') assert.equal(ack.maintenance.lockout, body.lockout);
      return ack.maintenance;
    }
    return { origin, password, release, close };
  } catch (error) {
    await close();
    throw error;
  }
}

function createOpenFixture({ browser, width, height, contexts, errors, snapshots }) {
  return async function openFixture(fixture, renderer, watchRetry = false) {
    const context = await browser.newContext({
      viewport: { width, height }, locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'UTC', serviceWorkers: 'block',
    });
    contexts.push(context);
    await context.route('**/*', route => new URL(route.request().url()).origin === fixture.origin ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on('pageerror', err => errors.push(err.message));
    if (watchRetry) page.on('websocket', ws => ws.on('framesent', ({ payload }) => {
      if (typeof payload === 'string' && /^42\d*\["get-maintenance-state"/.test(payload)) snapshots.push('get-maintenance-state');
    }));
    await page.goto(fixture.origin + '/?client=' + renderer);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    if (!watchRetry) await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    return page;
  };
}

async function startRoundAndDrain({ visitor, panel, chip, main, a, b, server, transitions, banner, capture, setPhase }) {
  await expect(visitor.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
  await expect(panel(visitor)).toBeHidden();
  await expect(chip(visitor)).toBeHidden();
  await expect(main(visitor)).not.toHaveAttribute('inert','');
  await a.locator('#home-alias').fill('ALEX');
  await a.locator('#open-create-btn').click();
  await a.locator('[data-vis=private]').click();
  await a.locator('#room-create-code').fill('MNT001');
  await expect(a.locator('#room-create-code-status')).toHaveText('READY');
  await a.locator('#room-create-btn').click();
  await a.locator('#setup-start-btn').click();
  await b.locator('#open-join-btn').click();
  await b.locator('#room-join').fill('MNT001');
  await b.locator('#join-nickname').fill('MORGAN');
  await b.locator('#join-room-submit').click();
  await b.locator('#setup-grid [data-app="1"]').click();
  await b.locator('#setup-start-btn').click();
  await expect(a.locator('#player-list')).toContainText('MORGAN');
  await a.locator('#lobby-start-btn').click();
  const roll = a.locator('#roll-btn').filter({ hasText: /roll dice/i });
  await expect(roll).toBeEnabled();

  setPhase('drain notice on visitor and live active-round banner');
  const drain = await server.release({ mode: 'draining', message: 'Scheduled desktop maintenance',
    releaseId: 'desktop-test', deadline: new Date(Date.now() + 300_000).toISOString() });
  assert.equal(drain.activeRounds, 1);
  transitions.push(drain.mode);
  await expect(panel(visitor)).toBeVisible();
  await expect(panel(visitor)).toHaveAttribute('data-maintenance-kind','window');
  await expect(panel(visitor)).toContainText('ACTIVE ROUNDS: 1');
  await expect(panel(visitor)).toContainText('RELEASE desktop-test');
  await expect(main(visitor)).toHaveAttribute('inert','');
  await expect(visitor.locator('#maintenance-home-title')).toBeFocused();
  await expect(visitor.locator('[data-operator-disclosure]')).toBeHidden();
  await expect(banner(a)).toBeVisible();
  await expect(banner(a)).toContainText('CURRENT ROUNDS CONTINUE');
  await expect(banner(b)).toContainText('ACTIVE ROUNDS: 1');
  await capture(visitor, 'visitor-drain-window', '#maintenance-home');
  await capture(a, 'live-table-drain-banner', '#maintenance-game');
  await roll.click();
  await expect.poll(() => a.evaluate(async () => {
    const { state } = await import('/clientState.js');
    return { position: state.players[0]?.pos, offer: state.pendingBuyTile, busy: Boolean(state.presentationBusy) };
  })).toEqual({ position: 5, offer: 5, busy: false });
  await expect(a.locator('#choice-buy:visible,#hud-choice-buy:visible').first()).toBeVisible();
}

async function verifyOperatorLockout({ server, transitions, panel, visitor, main, form, capture, snapshots, chip, banner, a, setPhase }) {
  setPhase('lockout, one real Retry and native keyboard disclosure');
  const locked = await server.release({ mode: 'maintenance', lockout: true, message: 'Back after the update', releaseId: 'desktop-lock' });
  transitions.push(locked.mode + ':lockout');
  await expect(panel(visitor)).toHaveAttribute('data-maintenance-kind','lockout');
  await expect(panel(visitor)).toContainText('Back after the update');
  await expect(main(visitor)).toHaveAttribute('inert','');
  const title = visitor.locator('#maintenance-home-title');
  const retry = visitor.locator('[data-maintenance-retry]');
  const disclosure = visitor.locator('[data-operator-disclosure]');
  const toggle = visitor.locator('[data-operator-toggle]');
  const password = visitor.getByLabel('Operator password');
  const submit = visitor.locator('[data-operator-submit]');
  const announce = visitor.locator('[data-operator-status]');
  await expect(title).toBeFocused();
  await expect(toggle).toBeVisible();
  await expect(form(visitor)).toBeHidden();
  await capture(visitor, 'visitor-lockout', '#maintenance-home');
  await visitor.keyboard.press('Tab');
  await expect(retry).toBeFocused();
  const retryAt = snapshots.length;
  await visitor.keyboard.press('Enter');
  await expect.poll(() => snapshots.length - retryAt).toBe(1);
  await expect(retry).toBeEnabled();
  await expect(retry).not.toHaveAttribute('aria-busy','true');
  await visitor.keyboard.press('Tab');
  await expect(toggle).toBeFocused();
  await visitor.keyboard.press('Enter');
  await expect(disclosure).toHaveJSProperty('open', true);
  await expect(password).toBeFocused();

  setPhase('normal operator form validation with disposable credentials');
  await password.press('Enter');
  await expect(announce).toHaveText('Enter the operator password.');
  await visitor.getByRole('button',{name:'SHOW',exact:true}).click();
  await expect(password).toHaveAttribute('type','text');
  await visitor.getByRole('button',{name:'HIDE',exact:true}).click();
  await expect(password).toHaveAttribute('type','password');
  await password.fill('deliberately-incorrect-fixture-value');
  await password.press('Enter');
  await expect(announce).toHaveText('Sign-in failed. Check the password and try again.');
  await expect(announce).toHaveAttribute('role','alert');
  await expect(password).toHaveValue('');
  await expect(password).toBeFocused();
  await expect(submit).toBeEnabled();
  await capture(visitor, 'operator-credential-refused', '#maintenance-home');

  setPhase('normal local operator signs in through the form, then signs out');
  await password.fill(server.password);
  await password.press('Enter');
  await expect(panel(visitor)).toBeHidden();
  await expect(chip(visitor)).toBeVisible();
  await expect(main(visitor)).not.toHaveAttribute('inert','');
  await expect(main(visitor)).toBeFocused();
  await expect(password).toHaveValue('');
  const ctx = visitor.context();
  const cookie = (await ctx.cookies()).find(value => value.name === 'poorup_operator');
  assert.ok(cookie?.httpOnly && cookie.sameSite === 'Strict', 'operator access stays in the server-issued HttpOnly cookie');
  assert.equal(await visitor.evaluate(() => document.cookie.includes('poorup_operator')), false);
  await capture(visitor, 'operator-open-site', '#operator-chip');
  await chip(visitor).getByRole('button',{name:'Sign out of operator mode'}).click();
  await expect(panel(visitor)).toBeVisible();
  await expect(chip(visitor)).toBeHidden();
  assert.ok(!(await ctx.cookies()).some(value => value.name === 'poorup_operator'));
  await expect(main(visitor)).toHaveAttribute('inert','');
  const reopened = await server.release({ mode: 'normal' });
  transitions.push(reopened.mode);
  await expect(panel(visitor)).toBeHidden();
  await expect(main(visitor)).not.toHaveAttribute('inert','');
  await expect(banner(a)).toBeHidden();
  await expect(chip(visitor)).toBeHidden();
}

async function verifyUnavailableOperator({ checkout, openFixture, mode, panel, form, capture, setPhase }) {
  setPhase('real server with no configured operator access');
  const without = await isolatedParlor(checkout, { withOperator: false });
  try {
    await without.release({ mode: 'maintenance', lockout: true, message: 'Offline for maintenance', releaseId: 'no-operator' });
    const p = await openFixture(without, mode, true);
    await expect(panel(p)).toBeVisible();
    await expect(panel(p)).toContainText('Operator sign-in is not available on this server.');
    await expect(form(p)).toBeHidden();
    await expect(p.locator('[data-maintenance-retry]')).toBeEnabled();
    await capture(p, 'visitor-no-operator-available', '#maintenance-home');
    await p.context().close();
  } finally { await without.close(); }
}

async function run(browser, { checkout, revision, width, mode }) {
  const height = width === 1920 ? 1080 : 1440;
  const server = await isolatedParlor(checkout);
  const contexts = [];
  const errors = [];
  const images = [];
  const transitions = [];
  const snapshots = [];
  const directory = `${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output, directory), { recursive: true });
  let phase = 'entry';
  const panel = page => page.locator('#maintenance-home');
  const banner = page => page.locator('#maintenance-game');
  const main = page => page.locator('#home-main');
  const chip = page => page.locator('#operator-chip');
  const form = page => page.locator('[data-operator-form]');

  async function capture(page, label, selector) {
    if (!output) return;
    const target = page.locator(selector);
    await expect(target).toBeVisible();
    await page.mouse.move(0,0);
    const semantic = await target.evaluate(async el => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const r = el.getBoundingClientRect();
      return { bounds: [r.x, r.y, r.width, r.height], text: el.innerText,
        focus: document.activeElement?.id, role: el.getAttribute('role') };
    });
    const data = await page.screenshot({ animations: 'disabled', caret: 'hide' });
    const file = `${directory}/${label}.png`;
    await writeFile(resolve(output, file), data);
    images.push({ width, height, mode, label, semantic, file, sha256: createHash('sha256').update(data).digest('hex') });
  }

  const openFixture = createOpenFixture({ browser, width, height, contexts, errors, snapshots });

  try {
    const a = await openFixture(server, mode);
    const b = await openFixture(server, mode === 'react' ? 'legacy' : 'react');
    const visitor = await openFixture(server, mode, true);
    await startRoundAndDrain({ visitor, panel, chip, main, a, b, server, transitions, banner, capture, setPhase: value => { phase = value; } });
    phase = 'plain maintenance has no operator form';
    const plain = await server.release({ mode: 'maintenance', lockout: false, message: 'Applying the desktop update', releaseId: 'desktop-test' });
    transitions.push(plain.mode);
    await expect(panel(visitor)).toContainText('Applying the desktop update');
    await expect(form(visitor)).toBeHidden();
    await capture(visitor, 'visitor-plain-maintenance', '#maintenance-home');
    await server.release({ mode: 'normal' });
    await expect(panel(visitor)).toBeHidden();
    await expect(main(visitor)).not.toHaveAttribute('inert','');

    await verifyOperatorLockout({ server, transitions, panel, visitor, main, form, capture, snapshots, chip, banner, a, setPhase: value => { phase = value; } });
    await verifyUnavailableOperator({ checkout, openFixture, mode, panel, form, capture, setPhase: value => { phase = value; } });

    assert.deepEqual(errors, [], 'no app errors during the maintenance UI workflow');
    return { behavior: { transitions, drainRoundContinued: true, realRetry: true, credentialCleared: true,
      disclosureKeyboardFocus: true, signInAndOut: true, operatorAvailability404: true }, images };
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
        assert.equal(before.images.length, after.images.length);
        for (const [i, image] of after.images.entries()) {
          const prior = before.images[i];
          assert.equal(image.label, prior.label);
          assert.deepEqual(image.semantic, prior.semantic);
          if (image.sha256 !== prior.sha256) variants.push(image.label);
        }
      }
      comparisons.push({ width, mode, before, after, variants });
      console.log(width, mode, 'live maintenance UX passed;', after.images.length, 'before/after states, PNG differences:', variants.join(',') || 'none');
    }
    if (output) await writeFile(resolve(output, 'maintenance-' + width + '.json'), JSON.stringify(comparisons, null, 2) + '\n');
  }
} finally {
  await browser.close();
}
