import assert from "node:assert/strict";

const { clearLocalPlayerData, sanitizeAccountSession } = await import("./clientSanitize.js");
const cleanedAccount = sanitizeAccountSession({ sessionToken: "session", account: { id: "acct", username: "player", displayName: "Player", createdAt: "2026-01-02T03:04:05.000Z" } });
assert.equal(cleanedAccount.account.createdAt, "2026-01-02T03:04:05.000Z");
const values = new Map([
  ["poorup.account.session.v1", "session"],
  ["poorup.profile.v1", "profile"],
  ["other-app.preference", "keep"],
]);
const storage = {
  get length() { return values.size; },
  key(index) { return [...values.keys()][index] || null; },
  removeItem(key) { values.delete(key); },
};
clearLocalPlayerData(storage);
assert.equal(values.has("poorup.account.session.v1"), false);
assert.equal(values.has("poorup.profile.v1"), false);
assert.equal(values.get("other-app.preference"), "keep");

console.log("client session and home contract tests: passed");
