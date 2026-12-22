# Admin Desk UI

The Admin Desk is a separate Vite + React + TypeScript + Tailwind app under `admin/`. It is served by
the existing Express server from `admin/dist`, alongside the legacy console and the protected JSON APIs.
The API contract and legacy console behaviour are documented in [`admin-console.md`](admin-console.md).

## Routes and ownership

| Path | Served by | Notes |
| --- | --- | --- |
| `/admin`, `/admin/`, `/admin/overview`, `/admin/rooms`, `/admin/diagnostics`, `/admin/bots`, `/admin/providers`, `/admin/analytics`, `/admin/analytics/match-health`, `/admin/analytics/economy`, `/admin/release`, `/admin/audit` | `server/adminAppRoutes.js` | HTML shell from `admin/dist/index.html`; `no-store`, `noindex` meta and `X-Robots-Tag: noindex, nofollow, noarchive`. Analytics index routes redirect to Match health. |
| `/admin/assets/*`, `/admin/theme-init.js`, `/admin/favicon.svg` | `server/adminAppRoutes.js` | Hashed assets are immutable; everything else revalidates. Paths are decoded and confined to `admin/dist`. |
| `/admin/legacy` | `server/adminAppRoutes.js` | Always the legacy console, in either mode. |
| `/admin/ops/*`, `/admin/ai/*`, `/admin/analytics/{summary,balance,drilldown}` | protected API routers | The shell registers exact paths only and never captures these prefixes. |

The legacy console remains the default even when the deployment contains `admin/dist`. Set
`POORUP_ADMIN_UI=desk` and restart to opt in after testing. If no build is present, the app still
falls back to the legacy console. Clearing the setting or setting `POORUP_ADMIN_UI=legacy` and
restarting restores legacy mode. In that mode `/admin/analytics` stays with the metadata router,
and Desk bundle assets are not served.

The global strict CSP, security headers, robots policy and protected API gates apply. The desk
uses external scripts only (`theme-init.js` before paint, then the hashed module bundle); no inline
script or `eval` is needed.

The [MCP connections tab](admin-mcp.md) creates scoped credentials and provides setup instructions for external clients.

## Build

`admin/` has its own manifest and lockfile; it is not part of the root dependency tree.

```sh
npm run admin:install     # npm ci inside admin/
npm run admin:typecheck
npm run admin:lint
npm run admin:test        # vitest: API, resource and page behavior
npm run admin:build       # tsc --noEmit && vite build -> admin/dist
```

`npm run build` builds the plain-client CSS bundle. The Dockerfile adds a build stage for
`admin/` and copies only `admin/dist` into the runtime image. CI has an `admin-desk` job that runs
typecheck, lint, unit tests, the HTTP route contracts and the fixture browser suite, and uploads the
screenshots as an artifact.

## Shell and interaction contract

- Persistent sidebar with collapse/expand (also `Alt+M`), nested Analytics sections,
  and a keyboard skip link to the internal-scroll content pane. The document itself never scrolls.
- Contextual topbar: freshness stamp with relative and UTC time, manual refresh,
  light/dark/system theme (persisted in `poorup-admin-theme`), return to game and sign out via
  `POST /account/logout`.
- Visibility-aware polling: intervals stop in a hidden tab, and a refresh aborts the previous request.
- Keyboard, 200% reflow, reduced motion and forced-colors are handled in CSS; the 200% case collapses
  the sidebar into a labeled section picker without horizontal document overflow.

## Data and state contract

All data comes from same-origin APIs. The desk uses additive operator telemetry and tolerates
optional fields missing from older servers. The client classifies
failure kinds independently: denied, rate limited (with `Retry-After`), unavailable, network, malformed
and cancelled. Shared components are `PageHeader`, `StatTile`, `StatusBadge`,
`DataTable`, `FreshnessStamp`, `StateDisplay` (zero, unobserved, empty, partial,
suppressed, stale, unavailable, loading), `ConfirmDialog`, `ActionResult` (effective / persisted /
audited) and `Panel`. Charts are [Bklit UI](https://bklit.com) (MIT), copied into `admin/src/components/charts/bklit/` (local changes are listed in its `README.md`) and drawn as SVG with d3-scale, d3-shape and motion. They are lazy-loaded so the main bundle stays small. Overview and Match health draw matches per bucket, Economy draws feature adoption, and Bot usage draws decisions and fallbacks. Buckets over time are upright bars; rankings, and windows with fewer than four buckets, are rows. Colours come from CSS variables, so light, dark and forced colors need no JavaScript palette, and reduced motion turns the animation off. Each chart has a text summary, a data table, and a gap rule: a bucket the rollup did not report is "not recorded" (hatched or dashed), never zero and never interpolated.

- **Overview** separates live server readings, since-start counters, and the match analytics rollup.
- **Diagnostics** loads readiness history, rate-limit rejection counts by family, and analytics pipeline freshness independently.
- **Bots & AI** shows bot activity by window and provider. Its legacy fallback ratio is not a provider failure rate.
- **Provider settings** creates, edits, tests, activates, and deletes saved profiles and shows recent provider audit events. Keys are write-only; a blank edit keeps the existing key. Server configuration and permissions still apply.
- **Rooms** shows live rooms, explicit list truncation, and a process-local join and reconnect funnel.
- **Match health and Economy** keep the selected time window in the URL, show recorded denominators,
  and distinguish suppressed, stale, empty, and unobserved data from zero.
- **Release and Audit log** support confirmed drain and public-lockout changes, audit filters, and
  independent outcomes for whether a change took effect, persisted, and was audited.

## QA and screenshots

```sh
# From the repository root, with Playwright browsers installed:
npm run test:admin-desk
```

`qa/admin-desk-run.mjs` chooses a free loopback port by default and sets `POORUP_DATA_DIR` and
`POORUP_BACKUP_DIR` to fresh temp folders before starting Playwright. Tests use a local Express server and
fixture responses from `qa/admin-desk-fixtures.mjs`; screenshots contain no production data.
`POORUP_VISUAL_CAPTURE_DIR` overrides the default repo-relative `qa-artifacts/admin-desk` output path.
The suite covers desk surfaces only: legacy-console navigation, desk-to-legacy redirects and 404 handling
are not covered.

- healthy light and dark at 944×656, 1024×768, 1194×834, 1366×1024 and 1920×1080;
- all remaining desk pages, release confirmation, and degraded, denied, unavailable, loading, empty,
  malformed and forced-colors states at representative sizes.

Artifacts land under `qa-artifacts/admin-desk/<profile>/admin-desk/<surface>.png` and are git-ignored.

## Maintenance notes

- Keep the separate manifest/lockfile: root `npm run build` must not depend on `admin/node_modules`.
- Add a new page by adding a route in `admin/src/App.tsx`, a nav entry in `admin/src/lib/navigation.ts` and
  a matching page path in `ADMIN_DESK_PAGES` (`server/adminAppRoutes.js`) plus a shell test assertion.
- Any new API field must stay optional in `admin/src/lib/types.ts` until the server ships it.
- Do not intercept API prefixes in `server/adminAppRoutes.js`, and do not weaken robots/CSP headers.
