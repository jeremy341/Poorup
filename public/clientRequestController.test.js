import assert from "node:assert/strict";
import { emitIntent, intentInFlight } from "./clientRequestController.js";

const timers = new Map();
const sent = [];
const results = [];
let timerId = 0;
globalThis.setTimeout = (callback, timeout) => {
  assert.equal(timeout, 1000);
  timers.set(++timerId, callback);
  return timerId;
};
globalThis.clearTimeout = id => { timers.delete(id); };
const emit = (event, payload, ack) => { sent.push({ event, payload, ack }); };
const request = () => emitIntent(emit, "buy", "buyDeed", { requestId: "buy-1" }, {
  timeoutMs: 1000,
  onTimeout: () => { results.push("timed out"); },
  onResponse: reply => { results.push(reply); },
});

assert.equal(request(), true);
assert.equal(request(), false);
assert.equal(intentInFlight("buy"), true);
assert.equal(sent.length, 1);
const [id, timeout] = timers.entries().next().value;
timers.delete(id);
timeout();
assert.equal(intentInFlight("buy"), false);
assert.equal(request(), true);
assert.equal(sent.length, 2);
assert.equal(sent[1].event, sent[0].event);
assert.equal(sent[1].payload.requestId, sent[0].payload.requestId);
sent[0].ack("late reply");
assert.equal(intentInFlight("buy"), true);
sent[1].ack("accepted");
sent[1].ack("duplicate reply");
assert.deepEqual(results, ["timed out", "accepted"]);
assert.equal(timers.size, 0);
assert.equal(intentInFlight("buy"), false);
