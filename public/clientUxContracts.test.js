/* global process */
import assert from "node:assert/strict";
import fs from "node:fs";
import { siteCss } from '../qa/support/siteSource.mjs';

globalThis.window = { matchMedia: () => ({ matches: false }) };
globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {} };

const { socialGuestGateHTML, renderRulesSurface } = await import("./clientSocialSurfaces.js");
const { normalizeSettingValue } = await import("./clientLobbyUi.js");
const { serverPlayerView } = await import("./clientStateSync.js");

const index = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const main = fs.readFileSync(new URL("./main.js", import.meta.url), "utf8");
const panelMenu = fs.readFileSync(new URL("./clientPanelMenu.js", import.meta.url), "utf8");
const browserSource = name => fs.readFileSync(new URL("./" + name, import.meta.url), "utf8");
const lobbyEntry = browserSource("clientLobbyUi.js");
const lobbyComposition = browserSource("typed-client/desktop/lobbyUi.js");
assert.match(lobbyEntry, /createLobbyUi\(\{/);
assert.match(lobbyComposition, /createLobbyEntryController\(\{/);
const lobby = lobbyEntry + lobbyComposition + ["lobbyEntry.ts", "lobbySettings.ts"].map(name =>
  fs.readFileSync(new URL("../client-v2/src/desktop/" + name, import.meta.url), "utf8")
).join("\n");
const roomsEntry = browserSource("clientRoomsUi.js");
const roomsComposition = browserSource("typed-client/desktop/roomsUi.js");
assert.match(roomsEntry, /createRoomsUi\(\{/);
assert.match(roomsComposition, /createRoomsController\(\{/);
const roomsUi = roomsEntry + roomsComposition + fs.readFileSync(new URL("../client-v2/src/desktop/roomsController.ts", import.meta.url), "utf8");
const state = fs.readFileSync(new URL("./clientState.js", import.meta.url), "utf8");
const stateSync = fs.readFileSync(new URL("../client-v2/src/gameplay/stateSync.ts", import.meta.url), "utf8");
// Rule copy lives either in the renderer or the shared data module (rulesSections.js).
const rules = fs.readFileSync(new URL("./clientSocialSurfaces.js", import.meta.url), "utf8")
  + fs.readFileSync(new URL("./rulesSections.js", import.meta.url), "utf8");
const gameModalsSource = fs.readFileSync(new URL("./clientGameModalsUi.js", import.meta.url), "utf8");
const styles = siteCss();
const { state: liveState } = await import("./clientState.js");
const { turnTagText } = await import("./clientTopNavRender.js");
const { configurePlayerRail, renderPlayers } = await import("./clientPlayerRail.js");
const { createTableSettingsBridge } = await import("./typed-client/gameplay/tableSettingsBridge.js");

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`ok - ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`not ok - ${name}: ${error.message}`);
  }
}

check("game chrome has no duplicate focus button", () => {
  assert.equal(index.includes('id="focus-btn"'), false);
  assert.equal(main.includes('$("#focus-btn")'), false);
  assert.equal(panelMenu.includes("focus-btn"), false);
});

check("lobby player preview does not manufacture bot rows", () => {
  assert.equal(lobby.includes("const botPreviews = buildBotPreviewPlayers"), false);
  assert.equal(lobby.includes("bot-preview-"), false);
  assert.match(lobby, /state\.players\s*=\s*buildPlayers\(activeAppearance\(\), state\.alias\)\.slice\(0, 1\)/);
  assert.equal(lobby.includes("Players At Table"), false, "the settings rail no longer lists players");
  // Project real snapshot seats through the public adapter. Test the true
  // wire flag and the independent room host ID fallback through actual markup.
  const owner = { id: "seat-a", clientId: liveState.clientId, nickname: "HOST SEAT", isHost: true };
  const visitor = { id: "seat-b", clientId: "other-lobby-client", nickname: "GUEST SEAT" };
  const projectedOwner = serverPlayerView(owner);
  const projectedVisitor = serverPlayerView(visitor);
  assert.equal(projectedOwner.isHost, true);
  assert.equal(projectedVisitor.isHost, false);
  assert.equal(serverPlayerView({ ...owner, isHost: 1 }).isHost, true, "the wire flag is normalized to a boolean");
  assert.equal(serverPlayerView({ ...owner, isHost: 0 }).isHost, false);
  const list = { innerHTML: "", firstChild: null, lastChild: null, querySelector: () => null };
  const query = document.querySelector;
  const previous = { players: liveState.players, hostId: liveState.hostId, phase: liveState.phase, settings: liveState.settings };
  try {
    document.querySelector = selector => selector === "#player-list" ? list : null;
    Object.assign(liveState, {
      hostId: null, phase: "lobby", settings: { ...liveState.settings, maxPlayers: 4 },
      players: [projectedOwner, projectedVisitor],
    });
    configurePlayerRail({ currentServerTime: () => 1_000 });
    const checkLobbyRows = () => {
      renderPlayers();
      assert.equal((list.innerHTML.match(/data-player-id=/g) || []).length, 2);
      assert.equal((list.innerHTML.match(/player-row-tag-host/g) || []).length, 1);
      const hostRow = list.innerHTML.match(/data-player-id="seat-a"[^>]*>[\s\S]*?<\/button>/)?.[0];
      assert.match(hostRow, /player-row-tag-host t-micro">HOST</);
      assert.doesNotMatch(list.innerHTML, /player-row-tag-computer/);
    };
    checkLobbyRows();
    liveState.hostId = owner.id;
    liveState.players[0] = serverPlayerView({ ...owner, isHost: false });
    checkLobbyRows();
  } finally {
    document.querySelector = query;
    Object.assign(liveState, previous);
  }
});

check("guest social gate gives a clear account message and inert content contract", () => {
  const html = socialGuestGateHTML();
  assert.match(html, /YOU DO NOT HAVE AN ACCOUNT/);
  assert.match(html, /CREATE ACCOUNT/);
  assert.match(html, /social-guest-gate/);
});

check("social search control aligns to the input row", () => {
  assert.match(styles, /\.social-search-row/);
  assert.match(styles, /\.social-search-submit\s*\{[^}]*align-self:\s*start/);
});

check("board variant is selected only after entering the lobby", () => {
  assert.equal(index.includes('id="room-create-board-variant"'), false);
  assert.equal(roomsUi.includes('id === "room-create-board-variant"'), false);
  assert.equal(roomsUi.includes("#room-create-board-variant"), false);
  assert.match(lobby, /settingRow\(\{\s*label: "Board Variant",[^}]*control: sel\(\{\s*id: "boardVariant",/);
  assert.match(lobby, /Standard: 40 spaces/);
  assert.match(lobby, /\[\["standard-40", "STANDARD · 40"\], \["metro-52", "METRO · 52 \/ 6 SEATS"\]\]/);
});

check("room creation carries a bounded idempotency key", () => {
  assert.match(lobby, /createRequestId/);
  assert.match(lobby, /requestId/);
  assert.match(state, /roomEntryPending/);
});

check("rejected host settings visibly roll back the optimistic client state", () => {
  assert.match(main, /createTableSettingsBridge\(state, \{/);
  assert.match(main, /parlorNotice\("TABLE SETTINGS"/);
  const table = { settings: { boardVariant: "standard-40" }, boardVariant: "standard-40", ruleset: null };
  let ack;
  const visible = [];
  const update = createTableSettingsBridge(table, {
    emit: (_event, _packet, receive) => { ack = receive; },
    notice: message => visible.push(message),
    renderLobbyRail: () => visible.push(table.settings.boardVariant),
  });
  update("boardVariant", "metro-52");
  assert.equal(table.settings.boardVariant, "metro-52");
  table.boardVariant = "metro-52";
  ack({ success: false, error: "The table has started." });
  assert.equal(table.boardVariant, "standard-40");
  assert.deepEqual(visible, ["The table has started.", "standard-40"]);
});

check("bot brain exposes only AI/no-AI and a global exhausted notice", () => {
  assert.match(lobby, /botBrainControl/);
  assert.doesNotMatch(lobby, /AUTO · AI/);
  assert.doesNotMatch(lobby, /Bot Personality|botPersonality|personality/);
  assert.doesNotMatch(state, /botPersonality/);
  assert.doesNotMatch(main, /botPersonality|p\.personality/);
  // The visible banner is not a live region; the polite #status-announcer speaks the notice once.
  assert.match(index, /id="bot-provider-banner"[^>]*aria-hidden="true" hidden/);
  assert.doesNotMatch(index, /id="bot-provider-banner"[^>]*role="alert"/);
  assert.match(index, /id="status-announcer" role="status" aria-live="polite"/);
  assert.match(state, /botProviderStatus/);
  assert.match(styles, /\.bot-provider-banner/);
});

check("degraded snapshots use a safe turn label instead of throwing", () => {
  const previous = { phase: liveState.phase, players: liveState.players, turnIndex: liveState.turnIndex };
  liveState.phase = "playing";
  liveState.players = [];
  liveState.turnIndex = 0;
  assert.equal(turnTagText(), "SYNCING");
  Object.assign(liveState, previous);
});

check("rules describe the single bankruptcy and spectator lifecycle", () => {
  assert.match(rules, /read-only spectator/i);
  assert.doesNotMatch(rules, /Debt Deal mode can transfer assets and keep the player/i);
});

check("rules render chapter navigation without search and describe the active board variant", () => {
  const previousSection = liveState.rulesSection;
  const previousVariant = liveState.boardVariant;
  const previousRuleset = liveState.ruleset;
  const originalQuerySelector = document.querySelector;
  const root = {
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  document.querySelector = (selector) => selector === "#rules-page-content" ? root : null;
  try {
    liveState.rulesSection = "board-tiles";
    liveState.boardVariant = "metro-52";
    liveState.ruleset = null;
    renderRulesSurface();
    assert.match(root.innerHTML, /class="rules-toolbar"/);
    assert.match(root.innerHTML, /\d+ CHAPTERS/);
    assert.doesNotMatch(root.innerHTML, /rules-search|Search the rules|role="search"/);
    assert.match(root.innerHTML, /METRO-52 · 52 SPACES · 13 PER SIDE · CORNERS 0\/13\/26\/39 · UP TO 6 PLAYERS/);
    assert.match(root.innerHTML, /Standard 40 supports two to four players/);
    assert.doesNotMatch(root.innerHTML, /The board has forty spaces\./);
  } finally {
    document.querySelector = originalQuerySelector;
    Object.assign(liveState, {
      rulesSection: previousSection,
      boardVariant: previousVariant,
      ruleset: previousRuleset,
    });
  }
});

check("spectators can leave through the existing table action", () => {
  assert.match(stateSync, /spectating/);
  assert.match(stateSync, /LEAVE TABLE/);
  assert.match(gameModalsSource, /spectating/);
});

check("retired building caps are rejected while active setting types keep their semantics", () => {
  assert.deepEqual(normalizeSettingValue({ key: "houseLimit", value: "unlimited" }), { valid: false });
  assert.deepEqual(normalizeSettingValue({ key: "hotelLimit", value: "12" }), { valid: false });
  assert.deepEqual(normalizeSettingValue({ key: "startingCash", value: "1200" }), { valid: true, value: 1200 });
  assert.deepEqual(normalizeSettingValue({ key: "startingCash", value: "-1" }), { valid: false });
  assert.deepEqual(normalizeSettingValue({ key: "auction", value: "on", checked: true, inputType: "checkbox" }), { valid: true, value: true });
  assert.deepEqual(normalizeSettingValue({ key: "boardVariant", value: "standard-40" }), { valid: true, value: "standard-40" });
});

console.log(`client UX contract tests: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
