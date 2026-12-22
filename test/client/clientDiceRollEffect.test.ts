import { testGlobals } from './support/globals.ts';
import assert from "node:assert/strict";
import { createDiceRollSequenceTracker, showDiceRollTotal } from "../../public/clientDiceRollEffect.js";
import { siteCss } from '../../qa/support/siteSource.mjs';

const totals: number[] = [];
const createTracker = createDiceRollSequenceTracker as unknown as (announce: (total: number) => void) => {
  receive(roll: { roomCode: string; sequence: number; dice: number[] }): number | null;
};
const tracker = createTracker((total: number) => totals.push(total));

assert.equal(tracker.receive({ roomCode: "ROOM1", sequence: 0, dice: [0, 0] }), null, "initial snapshot is only a baseline");
assert.equal(tracker.receive({ roomCode: "ROOM1", sequence: 0, dice: [0, 0] }), null, "replayed snapshot does not announce");
assert.equal(tracker.receive({ roomCode: "ROOM1", sequence: 1, dice: [4, 5] }), 9);
assert.equal(tracker.receive({ roomCode: "ROOM1", sequence: 1, dice: [4, 5] }), null, "same roll sequence is ignored");
assert.equal(tracker.receive({ roomCode: "ROOM2", sequence: 0, dice: [0, 0] }), null, "joining another room sets a new baseline even when its sequence is lower");
assert.equal(tracker.receive({ roomCode: "ROOM2", sequence: 2, dice: [2, 6] }), 8);
assert.equal(tracker.receive({ roomCode: "ROOM2", sequence: 0, dice: [0, 0] }), null, "an older same-room snapshot is ignored without resetting the baseline");
assert.equal(tracker.receive({ roomCode: "ROOM2", sequence: 2, dice: [2, 6] }), null, "the latest roll stays deduplicated after an older snapshot");
assert.equal(tracker.receive({ roomCode: "ROOM2", sequence: 3, dice: [6, 6] }), 12);
assert.equal(tracker.receive({ roomCode: "ROOM2", sequence: 4, dice: [0, 4] }), null, "invalid faces never announce");
assert.deepEqual(totals, [9, 8, 12]);

const classes = new Set<string>();
const attributes = new Map<string, string>();
const announcement = {
  classList: { add: (value: string) => classes.add(value), remove: (value: string) => classes.delete(value), contains: (value: string) => classes.has(value) },
  textContent: "",
  setAttribute: (name: string, value: string) => attributes.set(name, value),
  get offsetWidth() { return 1; },
};
const boardArea = { querySelector: () => announcement, append() {} };
let timeoutMs: number | null = null;
let timeoutCallback: () => void = () => { throw new Error("no hide timer was scheduled"); };
let cleared = false;
testGlobals.document = { querySelector: (selector: string) => selector === "#view-game .board-area" ? boardArea : null };
testGlobals.window = {
  clearTimeout() { cleared = true; },
  setTimeout(callback: () => void, delay: number) { timeoutCallback = callback; timeoutMs = delay; return 1; },
};
showDiceRollTotal(9);
assert.equal(announcement.textContent, "9");
assert.equal(attributes.get("aria-label"), "Dice total: 9");
assert.equal(classes.has("is-visible"), true);
showDiceRollTotal(12);
assert.equal(cleared, true, "a newer roll replaces the old hide timer");
assert.equal(announcement.textContent, "12");
assert.equal(timeoutMs, 900, "the announcement holds for the 900ms review window");
timeoutCallback();
assert.equal(classes.has("is-visible"), false, "the announcement clears at the end of its lifetime");

const presentationStyles = siteCss();
assert.match(presentationStyles, /dice-roll-total\.is-visible\s*\{\s*animation:\s*dice-total-review 900ms/);
assert.match(presentationStyles, /prefers-reduced-motion:\s*reduce[\s\S]*?dice-roll-total\.is-visible\s*\{[^}]*animation:\s*none/);

console.log("dice roll announcement: sequence dedupe, 900ms review lifetime, timer replacement, and reduced-motion styling passed");
