import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { siteCss } from '../qa/support/siteSource.mjs';

const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const styles = siteCss();
const analytics = [
  "./clientAnalytics.js",
  "../client-v2/src/desktop/analyticsReportController.ts",
  "../client-v2/src/desktop/analyticsReportView.ts",
  "../client-v2/src/desktop/analyticsKpis.ts",
  "../client-v2/src/desktop/analyticsCatalog.ts",
].map(file => readFileSync(new URL(file, import.meta.url), "utf8")).join("\n");
const auction = readFileSync(new URL("./clientAuctionUi.js", import.meta.url), "utf8");
const gameModals = readFileSync(new URL("./clientGameModalsUi.js", import.meta.url), "utf8");
const surfaces = readFileSync(new URL("./clientSurfaces.js", import.meta.url), "utf8");
const socket = readFileSync(new URL("./clientSocketListeners.js", import.meta.url), "utf8");
const sanitize = readFileSync(new URL("./clientSanitize.js", import.meta.url), "utf8");
const home = readFileSync(new URL("./typed-client/desktop/homeEntry.js", import.meta.url), "utf8");
const stateSync = readFileSync(new URL("../client-v2/src/gameplay/stateSync.ts", import.meta.url), "utf8");
const main = readFileSync(new URL("./main.js", import.meta.url), "utf8");

const ticker = index.match(/<div class="ticker">([\s\S]*?)<\/div>/i)?.[1] || "";
assert.doesNotMatch(ticker, /href="\/(?:legal|privacy)/i);
assert.doesNotMatch(ticker, /legal-links/i);
assert.doesNotMatch(ticker, /<button[\s\S]*<a|<a[\s\S]*<button/i);

assert.match(surfaces, /options\.trigger|setSurfaceReturnFocus\(options\.trigger\)/);
assert.match(styles, /\.popup-card\s*\{[^}]*overscroll-behavior:\s*contain/i);
assert.match(styles, /prefers-reduced-motion:\s*reduce[\s\S]*?\.auction-bar-fill[^}]*transition:\s*none/i);
assert.match(home, /pasted|paste|6-CHARACTER ROOM CODE/i);
assert.match(sanitize, /createdAt:\s*cleanCreatedAt/);
assert.match(index, /id="home-alias"[^>]*name="/i);
assert.match(index, /id="room-join"[^>]*inputmode="text"/i);
assert.match(socket, /clearLocalPlayerData/);
assert.match(socket, /storage/);
assert.match(socket, /isExplicitSessionInvalidation/);
assert.match(sanitize, /export function clearLocalPlayerData/);
assert.match(main, /setDocumentMeta/);
assert.match(main, /createMusicPlayer/);
assert.match(main, /resetToThemeTrack/);
assert.match(main, /controller\.stop\?\./);
assert.match(main, /const snapshot = ensureMusicController\(\)\?\.snapshot/);
assert.doesNotMatch(main, /#home-music|audioRuntime|AUDIO_LABELS|mediaFailureState/);
assert.match(stateSync, /state\.gameOver\s*=\s*null/);

assert.doesNotMatch(index, /<title>[^<]*[\u2014–]|POORUP\s+[\u2014–]|[\u2014–]\s+LOBBIES/i);
assert.doesNotMatch(analytics, /[\u2014–]/, "analytics UI still contains em/en-dash separators");
assert.doesNotMatch(auction, /[\u2014–]/, "auction UI still contains em/en-dash separators");
assert.doesNotMatch(gameModals, /[\u2014–]/, "game modal UI still contains em/en-dash separators");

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
