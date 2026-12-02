// Test-only child-process hook. Never import from the app. No external targets,
// credentials, production flags or test-only endpoints are needed.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { Server } from 'node:net';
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
crypto.randomInt = (min, max, ...rest) => {
  if (min === 1 && max === 7 && !rest.length) return faces[die++ % faces.length];
  // Hold a quote flat only in the repayment journey: random negative drift can
  // correctly liquidate a position before its owner gets a chance to repay.
  if (process.env.POORUP_QA_NEUTRAL_MARKET === '1' && min === 0 && max === 1_000_000 && !rest.length) return 500_000;
  return randomInt(min, max, ...rest);
};
