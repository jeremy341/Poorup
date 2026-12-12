# Desktop shell equivalence

Build and serve the original release and the candidate on **separate disposable loopback servers**, with separate empty data directories. Build the client bundle in the candidate first. From the candidate checkout run:

```sh
POORUP_SHELL_LEGACY_URL=http://127.0.0.1:3101 POORUP_SHELL_REACT_URL=http://127.0.0.1:3102 node qa/v2-desktop-shell/compare.mjs
```

This checks the six page headers and two room headers in Chromium at 1920×1080 and 2560×1440. It uses actual room creation, saved appearance, navigation, About/back focus restoration, keyboard audio toggling, public-room copy restrictions and observable leave/cancel events. Each release gets its own guest and its own room IDs. Every control must have identical geometry, computed colors, typography, labels and accessible state. The decoded images must match outside the rounded control corners; at most 12 antialiased corner pixels may vary by at most two of 255 channel levels. The original build shows this Chromium variation across independent captures. The test also checks the clipboard write requested by the private-room button with a local stub, the sole active view on the unauthenticated analytics route, and fails on page errors. Set `POORUP_QA_BROWSER` for an installed Chromium binary and `POORUP_SHELL_OUT` for the PNG pairs and JSON report.

## Typed shell migration: before and after

Build the React bundle in two separate checkouts (the exact baseline commit and
the typed candidate) using Node 22.x and `npm run build:client`. Then run:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/migration.mjs \
  --before /path/to/baseline --out /path/to/evidence
```

The runner uses two isolated loopback fixtures, the same aliases, room code,
room names and browser clock, and the same desktop Parlor preview. It captures
the affected app shell and browser journeys at 1920×1080 and 2560×1440, with a
coverage manifest. Real signed-in and authorized operator states are not used.
The existing header-only parity runner above remains a separate check.

Desktop runtime TypeScript sources are in `client-v2/src/desktop/`. Regenerate
their public modules with `node scripts/build-client-desktop.mjs` after a
source change; node scripts/build-client-desktop.mjs --check detects stale
generated modules. Those modules serve the SSR, React, and React-free
compatibility paths; the legacy slot fallback does not use a duplicate shell.

## Typed account dialog: before and after

With both desktop bundles built, run the real Profile → Account journey:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/account-migration.mjs \
  --before /path/to/baseline --out /path/to/account-evidence
```

This works against fresh local stores and compares the same fixture in both
renderers at 1920×1080 and 2560×1440. It covers registration validation, a real
account creation, authenticated editing and persistence of all four privacy
selectors, rejection of an incorrect password, and sign out and back in with
cookie state checks. No external accounts or production data are used.

## Typed lobby and directory composition: before and after

With both desktop bundles built, verify the ordinary Home rooms directory:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/lobby-directory-ui-migration.mjs \
  --before /path/to/baseline --out /path/to/lobby-directory-evidence
```

The runner uses disposable guest rooms: a full live table, an open Metro
table, and a private table that must not appear. It verifies all/open/live
filters, private exclusion, a real public join, appearance override reset and
promotion, and the four Home skyline layers. Only the new mixed directory and
filter states are captured at 1920×1080 and 2560×1440 in both renderers.

## Typed setup and lobby controls: before and after

With both desktop bundles built, run the real two-seat journey:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/lobby-controls-migration.mjs \
  --before /path/to/baseline --out /path/to/lobby-evidence
```

The runner uses the default appearance, a fabricated custom face, and separate
host and guest browser sessions on fresh loopback servers. It checks the
locked setup and guest states, host setting broadcasts (toggles, bounded
steppers, preset and rules selectors), and the actual start of a Metro round at
the selected starting cash. It captures both desktop renderers at 1920×1080
and 2560×1440; it uses no real accounts, provider credentials or production data.

## Typed Home navigation and room copy: before and after

With both desktop bundles built, verify the ordinary Home route and room badge:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/home-room-share-migration.mjs \
  --before /path/to/baseline --out /path/to/home-room-share-evidence
```

The runner uses disposable guest lobbies for real directory/navigation branches,
keyboard crop-free screenshots of the distinct copied badge, and memory-only
clipboard stubs to verify success, rejection, the hidden-textarea fallback, and
cleanup. It checks both renderers at 1920×1080 and 2560×1440. No real clipboard
or external communications are used.

## Typed Profile history: before and after

With both desktop bundles built, compare the ordinary profile viewer:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/profile-history-migration.mjs \
  --before /path/to/baseline --out /path/to/profile-history-evidence
```

This runs both desktop renderers at 1920×1080 and 2560×1440 against isolated local
servers. It uses fabricated account/computer records, completely separate from
actual sign-in, and captures guest, empty, redacted and owner round histories.
It checks filtering, keyboard/focus restoration, every detail tab, and lazy
mounting, inspection and disposal of the net-worth chart.

