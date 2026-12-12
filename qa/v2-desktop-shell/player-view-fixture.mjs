// Isolated data fixture for the real Player Card and authorized history socket reads.
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const hook = fileURLToPath(new URL('../client-parity/loopback-only.mjs', import.meta.url));
export const fixturePassword = 'Local Player History Fixture Only';
export const actors = [
  { username: 'qa_card_viewer', displayName: 'HARBOR VIEW', color: '#cfa75f' },
  { username: 'qa_card_public', displayName: 'LANTERN PEER', color: '#52a69e' },
  { username: 'qa_card_private', displayName: 'QUIET PEER', color: '#cc596e' },
];

async function seed(checkout, directory) {
  const localImport = name => import(pathToFileURL(join(checkout, 'server', name)).href);
  const [{ AccountStore }, { MatchStore }, { resolveStorePaths }] = await Promise.all([
    localImport('accountStore.js'), localImport('matchStore.js'), localImport('typed/serverStorePaths.js'),
  ]);
  const paths = resolveStorePaths({ POORUP_DATA_DIR: directory });
  assert.equal(paths.accounts, join(directory, 'accounts.json'));
  assert.equal(paths.matches, join(directory, 'matches.json'));
  const accounts = new AccountStore(paths.accounts);
  const matches = new MatchStore(paths.matches);
  const [viewer, target, privatePeer] = actors.map(actor => {
    const registered = accounts.register({ ...actor, password: fixturePassword });
    assert.equal(registered.success, true);
    return registered.account;
  });
  assert.equal(accounts.updateProfileForAccount(target.id, { privacy: { history: 'public', achievements: 'private' } }).success, true);
  assert.equal(accounts.updateProfileForAccount(privatePeer.id, { privacy: { history: 'private', achievements: 'friends' } }).success, true);

  const seat = (account, finalPlacement, props = {}) => ({ accountId: account.id, displayNameAtMatch: account.displayName, finalPlacement, ...props });
  const third = { id: 'acct_fictional_bench', displayName: 'FIXTURE BENCH' };
  const rows = [
    { matchId: 'private-table-not-shared', completedAt: '2026-11-29T17:05:00Z', roomVisibility: 'private',
      participants: [seat(target, 1, { endingCash: 9234567 }), seat(viewer, 2)] },
    { matchId: 'public-win-shared', completedAt: '2026-11-18T18:00:00Z',
      participants: [seat(target, 1, { propertyCount: 6, endingCash: 1760 }), seat(viewer, 2)],
      globalEvents: ['Fixture auction', 'Fixture forecast'], eventCombinations: ['Fixture combo'] },
    { matchId: 'public-bankrupt', completedAt: '2026-11-11T18:00:00Z',
      participants: [seat(target, 2, { bankrupt: true, propertyCount: 0 }), seat(third, 1)],
      globalEvents: ['Fixture outlook'] },
    { matchId: 'public-placed', completedAt: '2026-10-25T18:00:00Z',
      participants: [seat(target, 2, { propertyCount: 3 }), seat(third, 1)], globalEvents: [], eventCombinations: [] },
    { matchId: 'public-legacy-unknown', completedAt: '2026-10-12T18:00:00Z',
      participants: [seat(target, undefined), seat(third, 1)] },
    { matchId: 'history-private-setting', completedAt: '2026-11-20T18:00:00Z',
      participants: [seat(privatePeer, 1, { endingCash: 9871234 }), seat(third, 2)] },
  ];
  for (const row of rows) assert.equal(matches.record(row).created, true);
  // The card's compact recent list still comes from the compatibility account snapshot,
  // while the actual shared history endpoint reads MatchStore and merges both safely.
  const targetRecord = accounts.getAccountById(target.id);
  targetRecord.matchHistory = matches.listForAccount(target.id);
  targetRecord.stats = { ...targetRecord.stats, gamesPlayed: 8, wins: 4 };
  const privateRecord = accounts.getAccountById(privatePeer.id);
  privateRecord.matchHistory = matches.listForAccount(privatePeer.id);
  accounts.persist();
}

function ready(child) {
  return new Promise((resolve, reject) => {
    const stop = () => { clearTimeout(timer); child.off('message', onMessage); child.off('error', onError); child.off('exit', onExit); };
    const onMessage = message => { if (message?.kind === 'ready') { stop(); resolve(message.address); } };
    const onError = error => { stop(); reject(error); };
    const onExit = (code, signal) => onError(new Error('Fixture closed before listen: ' + (signal || code)));
    const timer = setTimeout(() => onError(new Error('Fixture did not bind loopback')), 20_000);
    child.on('message', onMessage).once('error', onError).once('exit', onExit);
  });
}

export async function playerViewFixture(checkout) {
  const directory = await mkdtemp(join(tmpdir(), 'poorup-player-history-only-'));
  let child, stopped;
  let logs = '';
  async function close() {
    if (child && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await stopped;
    await rm(directory, { recursive: true, force: true });
  }
  try {
    await seed(checkout, directory);
    child = fork(join(checkout, 'server/server.js'), [], {
      cwd: checkout, env: { PATH: process.env.PATH, NODE_ENV: 'test', TZ: 'UTC', PORT: '0', POORUP_DATA_DIR: directory },
      execArgv: ['--import', hook], silent: true,
    });
    stopped = new Promise(resolve => child.once('exit', resolve));
    for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { logs = (logs + data).slice(-4096); });
    const address = await ready(child);
    assert.equal(address.address, '127.0.0.1');
    const url = 'http://127.0.0.1:' + address.port;
    assert.equal((await fetch(url + '/healthz', { signal: AbortSignal.timeout(3000) })).status, 200);
    return { url, close };
  } catch (error) {
    await close();
    throw new Error(error.message + '\n' + logs, { cause: error });
  }
}
