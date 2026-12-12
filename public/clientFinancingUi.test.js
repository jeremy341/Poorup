/* global process */
import assert from "node:assert/strict";
import fs from "node:fs";

globalThis.window = { matchMedia: () => ({ matches: false }) };
globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };
const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.localStorage = storage;
globalThis.sessionStorage = storage;

const read = (name) => fs.readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
const ui = await import("./clientFinancingUi.js");
const trade = await import("./clientTradeUi.js");
const { state } = await import("./clientState.js");
const { financingState } = await import("./clientFinancingState.js");
const { financeSurfaceModel } = await import("./clientFinancePresentation.js");
const { host } = await import("./clientDealHost.js");
const negotiation = await import("./clientFinancingNegotiation.js");
const { RoomManager } = await import("../server/gameLogic.js");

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

const PUBLIC_API = [
  "closeFinancingModal",
  "equityTransferControlsHTML",
  "equityTransferPayload",
  "financingActiveContractDetailHTML",
  "openFinancingContract",
  "openFinancingModal",
  "openFinancingNegotiation",
];

check("barrel re-exports exactly the original financing public API", () => {
  assert.deepEqual(Object.keys(ui).sort(), PUBLIC_API);
  for (const name of PUBLIC_API) assert.equal(typeof ui[name], "function", `${name} is a function`);
});

check("clientTradeUi forwards the financing API unchanged", () => {
  for (const name of PUBLIC_API) assert.equal(trade[name], ui[name], `${name} is the same binding`);
});

