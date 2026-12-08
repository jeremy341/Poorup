import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, readFile, mkdir, rename } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { io } from 'socket.io-client';

const serverFile = fileURLToPath(new URL('./server.js', import.meta.url));
const work = await mkdtemp(join(tmpdir(), 'poorup-live-round-'));
const roomsFile = join(work, 'rooms.json');
const local = '127.0.0.1';
const reap = new Set();
const sockets = new Set();
const aliceId = 'recovery_alice';
const bobId = 'recovery_bob';
const seededDice = 'import crypto from "node:crypto"; const random=crypto.randomInt; let roll=0; crypto.randomInt=(min,max,...args) => min===1 && max===7 ? [2,3][roll++%2] : random(min,max,...args);';

async function freePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(0, local, resolve); });
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  return port;
}

async function boot() {
  const port = await freePort();
  const url = `http://${local}:${port}`;
  const env = { ...process.env, PORT: String(port), POORUP_DATA_DIR: work, POORUP_LIVE_ROUND_RECOVERY: 'true', NODE_ENV: 'test' };
  for (const key of ['POORUP_MAINTENANCE_MODE', 'POORUP_RELEASE_ID', 'POORUP_BACKUP_DIR']) delete env[key];
  const child = spawn(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(seededDice)}`, serverFile], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  child.stdout.on('data', chunk => { logs += chunk; });
  child.stderr.on('data', chunk => { logs += chunk; });
  const stopped = new Promise(resolve => child.once('exit', (code, signal) => {
    reap.delete(child);
    resolve({ code, signal });
  }));
  reap.add(child);
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Stopped before startup: ${logs}`);
    try {
      if ((await fetch(`${url}/healthz`, { signal: AbortSignal.timeout(500) })).ok) return { child, stopped, url, logs: () => logs };
    } catch { /* startup */ }
    await sleep(25);
  }
  throw new Error(`Timed out at startup: ${logs}`);
}

async function stop(server) {
  server.child.kill('SIGKILL');
  assert.equal((await server.stopped).signal, 'SIGKILL');
}

async function connect(server) {
  const client = io(server.url, { reconnection: false, transports: ['websocket'], timeout: 2000 });
  sockets.add(client);
  const session = { client, snapshot: null };
  client.on('update-state', snapshot => { session.snapshot = snapshot; });
  await new Promise((resolve, reject) => {
    client.once('connect', resolve);
    client.once('connect_error', reject);
  });
  return session;
}

const request = (session, name, payload = {}) => session.client.timeout(2500).emitWithAck(name, payload);

async function success(session, name, payload) {
  const result = await request(session, name, payload);
  assert.equal(result?.success, true, `${name}: ${JSON.stringify(result)}`);
  return result;
}

async function waitFor(session, check, max = 8000) {
  const limit = Date.now() + max;
  while (Date.now() < limit) {
    if (check(session.snapshot)) return session.snapshot;
    await sleep(20);
  }
  throw new Error(`Snapshot did not reach expected state: ${JSON.stringify(session.snapshot?.game?.auction)}`);
}

async function resolveMovement(session) {
  await waitFor(session, update => update?.game?.presentation?.readyAt > 0);
  await sleep(Math.max(0, session.snapshot.game.presentation.readyAt - Date.now()) + 25);
}

function project(session) {
  const { game } = session.snapshot;
  return {
    startedAt: game.startedAt,
    currentPlayerId: game.currentPlayerId,
    turnOrder: game.turnOrder,
    diceRollSequence: game.diceRollSequence,
    lastDice: game.lastDice,
    roundNumber: game.roundNumber,
    seats: game.players.map(player => [player.id, player.cash, player.position, player.properties]),
    ownership: game.tiles.map(tile => [tile.index, tile.ownerId ?? null]),
  };
}

async function restorePair(server) {
  const bob = await connect(server);
  const alice = await connect(server);
  await success(bob, 'restore-session', { clientId: bobId });
  const early = await request(bob, 'roll-dice', { actionId: 'too-early' });
  assert.equal(early.code, 'ROUND_RECOVERING', 'first arrival cannot advance the match');
  await success(alice, 'restore-session', { clientId: aliceId });
  await waitFor(bob, snapshot => snapshot?.game?.started && !snapshot.room.recoveringUntil);
  await waitFor(alice, snapshot => snapshot?.game?.started && !snapshot.room.recoveringUntil);
  return { alice, bob };
}

