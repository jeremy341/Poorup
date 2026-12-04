#!/usr/bin/env node
// Disposable rankings records use the real account store and loopback Socket.IO.
// The stock in-table modal has no visible launcher at this revision; only its
// activation is a fixture call. Its rendering, requests and close are real.
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, expect as baseExpect } from '@playwright/test';
import { repo } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const baseline = process.env.POORUP_RANKINGS_ENTRY_BASELINE;
const output = process.env.POORUP_RANKINGS_ENTRY_EVIDENCE;
const password = 'Disposable-local-rank-proof-2';
const roomCode = 'RNKS86';
const names = ['BRASS QUAY', 'SABLE CLOCK', 'EBONY REEF', 'MICA COURT', 'ALDER GATE', 'CLOVE CANAL',
  'IVORY MILL', 'ONYX HARBOR', 'LARCH PIER', 'BASALT LANE', 'NICKEL COVE', 'COPPER DUSK'];
const previous = '[data-ranking-page="-1"]', next = '[data-ranking-page="1"]';
const picker = '[data-ranking-metric]';
const winsPageOne = [...names.slice(0, 6), names[9], names[11], names[6], names[8]];
const pageWidths = process.env.POORUP_RANKINGS_ENTRY_WIDTH ? [Number(process.env.POORUP_RANKINGS_ENTRY_WIDTH)] : [1920, 2560];
assert(pageWidths.every(width => width === 1920 || width === 2560));

function handle(i) { return 'qa_rank_' + String(i + 1).padStart(2, '0'); }

async function seed(absoluteCheckout, dir) {
  const localImport = path => import(pathToFileURL(join(absoluteCheckout, path)));
  const { AccountStore } = await localImport('server/typed/accountStore.js');
  const { SocialStore } = await localImport('server/typed/socialStore.js');
  const store = new AccountStore(join(dir, 'accounts.json'));
  const playerIds = names.map((displayName, i) => {
    const result = store.register({ username: handle(i), displayName, password });
    assert.equal(result.success, true, result.error);
    return result.account.id;
  });
  const guest = { id: 'guest', name: 'SAMPLE GUEST', cash: 1000, properties: [] };
  for (const [i, accountId] of playerIds.entries()) {
    const player = { id: 'ranked', accountId, name: names[i], cash: 1800, properties: [] };
    for (let match = 0; match < 6; match++) {
      const completedAt = new Date(Date.now() - ((i % 2 ? 48 : 2) + match) * 86_400_000).toISOString();
      const rankWinner = match < Math.max(0, 6 - i);
      store.recordGameResults([{ ...player, rentCollected: match === 0 ? 12345 - 391 * i : 1 }, guest],
        rankWinner ? player.id : guest.id, { gameId: 'ranking_sample_' + i + '_' + match, completedAt, roomVisibility: 'public' });
    }
  }
  const social = new SocialStore(join(dir, 'social.json'));
  const friend = social.requestFriend(playerIds[0], playerIds.at(-1));
  assert.equal(friend.success, true);
  assert.equal(social.respondFriend(playerIds.at(-1), friend.friendship.id, true).success, true);
}

