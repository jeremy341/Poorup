import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';

const origin = 'https://poorup.example';
const entry = fileURLToPath(new URL('./typed/bootstrap.js', import.meta.url));
// Control only the test process's dice so both turns are non-doubles and
// the first makes a real unowned-airport offer on the standard board.
const dice = `
import crypto from 'node:crypto';
const original = crypto.randomInt;
let die = 0;
crypto.randomInt = (min, max, ...rest) =>
  min === 1 && max === 7 ? [2, 3][die++ % 2] : original(min, max, ...rest);
`;
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'poorup-bots-wire-'));
const sockets = new Set();
let child;
let exited;
let logs = '';

async function boot() {
  const data = path.join(root, 'data');
  const backups = path.join(root, 'backups');
  await Promise.all([fs.mkdir(data), fs.mkdir(backups)]);
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  // Do not inherit settings or credentials for a real deployment.
  const inherited = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => !/^(?:POORUP_|DEEPSEEK_)/i.test(name)));
  child = spawn(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(dice)}`, entry], {
    env: { ...inherited, PORT: String(port), NODE_ENV: 'production',
      POORUP_DATA_DIR: data, POORUP_BACKUP_DIR: backups, POORUP_ALLOWED_ORIGINS: origin,
      POORUP_PUBLIC_ORIGIN: origin, POORUP_DIRECT_INTERNET: 'true', POORUP_SHUTDOWN_DRAIN_MS: '1000' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  exited = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });
  child.stdout.on('data', chunk => { logs += chunk; });
  child.stderr.on('data', chunk => { logs += chunk; });
  const url = `http://127.0.0.1:${port}`;
  for (let count = 0; count < 150 && child.exitCode === null; count++) {
    try {
      if ((await fetch(url + '/readyz', { signal: AbortSignal.timeout(600) })).ok) return url;
    } catch { /* waiting for the local process */ }
    await wait(100);
  }
  throw new Error('Production bootstrap did not become ready: ' + logs);
}

async function stop() {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  const result = await Promise.race([exited, wait(10_000, null, { ref: false })]);
  if (!result) {
    child.kill('SIGKILL');
    await exited;
    throw new Error('Production bootstrap did not stop gracefully: ' + logs);
  }
  if (process.platform !== 'win32') assert.deepEqual(result, { code: 0, signal: null }, logs);
}

async function connect(url) {
  const socket = io(url, { reconnection: false, timeout: 5000, transports: ['websocket'], extraHeaders: { Origin: origin } });
  sockets.add(socket);
  const peer = { socket, statuses: [], state: null, provider: null };
  socket.on('update-state', packet => { peer.state = packet; });
  socket.on('bot-status', packet => peer.statuses.push(packet));
  socket.on('bot-provider-status', packet => { peer.provider = packet; });
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return peer;
}

async function send(peer, event, payload = {}) {
  const result = await peer.socket.timeout(5000).emitWithAck(event, payload);
  assert.equal(result?.success, true, `${event}: ${JSON.stringify(result)}`);
  return result;
}

async function until(read, message) {
  const deadline = Date.now() + 16_000;
  do {
    const value = read();
    if (value) return value;
    await wait(25);
  } while (Date.now() < deadline);
  throw new Error(`${message}\n${logs}`);
}

try {
  const url = await boot();
  const [host, bystander] = await Promise.all([connect(url), connect(url)]);
  assert.equal((await until(() => host.provider, 'missing local provider status')).state, 'unconfigured');
  const clientId = 'builtin-fixture-seat';
  const created = await send(host, 'create-room', { clientId, nickname: 'Fixture Host', visibility: 'private', roomCode: 'BOTFX1', requestId: 'builtin-fixture-room' });
  assert.equal(created.bots, 0, 'the lobby does not add a bot without asking');
  const lobby = await until(() => host.state?.room, 'missing initial lobby state');
  assert.equal(lobby.settings.botBrain, 'ai', 'the original default remains available');
  for (const [key, value] of Object.entries({
    bots: 1, botBrain: 'no-ai', randomizePlayerOrder: false, auction: true, globalEvents: false, market: false, casino: false,
  })) await send(host, 'set-setting', { key, value });

  await send(host, 'start-game');
  const started = await until(() => host.state?.game.started && host.state, 'round never started');
  const bot = started.game.players.find(player => player.isBot);
  assert.ok(bot);
  assert.equal(started.game.currentPlayerId, created.playerId);
  assert.equal(started.room.settings.botBrain, 'no-ai');

  await send(host, 'roll-dice');
  const offer = await until(() => host.state?.game.pendingPurchaseOffer && host.state.game, 'opening roll did not reach an unowned deed');
  assert.equal(offer.pendingPurchaseOffer.tileIndex, 5);
  await wait(Math.max(0, offer.presentation.readyAt - Date.now()) + 25);
  await send(host, 'decline-property', { tileIndex: 5 });
  await until(() => host.state?.game.auction?.active, 'declining did not open an auction');
  const choseAuction = await until(() => host.statuses.find(status =>
    status.state === 'chosen' && status.actionId?.startsWith('auction:')), 'built-in bot never chose an auction action');
  assert.equal(choseAuction.playerId, bot.id);
  assert.equal(choseAuction.provider, 'deterministic');
  assert.equal(choseAuction.fallbackReason, 'no-ai-mode');
  assert.deepEqual(Object.keys(choseAuction), ['playerId', 'nickname', 'state', 'brain', 'difficulty', 'provider',
    'fallback', 'fallbackReason', 'actionId', 'decisionSequence', 'latencyMs', 'healthState']);
  await until(() => host.state?.game.auction?.highestBidderId === bot.id, 'chosen bot bid did not reach the live auction');

  host.socket.disconnect();
  const returning = await connect(url);
  await send(returning, 'restore-session', { clientId });
  const restored = await until(() => returning.state?.game.started && returning.state, 'reconnect never received the live game');
  assert.equal(restored.room.players.find(player => player.id === created.playerId)?.disconnected, false);
  assert.ok(restored.game.players.some(player => player.id === bot.id && player.isBot));
  await until(() => {
    const game = returning.state?.game;
    return game && !game.auction?.active && game.tiles[5]?.ownerId === bot.id;
  }, 'bot won the bid but the auction did not settle to its seat');

  await send(returning, 'end-turn');
  const choseTurn = await until(() => returning.statuses.find(status =>
    status.state === 'chosen' && status.actionId && !status.actionId.startsWith('auction:')), 'built-in bot never chose a turn action');
  assert.equal(choseTurn.playerId, bot.id);
  assert.equal(choseTurn.provider, 'deterministic');
  await until(() => returning.state?.game.currentPlayerId === created.playerId, 'bot did not return play to the human');
  assert.equal(bystander.statuses.length, 0);
  assert.equal(bystander.state, null);
  await send(returning, 'leave-room', { clientId });
  console.log('Production built-in bot auction, turn, reconnect and room-only status passed.');
} finally {
  for (const socket of sockets) socket.disconnect();
  try { await stop(); } finally { await fs.rm(root, { force: true, recursive: true }); }
}
