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
  const cases = [
    [undefined, DEFAULT_SAMPLE_MS],
    ['', DEFAULT_SAMPLE_MS],
    ['nonsense', DEFAULT_SAMPLE_MS],
    ['1000', MIN_SAMPLE_MS],
    ['99999999', MAX_SAMPLE_MS],
    ['15000', 15_000],
  ];
  for (const [value, expected] of cases) {
    const env = value === undefined ? {} : { POORUP_READINESS_SAMPLE_MS: value };
    assert.equal(readReadinessSampleMs(env), expected, `sample interval for ${String(value)}`);
  }
});

function historyFixture(options = {}) {
  let clock = 1_700_000_000_000;
  const history = createReadinessHistory({
    now: () => clock,
    intervalMs: 5_000,
    setIntervalFn: () => ({ unref() {} }),
    clearIntervalFn: () => {},
    ...options,
  });
  return { history, advance: ms => { clock += ms; } };
}

const PROCESS_START = '2026-01-01T00:00:00.000Z';

function sample(overrides = {}) {
  return {
    state: 'ok',
    checks: [{ id: 'mode', state: 'ok' }],
    releaseId: 'rel-a',
    mode: 'normal',
    processStartedAt: PROCESS_START,
    ...overrides,
  };
}

function collectedReadiness(overrides = {}) {
  return {
    snapshot: { mode: 'normal' },
    rollup: {},
    backup: { configured: false },
    storesLoaded: true,
    ready: true,
    releaseId: 'release-1',
    ...overrides,
  };
}

await check('a sampler can be injected, the timer is unrefd and samples start empty', () => {
  let callback = null;
  let unrefCalled = false;
  let cleared = false;
  const { history } = historyFixture({
    capacity: 4,
    setIntervalFn: fn => { callback = fn; return { unref() { unrefCalled = true; } }; },
    clearIntervalFn: () => { cleared = true; },
  });
  assert.equal(unrefCalled, false, 'no timer exists before start()');
  assert.deepEqual(history.snapshot().samples, []);
  history.bindSampler(() => sample({
    checks: [{ id: 'mode', state: 'ok' }, { id: 'backup', state: 'fail' }, { id: 'mystery', state: 'wrong' }],
    releaseId: 'rel.1',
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
  assert.equal(first.processStartedAt, PROCESS_START);
  assert.deepEqual(first.markers[0], { kind: 'process-start', at: PROCESS_START, releaseId: 'rel.1', mode: 'normal' });
  history.start();
  assert.equal(cleared, false, 'starting twice does not create a second timer');
  history.stop();
  assert.equal(cleared, true);
});

await check('history is bounded, markers record release and mode changes, and a throwing sampler is skipped', () => {
  let release = 'rel-a';
  let mode = 'normal';
  let throwOnce = false;
  const { history, advance } = historyFixture({ capacity: 3 });
  history.bindSampler(() => {
    if (throwOnce) { throwOnce = false; throw new Error('check crashed'); }
    return sample({ releaseId: release, mode });
  });
  for (let index = 0; index < 6; index += 1) {
    if (index === 2) throwOnce = true;
    if (index === 3) release = 'rel-b';
    if (index === 4) mode = 'draining';
    advance(5_000);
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
  const { history, advance } = historyFixture();
  history.bindSampler(() => ({ state: 'warn', checks: [{ id: 'backup', state: 'warn' }] }));
  history.ensureFresh();
  assert.equal(history.snapshot().samples.length, 1);
  advance(1_000);
  history.ensureFresh();
  assert.equal(history.snapshot().samples.length, 1, 'a fresh sample is reused');
  advance(5_000);
  history.ensureFresh();
  assert.equal(history.snapshot().samples.length, 2);
});

await check('timeline checks are closed states with no detail text from readiness inputs', () => {
  const recorded = readinessSample(collectedReadiness({
    snapshot: { mode: 'draining' },
    rollup: { loaded: true, fresh: true, empty: false },
    backup: { configured: true, fresh: false },
    ready: false,
    releaseId: 'rel-1',
  }), { processStartedAt: PROCESS_START });
  assert.equal(recorded.state, 'warn');
  assert.equal(recorded.mode, 'draining');
  assert.equal(recorded.releaseId, 'rel-1');
  assert.equal(recorded.processStartedAt, PROCESS_START);
  assert.deepEqual(recorded.checks.map(check => check.id), ['mode', 'stores', 'backup', 'analyticsRollup']);
  assert.deepEqual(recorded.checks.map(check => check.state), ['warn', 'ok', 'fail', 'ok']);
  for (const check of recorded.checks) {
    assert.ok(check.state === null || CHECK_STATES.includes(check.state));
    assert.deepEqual(Object.keys(check).sort(), ['id', 'state'], 'no detail text reaches a sample');
  }
  const broken = readinessSample(collectedReadiness({
    backup: { configured: true, get fresh() { throw new Error('boom'); } }, releaseId: 'local',
  }));
  assert.equal(broken.checks.find(check => check.id === 'backup').state, null, 'a throwing check is null, not a lost sample');
});

// An unloaded analytics rollup is a warning beside the readiness state, never a fail next to an ok overall state. The legacy /readyz
// predicate does not include the rollup, so the overall state is unchanged by it.
{
  const rollupState = sample => sample.checks.find(check => check.id === 'analyticsRollup').state;
  const unloaded = readinessSample(collectedReadiness({ rollup: { loaded: false, fresh: false, empty: true } }));
  assert.equal(rollupState(unloaded), 'warn', 'an unloaded rollup is reported as a warning');
  assert.equal(unloaded.state, 'ok', 'the overall state still follows the legacy readiness predicate');
  const cases = [
    { fresh: true, empty: false, expected: 'ok', explanation: 'a fresh rollup is healthy' },
    { fresh: false, empty: false, expected: 'warn', explanation: 'a stale rollup is a warning' },
    { fresh: false, empty: true, expected: 'ok', explanation: 'an empty rollup is not stale' },
  ];
  for (const { fresh, empty, expected, explanation } of cases) {
    const sample = readinessSample(collectedReadiness({ rollup: { loaded: true, fresh, empty } }));
    assert.equal(rollupState(sample), expected, explanation);
  }
  assert.equal(readinessSample(collectedReadiness({ rollup: { loaded: false }, ready: false })).state, 'fail', 'a genuinely not-ready process still reports fail');
  console.log('PASS an unloaded rollup is a warning, and the overall readiness state is unchanged');
}
