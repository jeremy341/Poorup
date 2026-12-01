import assert from 'node:assert/strict';
import {
  CHECK_STATES, DEFAULT_SAMPLE_MS, MAX_CAPACITY, MAX_MARKERS, MAX_SAMPLE_MS, MIN_SAMPLE_MS,
  createReadinessHistory, readReadinessSampleMs,
} from './readinessHistory.js';
import { readinessSample } from './healthRoutes.js';

async function check(name, run) {
  try {
    await run();
    console.log(`PASS - ${name}`);
  } catch (error) {
    console.error(`FAIL - ${name}:`, error.stack || error.message);
    process.exitCode = 1;
  }
}

await check('the optional sample interval is clamped and blank means the default', () => {
  assert.equal(readReadinessSampleMs({}), DEFAULT_SAMPLE_MS);
  assert.equal(readReadinessSampleMs({ POORUP_READINESS_SAMPLE_MS: '' }), DEFAULT_SAMPLE_MS);
  assert.equal(readReadinessSampleMs({ POORUP_READINESS_SAMPLE_MS: 'nonsense' }), DEFAULT_SAMPLE_MS);
  assert.equal(readReadinessSampleMs({ POORUP_READINESS_SAMPLE_MS: '1000' }), MIN_SAMPLE_MS);
  assert.equal(readReadinessSampleMs({ POORUP_READINESS_SAMPLE_MS: '99999999' }), MAX_SAMPLE_MS);
  assert.equal(readReadinessSampleMs({ POORUP_READINESS_SAMPLE_MS: '15000' }), 15_000);
});

await check('a sampler can be injected, the timer is unrefd and samples start empty', () => {
  let clock = 1_700_000_000_000;
  let callback = null;
  let unrefCalled = false;
  let cleared = false;
  const history = createReadinessHistory({
    now: () => clock,
    capacity: 4,
    intervalMs: 5_000,
    setIntervalFn: fn => { callback = fn; return { unref() { unrefCalled = true; } }; },
    clearIntervalFn: () => { cleared = true; },
  });
  assert.equal(unrefCalled, false, 'no timer exists before start()');
  assert.deepEqual(history.snapshot().samples, []);
  history.bindSampler(() => ({
    state: 'ok',
    checks: [{ id: 'mode', state: 'ok' }, { id: 'backup', state: 'fail' }, { id: 'mystery', state: 'wrong' }],
    releaseId: 'rel.1', mode: 'normal', processStartedAt: '2026-01-01T00:00:00.000Z',
  }));
  assert.equal(history.start(), true);
  assert.equal(typeof callback, 'function');
  assert.equal(unrefCalled, true);
  const first = history.snapshot();
  assert.equal(first.samples.length, 1);
  assert.equal(first.samples[0].state, 'ok');
  assert.equal(first.samples[0].checks.mode, 'ok');
  assert.equal(first.samples[0].checks.backup, 'fail');
  assert.equal(first.samples[0].checks.mystery, null, 'an invalid state becomes null');
  assert.equal(first.processStartedAt, '2026-01-01T00:00:00.000Z');
  assert.deepEqual(first.markers[0], { kind: 'process-start', at: '2026-01-01T00:00:00.000Z', releaseId: 'rel.1', mode: 'normal' });
  history.start();
  assert.equal(cleared, false, 'starting twice does not create a second timer');
  history.stop();
  assert.equal(cleared, true);
});

await check('history is bounded, markers record release and mode changes, and a throwing sampler is skipped', () => {
  let clock = 1_700_000_000_000;
  let release = 'rel-a';
  let mode = 'normal';
  let throwOnce = false;
  const history = createReadinessHistory({
    now: () => clock, capacity: 3, intervalMs: 5_000,
    setIntervalFn: () => ({ unref() {} }), clearIntervalFn: () => {},
  });
  history.bindSampler(() => {
    if (throwOnce) { throwOnce = false; throw new Error('check crashed'); }
    return { state: 'ok', checks: [{ id: 'mode', state: 'ok' }], releaseId: release, mode, processStartedAt: '2026-01-01T00:00:00.000Z' };
  });
  for (let index = 0; index < 6; index += 1) {
    if (index === 2) throwOnce = true;
    if (index === 3) release = 'rel-b';
    if (index === 4) mode = 'draining';
    clock += 5_000;
    history.sampleNow();
  }
  const snapshot = history.snapshot();
  assert.equal(snapshot.samples.length, 3, 'the ring never exceeds its capacity');
  assert.ok(snapshot.capacity <= MAX_CAPACITY);
  assert.deepEqual(snapshot.checkIds, ['mode']);
  const kinds = snapshot.markers.map(marker => marker.kind);
  assert.ok(kinds.includes('process-start'));
  assert.ok(kinds.includes('release-change'));
  assert.ok(kinds.includes('mode-change'));
  assert.ok(snapshot.markers.length <= MAX_MARKERS);
});

