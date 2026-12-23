/* global process */
import assert from "node:assert/strict";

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

// Exercise the real event handler, not the name of its local DOM variable.
globalThis.window = { matchMedia: () => ({ matches: false }) };
globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };
const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.localStorage = storage;
globalThis.sessionStorage = storage;
const { state } = await import("./clientState.js");
const { financingState } = await import("./clientFinancingState.js");
const { negotiationFieldChanged } = await import("./clientFinancingNegotiation.js");

check("negotiation collateral updates the borrower-only draft and accessible selection label", () => {
  state.players = [
    { id: "p1", serverId: "lender", name: "LENDER" },
    { id: "p2", serverId: "borrower", name: "BORROWER" },
  ];
  state.owners = { 1: "p2", 3: "p1", 6: "p2" };
  state.houses = {};
  state.mortgaged = {};
  state.serverTiles = [];
  state.playerContractOffer = { id: "counteroffer", kind: "loan", fromPlayerId: "lender", toPlayerId: "borrower" };
  financingState.negotiationContractId = "counteroffer";
  financingState.negotiationDraft.collateralTileIndices = [];

  const trigger = {
    placeholder: "",
    attributes: {},
    setAttribute(name, value) { this.attributes[name] = value; },
  };
  const makeInput = (value, name) => ({
    type: "checkbox",
    dataset: { negotiationField: "negotiation-collateral" },
    value: String(value),
    checked: false,
    closest(selector) {
      if (selector === "[data-collateral-root]") return picker;
      assert.equal(selector, "[data-collateral-option]");
      return { querySelector: (query) => query === "[data-collateral-name]" ? { textContent: name } : null };
    },
  });
  const first = makeInput(1, "SALVADOR");
  const second = makeInput(6, "ACCRA");
  const lenderDeed = makeInput(3, "RIO");
  const picker = {
    querySelector(selector) {
      assert.equal(selector, "[data-collateral-trigger]");
      return trigger;
    },
    querySelectorAll(selector) {
      assert.equal(selector, "[data-collateral-option] input:checked");
      return [first, second].filter(input => input.checked);
    },
  };
  const change = (target, checked) => {
    target.checked = checked;
    assert.equal(negotiationFieldChanged({ target }, () => true), true);
  };
  const assertSelection = (indices, label) => {
    assert.deepEqual(financingState.negotiationDraft.collateralTileIndices, indices);
    assert.equal(trigger.placeholder, label);
    assert.equal(trigger.attributes["aria-label"], "Choose collateral deeds. " + label);
  };

  change(second, true);
  assertSelection([6], "1 SELECTED · ACCRA");
  change(first, true);
  assertSelection([1, 6], "2 SELECTED · SALVADOR, ACCRA");
  change(lenderDeed, true);
  assertSelection([1, 6], "2 SELECTED · SALVADOR, ACCRA");
  change(first, false);
  change(second, false);
  assertSelection([], "SELECT DEEDS…");
});

const { configureSocialSurfaces, requestSocialData, requestLeaderboardSnapshot } = await import("./clientSocialSurfaces.js");
const { bindParlorSurfaces } = await import("./clientParlorBindings.js");