## Typed Profile statistics and achievements: before and after

Build each desktop bundle with `npm run build:client`, then compare the real
Profile pages against an exact, clean baseline checkout:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/profile-records-migration.mjs \
  --before /path/to/baseline --out /path/to/profile-records-evidence
```

The runner covers both desktop renderers at 1920×1080 and 2560×1440. It uses
only fabricated statistics, completed rounds and earned badge dates on
isolated local servers. It checks Statistics tabs, keyboard focus and reset,
then achievement filtering, hidden and earned details, Patrol provenance,
dialog dismissal/focus restoration and the separate computer collection.

## Typed Profile design editor: before and after

With desktop bundles built, compare the ordinary Profile editor on both local
renderers at 1920×1080 and 2560×1440:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/profile-editor-migration.mjs \
  --before /path/to/baseline --out /path/to/profile-editor-evidence
```

This checks click/drag and keyboard painting, erasing/custom colors, the
bounded library, save/reload/cancel, blank-face fallback, confirmation and
active-design fallback. It also checks a signed-in player's final color and
pixels against the real account endpoint on a fresh isolated server.

## Typed account appearance and profile bindings: before and after

With both desktop bundles built, verify the ordinary Home → Profile entry:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/account-appearance-migration.mjs \
  --before /path/to/baseline --out /path/to/account-appearance-evidence
```

This checks local-only guest saves, a real signed-in face-only save, a fresh
browser adopting that face, an existing matching design being reused without
a duplicate, the saved choice surviving reload, and keyboard profile tabs.
A mocked, browser-intercepted refusal proves the local design still saves
without changing the fixture account. Only the two cross-browser adoption
states are captured in both renderers and desktop sizes.

## Typed Profile overview and identity: before and after

With desktop bundles built, compare the ordinary Profile overview, identity
and account panels with the original desktop renderer and the React renderer:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/profile-overview-migration.mjs \
  --before /path/to/baseline --out /path/to/profile-overview-evidence
```

At 1920×1080 and 2560×1440, this opens Profile from Home, checks guest alias
validation and a saved design, then uses a disposable real local account to
open a computer profile from Social search. It verifies account restriction
across a cookie restore and the return to active controls after cancellation.
The disposable account's restriction is prepared and cancelled through its
authenticated local socket because the separate baseline rights form drops
its typed password and confirmation phrase. The affected Profile display
is opened through its ordinary controls. No existing user data is used.

## Typed signed-in Social: before and after

With both desktop bundles built, verify the ordinary Home → Social flow with
two disposable peer accounts on a fresh isolated server for each run:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/social-actions-migration.mjs \
  --before /path/to/baseline --out /path/to/social-actions-evidence
```

This checks public player search, send/cancel/accept/decline/remove, the
synchronized friend list, marking an inbox entry read and clearing the
empty Recent list. Both renderers are checked at 1920×1080 and 2560×1440.
The fixture creates no room and does not send anything to an external user.

## Typed in-room Social feeds: before and after

With both desktop bundles built, verify the ordinary room menu → Social path:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/social-view-migration.mjs \
  --before /path/to/baseline --out /path/to/social-view-evidence
```

This checks the signed-out inert gate, signed-in Friends with mutual counts,
mixed Requests, public/private Invites, Recent, and mixed-read Inbox. A second
local session marks two fictional inbox entries read to exercise actual Social
updates and verify retained friend/request focus. The return action keeps the
same room. No requests, invites, votes, or reports are sent; no real records
are used. Both original and React modes run at 1920×1080 and 2560×1440.

## Typed public Rules reader: before and after

With both desktop bundles built, verify public Rules and the normal Home entry:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/rules-view-migration.mjs \
  --before /path/to/baseline --out /path/to/rules-view-evidence
```

This checks all 21 crawlable chapter anchors with JavaScript off, the local
no-index policy, an optional direct link across React startup, native keyboard
folding, footer boundaries and focus, and the real Metro board note after
visiting a disposable local lobby. Only newly affected interactive reader
states are captured in both renderers at 1920×1080 and 2560×1440.

## Typed document metadata: before and after

With both desktop bundles built, verify the browser's real document/head state:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/document-meta-migration.mjs \
  --before /path/to/baseline --out /path/to/document-meta-evidence
```

This compares public loads before and after JavaScript, private noindex routes,
same-document About navigation and Back, and the title/announcement of a
disposable local lobby. The fixture binds loopback and uses a reserved
`.invalid` domain for canonical tags only. Both desktop sizes and renderers
produce metadata JSON instead of duplicate screenshots.

## Typed About content and setup: before and after

With both desktop bundles built, verify public About and the Home menu entry:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/about-migration.mjs \
  --before /path/to/baseline --out /path/to/about-evidence
