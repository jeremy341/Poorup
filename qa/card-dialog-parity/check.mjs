import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { expect as baseExpect } from '@playwright/test';

const expect = baseExpect.configure({ timeout: 15_000 });
assert.ok(process.argv[2], 'Pass the unchanged main checkout with installed dependencies.');
const original = resolve(process.argv[2]);
const candidate = fileURLToPath(new URL('../..', import.meta.url));
const hook = fileURLToPath(new URL('./loopback-child.mjs', import.meta.url));
const out = resolve(process.env.POORUP_CARD_EVIDENCE || 'qa-artifacts/card-dialog-parity');
await mkdir(out, { recursive: true });

async function server(repo, deck) {
  const data = await mkdtemp(resolve(tmpdir(), 'poorup-cards-'));
  const child = fork(resolve(repo, 'server/server.js'), [], {
    cwd: repo, execArgv: ['--import', hook], silent: true,
    env: { PATH: process.env.PATH, NODE_ENV: 'test', TZ: 'UTC', PORT: '0',
      POORUP_DATA_DIR: data, POORUP_LIVE_ROUND_RECOVERY: 'false', POORUP_TEST_DECK: deck },
  });
  const died = new Promise(done => child.once('exit', done));
  const close = async () => { if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL"); await died; await rm(data, { force: true, recursive: true }); };
  try {
    const port = await new Promise((ok, no) => {
      const t = setTimeout(() => no(new Error('Loopback server did not start')), 20_000);
      child.once('message', data => { clearTimeout(t); ok(data.port); });
      child.once('exit', code => { clearTimeout(t); no(new Error(`Fixture exited: ${code}`)); });
    });
    const url = `http://127.0.0.1:${port}/`;
    assert.equal((await fetch(new URL('healthz', url), { signal: AbortSignal.timeout(3000) })).status, 200);
    return { url, close };
  } catch (error) { await close(); throw error; }
}

const errors = [];
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const snapshots = [];
async function journey(repo, mode, viewport, deck) {
  const instance = await server(repo, deck);
  const a = await browser.newContext({ viewport, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  const b = await browser.newContext({ viewport, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  async function seat(context) {
    await context.route('**/*', route => new URL(route.request().url()).origin === new URL(instance.url).origin ? route.continue() : route.abort());
    const p = await context.newPage(), wire = { reveals: [], retires: 0 };
    p.on('pageerror', e => errors.push(e.message));
    p.on('websocket', ws => {
      ws.on('framereceived', ({payload}) => { if (typeof payload === 'string' && payload.startsWith('42["card-reveal",')) wire.reveals.push(JSON.parse(payload.slice(2))[1]); });
      ws.on('framesent', ({payload}) => { if (typeof payload === 'string' && /^42\d*\["declare-bankruptcy"/.test(payload)) wire.retires++; });
    });
    await p.goto(instance.url + (mode === 'react' ? '?client=react' : ''));
    await expect(p.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    if (mode === 'react') await expect(p.locator('html')).toHaveAttribute('data-poorup-client', 'react');
    return [p, wire];
  }
  async function capture(page, id, label) {
    const node = page.locator(id);
    await expect(node).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    return node.screenshot({ animations: 'disabled', path: resolve(out, `${viewport.width}-${mode}-${label}.png`) });
  }
  try {
    const [host, hostWire] = await seat(a), [guest, guestWire] = await seat(b);
    await host.locator('#home-alias').fill('JUNE');
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis=private]').click();
    await host.locator('#room-create-code').fill('DIALAA');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();
    await guest.locator('#home-alias').fill('ELI'); await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill('DIALAA'); await guest.locator('#join-nickname').fill('ELI');
    await guest.locator('#join-room-submit').click(); await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await host.locator('#player-list').getByRole('button', { name: /ELI/i }).waitFor();
    await host.locator('#lobby-start-btn').click();
    const modal = guest.locator('#bankruptcy-modal'), safe = guest.locator('#bank-retire-cancel');
    const exit = guest.locator('#game-retire-btn'), confirm = guest.locator('#bank-retire-confirm');
    await exit.click(); await expect(safe).toBeFocused();
    if (mode === 'react') await expect(guest.locator('#bankruptcy-card')).toHaveAttribute('data-client-renderer', 'react');
    const review = await capture(guest, '#bankruptcy-card', 'review');
    await confirm.click(); await expect(safe).toBeFocused();
    await expect(confirm).toHaveText('Confirm Retire');
    const armed = await capture(guest, '#bankruptcy-card', 'armed');
    await guest.keyboard.press('Escape');
    await expect(modal).toBeHidden(); await expect(exit).toBeFocused(); assert.equal(guestWire.retires, 0);
    await host.locator('#roll-btn').filter({ hasText: /roll dice/i }).click();
    await expect.poll(() => hostWire.reveals.length).toBe(1);
    await expect(host.locator('#card-reveal article')).toHaveAttribute('data-deck', deck);
    await expect(host.locator('#card-reveal-title')).toHaveText(hostWire.reveals[0].text);
    await expect(host.locator('#card-reveal-ok')).toBeFocused();
    if (mode === 'react') await expect(host.locator('#card-reveal')).toHaveAttribute('data-client-renderer', 'react');
    const reveal = await capture(host, '#card-reveal', deck);
    await host.keyboard.press('Enter'); await expect(host.locator('#card-modal')).toBeHidden();
    await exit.click(); await confirm.click(); assert.equal(guestWire.retires, 0);
    await confirm.click(); await expect(host.locator('#gameover-modal')).toBeVisible();
    await expect(guest.locator('#gameover-modal')).toBeVisible(); assert.equal(guestWire.retires, 1);
    return { review, armed, reveal };
  } finally { await Promise.all([a.close(), b.close()]); await instance.close(); }
}

try {
  for (const [width, height, deck] of [[1920,1080,'chance'],[2560,1440,'chest']]) {
    const viewport = {width,height};
    const before = await journey(original,'legacy',viewport,deck);
    const after = await journey(candidate,'react',viewport,deck);
    for (const [key, png] of Object.entries(before)) {
      assert.ok(png.equals(after[key]), `${width} × ${height} ${key}: visual parity failed`);
    }
    snapshots.push({viewport, deck, sameImages: ['review','armed','reveal'], liveRetireConfirmed: true});
    console.log(JSON.stringify(snapshots.at(-1)));
  }
  assert.deepEqual(errors, []);
  await writeFile(resolve(out,'results.json'), JSON.stringify({snapshots,errors},null,2));
} finally { await browser.close(); }
