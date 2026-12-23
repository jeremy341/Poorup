import assert from "node:assert/strict";

globalThis.window = { matchMedia: () => ({ matches: false }), addEventListener() {} };
const renderer = await import("./clientGlobalEventRender.js");

const checks = [];
function check(name, fn) {
  try {
    fn();
    checks.push({ name, ok: true });
  } catch (error) {
    checks.push({ name, ok: false, error });
  }
}

const event = (overrides = {}) => ({
  id: "city-election",
  category: "CIVIC",
  title: "CITY ELECTION",
  phase: "voting",
  voteRound: 4,
  startedRound: null,
  roundsRemaining: 0,
  choices: [{ id: "lower-tax", label: "LOWER TAX" }],
  ...overrides,
});

function observe(state, nextEvent, roomCode = "ROOM1", gameStarted = true) {
  assert.equal(typeof renderer.observeGlobalEventAnnouncement, "function", "announcement lifecycle helper must be exported");
  return renderer.observeGlobalEventAnnouncement(state, nextEvent, { roomCode, gameStarted });
}

check("announcesFirstObservedVotingOrWarningEventOnce", () => {
  const state = { lastAnnouncedGlobalEventKey: "" };
  const result = observe(state, event());
  assert.equal(result.announce, true);
  assert.equal(state.lastAnnouncedGlobalEventKey, JSON.stringify(["ROOM1", "city-election", 4]));
});

check("repeatRenderAndReconnectDoNotReplayAnnouncement", () => {
  const state = { lastAnnouncedGlobalEventKey: "" };
  assert.equal(observe(state, event()).announce, true);
  assert.equal(observe(state, event()).announce, false);
  assert.equal(observe(state, event(), "ROOM1", true).announce, false);
});

check("newEventIdentityAnnouncesAgain", () => {
  const state = { lastAnnouncedGlobalEventKey: "" };
  assert.equal(observe(state, event()).announce, true);
  assert.equal(observe(state, event({ id: "tax-audit", startedRound: 5, voteRound: null })).announce, true);
  assert.equal(observe(state, event({ id: "tax-audit", startedRound: 5, voteRound: null }), "ROOM2", true).announce, true);
  observe(state, null, "ROOM2", false);
  assert.equal(observe(state, event({ id: "tax-audit", startedRound: 5, voteRound: null }), "ROOM2", true).announce, true);
});

check("activeAndRecoveryTransitionsDoNotReplay", () => {
  const state = { lastAnnouncedGlobalEventKey: "" };
  assert.equal(observe(state, event()).announce, true);
  assert.equal(observe(state, event({ phase: "active", startedRound: 5 })).announce, false);
  assert.equal(observe(state, event({ phase: "recovery", startedRound: 5 })).announce, false);
});

const failures = checks.filter(result => !result.ok);
checks.forEach(result => {
  if (result.ok) console.log(`PASS - ${result.name}`);
  else console.error(`FAIL - ${result.name}: ${result.error.message}`);
});
console.log(`client global event tests: ${checks.length - failures.length} passed, ${failures.length} failed`);
if (failures.length) throw failures[0].error;
