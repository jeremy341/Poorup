import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';

const typedEntry = fileURLToPath(new URL('./typed/bootstrap.js', import.meta.url));
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'poorup-broadcast-wire-'));
const data = path.join(root, 'data');
const backups = path.join(root, 'backups');
const origin = 'https://poorup.example';
const sockets = new Set();
let child;
let exited;
let logs = '';

async function freePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
}

async function startServer() {
  await Promise.all([fs.mkdir(data), fs.mkdir(backups)]);
  const port = await freePort();
  // A production-mode fixture must not inherit deployment settings,
  // credentials or custom data paths from its parent shell.
  const inherited = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => !/^(?:POORUP_|DEEPSEEK_)/i.test(name)));
  child = spawn(process.execPath, [typedEntry], {
    env: {
      ...inherited,
      NODE_ENV: 'production',
      PORT: String(port),
      POORUP_DATA_DIR: data,
      POORUP_BACKUP_DIR: backups,
      POORUP_ALLOWED_ORIGINS: origin,
      POORUP_PUBLIC_ORIGIN: origin,
      POORUP_DIRECT_INTERNET: 'true',
      POORUP_SHUTDOWN_DRAIN_MS: '1000',
    },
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

async function stopServer() {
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
  const socket = io(url, { reconnection: false, transports: ['websocket'], timeout: 5000, extraHeaders: { Origin: origin } });
  sockets.add(socket);
  const peer = { socket, snapshots: [], offers: [], directory: [] };
  socket.on('update-state', packet => peer.snapshots.push(packet));
  socket.on('player-contract-offer', packet => peer.offers.push(packet.contract));
  socket.on('rooms-updated', packet => peer.directory.push(packet.rooms));
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return peer;
}

async function send(peer, event, payload = {}) {
  const reply = await peer.socket.timeout(5000).emitWithAck(event, payload);
  assert.equal(reply?.success, true, `${event}: ${JSON.stringify(reply)}`);
  return reply;
}

async function eventually(read, message) {
  for (let count = 0; count < 250; count++) {
    const value = read();
    if (value) return value;
    await wait(20);
  }
  throw new Error(message);
}

const seatNamed = (packet, nickname) => packet?.room.players.find(seat => seat.nickname === nickname);
const latest = peer => peer.snapshots.at(-1);
const pending = packet => packet?.game.playerContracts.pending;

try {
  const url = await startServer();
  const [lender, borrower, tablePeer, outsider] = await Promise.all(Array.from({ length: 4 }, () => connect(url)));
  await send(lender, 'account-register', { username: 'wire_lender', password: 'synthetic-only-broadcast-password' });
  await send(lender, 'create-room', { clientId: 'wire-lender-seat', roomName: 'Broadcast Fixture', visibility: 'public' });
  const directoryRoom = await eventually(
    () => outsider.directory.at(-1)?.find(room => room.name === 'Broadcast Fixture'),
    'the unseated peer never received the public directory',
  );
  assert.equal(directoryRoom.code, null);
  for (const [peer, clientId, nickname] of [[borrower, 'wire-borrower-seat', 'Borrower'], [tablePeer, 'wire-table-seat', 'Observer']]) {
    await send(peer, 'join-room', { clientId, nickname, roomId: directoryRoom.roomId });
  }
  await send(lender, 'set-setting', { key: 'randomizePlayerOrder', value: false });
  await send(lender, 'set-setting', { key: 'rulesProfile', value: 'advanced' });
  await send(lender, 'set-setting', { key: 'playerFinance', value: true });
  await send(borrower, 'set-ready', { ready: true });
  await send(tablePeer, 'set-ready', { ready: true });
  await send(lender, 'start-game');
  const first = await eventually(() => latest(lender)?.game.started && latest(lender), 'lender never got the start snapshot');
  const borrowerId = seatNamed(first, 'Borrower').id;
  const { contract } = await send(lender, 'propose-player-contract', { toPlayerId: borrowerId, kind: 'loan', amount: 50, requestId: 'broadcast-fixture-loan' });
  await eventually(() => borrower.offers.some(offer => offer.id === contract.id), 'the borrower did not receive their offer');
  const [lenderSnapshot, borrowerSnapshot, observerSnapshot] = await Promise.all([lender, borrower, tablePeer].map(peer =>
    eventually(() => pending(latest(peer))?.id === contract.id && latest(peer), 'peer did not get the pending contract snapshot')
  ));
  assert.equal(pending(lenderSnapshot).amount, 50);
  assert.equal(pending(borrowerSnapshot).amount, 50);
  assert.equal(Object.hasOwn(pending(observerSnapshot), 'amount'), false);
  assert.equal(Object.hasOwn(pending(observerSnapshot), 'dueRound'), false);
  assert.equal(lenderSnapshot.serverTime, observerSnapshot.serverTime, 'per-peer views come from one broadcast');
  assert.equal(tablePeer.offers.length, 0);
  assert.equal(outsider.snapshots.length, 0);
  assert.equal(outsider.offers.length, 0);

  borrower.socket.disconnect();
  await eventually(() => seatNamed(latest(lender), 'Borrower')?.disconnected, 'the remaining players did not see the borrower disconnect');
  const returning = await connect(url);
  await send(returning, 'restore-session', { clientId: 'wire-borrower-seat' });
  const replay = await eventually(() => returning.offers.find(offer => offer.id === contract.id), 'the pending offer was not replayed to the returning borrower');
  assert.equal(replay.amount, 50);
  assert.equal(returning.offers.length, 1);
  assert.equal(seatNamed(latest(returning), 'Borrower').id, borrowerId);
  assert.equal(tablePeer.offers.length, 0);
  assert.equal(outsider.snapshots.length, 0);
  await send(returning, 'respond-player-contract', { contractId: contract.id, accept: true, requestId: 'broadcast-fixture-accept' });
  const [partyActive, otherActive] = await Promise.all([returning, tablePeer].map(peer =>
    eventually(() => latest(peer)?.game.playerContracts.active.find(row => row.id === contract.id), 'accepted loan not visible to table')
  ));
  assert.equal(partyActive.amount, 50);
  assert.equal(Object.hasOwn(otherActive, 'amount'), false);
  console.log('Production socket broadcast: directory, viewer-specific snapshots, pending offer replay and seat isolation passed.');
} finally {
  for (const peer of sockets) peer.disconnect();
  try {
    await stopServer();
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}
