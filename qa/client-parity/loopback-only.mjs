// Test-only child-process hook. Never import from the app. No external targets,
// credentials, production flags or test-only endpoints are needed.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { Server } from 'node:net';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
assert(process.send && process.env.NODE_ENV === 'test' && process.env.PORT === '0');
// If the test runner exits unexpectedly, do not leave a listening fixture.
process.once('disconnect', () => process.exit(0));
const listen = Server.prototype.listen;
Server.prototype.listen = function (...args) {
  if (args[0] !== '0') return listen.apply(this, args);
  this.once('listening', () => process.send({ kind: 'ready', address: this.address() }));
  return listen.call(this, {host: '127.0.0.1', port: 0}, ...args.slice(1));
};

// The default is the deterministic 2+3 roll in the live-round restart test.
// An isolated journey can supply a bounded sequence of honest die faces. All
// player IDs, receipt IDs, allocations, budgets, socket projections and
// real-time presentation delays are the actual server implementation.
const randomInt = crypto.randomInt;
const faces = process.env.POORUP_QA_DICE ? JSON.parse(process.env.POORUP_QA_DICE) : [2,3];
assert(Array.isArray(faces) && faces.length > 0 && faces.length <= 24
  && faces.every(face => Number.isInteger(face) && face >= 1 && face <= 6));
let die = 0;
const cardIndex = process.env.POORUP_QA_CARD_INDEX === undefined ? null : Number(process.env.POORUP_QA_CARD_INDEX);
assert(cardIndex === null || (Number.isInteger(cardIndex) && cardIndex >= 0 && cardIndex < 16));
function seededMarketSample() {
  // With the market switched off, choose the first eligible headline once
  // the actual round-based trigger permits it.
  if (process.env.POORUP_QA_ELECTION_SAMPLE === '1') return 0;
  // Hold a quote flat in the repayment journey; real negative drift can
  // otherwise liquidate the position before the owner can repay.
  if (process.env.POORUP_QA_NEUTRAL_MARKET === '1') return 500_000;
  return null;
}

function seededSample(min, max) {
  if (min === 1 && max === 7) return faces[die++ % faces.length];
  // The actual server applies the selected card's effect.
  if (min === 0 && max === 16) return cardIndex;
  if (min === 0 && max === 1_000_000) return seededMarketSample();
  return null;
}

crypto.randomInt = (min, max, ...rest) => {
  // Preserve the original invocation for overloads, including callbacks.
  if (rest.length) return randomInt(min, max, ...rest);
  return seededSample(min, max) ?? randomInt(min, max);
};

// The optical comparison needs both live rooms to draw the same key-seeded
// path and yaw. Pin only the match identifier after a successful real start.
// Do not alter the wall clock, roll results, roll timers or user input.
if (process.env.POORUP_QA_DICE_MATCH_EPOCH !== undefined) {
  const matchEpoch = Number(process.env.POORUP_QA_DICE_MATCH_EPOCH);
  assert(Number.isSafeInteger(matchEpoch) && matchEpoch > 0 && matchEpoch < Date.now());
  const { Room } = await import(pathToFileURL(resolve('server/gameLogic.js')).href);
  const startGame = Room.prototype.startGame;
  Room.prototype.startGame = function () {
    const result = startGame.call(this);
    if (result?.success && this.roomCode === 'PIP822') this.game.startedAt = matchEpoch;
    return result;
  };
}
