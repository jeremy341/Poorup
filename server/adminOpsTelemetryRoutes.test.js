import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { registerAdminOpsRoutes } from './adminOpsRoutes.js';
import { createAdminAuditLog } from './adminAuditLog.js';
import { createRoomActivityTracker } from './adminOpsReports.js';
import { createDrainController } from './drainController.js';
import { createMetricsRegistry } from './metricsRegistry.js';
import { createAnalyticsRollupStore } from './analyticsRollupStore.js';
import { createOpsTelemetry } from './opsTelemetry.js';
import { createReadinessHistory } from './readinessHistory.js';

async function check(name, run) {
  try {
    await run();
    console.log(`PASS - ${name}`);
  } catch (error) {
    console.error(`FAIL - ${name}:`, error.stack || error.message);
    process.exitCode = 1;
  }
}

const ADMIN_COOKIE = 'poorup_session=admin';
const MEMBER_COOKIE = 'poorup_session=member';
const PROCESS_START = '2026-01-01T00:00:00.000Z';

function secretRoom() {
  return {
    roomCode: 'QX7ZKD', destroyed: false, visibility: 'private',
    game: {
      started: true, roundNumber: 2, lastEndReason: null, feed: [{ text: 'private chat' }],
      players: [
        { id: 'p1', nickname: 'Zelda', clientId: 'client-77', accountId: 'acct-77', isBot: false, disconnected: false },
        { id: 'p2', nickname: 'Botty', isBot: true, disconnected: false },
      ],
    },
  };
}

async function listen(app) {
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, resolve));
  return { base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(resolve => server.close(resolve)) };
}

function buildHarness({ rooms = new Map([['QX7ZKD', secretRoom()]]), rollup = createAnalyticsRollupStore({}), persistAudit = true } = {}) {
  const app = express();
  const auditLog = createAdminAuditLog({ key: 'test-key' });
  let clock = Date.parse(PROCESS_START);
  const opsTelemetry = createOpsTelemetry({ now: () => clock });
  const readinessHistory = createReadinessHistory({ now: () => clock });
  readinessHistory.bindSampler(() => ({
    state: 'ok',
    checks: [{ id: 'mode', state: 'ok' }, { id: 'stores', state: 'ok' }, { id: 'backup', state: null }],
    releaseId: 'rel-1', mode: 'normal', processStartedAt: PROCESS_START,
  }));
  readinessHistory.sampleNow();
  const metrics = createMetricsRegistry();
  const maintenance = createDrainController({ getActiveRounds: () => 0, onChange: () => persistAudit ? undefined : false });
  registerAdminOpsRoutes(app, {
    accountResolver: req => req.headers.cookie === ADMIN_COOKIE ? { id: 'acct-admin' } : req.headers.cookie === MEMBER_COOKIE ? { id: 'acct-member' } : null,
    adminIds: ['acct-admin'],
    maintenance,
    auditLog,
    metrics,
    rollup,
    providerManager: null,
    roomManager: { rooms },
    roomActivity: createRoomActivityTracker({ now: () => clock }),
    readRuntime: () => ({ uptimeSeconds: 120, sockets: 3, rooms: rooms.size, activeRounds: 0, backup: { configured: false, fresh: true, lastRunAt: null, failures: 0 }, backupIntervalMs: null, storesLoaded: true, dataDirectory: true }),
    now: () => clock,
    opsTelemetry,
    readinessHistory,
    processStartedAt: PROCESS_START,
  });
  return { app, auditLog, maintenance, opsTelemetry, readinessHistory, rollup, metrics, advance: ms => { clock += ms; } };
}