```

The runner matches exact authored HTML, indexed SSR/FAQ and Markdown bytes.
It then checks the normal browser entry, section anchors/focus, three
disclosures, Back/Forward and Rules navigation. Screenshots cover only the new
expanded About states in both renderers at 1920×1080 and 2560×1440. No external
credit links are opened.

## Typed Rankings page: before and after

With both desktop bundles built, verify the ordinary Home → Rankings path:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/rankings-migration.mjs \
  --before /path/to/baseline --out /path/to/rankings-evidence
```

The desktop runner feeds deterministic synthetic replies into only the
existing leaderboard fetch hook. It uses a real disposable account on
loopback for exact username lookup and its public card. It checks all three
pages, native picker and keyboard step focus, formatting, loading, stale
rows and retry, scopes and search at 1920×1080 and 2560×1440. It neither edits
verified scoring nor starts a game.

## Typed read-only Admin reports: before and after

With both desktop bundles built, verify the ordinary `/admin/analytics` route:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/admin-reports-migration.mjs \
  --before /path/to/baseline --out /path/to/admin-reports-evidence
```

This checks the health warning, Rooms poll on/off, retained rows on temporary
failure, clearing protected details on HTTP 403, and Bots ranges and audit
filtering. It uses synthetic report responses on an isolated local server,
never signs in as a real operator, and blocks writes. Both renderer modes
are checked at 1920×1080 and 2560×1440. Release and provider mutations are not
part of this browser run.

### Player Card and shared match history

Build two clean checkouts and compare the Player Card from the normal room
roster, in both renderer modes and at both supported desktop sizes:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/player-view-migration.mjs \
  --before ../prior-committed-checkout --out ../player-view-comparison
```

The runner signs in three disposable accounts and joins an isolated
loopback lobby. It checks the real public card acknowledgement, shared
history scopes, private rows, and self/vote presentation without any
social mutations or real records.

### Balance Analytics browser migration

Build the two clean checkouts first, then open the ordinary Analytics console
against disposable read-only snapshots and record matched PNGs:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/balance-analytics-migration.mjs \
  --before ../prior-committed-checkout --out ../balance-analytics-comparison
```

The runner compares original and React modes at 1920×1080 and 2560×1440.
It checks deep links and legacy aliases, window query and tab focus, KPI
denominators, chart units, cancellation on navigation, adoption/market
measures, stale and suppressed rollups, refusal, retry, and empty windows.
Only synthetic data and mocked operator GETs are used. Non-GET and
non-loopback traffic are blocked; no operator settings or records can change.

### Analytics chart and SVG migration

Build the two clean checkouts first, then compare the ordinary Analytics
route at both supported desktop sizes and renderer modes:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/report-charts-migration.mjs \
  --before ../prior-committed-checkout --out ../report-charts-comparison
```

The runner compares pure geometry, SVG and readouts for six synthetic chart
shapes, including Market-like marks and History-like series. The local
browser checks Overview and Match health keyboard/pointer readouts, zero
versus missing values, the full-share percent scale, resize and forced
colors. Only synthetic GET fixtures are used; non-GET/non-loopback browser
requests are blocked.

### Admin Release action controls

Build two clean checkouts and compare the ordinary Release console in
original and React modes at both supported desktop sizes:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/admin-release-migration.mjs \
  --before ../prior-committed-checkout --out ../admin-release-comparison
```

All mode and panel-switch requests are intercepted in browser memory. The
runner checks ID and deadline validation; cancel-first confirmation;
drain, countdown and read-back; denied resume and retry; and the public
panel switch as seen by the operator. It never writes to a real server.

### Chart mount and teardown lifecycle

Build two clean checkouts and compare the ordinary Analytics and
Profile History routes in original and React modes:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/chart-mount-migration.mjs \
  --before ../prior-committed-checkout --out ../chart-mount-comparison
```

The two desktop sizes verify Analytics refresh and unmount into an empty
window; Profile History tests focus, quiet hover versus announced click,
dismissal, and a fresh mount after changing detail tabs. All report values
and match records are synthetic. Browser activity stays on the loopback
fixture; Admin and account writes are blocked.

### Admin provider roster and action controls

Build two clean checkouts and compare the ordinary Bots & AI console in
original and React modes at both supported desktop sizes:

```sh
POORUP_QA_BROWSER=/path/to/chromium node qa/v2-desktop-shell/admin-provider-migration.mjs \
  --before ../prior-committed-checkout --out ../admin-provider-comparison
```

All provider requests are intercepted in the isolated browser, including
save, test, activate and create. It never uses credentials, calls a
provider, or edits server settings. The runner checks read-only rows,
validation and blank-key behavior, stale and pending tests, audit warnings,
cancel-first confirmation and a mocked activation.
