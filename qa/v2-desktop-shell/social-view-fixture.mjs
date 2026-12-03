// Disposable durable fixture for the actual Social snapshot and its desktop views.
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const hook = fileURLToPath(new URL('../client-parity/loopback-only.mjs', import.meta.url));
export const password = 'Disposable Social View Fixture Only';
export const owner = { username: 'qasv_aspen', displayName: 'ASPEN HOST', color: '#c98849' };
export const friend = { username: 'qasv_mint', displayName: 'MINT PEER', color: '#74aa89' };
const ivory = { username: 'qasv_ivory', displayName: 'IVORY PEER', color: '#a482b2' };
const sender = { username: 'qasv_flint', displayName: 'FLINT IN', color: '#c46464' };
const recipient = { username: 'qasv_dusk', displayName: 'DUSK OUT', color: '#7790ba' };

async function seed(checkout, directory) {
  const localImport = name => import(pathToFileURL(join(checkout, 'server', name)).href);
  const [{ AccountStore }, { SocialStore }, { MatchStore }, { resolveStorePaths }] = await Promise.all([
    localImport('accountStore.js'), localImport('socialStore.js'), localImport('matchStore.js'), localImport('typed/serverStorePaths.js'),
  ]);
  const paths = resolveStorePaths({ POORUP_DATA_DIR: directory });
  assert.equal(paths.accounts, join(directory, 'accounts.json'));
  assert.equal(paths.social, join(directory, 'social.json'));
  assert.equal(paths.matches, join(directory, 'matches.json'));
  const accounts = new AccountStore(paths.accounts);
  const social = new SocialStore(paths.social);
  const matches = new MatchStore(paths.matches);
  const [aspen, mint, cloud, flint, dusk] = [owner, friend, ivory, sender, recipient].map(profile => {
    const registered = accounts.register({ ...profile, password });
    assert.equal(registered.success, true);
    return registered.account;
  });

  function accepted(from, to) {
    const request = social.requestFriend(from.id, to.id);
    assert.equal(request.success, true);
    assert.equal(social.respondFriend(to.id, request.friendship.id, true).success, true);
  }
  accepted(aspen, mint);
  accepted(aspen, cloud);
  accepted(mint, cloud);
  assert.equal(social.requestFriend(flint.id, aspen.id).success, true);
  assert.equal(social.requestFriend(aspen.id, dusk.id).success, true);

  const invites = [
    { roomCode: 'GOLD09', roomName: 'GOLDEN <HOUR>', visibility: 'private', senderId: mint.id, expiresAt: '2032-12-05T05:10:00.000Z' },
    { roomCode: 'LIGHT0', roomName: 'LANTERN & CO', visibility: 'public', senderId: cloud.id, expiresAt: '2032-12-05T06:35:00.000Z' },
  ];
  for (const { expiresAt, ...invite } of invites) {
    const result = social.createInvite({ ...invite, recipientId: aspen.id });
    assert.equal(result.success, true);
    // Exact times keep the date labels identical across the independent servers.
    result.invite.expiresAt = expiresAt;
  }

  const notices = [
    { title: 'PAST TABLE', body: 'The previous local session is already marked read.', createdAt: '2026-12-02T18:05:00Z' },
    { title: 'FIRST BULLETIN', body: 'Mark this read from the other local browser session.', createdAt: '2026-12-03T08:00:00Z' },
    { title: 'SECOND BULLETIN', body: 'A second snapshot refresh preserves request button focus.', createdAt: '2026-12-03T08:15:00Z' },
    { title: 'LANTERN <CLUB>', body: 'Guest information & a fictional welcome.', createdAt: '2026-12-03T09:10:00Z' },
  ];
  notices.forEach(notice => social.addNotification(aspen.id, { kind: 'friend-request', ...notice }));
  const old = social.listFor(aspen.id).notifications.find(notice => notice.title === 'PAST TABLE');
  assert.equal(social.markNotificationRead(aspen.id, old.id).success, true);
  social.persist();

  const participant = (player, finalPlacement) => ({
    accountId: player.id, displayNameAtMatch: player.displayName, finalPlacement,
  });
  const days = 86_400_000;
  [mint, cloud].forEach((opponent, i) => {
    const result = matches.record({
      matchId: 'social-view-fictional-' + i, completedAt: new Date(Date.now() - (i + 2) * days).toISOString(),
      participants: [participant(aspen, 1), participant(opponent, 2)],
    });
    assert.equal(result.created, true);
  });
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

export async function socialViewFixture(checkout) {
  const directory = await mkdtemp(join(tmpdir(), 'poorup-social-view-only-'));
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