const call = (base, pathname, { cookie = ADMIN_COOKIE, method = 'GET', body, headers = {} } = {}) => fetch(`${base}${pathname}`, {
  method,
  headers: { ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
  body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
});

const NEW_GETS = ['/admin/ops/health-history', '/admin/ops/join-funnel', '/admin/ops/rate-limits', '/admin/ops/metric-definitions', '/admin/ops/analytics-pipeline'];

const harness = buildHarness();
const { base, close } = await listen(harness.app);
try {
  await check('every new operational endpoint is admin-only and no-store', async () => {
    for (const route of NEW_GETS) {
      const anonymous = await call(base, route, { cookie: null });
      assert.equal(anonymous.status, 401, route);
      assert.equal(anonymous.headers.get('cache-control'), 'no-store', route);
      const member = await call(base, route, { cookie: MEMBER_COOKIE });
      assert.equal(member.status, 403, route);
      assert.equal(member.headers.get('cache-control'), 'no-store', route);
      assert.equal((await call(base, route, { headers: { origin: 'https://evil.example' } })).status, 403, route);
      assert.equal((await call(base, route, { headers: { origin: base } })).status, 200, route);
    }
  });

  await check('status adds process labels and a bounded recent-action latency', async () => {
    const body = await (await call(base, '/admin/ops/status')).json();
    assert.equal(body.processStartedAt, PROCESS_START);
    assert.equal(body.uptimeSeconds, 120);
    assert.equal(body.scope, 'process-lifetime');
    assert.deepEqual(body.recentActionLatency, {
      p95Ms: null, sampleSize: 0, minimumSamples: 20,
      window: 'recent-actions-since-process-start', maxSamples: 1024,
    });
    for (let index = 0; index < 25; index += 1) harness.metrics.recordMetric('action-latency-ms', 10 + index, { scope: 'socket' });
    const after = await (await call(base, '/admin/ops/status')).json();
    assert.equal(after.recentActionLatency.sampleSize, 25);
    assert.equal(typeof after.recentActionLatency.p95Ms, 'number');
    assert.equal(after.health.latencyP95Ms, after.recentActionLatency.p95Ms);
  });

  await check('rooms adds total/returned/limit and a firstSeenAt alias without leaking identity', async () => {
    const response = await call(base, '/admin/ops/rooms');
    const text = await response.text();
    ['QX7ZKD', 'Zelda', 'Botty', 'client-77', 'acct-77', 'private chat'].forEach(fragment => assert.equal(text.includes(fragment), false, fragment));
    const body = JSON.parse(text);
    assert.equal(body.total, 1);
    assert.equal(body.returned, 1);
    assert.equal(body.limit, 200);
    assert.deepEqual(body.totals, { rooms: 1, lobby: 0, playing: 1, humans: 1, bots: 1 });
    assert.equal(body.rooms[0].firstSeenAt, PROCESS_START);
  });

  await check('health-history returns bounded, process-local samples with markers', async () => {
    const body = await (await call(base, '/admin/ops/health-history')).json();
    assert.equal(body.success, true);
    assert.equal(body.scope, 'process-lifetime');
    assert.equal(body.processStartedAt, PROCESS_START);
    assert.equal(body.sampleIntervalMs, 60_000);
    assert.equal(body.samples.length, 1);
    assert.deepEqual(body.samples[0].checks, { mode: 'ok', stores: 'ok', backup: null });
    assert.equal(body.markers[0].kind, 'process-start');
    assert.equal(body.markers[0].releaseId, 'rel-1');
    assert.ok(body.capacity > 0 && body.capacity <= 1000);
  });

  await check('join-funnel and rate-limits report the closed enums and zero denominators are absent', async () => {
    const room = { id: 'room' };
    harness.opsTelemetry.recordRoomCreated(room);
    harness.advance(1000);
    harness.opsTelemetry.recordJoinSuccess();
    harness.opsTelemetry.recordJoinRejection('wrong_code');
    harness.opsTelemetry.recordReconnect('grace_expired');
    harness.opsTelemetry.recordRateLimit('http_global', 'all_http');
    const funnel = await (await call(base, '/admin/ops/join-funnel')).json();
    assert.equal(funnel.scope, 'process-lifetime');
    assert.equal(funnel.processStartedAt, PROCESS_START);
    const life = funnel.windows.processLifetime;
    assert.equal(life.roomCreates, 1);
    assert.equal(life.joinSuccesses, 1);
    assert.equal(life.joinRejections.wrong_code, 1);
    assert.equal(life.joinRejections.total, 1);
    assert.equal(life.reconnects.grace_expired, 1);
    assert.equal(life.lobbyToFirstRound.minimumSamples, 20);
    const pressure = await (await call(base, '/admin/ops/rate-limits')).json();
    assert.equal(pressure.basis, 'rejections-only');
    assert.equal(pressure.denominatorNote.includes('no rejection rate'), true);
    assert.equal(pressure.totals.processLifetime, 1);
    assert.equal(pressure.limiters.length, 17);
  });

  await check('metric-definitions expose every id with a window and scope', async () => {
    const body = await (await call(base, '/admin/ops/metric-definitions')).json();
    assert.equal(body.success, true);
    assert.equal(body.count, body.definitions.length);
    assert.ok(body.definitions.length >= 15);
    for (const definition of body.definitions) {
      assert.deepEqual(Object.keys(definition).sort(), ['definition', 'id', 'label', 'minimumSample', 'scope', 'source', 'window']);
      assert.ok(definition.id && definition.label && definition.definition && definition.source && definition.window && definition.scope);
      assert.equal(definition.minimumSample === null || definition.minimumSample > 0, true);
    }
    assert.ok(body.definitions.some(item => item.id === 'recent-action-latency' && item.minimumSample === 20));
  });

  await check('analytics-pipeline reports lag and last activity without the legacy stale gate', async () => {
    harness.rollup.record('match-start', { started: 1 }, { seasonId: 's' });
    const body = await (await call(base, '/admin/ops/analytics-pipeline')).json();
    assert.equal(body.success, true);
    assert.ok(['ok', 'degraded', 'down', 'unknown'].includes(body.pipelineHealth));
    assert.equal(typeof body.rollupLagSeconds, 'number');
    assert.equal(typeof body.rollup.loaded, 'boolean');
    assert.deepEqual(Object.keys(body.rollup).sort(), ['empty', 'fresh', 'loaded', 'oldestAt', 'pendingWrites', 'rejectedEvents']);
    assert.equal(Object.hasOwn(body, 'dataQuality'), false, 'no legacy analytics envelope is borrowed');
  });
} finally {
  await close();
}

const changed = buildHarness();
const changedServer = await listen(changed.app);
try {
  await check('maintenance reports effective, persisted and auditRecorded as separate outcomes', async () => {
    const post = body => call(changedServer.base, '/admin/ops/maintenance', { method: 'POST', body });
    const ok = await (await post({ mode: 'maintenance' })).json();
    assert.deepEqual(ok.outcomes, { effective: true, persisted: true, auditRecorded: true });
    assert.equal(ok.auditRecorded, true);
    // A drain during maintenance is refused: effective=false, but the refusal
    // itself is still audited so the trail stays complete.
    const refused = await (await post({ mode: 'draining' })).json();
    assert.equal(refused.success, false);
    assert.equal(refused.outcomes.effective, false);
    await post({ mode: 'normal' });
    const invalid = await (await post({ mode: 'explode' })).json();
    assert.deepEqual(invalid.outcomes, { effective: false, persisted: null, auditRecorded: true });
  });

  await check('the audit list reports capacity, oldest entry and the client filtering scope', async () => {
    for (let index = 0; index < 5; index += 1) {
      changed.auditLog.record({ area: 'release', action: 'mode', target: `mode-${index}`, accountId: 'acct-admin', outcome: 'ok' });
    }
    const body = await (await call(changedServer.base, '/admin/ops/audit?limit=2')).json();
    assert.equal(body.returned, 2);
    assert.equal(body.limit, 2);
    assert.equal(body.total >= 5, true);
    assert.equal(typeof body.capacity, 'number');
    assert.ok(typeof body.oldestAt === 'string' || body.oldestAt === null);
    assert.equal(body.lastWriteOk, true);
    assert.deepEqual(body.filtering, { scope: 'returned-entries', serverSide: false, limit: 2, returned: 2 });
    assert.equal(body.health.entries >= 5, true);
    assert.equal(body.health.capacity, body.capacity);
  });
} finally {
  await changedServer.close();
}

const unsaved = buildHarness({ persistAudit: false });
const unsavedServer = await listen(unsaved.app);
try {
  await check('a failed persist is visible as a separate false outcome while the change still applies', async () => {
    const body = await (await call(unsavedServer.base, '/admin/ops/maintenance', { method: 'POST', body: { mode: 'maintenance' } })).json();
    assert.equal(body.success, true);
    assert.equal(body.persisted, false);
    assert.deepEqual(body.outcomes, { effective: true, persisted: false, auditRecorded: true });
    assert.equal(unsaved.maintenance.snapshot().mode, 'maintenance');
  });
} finally {
  await unsavedServer.close();
}

const unloadedRollup = { health: () => ({ loaded: false }), query: () => ({}) };
const unloaded = buildHarness({ rollup: unloadedRollup });
const unloadedServer = await listen(unloaded.app);
try {
  await check('the legacy rollup-unavailable behaviour is unchanged', async () => {
    const response = await call(unloadedServer.base, '/admin/ops/bots');
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { success: false, error: 'Rollup unavailable.' });
    const pipeline = await (await call(unloadedServer.base, '/admin/ops/analytics-pipeline')).json();
    assert.equal(pipeline.pipelineHealth, 'down');
  });
} finally {
  await unloadedServer.close();
}

