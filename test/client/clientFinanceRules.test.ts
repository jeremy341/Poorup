import { testGlobals } from './support/globals.ts';
import assert from "node:assert/strict";
import * as inferredRules from "../../public/clientFinanceRules.js";

// The hand-written clientFinanceRules.d.ts declares only the server's one export.
interface Terms {
  kind?: string; rentShareVersion?: number; status?: string; durationRounds?: number; expiresRound?: number;
  collateralCreditVersion?: number | string; collateralCreditQuotes?: Array<{ name?: string; value: number | string }>;
  collateralCreditApplied?: number; residualDebt?: number; remaining?: number; totalDue?: string;
}
const { playerFinanceEnabled, isRentShare, contractLabel, rentShareDisclosure, collateralCreditSummary } = inferredRules as unknown as {
  playerFinanceEnabled(settings: { rulesProfile?: string; playerFinance: boolean }): boolean;
  isRentShare(contract: Terms): boolean;
  contractLabel(contract: Terms): string;
  rentShareDisclosure(contract: Terms): string;
  collateralCreditSummary(contract: Terms | null): string;
};
assert.equal(playerFinanceEnabled({ rulesProfile: "standard", playerFinance: true }), true);
assert.equal(playerFinanceEnabled({ rulesProfile: "advanced", playerFinance: true }), true);
assert.equal(playerFinanceEnabled({ rulesProfile: "advanced", playerFinance: false }), false);
assert.equal(playerFinanceEnabled({ playerFinance: true }), true);
assert.equal(playerFinanceEnabled({ rulesProfile: "standard", playerFinance: false }), false);
assert.equal(isRentShare({ kind: "equity", rentShareVersion: 1 }), true);
assert.equal(contractLabel({ kind: "equity", rentShareVersion: 1 }), "Rent share");
assert.equal(contractLabel({ kind: "equity" }), "Legacy equity");
const words = (text: string) => text.trim().split(/\s+/).length;
assert.ok(words(rentShareDisclosure({ durationRounds: 3, expiresRound: 9 })) <= 12, "modal risk copy stays brief; term fields carry dates");
assert.equal(rentShareDisclosure({ durationRounds: 3 }), "Collected rent only. Deed sale/mortgage locked. No capital refund.");
assert.match(rentShareDisclosure({}), /no capital refund/i);
assert.doesNotMatch(rentShareDisclosure({}), /sale proceeds|voting|expiry round|building costs/i);
const quotedCredit = collateralCreditSummary({ collateralCreditVersion: 1, collateralCreditQuotes: [{ name: "A", value: 200 }, { name: "B", value: 300 }], remaining: 420 });
assert.equal(quotedCredit, "Printed-price credit: A $200; B $300. Capped at unpaid debt; no surplus cash. Residual debt: $0.");
assert.ok(words(quotedCredit) <= 25, "named quote and numeric residual stay scannable");
assert.equal(collateralCreditSummary({ collateralCreditQuotes: [{ value: 200 }], remaining: 420 }), "");
assert.equal(rentShareDisclosure({ status: "pending", durationRounds: 3, expiresRound: 9 }), rentShareDisclosure({ status: "active", expiresRound: 9 }));
assert.doesNotMatch(rentShareDisclosure({ status: "pending", durationRounds: 3, expiresRound: 9 }), /start of round 9/);
console.log("PASS Standard/Advanced finance, rent-share and collateral disclosure contracts");

assert.match(collateralCreditSummary({ collateralCreditVersion: 1, collateralCreditQuotes: [{ name: "A", value: 200 }], collateralCreditApplied: 120, residualDebt: 80, remaining: 80 }), /Applied: \$120. Residual debt: \$80/);
const creditTerms = {
  collateralCreditVersion: "1",
  collateralCreditQuotes: [{ value: "-10" }, { name: "Terminal", value: "30" }],
  totalDue: "100",
};
const creditPrefix = "Printed-price credit: Deed $0; Terminal $30. Capped at unpaid debt; no surplus cash.";
assert.equal(collateralCreditSummary(creditTerms), creditPrefix + " Residual debt: $70.");
assert.equal(collateralCreditSummary({ ...creditTerms, remaining: 0 }), creditPrefix + " Residual debt: $0.");
assert.equal(collateralCreditSummary({ ...creditTerms, collateralCreditApplied: 20, residualDebt: Infinity }), creditPrefix + " Residual debt: $70.");
assert.equal(collateralCreditSummary({ ...creditTerms, collateralCreditApplied: -1, residualDebt: -2 }), creditPrefix + " Applied: $0. Residual debt: $0.");
assert.equal(collateralCreditSummary({ ...creditTerms, collateralCreditQuotes: [] }), "");
assert.equal(collateralCreditSummary(null), "");

