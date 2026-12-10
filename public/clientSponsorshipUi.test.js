import assert from "node:assert/strict";
import { siteCss } from '../qa/support/siteSource.mjs';

globalThis.window = { matchMedia: () => ({ matches: false }) };
globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {} };

const {
  sponsorshipRequestPayload,
  sponsorshipFlowPayload,
  sponsorshipContributionPayload,
  sponsorshipAudienceNames,
  sponsorshipFundingSummary,
  createSponsorshipActionGate,
  createContributionAttemptTracker,
  openSponsorshipModal,
} = await import("./clientSponsorshipUi.js");

const economyStyles = siteCss();
assert.match(economyStyles, /\.sponsorship-card:has\(\.sponsorship-request-form\)\s*\{[^}]*width: min\(580px/, "request width is scoped to the funding composer");
assert.match(economyStyles, /\.sponsorship-request-form \.sponsorship-mode-options\s*\{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/, "gift and equity remain equal side-by-side choices");
assert.match(economyStyles, /\.sponsorship-request-form \.sponsorship-mode-options label\s*\{[^}]*flex-direction: column;[^}]*align-items: flex-start;[^}]*min-height: 96px/, "funding options retain the top radio and text layout");
assert.match(economyStyles, /\.sponsorship-request-form \.sponsorship-share-field\[hidden\]\s*\{\s*display: none/, "gift funding hides its inactive equity input despite the shared field display rule");
assert.match(economyStyles, /\.sponsorship-request-form \.sponsorship-actions > button\s*\{\s*min-height: 52px/, "request funding keeps a touch-friendly primary action");

assert.deepEqual(sponsorshipRequestPayload(21), { tileIndex: 21 }, "gift request retains its original payload");
assert.deepEqual(sponsorshipRequestPayload(21, "equity", 25, "request-equity-1"), {
  tileIndex: 21,
  mode: "equity",
  sharePct: 25,
  requestId: "request-equity-1",
  durationRounds: 3,
});
assert.deepEqual(sponsorshipRequestPayload(21, "equity", 200, "request-equity-2"), {
  tileIndex: 21,
  mode: "equity",
  sharePct: 100,
  requestId: "request-equity-2",
  durationRounds: 3,
});

const equity = { mode: "equity", requestId: "flow-1" };
assert.deepEqual(sponsorshipContributionPayload(125.8, equity), { amount: 125, requestId: "flow-1" });
assert.deepEqual(sponsorshipFlowPayload(equity), { requestId: "flow-1" });
assert.deepEqual(sponsorshipContributionPayload(125, { mode: "gift", requestId: "legacy-flow" }), { amount: 125 });
assert.deepEqual(sponsorshipFlowPayload({ mode: "gift", requestId: "legacy-flow" }), {});

assert.deepEqual(sponsorshipContributionPayload(50, equity, "attempt-1"), { amount: 50, requestId: "flow-1", contributionId: "attempt-1" });
assert.deepEqual(sponsorshipContributionPayload(50, { mode: "gift" }, "attempt-2"), { amount: 50, contributionId: "attempt-2" });

let attemptSeq = 0;
const attempts = createContributionAttemptTracker(() => `attempt-${++attemptSeq}`);
const sponsorship = { id: "sp-1", mode: "equity", requestId: "flow-1" };
const firstAttempt = attempts.idFor(sponsorship, 50);
assert.equal(attempts.idFor(sponsorship, 50), firstAttempt, "a resend of the same attempt reuses its id");
assert.notEqual(attempts.idFor(sponsorship, 25), firstAttempt, "a different amount is a new attempt");
const secondAttempt = attempts.idFor(sponsorship, 50);
attempts.settle();
assert.notEqual(attempts.idFor(sponsorship, 50), secondAttempt, "a confirmed contribution releases the id for the next top-up");
const otherSponsorshipId = attempts.idFor({ id: "sp-2", requestId: "flow-1" }, 50);
assert.equal(attempts.idFor({ id: "sp-2", requestId: "flow-1" }, 50), otherSponsorshipId, "the tracker keys on the sponsorship id, not only the request id");
assert.notEqual(attempts.idFor(sponsorship, 50), otherSponsorshipId, "a different sponsorship never reuses the id");

assert.deepEqual(sponsorshipAudienceNames([
  { id: "p1", serverId: "seat-buyer", name: "BUYER" },
  { id: "p2", serverId: "seat-beta", name: "BETA" },
  { id: "p3", serverId: "seat-gamma", name: "GAMMA" },
  { id: "p4", serverId: "seat-bankrupt", name: "BANKRUPT", bankrupt: true },
  { id: "p5", serverId: "seat-spectator", name: "SPECTATOR", spectating: true },
  { id: "p6", serverId: "seat-offline", name: "OFFLINE", online: false },
], "seat-buyer"), ["BETA", "GAMMA"], "funding requests list every other active player and exclude the buyer");
assert.equal(sponsorshipFundingSummary("gift", 10), "GIFT FUNDING · NO OWNERSHIP OR RENT SHARE");
assert.equal(sponsorshipFundingSummary("equity", 25), "RENT SHARE · 25% OF COLLECTED RENT · 3 ROUNDS");

const gate = createSponsorshipActionGate();
assert.equal(gate.begin("flow-1"), true, "first accept/cancel/contribute operation may start");
assert.equal(gate.begin("flow-1"), false, "the same in-flight request cannot be emitted twice");
gate.complete("flow-1");
assert.equal(gate.begin("flow-1"), true, "a rejected action may be retried");
gate.clear();
assert.equal(gate.begin("flow-1"), true, "a confirmed snapshot releases the gate for the next flow state");

console.log("client sponsorship UI tests: passed");

assert.equal(sponsorshipRequestPayload(5, "equity", 25, "term", 50).durationRounds, 20);
assert.equal(sponsorshipRequestPayload(12, "equity", 25, "term", -1).durationRounds, 1);

const { state } = await import("./clientState.js");
const fundingCard = { innerHTML: "", querySelector: () => null };
globalThis.HTMLElement = class {};
globalThis.document = { querySelector: selector => selector === "#sponsorship-card" ? fundingCard : null, querySelectorAll: () => [] };
state.phase = "playing";
state.settings = { ...state.settings, playerFinance: true };
for (const localId of ["buyer", "investor", "other"]) {
  state.players = [{ serverId: localId, cash: 1000 }];
  openSponsorshipModal({ mode: "equity", buyerId: "buyer", buyerName: "BUYER", tileIndex: 1, tileName: "SALVADOR", price: 60, totalContributed: 20, amountNeeded: 40, sharePct: 25, durationRounds: 3, contributions: [{ sponsorId: "investor", amount: 20 }] });
  const copy = fundingCard.innerHTML.match(/sponsorship-copy">([^<]+)</)?.[1] || "";
  assert.ok(copy.trim().split(/\s+/).length <= 15, `${localId} funding instructions stay brief`);
  assert.doesNotMatch(copy, /collected rent/, "the funding summary already states the share terms");
  assert.match(fundingCard.innerHTML, /aria-label="33% of the price reserved"/);
  assert.match(fundingCard.innerHTML, /RENT SHARE PURCHASE · ESCROWED/);
  assert.match(fundingCard.innerHTML, /sponsorship-equity-terms/);
  assert.match(fundingCard.innerHTML, /BUYER CONTRIBUTION AT ACCEPTANCE/);
  assert.equal((fundingCard.innerHTML.match(/Collected rent only/g) || []).length, 1);
}
console.log("PASS funding risks stay concise for buyer, investor and other players");

// The buyer always has an explicit cancellation, followed by the eligible purchase.
state.players = [{ serverId: "buyer", cash: 40 }];
for (const scenario of [
  { name: "affordable equity", finance: true, mode: "equity", contributed: 20, needed: 40, enabled: true },
  { name: "unaffordable equity", finance: true, mode: "equity", contributed: 19, needed: 41, enabled: false },
  { name: "fully funded gift", finance: true, mode: "gift", contributed: 60, needed: 0, enabled: true },
  { name: "unfunded gift", finance: true, mode: "gift", contributed: 0, needed: 60, enabled: false },
  { name: "partial gift", finance: true, mode: "gift", contributed: 20, needed: 40, enabled: false },
  { name: "finance disabled", finance: false, mode: "equity", contributed: 20, needed: 40, enabled: false },
]) {
  state.settings = { ...state.settings, playerFinance: scenario.finance };
  openSponsorshipModal({ mode: scenario.mode, buyerId: "buyer", buyerName: "BUYER", tileIndex: 1, price: 60, totalContributed: scenario.contributed, amountNeeded: scenario.needed, contributions: [] });
  const buttons = [...fundingCard.innerHTML.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)]
    .filter((match) => /data-sponsorship-action="(?:accept|decline)"/.test(match[1]));
  assert.equal(buttons.length, 2, `${scenario.name}: both buyer actions appear`);
  assert.match(buttons[0][1], /class="btn-dark"[^>]*data-sponsorship-action="decline"/);
  assert.match(buttons[0][2], /CANCEL REQUEST/);
  assert.doesNotMatch(buttons[0][1], /\bdisabled\b/);
  assert.match(buttons[1][1], /class="cta-red"[^>]*data-sponsorship-action="accept"/);
  assert.match(buttons[1][2], /ACCEPT &amp; BUY/);
  assert.equal(/\bdisabled\b/.test(buttons[1][1]), !scenario.enabled, `${scenario.name}: purchase eligibility`);
}
console.log("PASS buyer actions retain order and eligibility across funding states");

// The gift fallback keeps its original meter and does not render equity-only terms.
state.players = [{ serverId: "investor", cash: 1000 }];
state.settings = { ...state.settings, playerFinance: true };
openSponsorshipModal({ mode: "gift", buyerId: "buyer", buyerName: "BUYER", tileIndex: 1, tileName: "SALVADOR", price: 60, totalContributed: 20, amountNeeded: 40, contributions: [] });
assert.match(fundingCard.innerHTML, /COMMUNITY FINANCE · ESCROWED/);
assert.match(fundingCard.innerHTML, /aria-label="33% of the price reserved"/);
assert.doesNotMatch(fundingCard.innerHTML, /sponsorship-equity-terms|Collected rent only/);
assert.match(fundingCard.innerHTML, /<label[^>]*>CONTRIBUTE<\/label>/);
assert.match(fundingCard.innerHTML, /RESERVATIONS/);
console.log("PASS gift fallback omits rent-share terms and keeps contribution controls");

// Exercise the real composer entry with a small DOM shim. Mode changes must keep
// both equity inputs and the rent disclosure synchronized with the live summary.
const listeners = (target) => {
  target.handlers = {};
  target.addEventListener = (name, handler) => { target.handlers[name] = handler; };
  target.closest = selector => selector === "form" ? requestForm : null;
  return target;
};
const requestForm = {
  elements: { mode: { value: "gift" }, sharePct: { value: "10" }, durationRounds: { value: "3" } },
  insertAdjacentHTML(_position, html) { this.previewHTML = html; },
  querySelector(selector) {
    return ({
      '[name="sharePct"]': shareInput,
      "[data-equity-share-field]": shareField,
      '[name="durationRounds"]': durationInput,
      "[data-equity-duration-field]": durationField,
      "[data-sponsorship-rent-terms]": rentTerms,
      "[data-sponsorship-mode-summary]": modeSummary,
    })[selector] || null;
  },
};
const shareInput = listeners({ value: "10", disabled: true });
const durationInput = listeners({ value: "3", disabled: true });
requestForm.elements.sharePct = shareInput;
requestForm.elements.durationRounds = durationInput;
const shareField = { hidden: true };
const durationField = { hidden: true };
const rentTerms = { hidden: true, textContent: "" };
const modeSummary = { textContent: "" };
const shareOutput = { textContent: "10%" };
const modeInputs = [listeners({ value: "gift" }), listeners({ value: "equity" })];
fundingCard.querySelector = selector => ({
  '[name="durationRounds"]': durationInput,
  ".sponsorship-request-form": requestForm,
  '[name="sharePct"]': shareInput,
  "#sponsorship-share-output": shareOutput,
})[selector] || null;
fundingCard.querySelectorAll = selector => selector === '[name="mode"]' ? modeInputs : [];
state.settings = { ...state.settings, playerFinance: true };
const { requestSponsorship } = await import("./clientSponsorshipUi.js");
requestSponsorship(1);
assert.match(fundingCard.innerHTML, /data-sponsorship-request-form/);
assert.match(requestForm.previewHTML, /FUNDING SUMMARY/);
requestForm.elements.mode.value = "equity";
modeInputs[1].handlers.change({ currentTarget: modeInputs[1] });
assert.equal(shareInput.disabled, false);
assert.equal(shareField.hidden, false);
assert.equal(durationInput.disabled, false);
assert.equal(durationField.hidden, false);
assert.equal(rentTerms.hidden, false);
shareInput.value = "35";
shareInput.handlers.input({ currentTarget: shareInput, target: shareInput });
durationInput.value = "6";
durationInput.handlers.input({ currentTarget: durationInput });
assert.equal(shareOutput.textContent, "35%");
assert.equal(modeSummary.textContent, "RENT SHARE · 35% OF COLLECTED RENT · 6 ROUNDS");
assert.ok(rentTerms.textContent.length > 0);
requestForm.elements.mode.value = "gift";
modeInputs[0].handlers.change({ currentTarget: modeInputs[0] });
assert.equal(shareInput.disabled, true);
assert.equal(shareField.hidden, true);
assert.equal(durationInput.disabled, true);
assert.equal(durationField.hidden, true);
assert.equal(rentTerms.hidden, true);
assert.equal(modeSummary.textContent, "GIFT FUNDING · NO OWNERSHIP OR RENT SHARE");
console.log("PASS composer mode updates preserve equity field and disclosure state");

// The shared React slot receives the same funding facts as the HTML fallback.
const { installClientRenderers } = await import("./clientRenderer.js");
let renderedModel = null;
installClientRenderers({ sponsorship: (_target, model) => { renderedModel = model; } });
state.players = [{ serverId: "buyer", cash: 1000 }];
openSponsorshipModal({ mode: "equity", buyerId: "buyer", buyerName: "BUYER", tileIndex: 1, tileName: "SALVADOR", price: 60, totalContributed: 20, amountNeeded: 40, sharePct: 25, durationRounds: 3, contributions: [{ sponsorId: "investor", sponsorName: "INVESTOR", amount: 20 }] });
assert.equal(renderedModel.kind, "funding");
assert.equal(renderedModel.equity, true);
assert.equal(renderedModel.percent, 33);
assert.equal(renderedModel.buyer, true);
assert.equal(renderedModel.acceptReason, "");
assert.deepEqual(renderedModel.contributors, [{ name: "INVESTOR", amount: 20 }]);
console.log("PASS React renderer receives the funding fallback model semantics");
