import assert from "node:assert/strict";

const output = { textContent: "" };
const callbacks = [];
globalThis.document = {
  querySelector(selector) {
    assert.equal(selector, "#system-announcer");
    return output;
  },
};
globalThis.setTimeout = (callback, delay) => {
  assert.equal(delay, 800);
  callbacks.push(callback);
};
const { announceSystemLine } = await import("./clientAnnouncer.js");

announceSystemLine("Your turn");
assert.equal(output.textContent, "Your turn");
announceSystemLine("Auction opened");
announceSystemLine("Auction opened");
announceSystemLine("Auction closed");
assert.equal(output.textContent, "Your turn");
callbacks.shift()();
assert.equal(output.textContent, "Auction opened");
callbacks.shift()();
assert.equal(output.textContent, "Auction closed");
callbacks.shift()();
assert.equal(callbacks.length, 0);

// The same message should still be spoken in a later, independent action.
announceSystemLine("Auction closed");
assert.equal(callbacks.length, 1);
