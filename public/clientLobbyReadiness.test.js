import assert from "node:assert/strict";
import fs from "node:fs";
import { readinessView, readinessCopy } from "./clientLobbyReadiness.js";

const seat = (name, extra = {}) => ({ name, serverId: `s-${name}`, online: true, bot: false, isHost: false, ready: false, ...extra });
const host = seat("HOST", { isHost: true });

// Host: pending guests block Start Round and are named.
let view = readinessView([host, seat("IVY"), seat("GUS", { ready: true }), seat("BOT", { bot: true })], { phase: "lobby" });
assert.equal(view.isHost, true);
assert.deepEqual(view.pendingNames, ["IVY"], "computer seats and ready guests are never pending");
assert.deepEqual(readinessCopy(view), { note: "WAITING FOR READY: IVY", startLabel: "Waiting for Players", startBlocked: true });

// Host: everyone ready, or solo with a computer, may start.
view = readinessView([host, seat("IVY", { ready: true })], { phase: "lobby" });
assert.equal(readinessCopy(view).startBlocked, false);
assert.equal(readinessCopy(view).note, "ALL PLAYERS READY.");
view = readinessView([host, seat("BOT", { bot: true })], { phase: "lobby" });
assert.equal(readinessCopy(view).startBlocked, false, "solo play against computer players needs no Ready");
assert.equal(readinessCopy(view).note, "");

// A disconnected guest does not hold the host back.
view = readinessView([host, seat("IVY", { online: false })], { phase: "lobby" });
assert.deepEqual(view.pendingNames, []);

// The host flag can also come from the room host id.
view = readinessView([seat("ME", { serverId: "h1" }), seat("IVY")], { phase: "lobby", hostId: "h1" });
assert.equal(view.isHost, true);
assert.equal(view.isGuest, false);

// Guest: toggle labels and notes.
const me = seat("ME");
view = readinessView([me, host, seat("IVY")], { phase: "lobby" });
assert.equal(view.isGuest, true);
assert.equal(readinessCopy(view).readyLabel, "I'm Ready");
assert.match(readinessCopy(view).note, /PRESS READY/);
view = readinessView([{ ...me, ready: true }, host, seat("IVY")], { phase: "lobby" });
assert.equal(readinessCopy(view).readyLabel, "Ready · tap to cancel");
assert.equal(readinessCopy(view).note, "YOU ARE READY. WAITING FOR: IVY");
view = readinessView([{ ...me, ready: true }, host], { phase: "lobby" });
assert.match(readinessCopy(view).note, /THE HOST STARTS/);

// Outside the lobby there is no readiness UI at all (setup, playing, home).
for (const phase of ["setup", "playing", "home"]) {
  view = readinessView([me, host], { phase });
  assert.equal(view.lobby, false);
  assert.equal(view.isGuest, false);
  assert.equal(view.isHost, false);
  assert.equal(readinessCopy(view).note, "");
}
assert.doesNotThrow(() => readinessView(null, { phase: "lobby" }));

// Markup and wiring contracts.
const index = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
assert.match(index, /id="lobby-ready-btn"[^>]*aria-pressed="false"/, "the guest Ready toggle exposes its pressed state");
assert.match(index, /id="lobby-ready-note"[^>]*role="status"[^>]*aria-live="polite"/, "the pending note is announced politely");
const lobby = fs.readFileSync(new URL("./clientLobbyUi.js", import.meta.url), "utf8");
assert.match(lobby, /emitServer\("set-ready", \{ ready: !view\.mine \}/, "the toggle asks the server; it never marks itself ready locally");
assert.match(lobby, /startBtn\.disabled = locked \|\| hostLocked \|\| waitingOnGuests/, "Start Round is gated while guests are pending");
const sync = fs.readFileSync(new URL("./clientStateSync.js", import.meta.url), "utf8");
assert.match(sync, /ready: player\.ready === true/, "seat readiness comes straight from the server snapshot");
const main = fs.readFileSync(new URL("./main.js", import.meta.url), "utf8");
assert.match(main, /player-row-tag-ready[^`]*>READY</, "a ready guest is labelled with text, not color alone");
assert.match(main, /player-row-tag-waiting[^`]*>NOT READY</);

console.log("lobby readiness client: passed");
