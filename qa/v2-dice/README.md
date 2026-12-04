# Optional Three.js board roll

This is a presentation-only preview of the 3D throw. It reads Poorup's existing server-authoritative results and neither emits rolls nor delays movement, turns, or decisions. It uses the one React room receiver, after a snapshot has been validated and applied. There is no new runtime service, socket, package dependency, or CDN.

## Run locally

Use Node 22, run `npm ci`, `npm run build:client`, and `npm run dev`. On loopback:

- `/?client=react&dice=three` enables the board roll without changing the layout.
- `/?client=react&design=parlor` enables the redesigned board with the roll.
- Add `&dice=legacy` to a Parlor URL to keep the current flat dice.

Without either opt-in, the client uses the existing dice and requests none of the new files. Even on the opted-in landing screen, the browser does not download Three.js. Once a game starts, the board roll replaces the stationary dice cell. The original Roll button, accessibility announcement and legal action controls remain.

## Check the desktop preview

```sh
node --test qa/v2-dice/*.test.mjs
node qa/v2-dice/desktop-parlor-idle.mjs
POORUP_DICE_DESKTOP_WIDTH=1920 node qa/v2-dice/live-smoke.mjs
POORUP_DICE_DESKTOP_WIDTH=2560 node qa/v2-dice/live-smoke.mjs
```

These runners start a disposable loopback Poorup server with synthetic data. The live smoke checks the actual private-room journey, matching die faces and timing across two players, reconnect without replay, reduced motion and unavailable WebGL, legacy audio fallback, and a real context loss. Set `POORUP_DICE_PARLOR=1` to use the combined route, or `POORUP_DICE_TWO_SEATS=1` to shorten the live smoke to the two animated players. `CHROMIUM_BIN` selects an installed Chromium executable; `POORUP_DICE_ARTIFACTS` selects the output directory; `POORUP_DICE_SCREENSHOTS=0` skips still captures. `POORUP_DICE_VIDEO=1` additionally attempts a Chromium/FFmpeg screencast; headless capture can miss the WebGL motion window.

The authoritative roll pair is keyed by room, match start and roll sequence. Joining, reconnecting and seeing repeat snapshots must not reanimate an old roll. The mesh contains 21 recessed pip wells, and the sampled toss settles the actual server pair within the existing 800 ms dice window. Context loss, reduced motion or failed rendering uses static faces instead. The live region is kept; duplicate sound is suppressed only after an audible contact is scheduled. Muted clients remain muted.

The unmodified `three@0.180.0` module/core are under `public/vendor/three-dice-r180` with Three.js authors' MIT notice. They are dynamically loaded only for the optional WebGL renderer.

## Motion and mesh parity

The same fixture can compare the emitted renderer dependencies with a pristine
checkout. Build each checkout with `npm run prestart` first:

```sh
node qa/v2-dice/physics-fixture.mjs --checkout /path/to/checkout
CHROMIUM_BIN=/path/to/chromium node qa/v2-dice/settled-desktop.mjs \
  --checkout /path/to/checkout --width 1920 --height 1080 --output /path/to/captures
```

Repeat the browser runner with `2560` and `1440`. It takes matched crops of
the real board's settled WebGL2 dice and its automatic static result after
context loss, then checks that both purchases completed. The disposable room
keeps the same starting match key and server-roll pairs for before/after. The
native roll and walk use their ordinary clocks. On software Chromium only
the already-settled decoration's hide callback is held until the compositor
returns the still. Its WebGL pixel density defaults to .5 for SwiftShader,
without changing the test viewport or PNG scale; `--webgl-dpr 1` uses normal
WebGL density. The physics report compares all 36 face pairs across
every edge, four seeds, and four placements against the original and hashes
the geometry's raw vertex, normal, color, and index buffers.

Add `--parlor-preview` for the Parlor furniture and dice setting. This runs
different real pairs and then reloads the same guest seat with `dice=legacy`.
It verifies the explicit opt-out requests no dice module, a manual mount
keeps the original HUD without replaying the previous roll, and that view
receives the next normal roll before releasing its observers.

Use `--entry-proof` instead to lose the real WebGL context **during** the next
roll. The same accepted roll must switch from flight to paired static pips
without replaying, obscuring the existing live announcement, or interrupting
the legal purchase. The focused entry contract also covers the normal
suppression deadline, reduced motion, delayed packets, and skipped audio.
