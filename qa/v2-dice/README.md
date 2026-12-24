# Three.js board roll

The normal desktop client uses the 3D roll. It reads Poorup's existing server-authoritative results and neither emits rolls nor delays movement, turns, or decisions. It uses the same room receiver after a snapshot has been validated and applied. The renderer uses the pinned local Three.js package without a separate service, socket or CDN.

## Run locally

Use Node 22, run `npm ci`, then `npm start` and open the local address with no query parameters. Three.js is only loaded when needed in a game; the original Roll button, accessibility announcement, and legal action controls remain.

- `/?design=parlor` enables the optional redesigned board on loopback.
- `/?dice=legacy` keeps the flat dice on loopback for comparison.
- Set `POORUP_CLIENT_RENDERER=legacy` on the server for a full desktop renderer rollback.

## Check the desktop preview

```sh
node --test qa/v2-dice/*.test.mjs
POORUP_DICE_DESKTOP_WIDTH=1920 node qa/v2-dice/live-smoke.mjs
POORUP_DICE_DESKTOP_WIDTH=2560 node qa/v2-dice/live-smoke.mjs
```

These runners start a disposable loopback Poorup server with synthetic data. The live smoke checks the actual private-room journey, matching die faces and timing across two players, reconnect without replay, reduced motion and unavailable WebGL, legacy audio fallback, and a real context loss. Set `POORUP_DICE_PARLOR=1` to use the combined route, or `POORUP_DICE_TWO_SEATS=1` to shorten the live smoke to the two animated players. `CHROMIUM_BIN` selects an installed Chromium executable; `POORUP_DICE_ARTIFACTS` selects the output directory; `POORUP_DICE_SCREENSHOTS=0` skips still captures. `POORUP_DICE_VIDEO=1` additionally attempts a Chromium/FFmpeg screencast; headless capture can miss the WebGL motion window.

The authoritative roll pair is keyed by room, match start and roll sequence. Joining, reconnecting and seeing repeat snapshots must not reanimate an old roll. The mesh contains 21 recessed pip wells, and the sampled toss settles the actual server pair within the existing 800 ms dice window. Context loss, reduced motion or failed rendering uses static faces instead. The live region is kept; duplicate sound is suppressed only after an audible contact is scheduled. Muted clients remain muted.

The install minifies the pinned `three@0.188.0` module and core into `public/vendor/three-dice-r188` and includes Three.js authors' MIT notice. They are dynamically loaded only for the optional WebGL renderer.