// Reads are side-effect free: a repeated health-history GET never appends a sample (samples come from the readiness timer).
{
  const harness = buildHarness();
  const server = await listen(harness.app);
  try {
    await check('a repeated health-history GET does not change the stored history', async () => {
      harness.advance(10 * 60_000);
      const before = harness.readinessHistory.snapshot().samples.length;
      for (let index = 0; index < 3; index += 1) assert.equal((await call(server.base, '/admin/ops/health-history')).status, 200);
      assert.equal(harness.readinessHistory.snapshot().samples.length, before, 'a read does not write a sample');
    });
  } finally {
    await server.close();
  }
}

// The pipeline read calls rollup.query() (which prunes), so it is cached for a few seconds instead of running on every GET.
{
  const realRollup = createAnalyticsRollupStore({});
  let queries = 0;
  const counting = { health: () => realRollup.health(), query: request => { queries += 1; return realRollup.query(request); } };
  const harness = buildHarness({ rollup: counting });
  const server = await listen(harness.app);
  try {
    await check('the analytics pipeline quality read is cached for a few seconds per process', async () => {
      assert.equal((await call(server.base, '/admin/ops/analytics-pipeline')).status, 200);
      assert.equal((await call(server.base, '/admin/ops/analytics-pipeline')).status, 200);
      assert.equal(queries, 1, 'a second GET inside the cache window reuses the first read');
      harness.advance(6_000);
      assert.equal((await call(server.base, '/admin/ops/analytics-pipeline')).status, 200);
      assert.equal(queries, 2, 'a read after the window runs the query again');
    });
  } finally {
    await server.close();
  }
}

