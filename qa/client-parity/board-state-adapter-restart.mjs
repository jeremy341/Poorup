#!/usr/bin/env node
// Real guest controls on a disposable, loopback-only server. Only the dice
// faces are fixed; movement, actions, persistence and reconnect stay real.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const ownRepo = fileURLToPath(new URL('../..', import.meta.url));
const baseline = process.env.POORUP_BOARD_SYNC_BASELINE;
const target = process.env.POORUP_BOARD_SYNC_OUTPUT;
const output = target ? resolve(target) : null;
const loopback = '127.0.0.1';
const seededLoopback = `
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { Server } from 'node:net';
assert.equal(process.env.NODE_ENV, 'test');
const port = Number(process.env.PORT);
const listen = Server.prototype.listen;
Server.prototype.listen = function (...args) {
  if (Number(args[0]) === port) return listen.call(this, {host:'127.0.0.1',port}, ...args.slice(1));
  return listen.apply(this, args);
};
const random = crypto.randomInt;
let face = 0;
crypto.randomInt = (min,max,...args) => min === 1 && max === 7 && !args.length ? (face++ % 2 ? 3 : 2) : random(min,max,...args);
`;
async function freePort() {
  const net = createServer();
  await new Promise((ok, fail) => { net.once('error', fail); net.listen(0, loopback, ok); });
  const port = net.address().port;
  await new Promise(ok => net.close(ok));
  return port;
}

async function start(checkout, data, port) {
  const env = { PATH: process.env.PATH, NODE_ENV:'test', TZ:'UTC', PORT:String(port),
    POORUP_DATA_DIR:data, POORUP_LIVE_ROUND_RECOVERY:'true' };
  const entry = join(checkout, 'server/typed/bootstrap.js');
  const child = spawn(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(seededLoopback)}`, entry],
    { cwd: checkout, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const url = `http://${loopback}:${port}`;
  let logs = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { logs = (logs + chunk).slice(-6000); });
  const stopped = new Promise((ok, fail) => {
    child.once('error', fail);
    child.once('exit', (code, signal) => ok({ code, signal }));
  });
  const kill = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    return stopped;
  };
  try {
    for (let n = 0; n < 180 && child.exitCode === null; n++) {
      try { if ((await fetch(url + '/healthz', { signal: AbortSignal.timeout(300) })).ok) return { url, kill }; }
      catch { /* Wait for only this disposable server to boot. */ }
      await sleep(50);
    }
    throw new Error('Loopback start failed: ' + logs);
  } catch (error) { await kill(); throw error; }
}

const turnButton = (page, label) => page.locator('#roll-btn').filter({ hasText:label });
const ownershipTile = page => page.locator('#board-grid .tile[data-tile="5"]');
const lobbyBoard = page => page.locator('select[data-setting="boardVariant"]');
const view = page => page.evaluate(async () => {
  const { state } = await import('/clientState.js');
  const { TILE_COUNT } = await import('/clientBoardData.js');
  const active = state.players[state.turnIndex];
  const seat = state.players.find(player => player.clientId === state.clientId);
  return {
    room: state.roomCode,
    match: state.serverGameStartedAt,
    board: state.boardVariant,
    tileCount: TILE_COUNT,
    seat: seat?.serverId,
    active: active?.name,
    owner: state.players.find(player => player.id === state.owners[5])?.name,
    players: state.players.map(player => ({name:player.name, cash:player.cash, pos:player.pos})).sort((a,b) => a.name.localeCompare(b.name)),
  };
});
async function capture(page, label) {
  if (!output) return null;
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(2, 2);
  await page.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))));
  const bytes = await page.screenshot({ animations:'disabled', caret:'hide' });
  await writeFile(join(output, label + '.png'), bytes);
  return { file:label + '.png', sha256:createHash('sha256').update(bytes).digest('hex') };
}

function recordCommands(page, sent) {
  page.on('websocket', socket => {
    if (new URL(socket.url()).pathname !== '/socket.io/') return;
    socket.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string') return;
      const hit = /^42\d*\["(start-game|roll-dice|purchase-property|end-turn)"/.exec(payload);
      if (hit) sent.push(hit[1]);
    });
  });
}

async function checkpointBeforeRestart(host, guest, data) {
  const before = await Promise.all([host,guest].map(view));
  assert.deepEqual(before[0].players, [{ name:'ALEX',cash:1300,pos:5 }, { name:'MORGAN',cash:1500,pos:0 }]);
  assert.ok(before.every(seat => seat.match && seat.seat && seat.owner === 'ALEX' && seat.active === 'MORGAN'));
  assert.notEqual(before[0].seat, before[1].seat);
  const journal = JSON.parse(await readFile(join(data, 'rooms.json'), 'utf8'));
  assert.equal(journal.BCSYNC.snapshot.kind, 'live-round');
  return before;
}