await check('a read refreshes a stale timeline without a running timer', () => {
  let clock = 1_700_000_000_000;
  const history = createReadinessHistory({ now: () => clock, intervalMs: 5_000, setIntervalFn: () => ({ unref() {} }) });
  history.bindSampler(() => ({ state: 'warn', checks: [{ id: 'backup', state: 'warn' }] }));
  history.ensureFresh();
  assert.equal(history.snapshot().samples.length, 1);
  clock += 1_000;
  history.ensureFresh();
  assert.equal(history.snapshot().samples.length, 1, 'a fresh sample is reused');
  clock += 5_000;
  history.ensureFresh();
  assert.equal(history.snapshot().samples.length, 2);
});

await check('timeline checks are closed states with no detail text from readiness inputs', () => {
  const sample = readinessSample({
    snapshot: { mode: 'draining' },
    rollup: { loaded: true, fresh: true, empty: false },
    backup: { configured: true, fresh: false },
    storesLoaded: true,
    ready: false,
    releaseId: 'rel-1',
  }, { processStartedAt: '2026-01-01T00:00:00.000Z' });
  assert.equal(sample.state, 'warn');
  assert.equal(sample.mode, 'draining');
  assert.equal(sample.releaseId, 'rel-1');
  assert.equal(sample.processStartedAt, '2026-01-01T00:00:00.000Z');
  assert.deepEqual(sample.checks.map(check => check.id), ['mode', 'stores', 'backup', 'analyticsRollup']);
  assert.deepEqual(sample.checks.map(check => check.state), ['warn', 'ok', 'fail', 'ok']);
  for (const check of sample.checks) {
    assert.ok(check.state === null || CHECK_STATES.includes(check.state));
    assert.deepEqual(Object.keys(check).sort(), ['id', 'state'], 'no detail text reaches a sample');
  }
  const broken = readinessSample({
    snapshot: { mode: 'normal' }, rollup: {}, backup: { configured: true, get fresh() { throw new Error('boom'); } },
    storesLoaded: true, ready: true, releaseId: 'local',
  });
  assert.equal(broken.checks.find(check => check.id === 'backup').state, null, 'a throwing check is null, not a lost sample');
});

// An unloaded analytics rollup is a warning beside the readiness state, never a fail next to an ok overall state. The legacy /readyz
// predicate does not include the rollup, so the overall state is unchanged by it.
{
  const collected = (rollup, ready = true) => ({ snapshot: { mode: 'normal' }, rollup, backup: { configured: false }, storesLoaded: true, ready, releaseId: 'release-1' });
  const rollupState = sample => sample.checks.find(check => check.id === 'analyticsRollup').state;
  const unloaded = readinessSample(collected({ loaded: false, fresh: false, empty: true }));
  assert.equal(rollupState(unloaded), 'warn', 'an unloaded rollup is reported as a warning');
  assert.equal(unloaded.state, 'ok', 'the overall state still follows the legacy readiness predicate');
  assert.equal(rollupState(readinessSample(collected({ loaded: true, fresh: true, empty: false }))), 'ok');
  assert.equal(rollupState(readinessSample(collected({ loaded: true, fresh: false, empty: false }))), 'warn', 'a stale rollup is a warning');
  assert.equal(rollupState(readinessSample(collected({ loaded: true, fresh: false, empty: true }))), 'ok', 'an empty rollup is not stale');
  assert.equal(readinessSample(collected({ loaded: false }, false)).state, 'fail', 'a genuinely not-ready process still reports fail');
  console.log('PASS an unloaded rollup is a warning, and the overall readiness state is unchanged');
}
