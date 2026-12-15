# Poorup desktop client: React and TypeScript
React is the default desktop renderer. The original renderer remains available as a fallback. Both share the CSS, fonts, sprites, game server and Socket.IO endpoint.

## Try it locally

With Node 22.x:
```sh
npm ci
npm run build
npm run build:client
npm run dev
```
Open `http://127.0.0.1:8080/?client=react`; use `?client=legacy` to switch back. The choice is tab-local when session storage is available and only honored on loopback. Reloading after a switch keeps the same guest identity and uses the normal reconnect flow. If the optional client bundle is missing, the original client loads. Inspect `html[data-poorup-client]` for the actual renderer; `[data-client-renderer=react]` marks each React-owned subtree.

## Boundaries

The client renders room creation and joining, the lobby and seat list, board tiles, turn and jail controls, chat and events, rules, rankings, achievements, profile surfaces, purchase/auction/debt decisions, deeds, trades, wallet, and market views. The component registry mounts React only at explicit DOM boundaries; the same controllers supply view models to both renderers. The existing logic still owns turn timing, session/reconnect, animations, permissions, economic decisions and game actions. The game server still decides dice rolls, balance changes and ownership. This is not a rewrite of every JavaScript controller, and opting in does not grant an extra socket connection.

## Browser packaging

The root install generates the desktop bundle and Three.js r180 files from the exact versions in the lockfile. Both `npm ci` and `npm ci --omit=dev` run this step. If lifecycle scripts are disabled, run `npm run build:browser-assets` before starting the server. A source-only deployment uses `node server/server.js` after the production install.

Run `npm run check:client-build` to compare the installed files and license notices with an independent build. The Docker build runs the build explicitly before copying the public directory into its runtime image.

## Verify the port

```sh
npm run test:client-parity
npm run build:client
npm run test:client-desktop -- --host react --guest legacy --width 1920 --height 1080
npm run test:client-desktop -- --host legacy --guest react --width 1920 --height 1080
npm run test:client-desktop -- --host react --guest legacy --width 2560 --height 1440
npm run test:client-desktop -- --host legacy --guest react --width 2560 --height 1440
```
Install Playwright Chromium first or set `POORUP_QA_BROWSER` to an installed Chromium executable. Browser checks start an isolated loopback server and create a real two-player match. The checks cover room entry, a roll, a purchase, turn handoff, reconnection to the same seat, rent, and acknowledgement/transport evidence. They are desktop checks, not mobile or full-game coverage. Use the same board, viewport, font load, and account/room state when comparing screenshots.
