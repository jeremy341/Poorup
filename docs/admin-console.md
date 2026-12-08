# Admin console

The legacy operator console is served at `/admin/legacy` (the old `/admin/analytics`
entry point is historical). The newer Admin Desk lives at `/admin` and is
documented in [admin-desk-ui.md](admin-desk-ui.md).
It is a single-page view in the normal client (`public/clientAdminConsole.js`,
`public/clientAdminOps.js`, `public/clientAnalyticsPage.js`) backed by admin-only
JSON endpoints on the server. Admin accounts are listed in
`POORUP_ADMIN_ACCOUNT_IDS`.

## Tabs

The selected tab is kept in the URL as `?tab=`. Unknown values fall back to
`status`.

| Tab | `tab` id | What it shows |
| --- | --- | --- |
| Analytics | `status`, `matches`, `economy` | A health verdict and six KPI tiles, then Overview (matches started), Match health (starts, completions, stalls, reconnect and AFK rate) or Economy (feature adoption). A `1H / 24H / 7D / 30D` window control applies to these views and to Bots. |
| Rooms | `rooms` | Live rooms table and totals; refreshes every 15 seconds while shown. |
| Bots & AI | `bots` | Bot and AI-decision usage, the active provider and its state, the provider profile editor and the provider change log. |
| Release | `release` | Maintenance and drain control: release id, drain deadline, player message, and the release change log. |

## Endpoints

All are admin-only: no session is `401`, a non-admin is `403`, every answer is
`no-store`, writes need a same-origin request and share the write rate limit
(see [rate-limits.md](rate-limits.md)). Bodies are JSON shaped `{ success, ... }`.
The exact response shapes are pinned by `server/adminOpsRoutes.test.js`.

**Read cost and budgets.** The `/admin/ops/*` GET routes have **no route budget**, by decision. They are admin-only, `no-store`, and answer from bounded process memory; a per-route budget would throttle the console during the incidents it exists to show. The global per-address HTTP limiter still applies. Reads are side-effect free: `GET /admin/ops/health-history` returns the ring as it stands and never appends a sample (samples come from the readiness timer started on listen, every `POORUP_READINESS_SAMPLE_MS`, 60 s by default). `GET /admin/ops/analytics-pipeline` runs the rollup's quality query, which prunes stored buckets as a side effect, so that read is cached for 5 s per process: a burst of GETs costs one query per 5 s.

| Endpoint | Purpose |
| --- | --- |
| `GET /admin/ops/status` | Health checks (backup, errors, restore, latency, storage), uptime, sockets, rooms, and the maintenance state. Adds process-lifetime labels and `recentActionLatency`. |
| `POST /admin/ops/maintenance` | Set `normal`, `draining` or `maintenance` through the same controller as `/internal/maintenance`. A `releaseId` allows letters, digits, `.`, `_`, `-` (1 to 80 characters). A `deadline` must be in the future and at most 14 days ahead, because it is armed with `setTimeout`. Adds `outcomes`. |
| `POST /admin/ops/lockout` | Turn the public "under maintenance" panel on or off (`reopen: true` returns to normal). Adds `outcomes`. |
| `GET /admin/ops/rooms` | Live rooms: a one-way hashed id, phase, visibility, human and bot counts, age, idle time, stalled flag. Newest first, capped at 200. Adds `total`/`returned`/`limit` and a per-room `firstSeenAt` alias. |
| `GET /admin/ops/bots?range=hour\|day\|week\|month` | Bot matches, AI decisions, fallbacks and fallback rate from the rollup, plus the live provider state. Adds an `ai` view of the provider state and the rollup's durability. |
| `GET /admin/ops/audit` | The newest audit entries (default 50, up to 500). Adds trail bounds and the client filtering scope. |
| `GET /admin/ops/health-history` | Bounded, process-local readiness samples with process/release markers. |
| `GET /admin/ops/join-funnel` | Room creates, joins, fixed-reason rejections, reconnect outcomes and bounded lobby-to-first-round samples. |
| `GET /admin/ops/rate-limits` | Refusals by limiter and closed family label. Rejection counts only. |
| `GET /admin/ops/metric-definitions` | Static catalogue describing every operational metric: definition, source, window, scope and minimum sample. |
| `GET /admin/ops/analytics-pipeline` | Rollup write-pipeline health, lag and last gameplay activity, separate from the legacy analytics gate. |
| `GET /admin/analytics/balance` | The analytics rollup (KPIs, series, `dataQuality`). Also `summary` and `drilldown` beside it. |
| `/admin/ai/*` | AI provider profiles: list, create, edit, test, activate, delete (`server/aiProviderRoutes.js`). |

