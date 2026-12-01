// The metric-definition catalogue behind GET /admin/ops/metric-definitions.
//
// Static, reviewable metadata: every operational number the console can show gets an id, a plain-language
// definition, the component it comes from, its window, its scope and the sample threshold (if any)
// below which it is withheld rather than shown as a percentile. Nothing here reads live state.

export const OPS_METRIC_DEFINITIONS = Object.freeze([
  Object.freeze({ id: 'room-total', label: 'Rooms in view', definition: 'Live rooms the activity sweep has seen; `total` is all of them, `returned` is the page size after the cap, `limit` is the cap.', source: 'adminOpsRooms', window: 'instant', scope: 'live-process', minimumSample: null }),
  Object.freeze({ id: 'recent-action-latency', label: 'Recent action latency', definition: 'P95 duration of socket action handlers from the most recent samples. Withheld until the minimum number of samples has been recorded.', source: 'metricsRegistry:action-latency-ms', window: 'recent-actions-since-process-start', scope: 'process-lifetime', minimumSample: 20 }),
  Object.freeze({ id: 'readiness-samples', label: 'Readiness history', definition: 'Bounded process-local ring of readiness states. Each sample carries one state per check plus process/release markers, never check details.', source: 'readinessHistory', window: 'bounded-ring', scope: 'process-lifetime', minimumSample: null }),
  Object.freeze({ id: 'room-creates', label: 'Rooms created', definition: 'Rooms created since process start. Independent of whether the room was ever joined or started.', source: 'opsTelemetry:joinFunnel', window: '1h, 24h, processLifetime', scope: 'process-lifetime', minimumSample: null }),
  Object.freeze({ id: 'join-successes', label: 'Successful joins', definition: 'Join-room requests that seated a player. A reconnect to an existing seat counts as a reconnect, not a new join.', source: 'opsTelemetry:joinFunnel', window: '1h, 24h, processLifetime', scope: 'process-lifetime', minimumSample: null }),
  Object.freeze({ id: 'join-rejections', label: 'Join rejections', definition: 'Refused joins by a fixed reason enum (not_found, full, wrong_code, started, rate_limited, blocked, maintenance, other). No room code or nickname is retained.', source: 'opsTelemetry:joinFunnel', window: '1h, 24h, processLifetime', scope: 'process-lifetime', minimumSample: null }),
  Object.freeze({ id: 'reconnect-outcomes', label: 'Reconnect outcomes', definition: 'Seats that came back inside their grace window, and seats whose grace expired. Counted where the existing room-reconnect counter changes.', source: 'opsTelemetry:joinFunnel', window: '1h, 24h, processLifetime', scope: 'process-lifetime', minimumSample: null }),
  Object.freeze({ id: 'lobby-to-first-round', label: 'Lobby to first round', definition: 'Elapsed time from room creation to its first started round, over bounded samples. Percentiles are withheld below the minimum sample count.', source: 'opsTelemetry:joinFunnel', window: '1h, 24h, processLifetime', scope: 'process-lifetime', minimumSample: 20 }),
  Object.freeze({ id: 'rate-limit-rejections', label: 'Rate-limit rejections', definition: 'Refusals by limiter and a closed family label. Rejection counts only: no accepted-request total exists, so no rejection rate is published.', source: 'opsTelemetry:rateLimits', window: '1h, 24h, processLifetime', scope: 'process-lifetime', minimumSample: null }),
  Object.freeze({ id: 'ai-attempted', label: 'AI decisions attempted', definition: 'Not recorded. The historical rollup has no count of decisions submitted to a provider, so the AI view omits it.', source: 'adminOpsBots:ai', window: 'rollup range', scope: 'analytics-rollup', minimumSample: null }),
  Object.freeze({ id: 'ai-fallbacks', label: 'AI fallbacks', definition: 'Not recorded. The historical rollup has no count of provider attempts that fell back to the house engine, so the AI view omits it.', source: 'adminOpsBots:ai', window: 'rollup range', scope: 'analytics-rollup', minimumSample: null }),
  Object.freeze({ id: 'ai-house-engine', label: 'House-engine decisions', definition: 'Not recorded. The historical rollup does not separate house-engine decisions, so the AI view omits it.', source: 'adminOpsBots:ai', window: 'rollup range', scope: 'analytics-rollup', minimumSample: null }),
  Object.freeze({ id: 'maintenance-outcomes', label: 'Maintenance outcomes', definition: 'A change is reported as three separate outcomes: effective (the controller applied it), persisted (durable) and auditRecorded (the trail entry was saved).', source: 'adminOpsRoutes:maintenance', window: 'per-change', scope: 'per-request', minimumSample: null }),
  Object.freeze({ id: 'audit-entries', label: 'Audit trail', definition: 'Operator changes only, with pseudonymous actors. The list reports its capacity, oldest entry and last-write status; filtering is over the returned page on the client.', source: 'adminAuditLog', window: 'bounded-log', scope: 'persisted-log', minimumSample: null }),
  Object.freeze({ id: 'analytics-pipeline-health', label: 'Analytics pipeline health', definition: 'Rollup availability and write-lag verdict, separate from the legacy stale/503 analytics gate. It never changes the legacy gate.', source: 'analyticsRollupStore:health', window: 'instant', scope: 'analytics-rollup', minimumSample: null }),
  Object.freeze({ id: 'rollup-lag-seconds', label: 'Rollup lag', definition: 'Seconds since the newest recorded gameplay bucket. Zero on an empty store, which is reported separately as `empty`.', source: 'analyticsRollupStore:health', window: 'instant', scope: 'analytics-rollup', minimumSample: null }),
  Object.freeze({ id: 'last-gameplay-activity-at', label: 'Last gameplay activity', definition: 'Timestamp of the newest gameplay bucket the rollup has recorded, or null when it has never recorded one.', source: 'analyticsRollupStore:query:quality', window: 'instant', scope: 'analytics-rollup', minimumSample: null }),
]);

export function buildOpsMetricDefinitions(now = () => Date.now()) {
  return {
    success: true,
    generatedAt: new Date(Number(now()) || Date.now()).toISOString(),
    count: OPS_METRIC_DEFINITIONS.length,
    definitions: OPS_METRIC_DEFINITIONS.map(definition => ({ ...definition })),
  };
}
