import assert from 'node:assert/strict';

globalThis.window = { matchMedia: () => ({ matches: false }) };
const { casinoResultCopy } = await import('./clientCasinoUi.js');
delete globalThis.window;

assert.equal(casinoResultCopy(null), '', 'an unplayed wheel has no filler result');
assert.equal(casinoResultCopy({ resultColor: 'red', pocket: 7, net: 100 }), 'LAST SPIN · RED 7 · +$100');
assert.equal(casinoResultCopy({ resultColor: 'black', pocket: 20, net: -10 }), 'LAST SPIN · BLACK 20 · -$10');
assert.equal(casinoResultCopy({ resultColor: 'green', pocket: 0, net: 0 }), 'LAST SPIN · GREEN 0 · +$0');

console.log('PASS casino empty state and settled result text');
