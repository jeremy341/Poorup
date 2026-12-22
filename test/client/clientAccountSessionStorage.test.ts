import { testGlobals } from './support/globals.ts';
import assert from 'node:assert/strict';

const values = new Map<string, string>();
testGlobals.window = { matchMedia: () => ({ matches: false }) };
testGlobals.document = { querySelector: () => null, querySelectorAll: () => [] };
testGlobals.localStorage = { getItem: (key: string) => values.get(key) || null, setItem: (key: string, value: unknown) => values.set(key, String(value)), removeItem: (key: string) => values.delete(key) };
testGlobals.sessionStorage = { getItem: () => null, setItem: () => {} };
const { persistAccountSession, loadAccountSession } = await import('../../public/clientSanitize.js');
persistAccountSession({ sessionToken: 'secret-bearer', account: { id: 'acct-1', username: 'owner', displayName: 'Owner' } });
const stored = JSON.parse(values.get('poorup.account.session.v1')!);
assert.equal(Object.prototype.hasOwnProperty.call(stored, 'sessionToken'), false, 'new persisted sessions contain no bearer token');
assert.equal(loadAccountSession()!.account.username, 'owner');
assert.equal(loadAccountSession()!.sessionToken, '');
console.log('client account session storage: 3 passed, 0 failed');