// Without the telemetry wiring, every process-telemetry endpoint answers the same well-shaped 'unavailable' scope instead of failing.
{
  const app = express();
  registerAdminOpsRoutes(app, {
    accountResolver: req => req.headers.cookie === ADMIN_COOKIE ? { id: 'acct-admin' } : null,
    adminIds: ['acct-admin'],
    maintenance: createDrainController({ getActiveRounds: () => 0, onChange: () => undefined }),
    roomManager: { rooms: new Map() },
    roomActivity: createRoomActivityTracker({ now: () => 0 }),
    readRuntime: () => ({}),
    now: () => Date.parse(PROCESS_START),
    processStartedAt: PROCESS_START,
  });
  const server = await listen(app);
  try {
    await check('unwired telemetry endpoints answer scope unavailable', async () => {
      for (const [route, scope] of [['/admin/ops/join-funnel', 'join-funnel'], ['/admin/ops/rate-limits', 'rate-limits'], ['/admin/ops/health-history', 'health-history']]) {
        const body = await (await call(server.base, route)).json();
        assert.equal(body.success, true, route);
        assert.equal(body.scope, 'unavailable', route);
        assert.equal(body.uptimeSeconds, null, route);
        assert.match(body.reason, new RegExp(scope), route);
      }
    });
  } finally {
    await server.close();
  }
}
