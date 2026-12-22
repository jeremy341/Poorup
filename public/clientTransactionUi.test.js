/* global process */
import assert from "node:assert/strict";
import fs from "node:fs";
import { siteCss } from "../qa/support/siteSource.mjs";

const read = (name) => fs.readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
const FINANCING_MODULES = ["clientFinancingUi.js", "clientFinancingState.js", "clientFinancingPreview.js", "clientFinancingTransfer.js", "clientFinancingDeal.js", "clientFinancingNegotiation.js", "clientFinancingModal.js"];
const SOCIAL_MODULES = [
  "clientSocialSurfaces.js", "clientSocialRuntime.js", "clientSocialToast.js", "clientSharedSurfaceBits.js",
  "clientRankingModel.js", "clientSocialData.js", "clientSocialView.js", "typed-client/desktop/socialView.js", "clientRankingsView.js", "clientRulesView.js",
  "clientPlayerView.js", "typed-client/desktop/playerView.js", "clientSocialControllers.js", "typed-client/desktop/socialState.js",
  "typed-client/desktop/socialActions.js", "typed-client/desktop/rankingModel.js",
  "typed-client/desktop/rankingsView.js", "typed-client/desktop/rankingsControls.js",
];
const modals = read("clientGameModalsUi.js");
const keyboard = read("clientKeyboard.js");
const surfaces = read("clientSurfaces.js");
const auction = read("clientAuctionUi.js");
const trade = FINANCING_MODULES.map(read).join("\n") + read("clientTradeModal.js");
const deal = read("clientDealUi.js");
// The Deals projection and the HTML that prints it live in two modules.
const rail = read("clientRailRender.js") + read("clientRailDeals.js");
const styles = siteCss();
const hud = read("clientHudRender.js");
const logDrawer = read("clientLogDrawer.js");
const main = read("main.js");
const tableRender = read("../client-v2/src/gameplay/tableRender.ts");
// Rule copy lives either in the renderer or the shared data module (rulesSections.js).
const social = SOCIAL_MODULES.map(read).join("\n") + read("rulesSections.js");
const parlor = read("clientParlorBindings.js");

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

check("purchase backdrop and Escape dismissal stay neutral", () => {
  assert.match(modals, /function closeChoiceModalWithoutAction\(\)/);
  assert.match(modals, /scrim\.onclick = closeChoiceModalWithoutAction/);
  assert.match(modals, /Dismissal is neutral/i);
  assert.match(keyboard, /"choice-modal": \(\) => closeSurface\("#choice-modal"\)/);
  assert.doesNotMatch(keyboard, /"choice-modal": \(\) => host\.closeChoiceModalAsPass\(\)/);
});

check("closed dropdown options stay out of the modal focus trap", () => {
  assert.match(surfaces, /!el\.hidden/);
  assert.match(surfaces, /el\.closest\("\[hidden\]"\)/);
});

check("live auction updates keep the card shell and announce meaningful changes", () => {
  assert.match(auction, /auctionTile/);
  assert.match(auction, /auctionFocusKey\(document\.activeElement\)/);
  assert.match(auction, /aria-live="polite"/);
});

