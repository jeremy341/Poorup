# Poorup

Poorup is a real-time property trading game you can play in your browser without an account. Roll, buy a block, charge rent, and try to be the last solvent player. It takes its starting point from Monopoly and adds a fictional stock market, player financing, and two boards.

[Play at poorup.tech](https://poorup.tech/) · [Rules](https://poorup.tech/rules) · [Portfolio](https://jeremydarko.me/work/poorup/)

Poorup is made for desktop browsers and landscape iPad. Phones aren't supported.

![A game in progress against a computer player](docs/images/game.png)

![The Poorup start screen](docs/images/home.png)

## Play

1. Pick a nickname and create a table. Send a friend the invite code, or open a second tab with a different nickname.
2. The host picks Standard-40 or Metro-52 and starts once at least two seats are filled. Add computer players to fill empty seats.
3. On your turn, roll and resolve the square. Buy or auction unowned properties, pay rent, and use trades, building, or mortgages to stay solvent. Turns have no fixed timer; inactivity and vote-kick are separate.

Advanced rooms can enable player loans, equity deals and sponsored purchases, market orders and events, or the casino. All in-game money is fictional. Public rooms support discovery; private rooms use invite codes. Accounts add saved match history, achievements, friends, and rankings.

## Run locally

Use Node.js 22.

```sh
git clone https://github.com/jeremy341/Poorup.git
cd Poorup
npm ci
npm start
```

Open <http://localhost:8080>. `npm start` builds static assets and starts the server. Local play doesn't need API keys. Set `PORT` to change the port. The app reads the process environment, not a `.env` file; see [`.env.example`](.env.example). Account and match records default to the git-ignored `server/data/` directory. Set `POORUP_BACKUP_DIR` to enable backups.

## Run the tests

| Command | Checks |
| --- | --- |
| `npm test` | Core unit and Socket.IO tests plus a seeded bot simulation |
| `npm run test:full` | Every group in [the test manifest](scripts/test-manifest.mjs), including account and inactivity cases |
| `npm run lint` / `npm run lint:client` | Server, tooling, and browser lint |
| `npm run test:browser` | Playwright flows; install Chromium first with `npx playwright install chromium` |
| `npm run coverage` | Full suite with server coverage |

Use `POORUP_TEST_PARALLELISM=4` to run unit suites in parallel. Add new plain Node test scripts to the manifest so CI picks them up. See [QA](qa/README.md) and the [socket load harness](qa/load/README.md).

## How it works

The [vanilla browser client](public/main.js) sends player actions over Socket.IO. The [Express server](server/server.js) checks the seat and runs the command against that room's [game state](server/gameLogic.js). It sends each player the state they are allowed to see. The browser renders that state; it doesn't decide who owns a property or how much a player owes.

Computer seats use the same rules. The default fallback is a deterministic policy; if configured, an optional advisor can rank legal moves. An unavailable advisor does not stop the game.

**Persistence.** No database. Accounts, social data, match history, achievements and telemetry are JSON files written atomically (`server/storeIO.js`) and copied to checksummed backups (`backupStore.js`). Unstarted lobbies are snapshotted so they survive a restart (`roomStore.js`). [Live round recovery](docs/live-round-recovery.md) is an opt-in pilot: with it on, each accepted game action and its retry ID are committed together before acknowledgment. Without it, running rounds remain memory-only. The service still runs as a single process and drains before deploy.

**Operations.** HTTP security headers (`securityHeaders.js`), rate limits (`httpRateLimiter.js`, `socketRateLimiter.js`, `abuseBudgets.js`), maintenance and drain mode (`drainController.js`), and the admin console are all in `server/`; each has a document in [docs/](docs/README.md).

Build a production image with `docker build -t poorup .`. The live host runs one PM2 process. See the [Nest live runbook](docs/deployment/nest-live-runbook.md), [production hardening](docs/production-hardening.md), and [documentation index](docs/README.md). Start with [AGENTS.md](AGENTS.md) and [PRODUCT.md](PRODUCT.md) before changing the project.

## Credits

I designed and implemented the UI and made all Poorup SVG assets. GPT/Codex helped with debugging, backend work and much of the in-game bot and House Brain work. I wrote many of the original page backends; CodeScene identified hotspots, and I used GPT/Codex to split and refactor parts of those implementations. The rewritten Git history is not a complete record of development.

The soundtrack uses third-party, openly licensed, CC0 or public-domain tracks; see [audio credits](public/assets/audio/README.md). Poorup code is [MIT licensed](LICENSE).