function exerciseParlor(checkUi) {
  class FixtureElement {
    closest() { return null; }
  }
  class FixtureHTMLElement extends FixtureElement {
    listeners = {};
    innerHTML = "";
    constructor(id) { super(); this.id = id; }
    addEventListener(event, callback) { this.listeners[event] = callback; }
    querySelector() { return null; }
  }
  const input = { value: "", setAttribute() {} };
  class FixtureForm extends FixtureHTMLElement {
    matches(selector) { return selector === "[data-social-search-form]"; }
    querySelector(selector) { return selector === "[data-social-search-input]" ? input : null; }
  }

  const socialPage = new FixtureHTMLElement("social-page-content");
  const rankingsPage = new FixtureHTMLElement("rankings-page-content");
  const surfaces = new Map([[socialPage.id, socialPage], [rankingsPage.id, rankingsPage]]);
  const timers = new Map();
  const commands = [];
  let sequence = 0;
  let clock = 0;
  const overrides = {
    Element: FixtureElement,
    HTMLElement: FixtureHTMLElement,
    HTMLFormElement: FixtureForm,
    window: { matchMedia: () => ({ matches: false }), addEventListener() {} },
    document: { activeElement: null, querySelector: selector => surfaces.get(selector.slice(1)) || null },
    requestAnimationFrame: () => {},
    setTimeout: (callback, ms) => { timers.set(++sequence, { callback, at: clock + ms }); return sequence; },
    clearTimeout: id => timers.delete(id),
  };
  const globals = Object.fromEntries(Object.keys(overrides).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.assign(globalThis, overrides);
  const emitServer = (event, payload, ack) => commands.push({ event, payload, ack });
  const click = (surface, selector, button = {}) => {
    const target = new FixtureElement();
    target.closest = query => query === selector ? button : null;
    surface.listeners.click({ target, currentTarget: surface });
  };
  const submit = value => {
    input.value = value;
    let prevented = false;
    socialPage.listeners.submit({ target: new FixtureForm(), currentTarget: socialPage, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
  };
  const advance = ms => {
    clock += ms;
    for (const [id, timer] of timers) {
      if (timer.at > clock) continue;
      timers.delete(id);
      timer.callback();
    }
  };
  try {
    state.phase = "home";
    state.account = { account: { id: "ui-viewer" } };
    state.social = { friends: [] };
    state.socialTab = "friends";
    Object.assign(state.leaderboard, { snapshots: {}, rows: [], page: 0, error: "", loading: false });
    configureSocialSurfaces({ emitServer });
    bindParlorSurfaces({ emitServer });
    checkUi({ socialPage, rankingsPage, commands, click, submit, advance });
  } finally {
    for (const [key, descriptor] of Object.entries(globals)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
}

check("social and ranking requests fail visibly within a bounded window and retry on request", () => {
  exerciseParlor(({ socialPage, rankingsPage, commands, click, advance }) => {
    requestSocialData("#social-page-content");
    requestLeaderboardSnapshot("#rankings-page-content");
    assert.deepEqual(commands.map(({ event }) => event), ["get-social-data", "get-leaderboard-snapshot"]);
    assert.equal(state.socialLoading, true);
    assert.equal(state.leaderboard.loading, true);
    advance(7999);
    assert.doesNotMatch(socialPage.innerHTML, /data-social-retry/);
    assert.doesNotMatch(rankingsPage.innerHTML, /data-ranking-retry/);
    advance(1);
    assert.equal(state.socialLoading, false);
    assert.equal(state.leaderboard.loading, false);
    assert.match(socialPage.innerHTML, /Social sync timed out\. Try again\.[\s\S]*data-social-retry/);
    assert.match(rankingsPage.innerHTML, /Rankings sync timed out\. Try again\.[\s\S]*data-ranking-retry/);
    click(socialPage, "[data-social-retry]");
    click(rankingsPage, "[data-ranking-retry]");
    assert.deepEqual(commands.slice(2).map(({ event }) => event), ["get-social-data", "get-leaderboard-snapshot"]);
    assert.equal(state.socialLoading, true);
    assert.equal(state.leaderboard.loading, true);
    commands[2].ack({ success: true, social: { friends: [] } });
    commands[3].ack({ success: true, metrics: {} });
    advance(8000);
    assert.equal(state.socialLoading, false);
    assert.equal(state.leaderboard.loading, false);
    assert.doesNotMatch(socialPage.innerHTML, /data-social-retry/);
    assert.doesNotMatch(rankingsPage.innerHTML, /data-ranking-retry/);
  });
});

check("social actions show bounded pending feedback and ignore stale searches", () => {
  exerciseParlor(({ socialPage, commands, click, submit, advance }) => {
    const label = { textContent: "CLEAR RECENT PLAYERS" };
    const aria = new Map();
    const button = { dataset: {}, disabled: false, querySelector: () => label,
      setAttribute: (name, value) => aria.set(name, value), removeAttribute: name => aria.delete(name) };
    click(socialPage, "[data-social-clear-recent]", button);
    assert.equal(commands[0].event, "clear-recent-players");
    assert.equal(button.disabled, true);
    assert.equal(aria.get("aria-busy"), "true");
    assert.equal(label.textContent, "PROCESSING…");
    advance(7999);
    assert.equal(button.disabled, true);
    advance(1);
    assert.equal(button.disabled, false);
    assert.equal(aria.has("aria-busy"), false);
    assert.equal(label.textContent, "CLEAR RECENT PLAYERS");

    submit("old_user");
    submit("new_user");
    assert.deepEqual(commands.slice(1).map(({ event, payload }) => [event, payload]), [
      ["search-players", { query: "old_user" }], ["search-players", { query: "new_user" }],
    ]);
    const results = [{ id: "fresh", username: "new_user", displayName: "Newest player" }];
    commands[2].ack({ success: true, players: results });
    commands[1].ack({ success: true, players: [{ id: "stale", username: "old_user", displayName: "Stale player" }] });
    assert.equal(state.socialSearchLoading, false);
    assert.deepEqual(state.socialSearchResults, results);
    assert.match(socialPage.innerHTML, /Newest player/);
    assert.doesNotMatch(socialPage.innerHTML, /Stale player/);
  });
});

console.log(`client transaction UI tests: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
