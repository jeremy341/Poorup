// Test-only: swaps the production scrypt cost (about 190 ms a derivation) for a
// tiny one in this process. Hashing and verifying both go through it, so records
// stay consistent. Never import this from password-kdf.test.js, which checks the
// real cost, or from production code.
import crypto from 'node:crypto';

const scryptSync = crypto.scryptSync;
crypto.scryptSync = (password, salt, keylen, options) =>
  scryptSync(password, salt, keylen, { ...options, N: 1024, r: 8, p: 1 });