check("loan preview distinguishes secured and unsecured terms", () => {
  assert.match(trade, /function loanPreviewCopy\(tile, amount\) \{[\s\S]*UNSECURED LOAN/);
  assert.match(trade, /financingState\.previewMode === "loan"[\s\S]*financingEligibleCollateralIndex/);
  assert.match(trade, /contract\.collateralTileIndex/);
});

check("collateral selector expands from one read-only field into a multi-select list", () => {
  assert.match(trade, /<input class="field financing-collateral-trigger" type="text"[^>]*data-collateral-trigger readonly/);
  assert.equal((trade.match(/return collateralPickerHTML\(/g) || []).length, 2);
  assert.doesNotMatch(trade, /data-collateral-sort|data-collateral-search|SORT BY|SEARCH DEEDS|type="search"/);
  assert.doesNotMatch(trade, /UNSECURED LOAN · NO PROPERTY REQUIRED/i);
  assert.doesNotMatch(trade, /No rent or ownership share is attached to this mode/i);
  assert.equal((trade.match(/<details class="financing-collateral/g) || []).length, 0);
  assert.equal((trade.match(/<summary><span class="t-label f11 g-muted">COLLATERAL/g) || []).length, 0);
  assert.match(trade, /function setCollateralPickerOpen\(picker, open[\s\S]*aria-expanded/);
  assert.doesNotMatch(trade, /Every selected deed/i);
  assert.match(trade, /aria-label="Choose collateral deeds/);
  assert.match(trade, /data-finance-collateral[\s\S]*checked/);
  assert.match(trade, /data-negotiation-field="negotiation-collateral"[\s\S]*checked/);
  assert.match(trade, /function negotiationOwnedPropertyOptions\(contract\)[\s\S]*contract\?\.toPlayerId[\s\S]*player\.serverId === borrowerId[\s\S]*state\.owners\[tile\.i\] === borrower\.id/);
  assert.doesNotMatch(trade, /function negotiationOwnedPropertyOptions\(\)[\s\S]*state\.owners\[tile\.i\] === "p1"/);
  assert.match(styles, /\.financing-collateral-panel\[hidden\]\s*\{\s*display:\s*none;\s*\}/);
  assert.match(styles, /\.financing-collateral-options\s*\{[^}]*max-height:\s*112px[^}]*overflow-y:\s*auto/s);
});

check("player contract summaries call premium interest and rules explain unlimited turn time", () => {
  assert.match(deal, /TOTAL INTEREST/);
  assert.doesNotMatch(deal, /% PREMIUM/);
  assert.match(rail, /TOTAL INTEREST/);
  assert.doesNotMatch(rail, /ADVANCE · .*% PREMIUM/);
  assert.match(deal, /if \(\["loan", "hybrid"\]\.includes\(contract\.kind \|\| "loan"\)\)/);
  assert.match(rail, /const interest = \["loan", "hybrid"\]\.includes\(offer\.kind \|\| "loan"\)/);
  assert.doesNotMatch(deal, /PREMIUM/);
  assert.doesNotMatch(rail, /% PREMIUM/);
  assert.match(social, /unlimited time for each turn/i);
  assert.match(social, /3-minute countdown/i);
  assert.match(social, /idle for 3 minutes can be removed by inactivity/i);
  assert.doesNotMatch(social, /<strong[^>]*>Turn Timer<\/strong>/i);
  assert.doesNotMatch(social, /Off, 30 seconds, 60 seconds, or 2 minutes/i);
  assert.match(social, /total interest/i);
});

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

check("partial repayment sends a bounded amount and reports settlement", () => {
  assert.match(trade, /Math\.min\(requested, remaining\)/);
  assert.match(trade, /const status = `Repaid \$\$\{settled/);
});

check("per-turn timer is absent from the HUD and only room presence is wired", () => {
  assert.doesNotMatch(hud, /turnTimer|turnDeadline|hud-timer/i);
  assert.doesNotMatch(main, /startTurnCountdown|configureTurnCountdown|turnTimer/i);
  assert.match(main, /createPresenceMonitor/);
});

check("open event log refreshes from snapshots without losing reader position", () => {
  assert.match(logDrawer, /scrollHeight/);
  assert.match(logDrawer, /data-log-new-status/);
  assert.match(main, /createTableRender\(state, \{[\s\S]*isLogDrawerOpen, renderLogDrawer/);
  assert.match(tableRender, /\['Event log', hooks\.renderLogDrawer, hooks\.isLogDrawerOpen\]/);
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
  assert.doesNotMatch(social, /requestSeason|seasonRequestId|get-season|claim-season-reward/);
  assert.doesNotMatch(parlor, /requestSeason|data-season-retry|data-season-claim/);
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