Privacy rule: no payload carries room codes, nicknames, account ids, client ids
or chat. Unknown numbers are `null`, never invented. Audit entries hold a
pseudonymous actor and the action only, never keys, URLs, messages or account
ids; the maintenance entry records the mode alone.

## Live counters

Counters in `server/metricsRegistry.js` are read through `summarizeRuntimeMetrics`.
An unobserved counter is `null` ("not recorded yet"); `restore-failures` starts
at zero.

- `bot-fallbacks`: a bot decision the AI was asked for but the house engine
  answered instead (rule in `classifyBotDecision`, `server/socketRuntime.js`).
  Deliberate house policy (no-AI rooms, auction rules, phase resolution, shadow
  mode) never counts.
- `room-reconnects`: a seat that lost its socket and came back inside its grace
  period, counted where the disconnect timer is cleared (`clearDisconnectTimer`).
- `restore-failures`: `restore-session` failed while a retained seat existed.

## Process-local telemetry (additive)

The endpoints below are admin-only and `no-store` like the rest of `/admin/ops/*`. Their numbers are bounded and live only in this process: a restart starts a new series. No answer carries an account id, client id, nickname, room code, address, chat, or raw health-check detail. Every answer names its process start, uptime and `scope: 'process-lifetime'` (except the rollup-backed view, which is `scope: 'analytics-rollup'`).

### Configuration

`POORUP_READINESS_SAMPLE_MS` sets the interval between readiness samples for `/admin/ops/health-history`. Blank or invalid uses `60000` ms; values are clamped to `5000`–`3600000` ms. It is optional and documented in `.env.example`. The timer starts when the server begins listening (never at import, so tests that load the server do not sample), is `unref`'d, and is stopped on shutdown.

### `GET /admin/ops/status` — additive fields

```json
{
  "processStartedAt": "2026-11-23T09:00:00.000Z",
  "uptimeSeconds": 120,
  "scope": "process-lifetime",
  "recentActionLatency": {
    "p95Ms": 84,
    "sampleSize": 312,
    "minimumSamples": 20,
    "window": "recent-actions-since-process-start",
    "maxSamples": 1024
  }
}
```

`p95Ms` is `null` until at least 20 samples exist. The percentile is over the newest 1024 action durations, not a time window; a quiet server keeps older samples. `success`, `generatedAt`, `health` and `maintenance` are unchanged.

### `GET /admin/ops/rooms` — additive fields

```json
{
  "total": 137,
  "returned": 137,
  "limit": 200,
  "rooms": [
    {
      "id": "r-a1b2c3",
      "firstSeenAt": "2026-11-23T09:01:12.000Z",
      "phase": "playing",
      "visibility": "public",
      "humans": 3,
      "bots": 1,
      "round": 2,
      "ageSeconds": 48,
      "idleSeconds": 6,
      "stalled": false
    }
  ]
}
```

`firstSeenAt` is the same clock already used for `ageSeconds`, as an ISO alias. `total` counts every room in view, `returned` the rows in `rooms`, and `limit` the 200-row cap. The existing `totals` phase/seat breakdown is unchanged.

### `GET /admin/ops/health-history`

