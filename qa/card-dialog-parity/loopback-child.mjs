import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { Server } from 'node:net';

assert(process.send && process.env.NODE_ENV === 'test' && process.env.PORT === '0');
process.once('disconnect', () => process.exit(0));
const listen = Server.prototype.listen;
Server.prototype.listen = function (...args) {
  if (args[0] !== '0') return listen.apply(this, args);
  this.once('listening', () => process.send({ port: this.address().port }));
  return listen.call(this, { host: '127.0.0.1', port: 0 }, ...args.slice(1));
};
const faces = process.env.POORUP_TEST_DECK === 'chance' ? [3, 4] : [1, 1];
const rng = crypto.randomInt;
let cursor = 0;
crypto.randomInt = (min, max, ...rest) => {
  if (!rest.length && min === 1 && max === 7) return faces[cursor++ % 2];
  // Row seven in each 16-row Standard deck is a cash award. Do not mix in
  // chained movement outcomes when comparing the exact reveal presentation.
  if (!rest.length && min === 0 && max === 16) return 7;
  return rng(min, max, ...rest);
};