try {
  let server = await boot();
  let alice = await connect(server);
  let bob = await connect(server);
  const { roomCode } = await success(alice, 'create-room', { clientId: aliceId, nickname: 'Alice', visibility: 'private', roomCode: 'LIVE01' });
  await success(bob, 'join-room', { clientId: bobId, nickname: 'Bob', roomCode });
  await success(bob, 'set-ready', { ready: true });
  await success(alice, 'start-game', { actionId: 'start-1' });
  const alicePlayer = alice.snapshot.game.currentPlayerId;
  await success(alice, 'roll-dice', { actionId: 'roll-1' });
  await resolveMovement(alice);
  assert.equal(alice.snapshot.game.pendingPurchaseOffer.tileIndex, 5, 'test die values land on an unowned airport');
  await success(alice, 'purchase-property', { tileIndex: 5, actionId: 'buy-1' });
  await success(alice, 'end-turn', { actionId: 'end-1' });
  const before = project(alice);
  assert.notEqual(before.currentPlayerId, alicePlayer);
  assert.equal(before.ownership[5][1], alicePlayer);
  assert.equal(before.seats.find(seat => seat[0] === alicePlayer)[1], 1300);
  const stored = JSON.parse(await readFile(roomsFile, 'utf8'));
  assert.equal(stored[roomCode].snapshot.kind, 'live-round', 'written before the success ack, without waiting for a sweep');
  await stop(server);

  server = await boot();
  ({ alice, bob } = await restorePair(server));
  assert.deepEqual(project(alice), before, 'same ownership, balances, position, match identity, dice and next turn after SIGKILL');
  assert.deepEqual(project(bob), before, 'both players received the recovered authority');
  await success(alice, 'purchase-property', { tileIndex: 5, actionId: 'buy-1' });
  assert.equal((await request(alice, 'purchase-property', { tileIndex: 6, actionId: 'buy-1' })).code, 'ACTION_ID_REUSED');
  await success(alice, 'end-turn', { actionId: 'end-1' });
  assert.deepEqual(project(alice), before, 'redelivery acknowledges without buying again or moving the turn');

  // Bob lands on the airport and must pay Alice. Force the atomic rename to
  // fail: the request must never report success, and the old checkpoint wins.
  const saved = `${roomsFile}.previous`;
  await rename(roomsFile, saved);
  await mkdir(roomsFile);
  const uncommitted = request(bob, 'roll-dice', { actionId: 'roll-2' });
  await assert.rejects(uncommitted);
  assert.deepEqual(await server.stopped, { code: 1, signal: null });
  assert.match(server.logs(), /Live round checkpoint failed/);
  await rm(roomsFile, { recursive: true });
  await rename(saved, roomsFile);
  server = await boot();
  ({ alice, bob } = await restorePair(server));
  assert.deepEqual(project(alice), before, 'unacknowledged failed write did not survive the restart');
  await success(bob, 'roll-dice', { actionId: 'roll-2' });
  await resolveMovement(bob);
  await success(bob, 'end-turn', { actionId: 'end-2' });

  // Alice next lands at tile 10 (jail visit), Bob pays rent already, and
  // Alice's following roll reaches the unowned airport at tile 15.
  await success(alice, 'roll-dice', { actionId: 'roll-3' });
  await resolveMovement(alice);
  await success(alice, 'end-turn', { actionId: 'end-3' });
  await success(bob, 'roll-dice', { actionId: 'roll-4' });
  await resolveMovement(bob);
  await success(bob, 'end-turn', { actionId: 'end-4' });
  await success(alice, 'roll-dice', { actionId: 'roll-5' });
  await resolveMovement(alice);
  await success(alice, 'decline-property', { tileIndex: 15, actionId: 'auction-open' });
  await waitFor(bob, snapshot => snapshot?.game?.auction?.active);
  await success(bob, 'auction-bid', { amount: 10, actionId: 'auction-bid' });
  const auction = bob.snapshot.game.auction;
  const beforeAuction = project(bob);
  await stop(server);

  server = await boot();
  ({ alice, bob } = await restorePair(server));
  assert.equal(bob.snapshot.game.auction.tileIndex, 15);
  assert.equal(bob.snapshot.game.auction.highestBid, 10);
  assert.equal(bob.snapshot.game.auction.highestBidderId, auction.highestBidderId);
  assert.ok(bob.snapshot.game.auction.endsAt > Date.now(), 'resumed auction gets a live bidding window');
  assert.deepEqual(project(bob), beforeAuction);
  await success(bob, 'auction-bid', { amount: 10, actionId: 'auction-bid' });
  await waitFor(bob, snapshot => snapshot?.game?.auction == null);
  assert.equal(project(bob).ownership[15][1], auction.highestBidderId, 're-armed timer settles once with actual tile ownership');
  assert.equal(project(bob).seats.find(seat => seat[0] === auction.highestBidderId)[1], beforeAuction.seats.find(seat => seat[0] === auction.highestBidderId)[1] - 10);
  await stop(server);
  console.log('live round recovery: two clients, SIGKILL, acknowledged IDs, failed write and resumed auction verified');
} finally {
  for (const session of sockets) session.close();
  for (const child of reap) child.kill('SIGKILL');
  await rm(work, { recursive: true, force: true });
}
