# Gameplay runtime migration

The plain and React clients both import the same strict TypeScript gameplay
implementation. The old browser import URLs remain stable, but their small
adapters only connect it to the existing state, DOM, audio, and transport.

```text
HUD/click → typed intent and pending-request lock → existing socket adapter
        → typed packet scoping → existing Socket.IO and server authority
        → ordinary snapshot/ACK → typed local lock reconciliation
                               → legacy/React renderers + typed walk clock
```

This migrates the primary HUD state, start/roll/end/purchase controller,
pending-action reconciliation, outgoing envelope construction, and token timing.
Seat views, turn order, deed/jail layers, pending purchases, and ordinary
board-walk planning also use the typed state projector. The shared board-token
renderer handles piece DOM, collision stacks, presentation timing and guards
in TypeScript while retaining the same board pieces and optional Parlor art.
Board tile projections and keyboard travel share typed rules as well. Both
renderers keep their existing art, focus behavior, and accessible names.
The room ingress bridge also compiles from TypeScript. It preserves the
plain client's original listeners and the React decoder's single listener;
the 3D presentation still observes only the snapshot already applied.
The shared HUD now uses typed local-wallet, turn, jail, flight, dice, coach,
and cash-feedback state. Its small adapter exposes the same browser entry;
the React and plain renderers share display rules without changing server
authority or acquisition control ownership.
Board tile mounting is typed for both renderers, including the original
plates and skyline, single-tab-stop navigation, live owner/build labels,
and the reduced-motion destination cue.
Standard and Metro layout data, live variant selection and token-stack
geometry also come from the strict gameplay build.
The shared timeline now applies typed movement segments, delayed cash
feedback and the server deadline for unlocking the controls. Room/round
changes cancel old playback before a movement callback can update the view.
Optional flight, vote, auction, rules and activity snapshot views are also
projected through typed boundaries. The same source snapshot still supplies
quoted fares, auction deadlines and won/left seats.
Snapshot orchestration and the landing/round surface watchers now run
through one strict controller. It applies the same order to the original
and checked snapshots, keeps presentation and intent locks separate, and
uses the existing host callbacks for effects. Economy snapshot merging stays
in the economy adapter until that lane cuts over.
Landing purchase/card notices, two-player chat attribution, table activity,
computer indicators and dice announcements now also use checked modules.
The transport keeps its existing connection and authority.
The TypeScript socket composition now attaches those callbacks and the existing
room decoder in their original order. Restore ACKs, bot status, incoming trade
and contract projections use the same connection. Account and cross-tab
policies, settlement and the resulting dialogs stay with their existing owners.
Round results now compile from one checked standings model as well: server
placements take priority, with the original legacy status/cash fallback.
One typed room vote controller now drives both renderers, including the
confirmation step, countdown, own-ballot memory, ACK and spoken status.
The settled result and removal still come from the room server.
Global headline rendering and phase-change announcements share checked
models across both renderers, including the original compact view, focus
restore, effect captions, and vote feedback.
The ordered table render, player roster and presence lifecycle now compile
from TypeScript. Both clients keep the server's inactivity deadline and one
local badge clock per rail. Input is reduced to active/inactive transitions;
no raw keys or coordinates are transmitted. The table keeps its existing
render order, optional surfaces and isolated error reporting.
The live board and HUD input wiring, City Election vote requests, shared
action feedback and chat composer also compile from TypeScript. React and
the original HUD each bind the same turn callbacks once. Rejected actions
still report next to the originating control rather than inserting chat.
The checked table entry prepares the existing services in order, sets the
timings, mounts the board, binds controls, then enters the initial route.
Lobby edits use typed wire setting names and keep the original optimistic
value/rollback rules. The optional React bundle and plain fallback still
enter through the same browser loader and keep the same room transport.
The server continues to decide turns, spending, sale/auction outcomes, and
dice. ACK identity, duplicate-click suppression, the original timeout copy,
and the rule that a late ACK cannot clear a newer request all remain intact.
The animation clock does not change board art, positions in game state, the
3D presentation observer, or the shared server-side movement schedule.

## Build and verify

```sh
npm ci
node scripts/build-client-gameplay.mjs
node scripts/build-client-gameplay.mjs --check
npm run build
npm run build:client
npm run test:client-parity
node qa/client-parity/gameplay-captures.mjs --checkout . --output /tmp/gameplay-1920 --width 1920 --height 1080
node qa/client-parity/gameplay-captures.mjs --checkout . --output /tmp/gameplay-2560 --width 2560 --height 1440
```

Add `--parlor` for the opt-in board-art and classic player-piece parity
journey. The same deterministic roll and purchase go through the real loopback
room and socket; the screenshots do not set game state directly. Add
`--metro` for the larger board, `--keyboard --inspect` to open a tile with the
keyboard, and `--hud-flight` to capture the server-priced flight state.
`--reduced-motion` leaves the mid-roll HUD dice stable for still comparisons;
the default motion journey asserts an intermediate position.
Run `qa/client-parity/presence-captures.mjs` with the same checkout and viewport
arguments for a three-seat idle/reactivate journey. It samples both countdown
renderers without changing the server's removal deadline or the room state.
Run `qa/client-parity/input-captures.mjs` for live chat retry, desktop board
relayout, and the prison voucher and cash paths. `election-captures.mjs --split`
checks that opposing ballots produce no policy in the real event log.
Run `qa/client-parity/socket-composition-captures.mjs` for a received trade,
neutral dismissal, same-tab recovery and cancellation, then a targeted loan
offer and activation broadcast across both renderers.
Run `qa/client-parity/application-entry-captures.mjs` to build a customized
Metro table, recover the same match without the optional React bundle, and
continue with real purchases and a tax-funded vacation pool.

The staged output in `public/typed-client/gameplay/` is generated, not a second
implementation. It lets clean static checkouts and production-only Node
installs continue serving the plain client before the production asset
pipeline is switched. The parity suite compares the output to a clean strict
compile. At the final cutover, run the compilation in the frontend build and
copy its output into the serving image/release directory. Remove the tracked
generated modules only after CI, local starts and all production packaging
paths have adopted the build; the public URLs need not change.

Remaining client work includes migrating the mutable state/profile store,
separate socket-event effects and the remaining optional legacy feature
controllers. The existing React preview does not by itself migrate
these responsibilities.
