import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  BIN_MS, JOIN_REJECTION_REASONS, MIN_DURATION_SAMPLES, RATE_LIMIT_TABLE, RECONNECT_OUTCOMES,
  classifyJoinRejection, createOpsTelemetry, createWindowedCounter, noteRateLimit,
  noteRoomCreated, noteRoundStarted, noteJoinSuccess, noteJoinRejection, noteReconnect,
  setOpsTelemetry,
} from './opsTelemetry.js';

async function check(name, run) {
  try {
    await run();
    console.log(`PASS - ${name}`);
  } catch (error) {
    console.error(`FAIL - ${name}:`, error.stack || error.message);
    process.exitCode = 1;
  }
}

await check('the join reason and reconnect outcome sets are the fixed enums', () => {
  assert.deepEqual([...JOIN_REJECTION_REASONS], ['not_found', 'full', 'wrong_code', 'started', 'rate_limited', 'blocked', 'maintenance', 'other']);
  assert.deepEqual([...RECONNECT_OUTCOMES], ['recovered_within_grace', 'grace_expired']);
  assert.equal(MIN_DURATION_SAMPLES, 20);
  for (const row of RATE_LIMIT_TABLE) {
    assert.equal(typeof row.limiter, 'string');
    assert.equal(typeof row.family, 'string');
    assert.equal(typeof row.label, 'string');
  }
});

await check('join refusals map to the closed reason set without carrying text', () => {
  assert.equal(classifyJoinRejection({ error: 'Room not found.' }), 'not_found');
  assert.equal(classifyJoinRejection({ error: 'That private room code is already in use.' }), 'wrong_code');
  assert.equal(classifyJoinRejection({ error: 'The room is full.' }), 'full');
  assert.equal(classifyJoinRejection({ error: 'The match has already started.' }), 'started');
  assert.equal(classifyJoinRejection({ error: 'Too many join attempts.', code: 'RATE_LIMITED' }), 'rate_limited');
  assert.equal(classifyJoinRejection({ code: 'MAINTENANCE_PAUSED' }), 'maintenance');
  assert.equal(classifyJoinRejection({ error: 'Account deletion is pending.' }), 'blocked');
  assert.equal(classifyJoinRejection({ error: 'Something odd', code: 'UNKNOWN' }), 'other');
  assert.equal(classifyJoinRejection({ error: '<script>owner@x</script>' }), 'other', 'no raw text is returned');
});

await check('windowed counters are bounded and drop keys outside the closed set', () => {
  let clock = 1_000_000;
  const counter = createWindowedCounter({ keys: new Set(['ok', 'bad']), now: () => clock, binMs: BIN_MS, binCount: 2 });
  assert.equal(counter.increment('ok'), true);
  assert.equal(counter.increment('user@address'), false, 'an arbitrary key cannot enter');
  assert.equal(counter.increment('bad'), true);
  assert.deepEqual(counter.totals(), { ok: 1, bad: 1 });
  clock += BIN_MS;
  counter.increment('ok');
  assert.deepEqual(counter.sum(BIN_MS), { ok: 1, bad: 0 }, 'only the current bin is in a one-bin window');
  clock += BIN_MS * 4;
  assert.deepEqual(counter.sum(BIN_MS), { ok: 0, bad: 0 }, 'old bins are not counted');
});