async function run(browser, checkout, stage, { viewport, hostMode, guestMode, variant }) {
  const tileCount = variant === 'metro-52' ? 52 : 40;
  const port = await freePort();
  const data = await mkdtemp(join(tmpdir(), 'poorup-board-sync-'));
  const contexts = [], errors = [], sent = { host:[], guest:[] };
  let server;
  const connect = async (label, mode) => {
    const context = await browser.newContext({ viewport, deviceScaleFactor:1, reducedMotion:'reduce' });
    contexts.push(context);
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', e => errors.push(e.message));
    recordCommands(page, sent[label]);
    await page.goto(server.url + '/?client=' + mode);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    return page;
  };

  try {
    server = await start(checkout, data, port);
    const host = await connect('host', hostMode);
    const guest = await connect('guest', guestMode);
    await host.locator('#home-alias').fill('ALEX');
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis="private"]').click();
    await host.locator('#room-create-code').fill('BCSYNC');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();

    await guest.locator('#home-alias').fill('MORGAN');
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill('BCSYNC');
    await guest.locator('#join-nickname').fill('MORGAN');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('MORGAN');
    await expect(lobbyBoard(host)).toHaveValue('standard-40');

    for (const [next, count] of [['metro-52', 52], ['standard-40', 40], ...(variant === 'metro-52' ? [[variant, tileCount]] : [])]) {
      await lobbyBoard(host).selectOption(next);
      await Promise.all([host, guest].map(page => expect.poll(() => view(page)).toMatchObject({ board: next, tileCount: count })));
    }
    await host.locator('#lobby-start-btn').click();
    for (const page of [host, guest]) await expect(page.locator('#board-grid .tile[data-tile]')).toHaveCount(tileCount);
    await turnButton(host, /roll dice/i).click();
    const buy = host.locator('#choice-buy:visible,#hud-choice-buy:visible').first();
    await expect(buy).toBeVisible();
    await expect.poll(() => host.evaluate(async () => (await import('/clientState.js')).state.presentationBusy)).toBe(false);
    await buy.click();
    await expect.poll(() => view(host)).toMatchObject({ owner:'ALEX' });
    await expect(ownershipTile(host)).toHaveAccessibleName(/owned by alex/i);
    await turnButton(host, /end turn/i).click();
    await expect(turnButton(guest, /roll dice/i)).toBeEnabled();
    const before = await checkpointBeforeRestart(host, guest, data);

    assert.equal((await server.kill()).signal, 'SIGKILL');
    server = await start(checkout, data, port);
    await Promise.all([host, guest].map(page => page.reload()));
    for (const [i,page] of [host, guest].entries()) {
      await expect.poll(() => view(page), { timeout:30_000 }).toEqual(before[i]);
      await expect(page.locator('#board-grid .tile[data-tile]')).toHaveCount(tileCount);
      await expect(ownershipTile(page)).toHaveAccessibleName(/owned by alex/i);
      await expect(page.locator('#token-layer .piece[data-player]')).toHaveCount(2);
    }
    const nextRoll = turnButton(guest, /roll dice/i);
    await expect(nextRoll).toBeEnabled();
    const shots = [await capture(host, `${stage}-${viewport.width}-${hostMode}-restored`)];
    // The automatic restoration focus can settle before or after a frame.
    // Compare the same intentional, keyboard-visible Roll Dice focus state.
    await nextRoll.focus();
    await expect(nextRoll).toBeFocused();
    shots.push(await capture(guest, `${stage}-${viewport.width}-${guestMode}-restored`));

    await nextRoll.click();
    await turnButton(guest, /end turn/i).click();
    await expect(turnButton(host, /roll dice/i)).toBeEnabled();
    const settled = await view(host);
    const expected = [{name:'ALEX',cash:1325,pos:5}, {name:'MORGAN',cash:1475,pos:5}];
    assert.deepEqual(settled.players, expected, 'rent and ownership settled only once after restart');
    assert.equal(settled.match, before[0].match);
    assert.deepEqual(sent, { host:['start-game', 'roll-dice', 'purchase-property', 'end-turn'], guest:['roll-dice', 'end-turn'] });
    assert.deepEqual(errors, []);
    return { stage, viewport, board:variant, tileCount, modes:{host:hostMode,guest:guestMode},
      recovery:'same seat, match, board, ownership and turn after SIGKILL and page reconnect',
      sent, restored:before[0].players, settled:expected, screenshots:shots.filter(Boolean) };
  } catch (error) {
    console.error(`${stage} ${viewport.width} ${variant}: ${JSON.stringify({ sent, errors })}`);
    throw error;
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await server?.kill();
    await rm(data, { force:true, recursive:true });
  }
}

if (output) await mkdir(output, { recursive:true });
const browser = await chromium.launch({ executablePath:process.env.POORUP_QA_BROWSER || undefined });
const results = [];
try {
  const layouts = [
    [{ width:1920,height:1080 }, 'react', 'legacy', 'standard-40'],
    [{ width:2560,height:1440 }, 'legacy', 'react', 'metro-52'],
  ];
  for (const [stage,checkout] of [...(baseline ? [['before',resolve(baseline)]] : []), ['after',ownRepo]]) {
    for (const [viewport, host, guest, variant] of layouts) {
      const result = await run(browser, checkout, stage, { viewport, hostMode: host, guestMode: guest, variant });
      results.push(result);
      console.log(JSON.stringify(result));
    }
  }
  if (baseline) {
    for (const width of [1920,2560]) {
      const clean = entry => Object.fromEntries(Object.entries(entry).filter(([key]) => key !== "stage" && key !== "screenshots"));
      assert.deepEqual(clean(results.find(entry => entry.stage === 'before' && entry.viewport.width === width)),
        clean(results.find(entry => entry.stage === 'after' && entry.viewport.width === width)));
    }
  }
  if (output) await writeFile(join(output, 'receipt.json'), JSON.stringify(results, null, 2) + '\n');
} finally { await browser.close(); }
