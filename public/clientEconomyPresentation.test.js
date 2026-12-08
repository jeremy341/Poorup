import assert from 'node:assert/strict';
import test from 'node:test';
import { formatMoney } from './clientMoney.js';
import { MARKET_LABELS } from './clientMarketCatalog.js';
import { friendlyActionError } from './clientActionErrorCopy.js';

test('cash uses the same notation on economy surfaces', () => {
  assert.equal(formatMoney(1500), '$1,500');
  assert.equal(formatMoney(-45), '-$45');
  assert.equal(formatMoney('42.50'), '$42.5');
  assert.equal(formatMoney(Number.NaN), '$0');
});

test('the market catalog keeps its wire keys and display labels', () => {
  assert.deepEqual(Object.keys(MARKET_LABELS), [
    'brazil', 'ghana', 'thailand', 'japan', 'netherlands', 'canada',
    'switzerland', 'singapore', 'airports', 'utilities', 'property',
  ]);
  assert.equal(MARKET_LABELS.brazil, 'HOUSING MARKET');
  assert.equal(MARKET_LABELS.airports, 'AIR TRANSPORT');
  assert.ok(Object.isFrozen(MARKET_LABELS));
});

test('known rejections get friendly wording and server sentences stay intact', () => {
  assert.equal(friendlyActionError(' OPTION_TERMS_SERVER_REQUIRED '), "Options aren't available on this table yet.");
  const message = 'Resolve the open sponsorship before managing this property.';
  assert.equal(friendlyActionError(message), message);
  assert.equal(friendlyActionError(null), '');
});
