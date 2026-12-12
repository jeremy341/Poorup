# Poorup full-stack TypeScript migration

Baseline: draft #235 at `1ffe2bc` (local equivalent `3a06d20`).
This branch is separate from the desktop preview draft and is not deployed.

The migration is complete when the browser's production UI and controllers
run through the React/TypeScript application, the production Node backend runs
from type-checked TypeScript, and both can be built from a clean checkout
without needing an original JavaScript implementation at runtime. Checked-in
vendored libraries, generated build outputs, plain CSS/static assets, and test
fixtures are not app implementations and do not have to be rewritten. Temporary
compatibility entry points are fine only when the implementation behind them
is typed; list and retire transitional seams before declaring the migration done.

## Ownership and sequence

| Lane | Ownership | Acceptance evidence |
| --- | --- | --- |
| Backend runtime | Node/HTTP and Socket.IO startup, configuration and compiler/build | Boot/health, HTTP surfaces, mixed real game clients and clean artifact build |
| Backend game | Rules, turns, cards, board, contracts, trade, market, bots | Existing contracts, deterministic replay, matches, timers and unchanged outcomes |
| Backend persistence | JSON stores, recovery and backups, then local Postgres readiness | Reopen and replay persisted games with disposable data; no production writes |
| Frontend shell | Application bootstrap, home/lobby/rooms, navigation, account and public route shells | Desktop UI and keyboard workflows, correct links and indexable public documents |
| Frontend gameplay | Typed state and actions, socket, board, HUD and dice | Standard/Metro games and unchanged timing and wire results |
| Frontend secondary surfaces | Market, wallet, finance, offers, sponsorship and other game dialogs | Real flows where possible, and isolated fixtures for gated features |

Initial slices do not count as completion. After integrating them, inventory
remaining production JavaScript by subsystem and continue in non-overlapping
waves. Run a clean build and compare both the default client and the classic
preview, including lost WebGL fallback and reconnect. Preserve old query/route
behavior and keep the game server authoritative. Source metrics describe what
was migrated; changed line count is not a parity or completion measure.

Keep the JSON runtime, hosted defaults and live data untouched while qualifying
the new implementation. Any Postgres work is limited to disposable local data
and should prove schema/version compatibility, idempotent accepted actions,
restart recovery and rollback before becoming a rollout candidate. No merge,
deployment, account data migration or production switch is part of this branch.

## Desktop evidence Jerry requested

Capture original and migrated views for every touched UI area at **1920×1080**
and **2560×1440**, using the same baseline revision, sample identities, seeded
dice, board variant, input and open-panel state. Do not mask changes that affect
user-visible text, focus, layout or feedback. Retain the uncropped PNGs and a
manifest with the before/after hashes, route, state, fixture, viewport, and what
wasn't verified. The delivery should include an indexed set of the before/after
pairs, even where an identical screenshot is the expected result.

Cover home, lobby, account/profile, navigation, public pages, the two boards,
turn changes, dice, dialogs, markets, wallets, finance, and affected error/empty
states as their implementation moves. This is a desktop-only project; do not
spend migration time on phone layouts.
