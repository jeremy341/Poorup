# Live round recovery pilot

This is **off by default**. Test with a single server process and a disposable directory:

```sh
POORUP_DATA_DIR=/absolute/path/to/disposable-data POORUP_LIVE_ROUND_RECOVERY=true npm start
node server/live-round-restart.test.js
```

The automated test starts its own isolated server. It uses two Socket.IO clients, buys a property, ends a turn, sends SIGKILL, then restores both seats and compares the turn, board and balances. It submits the same IDs again, injects a checkpoint write failure, and exercises a bid and timer across another hard stop.

## Persistence and retry contract

- The one Node.js process is still authoritative. A game action changes in-memory state synchronously. Before sending an accepted ACK or publishing its new authoritative view, the server atomically replaces its short-lived versioned checkpoint in the owner-only `rooms.json`. It contains both the state and the accepted-action receipt; this is not a historical event log and restart never replays the game from scratch. An occupied room also gets a periodic checkpoint heartbeat.
- The browser sends an `actionId` for game commands. A repeated ID from the same seated player with the same action and payload returns its original recent ACK or an accepted replay marker; it does not run the action again. Reusing it for a different payload is rejected. Accepted IDs are retained for the life of the recoverable room (16,000 entries maximum; at capacity new actions are refused, not silently re-executed). Only 32 recent compact ACK bodies are retained. IDs are not a substitute for seat auth.
- A caller that retries an ambiguous action must send the **same ID**. Old clients can still send commands without IDs, but cannot deduplicate their own unnamed retries. There is no persistent browser outbox for pending commands across page reloads. Actions are never blindly replayed by the browser.
- A synchronous commit failure stops the process without acknowledging the action. Restart uses the previous valid file if the atomic replacement failed. Files are flushed before rename; the existing storage helper makes parent-directory flush best-effort. This is process-crash recovery, not a guarantee against disk failure or host/power loss.
- Stable rules and a compatible checkpoint schema are required. Fresh checkpoints expire after ten minutes on a subsequent boot. As with lobbies, don't include this short-lived, private state in ordinary backups or copy it between environments.

## Reconnect and timers

- The original account or guest browser-tab seat restores using the existing session flow, not a new socket identity. A recovered round pauses game actions until solvent humans are back, or the initial two-minute reconnect window ends and a human is present. Missing seats then enter ordinary disconnect grace. No bots or auctions advance while everyone is away in a recovering room.
- An in-progress auction keeps the tile and its accepted bids. The server gives it a fresh visible bidding window after recovery, with the ordinary disconnected-bidder rule if the leading bidder is absent. The old callbacks are not serialized; there is one new finish callback for the restored auction. Dice outcomes restore as settled state, without replaying the old animation.
- Bot timers are re-created from the current state, and any outbound advisor request interrupted by a crash is not resumed. Trade and contract expiry use their existing wall-clock timestamps. Socket presence and inactivity clocks restart. A vote-kick in progress is cleared rather than carrying an old electorate into the new process. Private notices and analytics are operational side effects, not part of the durable action-ACK guarantee.
- `rooms.json` contains bearer identifiers for guest seats and private game state. Keep the file and quarantined copies private. Start the pilot on staging with disposable players. Keep the normal drain policy, verify restart/role paths under representative load, and confirm data retention and account erasure before turning the flag on for real accounts. Do not roll back to a binary that doesn't recognize live checkpoints while relying on recovered rounds; drain them first.
