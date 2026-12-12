import assert from "node:assert/strict";

class FakeClassList {
  constructor(...names) { this.names = new Set(names); }
  contains(name) { return this.names.has(name); }
  toggle(name, force) {
    const next = force === undefined ? !this.names.has(name) : force;
    if (next) this.names.add(name); else this.names.delete(name);
    return next;
  }
}

class FakeElement {
  constructor(id, ...classes) {
    this.id = id;
    this.classList = new FakeClassList(...classes);
    this.attributes = {};
    this.children = [];
    this.parentElement = null;
    this.hidden = false;
    this.disabled = false;
  }
  append(child) { child.parentElement = this; this.children.push(child); }
  contains(node) { return this === node || this.children.some((child) => child.contains(node)); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  querySelector(selector) {
    if (selector === "#trade-close") return this.children.find((child) => child.id === "trade-close") || null;
    return null;
  }
  querySelectorAll() { return this.children; }
  closest() { return null; }
  focus() { globalThis.document.activeElement = this; }
}

const trigger = new FakeElement("trade-trigger");
const surface = new FakeElement("trade-modal", "is-hidden");
const close = new FakeElement("trade-close");
surface.append(close);
const bankTrigger = new FakeElement("bank-loan-trigger");
const bankSurface = new FakeElement("bank-loan-modal", "is-hidden");
const bankCancel = new FakeElement("bank-loan-cancel");
const bankConfirm = new FakeElement("bank-loan-confirm");
bankSurface.append(bankCancel);
bankSurface.append(bankConfirm);
const nodes = new Map([["#trade-modal", surface], ["#bank-loan-modal", bankSurface]]);
globalThis.window = { matchMedia: () => ({ matches: false }) };
globalThis.document = {
  activeElement: trigger,
  querySelector: (selector) => nodes.get(selector) || null,
  querySelectorAll: () => [],
  contains: (node) => [trigger, surface, close, bankTrigger, bankSurface, bankCancel, bankConfirm].includes(node),
};
globalThis.HTMLElement = FakeElement;
globalThis.requestAnimationFrame = (callback) => callback();
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {} };

const { state } = await import("./clientState.js");
state.phase = "playing";
const { openSurface, closeSurface, closeAllSurfaces, shouldConfirmSurfaceClose, hasUnresolvedSurfaceDecision, visibleSurfaces, surfaceFocusable } = await import("./clientSurfaces.js");

openSurface("#trade-modal", "#trade-close", { trigger });
assert.equal(document.activeElement, close);
closeSurface("#trade-modal");
assert.equal(document.activeElement, trigger);
closeAllSurfaces();

state.phase = "home";
openSurface("#bank-loan-modal", "#bank-loan-cancel", { trigger: bankTrigger });
assert.equal(bankSurface.classList.contains("is-hidden"), true);
state.phase = "playing";
openSurface("#bank-loan-modal", "#bank-loan-cancel", { trigger: bankTrigger });
assert.equal(document.activeElement, bankCancel);
assert.ok(visibleSurfaces().includes(bankSurface));
assert.deepEqual(surfaceFocusable(bankSurface), [bankCancel, bankConfirm]);
// A room update may close an already-hidden secondary dialog. If a
// reconciled control still has focus inside the visible modal, retain it.
bankConfirm.closest = selector => selector === '[data-client-renderer="react"]' ? bankSurface : null;
bankConfirm.focus();
closeSurface("#trade-modal");
assert.equal(document.activeElement, bankConfirm, "resolving a hidden surface does not steal focus");
openSurface("#trade-modal", "#trade-close", { trigger: bankConfirm });
assert.equal(document.activeElement, close, "opening a real nested modal still focuses it");
closeSurface("#trade-modal");
assert.equal(document.activeElement, bankCancel, "closing a visible nested modal keeps the normal fallback");
closeSurface("#bank-loan-modal");
assert.equal(document.activeElement, bankTrigger);
closeAllSurfaces();

state.settings.auction = true;
state.pendingBuyTile = 3;
assert.equal(shouldConfirmSurfaceClose("#choice-modal"), true);
state.pendingBuyTile = null;
assert.equal(shouldConfirmSurfaceClose("#choice-modal"), false);
assert.equal(shouldConfirmSurfaceClose("#popup"), false);
assert.equal(hasUnresolvedSurfaceDecision(), false);
state.auction = { active: true };
assert.equal(hasUnresolvedSurfaceDecision(), true);
state.auction = null;

console.log("client surface trigger focus tests: passed");