```json
{
  "success": true,
  "generatedAt": "2026-11-23T09:02:00.000Z",
  "capacity": 288,
  "sampleIntervalMs": 60000,
  "processStartedAt": "2026-11-23T09:00:00.000Z",
  "scope": "process-lifetime",
  "checkIds": ["mode", "stores", "backup", "analyticsRollup"],
  "samples": [
    {
      "at": "2026-11-23T09:01:00.000Z",
      "state": "ok",
      "checks": { "mode": "ok", "stores": "ok", "backup": null, "analyticsRollup": "ok" },
      "releaseId": "rel-7",
      "mode": "normal"
    }
  ],
  "markers": [
    { "kind": "process-start", "at": "2026-11-23T09:00:00.000Z", "releaseId": "rel-7", "mode": "normal" }
  ]
}
```

Each check state is `ok`, `warn`, `fail`, or `null` when it could not be measured. Markers are `process-start`, `release-change` or `mode-change`. `backup: null` means no backup directory is configured. The ring is capped (288 by default, at most 1000) and the marker list is capped at 64. A read refreshes the newest sample at most once per interval, so the timeline is never empty even with a stopped timer. History is not persisted: a crash leaves no samples, and an external probe remains the only way to observe a crash from outside.

### `GET /admin/ops/join-funnel`

```json
{
  "success": true,
  "processStartedAt": "2026-11-23T09:00:00.000Z",
  "uptimeSeconds": 720,
  "scope": "process-lifetime",
  "windows": {
    "1h": {
      "coveredSeconds": 720,
      "roomCreates": 41,
      "joinSuccesses": 96,
      "joinRejections": {
        "not_found": 2, "full": 3, "wrong_code": 1, "started": 0,
        "rate_limited": 0, "blocked": 0, "maintenance": 0, "other": 1, "total": 7
      },
      "reconnects": { "recovered_within_grace": 5, "grace_expired": 1 },
      "lobbyToFirstRound": {
        "sampleSize": 31, "minimumSamples": 20, "medianMs": 8200, "p95Ms": 19400
      }
    },
    "24h": { "...": "same shape" },
    "processLifetime": { "...": "same shape, coveredSeconds = uptimeSeconds" }
  }
}
```

Reason enums are fixed: `not_found`, `full`, `wrong_code`, `started`, `rate_limited`, `blocked`, `maintenance`, `other`. Unknown reasons fold into `other`. Reconnects are counted where the existing room-reconnect counter changes; a graced seat returning is not also a join success. `lobbyToFirstRound` measures the first start of each room from bounded samples, and its percentiles are `null` below 20 samples. Windows are 1 h, 24 h and process lifetime; a window reports `coveredSeconds` so a recent restart is visible.

### `GET /admin/ops/rate-limits`

```json
{
  "success": true,
  "processStartedAt": "2026-11-23T09:00:00.000Z",
  "uptimeSeconds": 720,
  "scope": "process-lifetime",
  "basis": "rejections-only",
  "denominatorNote": "Rejection counts only. No accepted-request total is recorded, so no rejection rate is computed.",
  "windowCoverageSeconds": { "1h": 720, "24h": 720 },
  "limiters": [
    {
      "limiter": "http_global",
      "family": "all_http",
      "label": "HTTP per-address budget",
      "rejections": { "1h": 12, "24h": 12, "processLifetime": 12 }
    }
  ],
  "totals": { "1h": 12, "24h": 12, "processLifetime": 12 }
}
```

Families are closed: HTTP global and six per-route budgets, socket per-event and peer-blocked, handshake admission, auth attempts, sign-in lockout, and four socket abuse budgets. No address, path, account id or room code is a label. No limit or authentication behaviour changes to produce these counts.

### `GET /admin/ops/metric-definitions`

```json
{
  "success": true,
  "generatedAt": "2026-11-23T09:02:00.000Z",
  "count": 16,
  "definitions": [
    {
      "id": "recent-action-latency",
      "label": "Recent action latency",
      "definition": "P95 duration of socket action handlers from the most recent samples. Withheld until the minimum number of samples has been recorded.",
      "source": "metricsRegistry:action-latency-ms",
      "window": "recent-actions-since-process-start",
      "scope": "process-lifetime",
      "minimumSample": 20
    }
  ]
}
```