async function start(checkout) {
  const dir = await mkdtemp(join(tmpdir(), 'poorup-rankings-entry-'));
  let child;
  let stopped;
  let logs = '';
  async function close() {
    try {
      if (child) {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
        await stopped;
      }
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
  try {
    await seed(checkout, dir);
    const hook = fileURLToPath(new URL('./loopback-only.mjs', import.meta.url));
    child = fork(join(checkout, 'server/server.js'), [], {
      cwd: checkout, env: { PATH: process.env.PATH, NODE_ENV: 'test', TZ: 'UTC', PORT: '0',
        POORUP_DATA_DIR: dir, POORUP_QA_NEUTRAL_MARKET: '1' },
      execArgv: ['--import', hook], silent: true,
    });
    stopped = once(child, 'exit');
    // Keep diagnostics bounded; this disposable process receives no parent secrets.
    for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { logs = (logs + data).slice(-4096); });
    const [ready] = await Promise.race([
      once(child, 'message', { signal: AbortSignal.timeout(15_000) }),
      stopped.then(([code, signal]) => { throw Error('Fixture stopped: ' + (code ?? signal)); }),
    ]);
    assert.equal(ready.kind, 'ready');
    assert.equal(ready.address.address, '127.0.0.1');
    return { url: 'http://127.0.0.1:' + ready.address.port, close };
  } catch (error) {
    await close();
    throw Error(error.message + '\n' + logs, { cause: error });
  }
}

async function run(browser, checkout, revision, width, mode) {
  const viewport = { width, height: width === 1920 ? 1080 : 1440 };
  const server = await start(checkout);
  const contexts = [], requests = [], errors = [], screenshots = [];
  let phase = 'connect';
  async function newSeat(renderer, seat) {
    const context = await browser.newContext({ viewport, locale: 'en-US', reducedMotion: 'reduce', timezoneId: 'UTC', serviceWorkers: 'block' });
    contexts.push(context);
    await context.route('**/*', route => new URL(route.request().url()).origin === server.url ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.on('websocket', socket => socket.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string' || !/^42\d*\["(?:get-leaderboard-snapshot|leave-room)"/.test(payload)) return;
      const [event, value] = JSON.parse(payload.slice(payload.indexOf('[')));
      requests.push({ seat, event, metric: value?.metric, scope: value?.scope });
    }));
    await page.goto(server.url + '/?client=' + renderer);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    return page;
  }
  async function capture(page, label, surface) {
    if (!output) return;
    await page.mouse.move(0, 0);
    const [x, y, w, h] = await surface.evaluate(async element => {
      await document.fonts.ready;
      await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
      const rect = element.getBoundingClientRect();
      return [rect.x, rect.y, rect.width, rect.height];
    });
    const file = revision + '-' + width + '-' + mode + '-' + label + '.png';
    const png = await page.screenshot({ animations: 'disabled', caret: 'hide' });
    await writeFile(resolve(output, file), png);
    screenshots.push({ file, sha256: createHash('sha256').update(png).digest('hex'), surface: [x, y, w, h] });
  }
  const rowNames = root => root.locator('.ranking-list .ranking-player strong').allTextContents();

  try {
    const page = await newSeat(mode, 'ranked-host');
    const pageCard = page.locator('#rankings-page-content');
    const modalCard = page.locator('#rankings-card');

    phase = 'normal account sign-in and populated all-time leaderboard';
    await page.locator('#home-profile-tab').click();
    await page.locator('#profile-tab-account').click();
    await page.locator('#account-login-btn').click();
    await page.locator('#account-username-input').fill(handle(0));
    await page.locator('#account-password-input').fill(password);
    await page.locator('#account-form button[type=submit]').click();
    await expect(page.locator('#account-display-name')).toHaveText(names[0]);
    await page.locator('#view-profile [data-top-surface=rankings]').click();
    await expect(pageCard.locator('.ranking-pagination')).toContainText('PAGE 1 OF 2 · 12 PLAYERS');
    if (mode === 'react') await expect(pageCard).toHaveAttribute('data-client-renderer', 'react');
    else await expect(pageCard).not.toHaveAttribute('data-client-renderer', 'react');
    await expect.poll(() => rowNames(pageCard)).toEqual(winsPageOne);
    await expect(pageCard.locator('.rankings-hero-stat').first()).toContainText('#1');
    await expect(pageCard.locator(picker + ' option')).toHaveCount(14);
    await pageCard.locator(next).press('Enter');
    await expect.poll(() => rowNames(pageCard)).toEqual([names[10], names[7]]);
    await expect(pageCard.locator('.ranking-place').first()).toHaveText('11');
    await expect(pageCard.locator(next)).toBeDisabled();
    await expect(pageCard.locator(previous)).toBeFocused();
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture(page, 'all-time-next-page', pageCard.locator('.rankings-page-shell'));
    await pageCard.locator(previous).press('Enter');
    await expect(pageCard.locator(next)).toBeFocused();

    phase = 'metric picker focus, month date filter, and signed-in friends projection';
    await pageCard.locator(picker).focus();
    await pageCard.locator(picker).selectOption('rate');
    await expect(pageCard.locator('.ranking-value').first()).toHaveText('100%');
    await expect(pageCard.locator(picker)).toBeFocused();
    await pageCard.locator(picker).selectOption('rent');
    await expect(pageCard.locator('.ranking-value').first()).toHaveText('$12,350');
    await expect(pageCard.locator(picker)).toBeFocused();
    await pageCard.locator('[data-ranking-scope=month]').click();
    await expect(pageCard.locator('.ranking-pagination')).toContainText('PAGE 1 OF 1 · 6 PLAYERS');
    await expect.poll(() => rowNames(pageCard)).toEqual([0,2,4,6,8,10].map(i => names[i]));
    await pageCard.locator('[data-ranking-scope=friends]').click();
    await expect(pageCard.locator('.ranking-pagination')).toContainText('PAGE 1 OF 1 · 2 PLAYERS');
    await expect.poll(() => rowNames(pageCard)).toEqual([names[0], names.at(-1)]);
    await expect(pageCard.locator('.ranking-value').last()).toHaveText('$8,049');
    await expect(pageCard.locator('.rankings-hero-stat').first()).toContainText('$12,350 · RENT COLLECTED');
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture(page, 'friends-rent-two-verified-rows', pageCard.locator('.rankings-page-shell'));

    phase = 'real two-seat round and stock modal fallback';
    await page.locator('#view-rankings [data-home-tab=play]').click();
    await page.locator('#open-create-btn').click();
    await page.locator('[data-vis=private]').click();
    await page.locator('#room-create-code').fill(roomCode);
    await page.locator('#room-create-btn').click();
    await page.locator('#setup-start-btn').click();
    const guest = await newSeat(mode === 'react' ? 'legacy' : 'react', 'guest');
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill(roomCode);
    await guest.locator('#join-nickname').fill('NORTH JETTY');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(page.locator('#player-list')).toContainText('NORTH JETTY');
    await page.locator('#lobby-start-btn').click();
    for (const seat of [page, guest]) await expect(seat.locator('#board-grid .tile[data-tile]')).toHaveCount(40);
    await page.locator('#roll-btn').focus();
    assert.equal(await page.evaluate(async () => (await import('/clientSocialSurfaces.js')).openInGameSocialSurface('rankings')), true);
    await expect(page.locator('#rankings-modal')).toBeVisible();
    await expect(modalCard.locator('.ranking-pagination')).toContainText('PAGE 1 OF 1 · 2 PLAYERS');
    await expect(modalCard.locator('.rankings-page-shell')).toHaveClass(/is-modal/);
    await expect(modalCard).not.toHaveAttribute('data-client-renderer', 'react');
    await expect(modalCard.locator('.table-return-note')).toContainText('ROOM ' + roomCode);
    await modalCard.locator(picker).focus();
    await modalCard.locator(picker).selectOption('wins');
    await expect.poll(() => rowNames(modalCard)).toEqual([names[0], names.at(-1)]);
    await expect(modalCard.locator('#rankings-modal-ledger-title')).toHaveText('WINS standings');
    await expect(modalCard.locator(picker)).toBeFocused();
    await capture(page, 'live-table-return-with-friends', modalCard);
    await modalCard.getByRole('button', { name: /^Back to table/ }).press('Enter');
    await expect(page.locator('#rankings-modal')).toBeHidden();
    await expect(page.locator('#roll-btn')).toBeFocused();
    await expect(page.locator('#roll-btn')).toBeEnabled();
    await expect(guest.locator('#roll-btn')).toBeDisabled();

    assert.deepEqual(errors, []);
    assert.deepEqual(requests.map(({ seat, event, metric, scope }) => [seat, event, metric, scope]), [
      ['ranked-host', 'get-leaderboard-snapshot', 'wins', 'all'],
      ['ranked-host', 'get-leaderboard-snapshot', 'rate', 'all'],
      ['ranked-host', 'get-leaderboard-snapshot', 'rent', 'all'],
      ['ranked-host', 'get-leaderboard-snapshot', 'rent', 'month'],
      ['ranked-host', 'get-leaderboard-snapshot', 'rent', 'friends'],
      ['ranked-host', 'get-leaderboard-snapshot', 'rent', 'friends'],
      ['ranked-host', 'get-leaderboard-snapshot', 'wins', 'friends'],
    ]);
    return { viewport, mode, requests, screenshots };
  } catch (error) {
    console.error(JSON.stringify({ revision, width, mode, phase, requests, errors }));
    throw error;
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await server.close();
  }
}

if (output) await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const runs = [];
try {
  for (const width of pageWidths) for (const mode of ['legacy', 'react']) {
    const before = baseline ? await run(browser, resolve(baseline), 'before', width, mode) : null;
    const after = await run(browser, repo, 'after', width, mode);
    if (before) assert.deepEqual(after.requests, before.requests);
    runs.push({ before, after });
    console.log(JSON.stringify({ before, after }));
  }
  if (output) await writeFile(resolve(output, 'receipt-' + pageWidths.join('-') + '.json'), JSON.stringify(runs, null, 2) + '\n');
} finally { await browser.close(); }
