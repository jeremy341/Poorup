# React + TypeScript desktop parity

This branch ports desktop presentation and the core room state/action boundary. It does not change server authority or make React the production default. The original client remains the fallback. No new visual design, Three.js dice, or database migration is included.

With Node 22:

```sh
npm ci
npm run build
npm run build:client
npm run dev
```

Open the loopback address printed by the server with `?client=react` to try the port or `?client=legacy` to switch back. The choice is kept for the tab session. The React bundle is not selected on a non-loopback origin.

Run the client contracts and a mixed-client match:

```sh
npm run test:client-parity
npm run test:client-desktop -- --host=react --guest=legacy --width=1920 --height=1080
npm run test:client-desktop -- --host=legacy --guest=react --width=2560 --height=1440
```

Either role combination works at both supported resolutions. The match tests use a disposable loopback server and real browser clients. Set `POORUP_QA_BROWSER` if using an existing Chromium executable instead of Playwright's installed browser.

The market runner (`node qa/client-parity/advanced-market.mjs`) uses the real local game server, deterministic dice, and neutral market drift. The options contract uses a synthetic configuration: the baseline server does not advertise an options policy. The [desktop shell](../v2-desktop-shell/README.md) and [card dialog](../card-dialog-parity/README.md) comparisons describe how to use a separate original checkout.

## Optional classic table preview

Open `/?client=react&design=parlor` on loopback to try the classic board art,
pixel typography, player avatars, and centered GO tile on the desktop port.
The Three.js roll is enabled in that preview and replaces the stationary HUD
pair; `&dice=legacy` restores the old dice for comparison. Add `&dice=three`
to a plain React preview to test only the roll. No preview renderer is loaded
on a non-loopback origin. Game rules and server authority are unchanged.

```sh
node qa/v2-visual/official-icons.mjs
node qa/v2-visual/parlor-board-art.mjs
```