check("barrel stays thin and delegates to focused modules", () => {
  const source = read("clientFinancingUi.js");
  assert.doesNotMatch(source, /\bfunction\s+\w+\s*\(/);
  assert.equal((source.match(/^export\s*\{/gm) || []).length, 3, "one re-export per source module");
  for (const module of ["clientFinancingTransfer.js", "clientFinancingDeal.js", "clientFinancingModal.js"]) {
    assert.match(source, new RegExp(`./${module}`), `${module} is re-exported`);
  }
  for (const module of [
    "clientFinancingState.js",
    "clientFinancingPreview.js",
    "clientFinancingTransfer.js",
    "clientFinancingDeal.js",
    "clientFinancingNegotiation.js",
    "clientFinancingModal.js",
  ]) {
    assert.match(read(module), /^\/\/ FINANCING:/, `${module} has a one-line header`);
  }
});

check("focused modules have no import cycles", () => {
  const modules = [
    "clientFinancingUi.js",
    "clientFinancingState.js",
    "clientFinancingPreview.js",
    "clientFinancingTransfer.js",
    "clientFinancingDeal.js",
    "clientFinancingNegotiation.js",
    "clientFinancingModal.js",
  ];
  const graph = new Map(modules.map((name) => [name, []]));
  for (const name of modules) {
    for (const match of read(name).matchAll(/from\s+"\.\/([\w.]+\.js)"/g)) {
      const dep = match[1];
      if (graph.has(dep)) graph.get(name).push(dep);
    }
  }
  const visiting = new Set();
  const visited = new Set();
  const walk = (name) => {
    if (visiting.has(name)) throw new Error(`import cycle at ${name}`);
    if (visited.has(name)) return;
    visiting.add(name);
    for (const dep of graph.get(name)) walk(dep);
    visiting.delete(name);
    visited.add(name);
  };
  modules.forEach(walk);
});

check("equity transfer payload and controls keep their wire shape", () => {
  assert.deepEqual(ui.equityTransferPayload({
    fromPlayerId: "seller-seat",
    toPlayerId: "buyer-seat",
    contractId: "equity-contract",
    sharePct: 15,
    price: 225,
    requestId: "equity-transfer-1",
  }), {
    fromPlayerId: "seller-seat",
    toPlayerId: "buyer-seat",
    contractId: "equity-contract",
    sharePct: 15,
    price: 225,
    requestId: "equity-transfer-1",
  });
  const controls = ui.equityTransferControlsHTML(20);
  assert.match(controls, /name="sharePct" min="5" max="20"/);
  assert.match(controls, /name="price" min="1" step="1" value="1"/);
  assert.equal(ui.equityTransferControlsHTML(4), "");
});

check("equity-transfer adjustment and counter edit share and price without changing loan or rent-share fields", () => {
  const room = new RoomManager().createRoom({ socketId: "seller", clientId: "seller", nickname: "SELLER", rulesProfile: "advanced" });
  room.addOrReconnectPlayer({ socketId: "owner", clientId: "owner", nickname: "OWNER" });
  room.addOrReconnectPlayer({ socketId: "buyer", clientId: "buyer", nickname: "BUYER" });
  room.setRoomSetting("playerFinance", true);
  assert.equal(room.startGame().success, true);
  const game = room.game, [seller, owner, buyer] = game.players, tile = game.getTile(1);
  tile.ownerId = owner.id; owner.properties.push(tile.index);
  seller.cash = buyer.cash = 500;
  const source = {
    id: "source-equity-negotiation", kind: "equity", fromPlayerId: seller.id, toPlayerId: owner.id,
    propertyIndex: tile.index, equityShare: 40, equityControl: "passive", permanent: false,
    expiresRound: game.roundNumber + 4, amount: 100, status: "active", createdRound: game.roundNumber,
  };
  game.playerContracts.push(source);
  seller.playerContractIds.push(source.id); owner.playerContractIds.push(source.id);
  tile.equityShares = [{ holderId: seller.id, share: 40, contractId: source.id, control: "passive" }];
  const proposal = game.proposeEquityShareTransfer("seller", {
    fromPlayerId: seller.id, toPlayerId: buyer.id, contractId: source.id,
    sharePct: 15, price: 60, requestId: "equity-transfer-negotiation",
  });
  assert.equal(proposal.success, true);
  state.settings = { ...state.settings, playerFinance: true, rulesProfile: "advanced" };
  state.owners = { [tile.index]: owner.id };
  state.mortgaged = {};
  state.houses = {};
  state.players = [seller, owner, buyer].map(player => ({ id: player.id, serverId: player.id, name: player.nickname }));

  const setNegotiationFields = (viewer, action, changes) => {
    const summary = game.playerContractSummary(viewer.id);
    state.serverTiles = game.getGameSummary(viewer.id).tiles;
    assert.ok(!Object.hasOwn(state.serverTiles[tile.index].equityShares[0], "contractId"));
    const expectedMax = viewer.id === seller.id ? 40 : 100;
    state.players = [viewer, ...[seller, owner, buyer].filter(player => player.id !== viewer.id)]
      .map(player => ({ id: player.id, serverId: player.id, name: player.nickname }));
    state.playerContracts = summary;
    state.playerContractOffer = summary.pending;
    financingState.negotiationAction = action;
    financingState.negotiationContractId = summary.pending.id;
    state.negotiationContractId = summary.pending.id;
    financingState.previewMode = summary.pending.kind;
    financingState.view = "negotiate";
    negotiation.loadNegotiationDraft(summary.pending);
    const panel = financeSurfaceModel(1);
    assert.equal(panel.kind, "negotiate");
    assert.equal(panel.title, "Negotiate a EQUITY TRANSFER deal");
    assert.equal(panel.data.kind, "equity-transfer");
    assert.equal(panel.data.label, "Equity transfer");
    assert.equal(panel.data.transferShare, summary.pending.transferSharePct);
    assert.equal(panel.data.transferPrice, summary.pending.transferPrice);
    assert.equal(panel.data.transferMaxShare, expectedMax);
    const fields = negotiation.negotiationFieldsHTML(summary.pending);
    assert.match(fields, /SHARE TO TRANSFER \(%\)/);
    assert.match(fields, /PRICE \(\$\)/);
    assert.match(fields, /name="sharePct"[^>]*value="\d+"/);
    assert.match(fields, /name="price"[^>]*value="\d+"/);
    assert.ok(fields.includes(`name="sharePct" min="5" max="${expectedMax}" step="1" value="${summary.pending.transferSharePct}"`));
    assert.ok(fields.includes(`name="price" min="1" step="1" value="${summary.pending.transferPrice}"`));
    for (const [field, value] of Object.entries(changes)) {
      negotiation.negotiationFieldChanged({ target: { dataset: { negotiationField: field }, type: "number", value: String(value) } }, () => true);
    }
    return { summary, payload: negotiation.negotiationPayload(summary.pending) };
  };

  const previousCreateRequestId = host.createRequestId;
  try {
    trade.configureTradeUi({ createRequestId: () => "transfer-adjust-ui" });
    const sellerEdit = setNegotiationFields(seller, "adjust", {
      "negotiation-transfer-share": 20,
      "negotiation-transfer-price": 80,
    });
    assert.deepEqual(sellerEdit.payload, {
      contractId: proposal.transfer.id, kind: "equity-transfer", sharePct: 20, price: 80, requestId: "transfer-adjust-ui",
    });
    const adjusted = game.adjustPlayerContract("seller", sellerEdit.payload);
    assert.equal(adjusted.success, true);
    assert.equal(adjusted.adjusted, true);
    assert.deepEqual([adjusted.contract.transferSharePct, adjusted.contract.transferPrice], [20, 80]);

    trade.configureTradeUi({ createRequestId: () => "transfer-counter-too-large" });
    const oversized = setNegotiationFields(buyer, "counter", { "negotiation-transfer-share": 45 });
    assert.equal(oversized.payload.sharePct, 45, "the buyer UI must not silently trim a counter");
    assert.deepEqual(game.counterPlayerContract("buyer", oversized.payload), { success: false, error: "Enter a valid share amount." });
    assert.deepEqual([game.pendingPlayerContract.transferSharePct, game.pendingPlayerContract.transferPrice, game.pendingPlayerContract.counterDepth], [20, 80, 1]);

    trade.configureTradeUi({ createRequestId: () => "transfer-counter-ui" });
    const buyerEdit = setNegotiationFields(buyer, "counter", {
      "negotiation-transfer-share": 25,
      "negotiation-transfer-price": 90,
    });
    assert.deepEqual(buyerEdit.payload, {
      contractId: proposal.transfer.id, kind: "equity-transfer", sharePct: 25, price: 90, requestId: "transfer-counter-ui",
    });
    const countered = game.counterPlayerContract("buyer", buyerEdit.payload);
    assert.equal(countered.success, true);
    assert.equal(countered.countered, true);
    assert.deepEqual([countered.contract.transferSharePct, countered.contract.transferPrice], [25, 90]);
    assert.equal(countered.contract.counterDepth, 2);

    const highPriceEdit = setNegotiationFields(buyer, "counter", { "negotiation-transfer-price": 100001 });
    assert.equal(highPriceEdit.payload.price, 100001, "the editor preserves the existing transfer form's unbounded whole-dollar price");
  } finally {
    trade.configureTradeUi({ createRequestId: previousCreateRequestId });
  }

  const loanFields = negotiation.negotiationFieldsHTML({ id: "loan-ui", kind: "loan", amount: 100, rulesVersion: 2 });
  assert.match(loanFields, /Total interest %/);
  assert.doesNotMatch(loanFields, /SHARE TO TRANSFER|PRICE \(\$\)/);
  const rentShareFields = negotiation.negotiationFieldsHTML({ id: "rent-ui", kind: "equity", amount: 100, rulesVersion: 2, rentShareVersion: 1 });
  assert.match(rentShareFields, /Share of collected rent %/);
  assert.doesNotMatch(rentShareFields, /SHARE TO TRANSFER|PRICE \(\$\)/);
});

check("active contract detail keeps its rendered output", () => {
  state.players = [{ id: "p1", serverId: "buyer", name: "BUYER" }, { id: "p2", serverId: "investor", name: "INVESTOR" }];
  state.serverTiles = [];
  const html = ui.financingActiveContractDetailHTML({ id: "eq1", kind: "equity", status: "active", fromPlayerId: "investor", toPlayerId: "buyer", amount: 175, equityShare: 35, equityControl: "shared", propertyIndex: 1, expiresRound: 17 });
  assert.match(html, /INVESTOR/);
  assert.match(html, /BUYER/);
  assert.match(html, /35%/);
  assert.match(html, /\$175/);
  assert.match(html, /Through round 17/);
  assert.match(html, /SHARED/);
  assert.doesNotMatch(html, /data-financing-repay|DUE ROUND|MAKE A PAYMENT/);
});

check("active debt keeps exact balance, maturity, collateral and repayment controls", () => {
  state.players = [{ id: "p1", serverId: "borrower", name: "BORROWER" }, { id: "p2", serverId: "lender", name: "LENDER" }];
  state.serverTiles = [];
  const base = { id: "debt1", kind: "loan", status: "active", fromPlayerId: "lender", toPlayerId: "borrower", amount: 300, totalDue: 345, premiumRate: 15, remaining: 225, dueRound: 14, collateralTileIndices: [1] };
  const html = ui.financingActiveContractDetailHTML(base);
  assert.match(html, /\$225/);
  assert.match(html, /Round 14/);
  assert.match(html, /\$45 \(15%\)/);
  assert.match(html, /data-financing-repay="debt1"/);
  assert.match(html, /max="225"/);
  assert.match(html, /Uncured default/);
  const hybrid = ui.financingActiveContractDetailHTML({ ...base, kind: "hybrid", propertyIndex: 3, conversionShare: 30 });
  assert.match(hybrid, /30%/);
  assert.match(hybrid, /Conversion property/);
});

check("legacy equity and rent shares keep their distinct rights copy", () => {
  state.settings = { ...state.settings, rulesProfile: "advanced", playerFinance: true };
  state.players = [{ id: "p1", serverId: "investor", name: "INVESTOR" }, { id: "p2", serverId: "owner", name: "OWNER" }];
  state.owners = { 1: "p2" };
  state.serverTiles = [{ index: 1, equityShares: [{ holderId: "investor", contractId: "eq1", share: 35, control: "shared" }] }];
  const equity = ui.financingActiveContractDetailHTML({ id: "eq1", kind: "equity", status: "active", fromPlayerId: "investor", toPlayerId: "owner", amount: 175, equityShare: 35, equityControl: "shared", propertyIndex: 1, expiresRound: null });
  assert.match(equity, /Permanent/);
  assert.match(equity, /OWNER · 65%/);
  assert.match(equity, /data-equity-transfer-form data-contract-id="eq1" data-tile-index="1"/);
  assert.match(equity, /name="sharePct" min="5" max="35"/);

  state.settings = { ...state.settings, rulesProfile: "standard", playerFinance: false };
  const rentShare = ui.financingActiveContractDetailHTML({ id: "rent1", kind: "equity", rentShareVersion: 1, rulesVersion: 2, status: "active", amount: 100, equityShare: 25, propertyIndex: 5, expiresRound: 8, durationRounds: 3, fromPlayerId: "investor", toPlayerId: "owner" });
  assert.match(rentShare, /Rent share/);
  assert.match(rentShare, /start of round 8/i);
  assert.doesNotMatch(rentShare, /data-equity-transfer-form|Current ownership|SHAPE NEW DEAL/);
});

check("collateral credit summary survives the deal-view split", () => {
  const html = ui.financingActiveContractDetailHTML({ id: "loan-credit", kind: "loan", status: "active", amount: 150, totalDue: 180, remaining: 180, dueRound: 5, collateralTileIndices: [1], collateralCreditVersion: 1, collateralCreditQuotes: [{ tileIndex: 1, name: "SALVADOR", value: 60 }], fromPlayerId: "investor", toPlayerId: "owner" });
  assert.match(html, /Printed-price credit: SALVADOR \$60/);
  assert.match(html, /Residual debt: \$120/);
  assert.match(html, /no surplus cash/);
});

console.log(`client financing UI split tests: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