The catalogue is static; `minimumSample` is `null` when no threshold applies. Operational responses are `no-store`: the console does not use private caching for them.

### `GET /admin/ops/analytics-pipeline`

```json
{
  "success": true,
  "generatedAt": "2026-11-23T09:02:00.000Z",
  "pipelineHealth": "ok",
  "rollupLagSeconds": 14,
  "lastGameplayActivityAt": "2026-11-23T09:01:46.000Z",
  "rollup": {
    "loaded": true,
    "fresh": true,
    "empty": false,
    "pendingWrites": 0,
    "rejectedEvents": 0,
    "oldestAt": "2026-11-01T00:00:00.000Z"
  },
  "scope": "analytics-rollup"
}
```

`pipelineHealth` is `ok`, `degraded`, `down` or `unknown` (`unknown` on an empty rollup, where lag is 0). This view is separate from the legacy analytics gate: `/admin/analytics/balance` and `/admin/analytics/drilldown` keep their existing `503` for an unloaded or stale rollup, and no legacy `dataQuality` or `503` behaviour is borrowed here.

### Maintenance and audit outcomes (additive)

A maintenance or lockout change now separates three outcomes. `effective` says the controller applied the change, `persisted` says it became durable, and `auditRecorded` says the trail entry was saved. The legacy `persisted: false` / `audited: false` fields remain for older clients.

```json
{
  "success": true,
  "maintenance": { "mode": "maintenance", "releaseId": "rel-7" },
  "outcomes": { "effective": true, "persisted": true, "auditRecorded": true }
}
```

```json
{
  "success": false,
  "error": "The table is in maintenance. Finish it before starting a drain.",
  "outcomes": { "effective": false, "persisted": null, "auditRecorded": true }
}
```

A refused input carries `persisted: null` because nothing was attempted. The audit list adds bounds and a filtering scope; the server does not implement a search query, so filtering is over the returned page in the client.

```json
{
  "success": true,
  "entries": [],
  "total": 512,
  "returned": 50,
  "limit": 50,
  "capacity": 500,
  "oldestAt": "2026-11-20T11:04:09.000Z",
  "lastWriteOk": true,
  "filtering": { "scope": "returned-entries", "serverSide": false, "limit": 50, "returned": 50 },
  "health": { "state": "ok", "since": null, "preservedAs": null, "message": null, "entries": 500, "capacity": 500, "oldestAt": "2026-11-20T11:04:09.000Z", "lastWriteOk": true }
}
```

### AI attempts and house-engine answers (additive)

The `/admin/ops/bots` `totals` and `provider` objects are unchanged. The additive `ai` object carries only what the rollup can state:

```json
{
  "ai": {
    "providerState": "healthy",
    "durability": { "pendingWrites": 0, "oldestAt": "2026-11-01T00:00:00.000Z" }
  }
}
```

Provider attempts, post-attempt fallbacks, preflight skips and house-engine decisions are not recorded in the historical rollup. They are not reported as `null` placeholders either: the fields were removed, and the metric definitions for `ai-attempted`, `ai-fallbacks` and `ai-house-engine` say "Not recorded". Do not use legacy `totals.decisions` as a provider call count or legacy `totals.fallbackRate` as a provider failure rate. `sinceStart.fallbacks` remains a separate process-local counter. `durability` reports the rollup's pending-write count and oldest stored hour when known, and `null` otherwise.

## Known gaps

- A rollup that has data but has been quiet for over two hours is "stale", and
  every analytics view except Overview answers `503` for it. A server idle
  overnight cannot open Match health or Economy until a match is recorded,
  because the store cannot tell "quiet" from "write pipeline behind".
- The reconnect and bot-fallback counters are since process start and held in
  memory. A seat restored after a server restart is not counted.
- A rollup that has recorded nothing at all is not an error: it answers `200`
  with zeros and `dataQuality.empty: true`, and the views say there is nothing
  to measure yet.