await check('join funnel reports process labels, bounded durations and fixed rejection keys', () => {
  let clock = 1_700_000_000_000;
  const telemetry = createOpsTelemetry({ now: () => clock, maxDurationSamples: 3 });
  const room = { roomCode: 'SECRET-CODE', nickname: 'Nobody' };
  telemetry.recordRoomCreated(room);
  clock += 1_000;
  telemetry.recordJoinSuccess();
  telemetry.recordJoinRejection('full');
  telemetry.recordJoinRejection('not-a-real-reason');
  telemetry.recordRoundStarted(room);
  telemetry.recordRoundStarted(room); // first round only
  telemetry.recordReconnect('recovered_within_grace');
  telemetry.recordReconnect('bogus');

  const view = telemetry.joinFunnel();
  assert.equal(view.success, true);
  assert.match(view.processStartedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(view.uptimeSeconds, 1);
  assert.equal(view.scope, 'process-lifetime');
  const life = view.windows.processLifetime;
  assert.deepEqual(Object.keys(life).sort(), ['coveredSeconds', 'joinRejections', 'joinSuccesses', 'lobbyToFirstRound', 'reconnects', 'roomCreates']);
  assert.equal(life.roomCreates, 1);
  assert.equal(life.joinSuccesses, 1);
  assert.equal(life.joinRejections.total, 2);
  assert.equal(life.joinRejections.full, 1);
  assert.equal(life.joinRejections.other, 1, 'unknown reasons fold into other');
  assert.deepEqual(life.reconnects, { recovered_within_grace: 1, grace_expired: 0 });
  assert.equal(life.lobbyToFirstRound.sampleSize, 1);
  assert.equal(life.lobbyToFirstRound.minimumSamples, 20);
  assert.equal(life.lobbyToFirstRound.p95Ms, null, 'a percentile is withheld below the minimum');
  const text = JSON.stringify(view);
  assert.equal(text.includes('SECRET-CODE'), false, 'the room code is not in the view');
  assert.equal(text.includes('Nobody'), false, 'the nickname is not in the view');
});

await check('duration samples stay capped regardless of how many rounds are recorded', () => {
  let clock = 1_700_000_000_000;
  const telemetry = createOpsTelemetry({ now: () => clock, maxDurationSamples: 2 });
  for (let index = 0; index < 10; index += 1) {
    const room = { id: index };
    telemetry.recordRoomCreated(room);
    clock += 100;
    telemetry.recordRoundStarted(room);
  }
  const life = telemetry.joinFunnel().windows.processLifetime;
  assert.equal(life.lobbyToFirstRound.sampleSize, 2);
});

await check('rate limits are rejections only, with closed labels and no rate denominator', () => {
  const telemetry = createOpsTelemetry({ now: () => 1_700_000_000_000 });
  for (let index = 0; index < 3; index += 1) telemetry.recordRateLimit('http_global', 'all_http');
  telemetry.recordRateLimit('login_lockout', 'sign_in');
  telemetry.recordRateLimit('http_global', 'attacker@example.com'); // dropped
  const view = telemetry.rateLimits();
  assert.equal(view.basis, 'rejections-only');
  assert.equal(view.scope, 'process-lifetime');
  assert.match(view.denominatorNote, /no rejection rate/);
  assert.equal(view.limiters.length, RATE_LIMIT_TABLE.length);
  const global = view.limiters.find(row => row.limiter === 'http_global' && row.family === 'all_http');
  assert.equal(global.rejections.processLifetime, 3);
  assert.equal(view.totals.processLifetime, 4);
  assert.equal(JSON.stringify(view).includes('attacker@example.com'), false);
});

await check('the process-wide sink is inert until wired and keeps callers safe', () => {
  setOpsTelemetry(null);
  noteRateLimit('http_global', 'all_http');
  noteRoomCreated({});
  noteRoundStarted({});
  noteJoinSuccess();
  noteJoinRejection('full');
  noteReconnect('grace_expired');
  const telemetry = createOpsTelemetry({ now: () => 1_700_000_000_000 });
  setOpsTelemetry(telemetry);
  noteRateLimit('http_global', 'all_http');
  noteJoinSuccess();
  noteJoinRejection('Room not found.');
  setOpsTelemetry(null);
  const life = telemetry.joinFunnel().windows.processLifetime;
  assert.equal(telemetry.rateLimits().totals.processLifetime, 1);
  assert.equal(life.joinSuccesses, 1);
  assert.equal(life.joinRejections.not_found, 1);
});

// classifyJoinRejection matches message text, so each message it depends on is pinned to the source that emits it. A wording change
// in the server fails this test instead of quietly moving a refusal into 'other'.
await check('every join refusal message the classifier depends on is still emitted by the server, and classifies as expected', () => {
  const pins = [
    ['typed-src/serverSocketAccount.ts', 'Room not found.', { error: 'Room not found.' }, 'not_found'],
    ['typed-src/serverSocketAccount.ts', 'Too many join attempts. Try again shortly.', { error: 'Too many join attempts. Try again shortly.', code: 'RATE_LIMITED' }, 'rate_limited'],
    ['typed-src/serverSocketAccount.ts', 'That private room code is already in use. Choose another.', { error: 'That private room code is already in use. Choose another.' }, 'wrong_code'],
    ['typed-src/serverSocketAccount.ts', 'New rooms are paused for maintenance.', { error: 'New rooms are paused for maintenance.', code: 'MAINTENANCE_PAUSED' }, 'maintenance'],
    ['typed-src/rooms.ts', 'Room is full.', { error: 'Room is full.' }, 'full'],
    ['typed-src/gameRounds.ts', 'Game has already started.', { error: 'Game has already started.' }, 'started'],
    ['typed-src/socketRuntimeInvites.ts', 'That round has already started.', { error: 'That round has already started.' }, 'started'],
    ['typed-src/socketRuntimeInvites.ts', 'That room no longer exists.', { error: 'That room no longer exists.' }, 'not_found'],
    ['typed-src/socketRuntimeInvites.ts', 'That room invite is no longer valid.', { error: 'That room invite is no longer valid.' }, 'not_found'],
    ['typed-src/accountRecovery.ts', 'Account deletion is pending.', { error: 'Account deletion is pending.', code: 'ACCOUNT_DELETION_PENDING' }, 'blocked'],
  ];
  for (const [file, message, refusal, reason] of pins) {
    const source = fs.readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
    assert.ok(source.includes(`'${message}'`), `${file} still emits "${message}"`);
    assert.equal(classifyJoinRejection(refusal), reason, `"${message}" classifies as ${reason}`);
  }
});
