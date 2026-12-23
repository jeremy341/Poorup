import './cheapScrypt.testSupport.js';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';

const dataDir = await mkdtemp(join(tmpdir(), 'poorup-account-match-test-'));
const serverFile = fileURLToPath(new URL('./server.js', import.meta.url));
const sockets = new Set();
const password = 'disposable-fixture-password';
const firstWinAward = 'last-wallet-standing';
let running;

async function persistedFirstWins(accountId) {
  const rows = JSON.parse(await readFile(join(dataDir, 'achievements.json'), 'utf8'));
  return rows.filter(row => row.accountId === accountId && row.achievementId === firstWinAward);
}

function firstWinAwardMirror(account) {
  return account.achievements.filter(row => row.id === firstWinAward);
}

async function start() {
  const available = createServer();
  await new Promise((resolve, reject) => available.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = available.address().port;
  await new Promise(resolve => available.close(resolve));
  const env = { ...process.env, PORT: String(port), POORUP_DATA_DIR: dataDir, NODE_ENV: 'test' };
  for (const key of ['POORUP_MAINTENANCE_MODE', 'POORUP_RELEASE_ID', 'POORUP_BACKUP_DIR', 'POORUP_LIVE_ROUND_RECOVERY']) delete env[key];
  const child = spawn(process.execPath, [serverFile], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  const url = `http://127.0.0.1:${port}`;
  let logs = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { logs += chunk; });
  const stopped = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', resolve);
  });
  running = { child, stopped };
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline && child.exitCode === null && child.signalCode === null) {
    try {
      if ((await fetch(`${url}/healthz`, { signal: AbortSignal.timeout(500) })).ok) return url;
    } catch { /* wait for startup */ }
    await sleep(30);
  }
  throw new Error(`Fixture server did not start: ${logs}`);
}

async function stop() {
  if (!running) return;
  for (const socket of sockets) socket.disconnect();
  sockets.clear();
  running.child.kill('SIGKILL');
  await running.stopped;
  running = null;
}

async function connect(url) {
  const socket = io(url, { transports: ['websocket'], timeout: 5000, reconnection: false });
  sockets.add(socket);
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return socket;
}

async function request(socket, event, payload) {
  const ack = await socket.timeout(8000).emitWithAck(event, payload);
  assert.equal(ack.success, true, `${event}: ${JSON.stringify(ack)}`);
  return ack;
}

try {
  const firstUrl = await start();
  const alice = await connect(firstUrl);
  const bob = await connect(firstUrl);
  const aliceGrant = await request(alice, 'account-register', { username: 'matchalice', displayName: 'Match Alice', password });
  const bobGrant = await request(bob, 'account-register', { username: 'matchbob', displayName: 'Match Bob', password });
  const create = await request(alice, 'create-room', { sessionToken: aliceGrant.sessionToken, clientId: 'account-match-alice', nickname: 'Match Alice', roomCode: 'MAT001', visibility: 'private' });
  await request(bob, 'join-room', { sessionToken: bobGrant.sessionToken, clientId: 'account-match-bob', nickname: 'Match Bob', roomCode: create.roomCode });
  assert.equal((await request(bob, 'set-ready', { ready: true })).success, true);
  await request(alice, 'start-game', {});
  await request(bob, 'declare-bankruptcy', {});
  const preRestart = await request(alice, 'account-login', { username: 'matchalice', password });
  assert.equal(preRestart.account.stats.gamesPlayed, 1);
  assert.equal(preRestart.account.stats.wins, 1);
  const [before] = preRestart.account.matchHistory;
  assert.ok(before?.matchId);
  assert.equal(before.participants.length, 2);
  assert.equal(before.botDecisions, undefined, 'account-owned history excludes raw bot decisions');

  const firstAwards = await persistedFirstWins(aliceGrant.account.id);
  assert.equal(firstAwards.length, 1, 'a real game records the winner award once');
  const [firstAward] = firstAwards;
  assert.deepEqual(Object.keys(firstAward), ['accountId', 'achievementId', 'gameId', 'eventSequence', 'unlockedAt', 'evidenceHash']);
  assert.equal(firstAward.gameId, before.matchId);
  assert.equal(firstAward.eventSequence, `${before.matchId}:${firstWinAward}:${aliceGrant.account.id}`);
  assert.match(firstAward.evidenceHash, /^[a-f0-9]{64}$/);
  assert.deepEqual(firstWinAwardMirror(preRestart.account), [{ id: firstWinAward, unlockedAt: firstAward.unlockedAt }]);

  await stop();
  const secondUrl = await start();
  const returning = await connect(secondUrl);
  const returningBob = await connect(secondUrl);
  const aliceAfter = await request(returning, 'account-login', { username: 'matchalice', password });
  const bobAfter = await request(returningBob, 'account-login', { username: 'matchbob', password });
  assert.equal(aliceAfter.account.stats.gamesPlayed, 1);
  assert.equal(aliceAfter.account.stats.wins, 1);
  assert.equal(aliceAfter.account.matchHistory[0].matchId, before.matchId);
  assert.equal(bobAfter.account.stats.gamesPlayed, 1);
  assert.equal(bobAfter.account.stats.wins, 0);
  assert.equal(bobAfter.account.matchHistory[0].matchId, before.matchId);
  const leaderboard = await request(returning, 'get-leaderboard', { metric: 'wins', scope: 'all' });
  assert.equal(leaderboard.rows.find(row => row.accountId === 'matchalice')?.wins, 1);
  assert.equal(leaderboard.rows.find(row => row.accountId === 'matchbob')?.wins, 0);
  assert.deepEqual(firstWinAwardMirror(aliceAfter.account), [{ id: firstWinAward, unlockedAt: firstAward.unlockedAt }]);
  assert.deepEqual(firstWinAwardMirror(bobAfter.account), []);
  assert.deepEqual(await persistedFirstWins(aliceGrant.account.id), firstAwards, 'restart preserves the original unlock');

  const rematch = await request(returning, 'create-room', { sessionToken: aliceAfter.sessionToken, clientId: 'account-match-alice', nickname: 'Match Alice', roomCode: 'MAT002', visibility: 'private' });
  await request(returningBob, 'join-room', { sessionToken: bobAfter.sessionToken, clientId: 'account-match-bob', nickname: 'Match Bob', roomCode: rematch.roomCode });
  assert.equal((await request(returningBob, 'set-ready', { ready: true })).success, true);
  await request(returning, 'start-game', {});
  await request(returningBob, 'declare-bankruptcy', {});
  const finalAlice = await request(returning, 'account-login', { username: 'matchalice', password });
  assert.equal(finalAlice.account.stats.wins, 2, 'the rematch settled normally');
  assert.deepEqual(firstWinAwardMirror(finalAlice.account), [{ id: firstWinAward, unlockedAt: firstAward.unlockedAt }]);
  assert.deepEqual(await persistedFirstWins(aliceGrant.account.id), firstAwards, 'winning again does not rewrite or duplicate the original unlock');
  console.log('account match restart: account history, wins, rankings and verified achievement survive restart; rematch does not duplicate unlock');
} finally {
  await stop();
  await rm(dataDir, { recursive: true, force: true });
}