const controls: Array<{ dataset: { setting: string | undefined }; disabled: boolean; setAttribute(): void }> = [];
const settingsBody = {
  html: "",
  get innerHTML() { return this.html; },
  set innerHTML(html: string) {
    this.html = html;
    controls.length = 0;
    for (const match of html.matchAll(/<(?:button|select|input)\b[^>]*\bdata-setting="([^"]+)"[^>]*>/g)) controls.push({ dataset: { setting: match[1] }, disabled: false, setAttribute() {} });
  },
  querySelectorAll() { return controls; },
};
const rail = { classList: { toggle() {} } };
const start = { querySelector: () => ({ textContent: "" }) };
testGlobals.window = { matchMedia: () => ({ matches: false }) };
testGlobals.localStorage = testGlobals.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
testGlobals.document = { querySelector: (selector: string) => ({ "#right-rail-game": rail, "#right-rail-lobby": rail, "#lobby-start-btn": start, "#lobby-settings-body": settingsBody } as Record<string, object>)[selector] || null };
const { state: inferredState } = await import("../../public/clientState.js");
const state = inferredState as unknown as {
  phase: string; players: Array<{ id: string; serverId: string; isHost: boolean }>; settings: Record<string, unknown>;
  playerContracts: { active: object[] }; playerContractOffer: object | null; offers: Array<object | null>;
  pendingTrade: object | null; serverTiles: object[];
};
const { renderLobbyRail } = await import("../../public/clientLobbyUi.js");
const { playerContractRailHTML } = await import("../../public/clientRailRender.js");
state.phase = "lobby";
state.players = [{ id: "p1", serverId: "borrower", isHost: true }];
state.settings = { ...state.settings, rulesProfile: "standard", playerFinance: false };
renderLobbyRail();
assert.match(settingsBody.innerHTML, /data-setting="rulesProfile"[^>]*aria-label="Starting Preset"/);
assert.doesNotMatch(settingsBody.innerHTML, /require Advanced|unlocks optional systems/);
assert.match(settingsBody.innerHTML, /data-setting="playerFinance"/);
for (const key of ["playerFinance", "bankLoans", "casino", "flights", "market", "globalEvents"]) assert.equal(controls.find(control => control.dataset.setting === key)?.disabled, false, `Standard allows the host to customize ${key}`);
state.settings = { ...state.settings, rulesProfile: "advanced", playerFinance: true };
renderLobbyRail();
assert.match(settingsBody.innerHTML, /data-setting="playerFinance"/);
assert.equal(controls.find(control => control.dataset.setting === "casino")!.disabled, false);
state.settings = { ...state.settings, rulesProfile: "standard", playerFinance: false };
state.phase = "playing";
state.playerContracts = { active: [{ id: "legacy-debt", kind: "loan", status: "active", fromPlayerId: "lender", toPlayerId: "borrower", remaining: 80, dueRound: 7 }] };
state.playerContractOffer = null;
state.offers = [];
state.pendingTrade = null;
state.serverTiles = [];
const positions = playerContractRailHTML("active");
assert.match(positions, /data-player-contract-repay="legacy-debt"/);
assert.match(positions, /data-finance-view="legacy-debt"/);
assert.doesNotMatch(positions, /data-finance-open=/);
assert.match(positions, /Enable Player Finance/);
state.offers = [
  null,
  { id: "not-for-this-seat", from: "lender", to: "another" },
  { id: "old-direct-inbox", from: "lender", to: "borrower", fromPlayerName: "LENDER", wantCash: 340, wantDeeds: [3, 5] },
];
const directInbox = playerContractRailHTML("needs-you");
assert.match(directInbox, /1 NEED YOU · 1 ACTIVE/);
assert.match(directInbox, /data-deal-view="trade:old-direct-inbox"/);
assert.match(directInbox, /\$340 CASH · 2 DEEDS/);
assert.doesNotMatch(directInbox, /not-for-this-seat/);
state.pendingTrade = { id: "server-outgoing", fromPlayerId: "borrower", toPlayerId: "lender", giveCash: 125, givePropertyIndexes: [3] };
assert.doesNotMatch(playerContractRailHTML("needs-you"), /old-direct-inbox|server-outgoing/);
const authoritativeOutgoing = playerContractRailHTML("outgoing");
assert.match(authoritativeOutgoing, /data-deal-view="trade:server-outgoing"/);
assert.match(authoritativeOutgoing, /\$125 CASH · 1 DEED · AWAITING REVIEW/);
assert.doesNotMatch(authoritativeOutgoing, /old-direct-inbox/);
state.offers = [];
state.pendingTrade = null;

state.phase = "lobby";
state.players[0]!.isHost = false;
renderLobbyRail();
assert.ok(controls.every(control => control.disabled), "preset freedom preserves host-only settings");
console.log("PASS all starting presets allow customization and preserve host-only settings and legacy repayment");
