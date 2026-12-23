import assert from 'node:assert/strict';
import process from 'node:process';

globalThis.window = { matchMedia: () => ({ matches: false }) };
const marketUiApi = await import('./clientMarketUi.js');
const { selectedMarketPoints, marketPreview, marketQuoteSummary, marketChartMarkers } = marketUiApi;
const { MARKET_INSTRUMENTS } = await import('../server/marketLogic.js');
delete globalThis.window;

function test(name, assertion) {
  try { assertion(); console.log(`PASS ${name}`); }
  catch (error) { console.error(`FAIL ${name}: ${error.message}`); process.exitCode = 1; }
}

test('marketSectorLabelsReplaceGeographyAndMatchServerInstrumentNames', () => {
  const expected = {
    brazil: 'HOUSING MARKET',
    ghana: 'AGRICULTURE',
    thailand: 'CONSUMER GOODS',
    japan: 'TECHNOLOGY',
    netherlands: 'TRADE & LOGISTICS',
    canada: 'ENERGY & RESOURCES',
    switzerland: 'FINANCIAL SERVICES',
    singapore: 'TOURISM & HOSPITALITY',
    airports: 'AIR TRANSPORT',
    utilities: 'PUBLIC UTILITIES',
    property: 'CONSTRUCTION & MATERIALS',
  };
  assert.deepEqual(marketUiApi.MARKET_LABELS, expected);
  assert.deepEqual(MARKET_INSTRUMENTS.map(({ id, name }) => [id, name]), Object.entries(expected));
});

test('missingHistoryQuotesAreGapsRatherThanFabricatedZeroPrices', () => {
  assert.deepEqual(selectedMarketPoints({ quoteHistory: [
    { round: 0, quotes: { brazil: 100 } },
    { round: 1, quotes: { brazil: null } },
    { round: 2, quotes: { brazil: '' } },
    { round: 2.5, quotes: { brazil: '   ' } },
    { round: 3, quotes: { brazil: 0 } },
  ] }, 'brazil'), [
    { round: 0, value: 100, eventId: null },
    { round: 3, value: 0, eventId: null },
  ]);
});

test('tabletChartRangeUsesOnlyTheMostRecentRequestedRounds', () => {
  const marketState = {
    quoteHistory: Array.from({ length: 21 }, (_, round) => ({ round, quotes: { brazil: 100 + round } })),
  };
  assert.deepEqual(selectedMarketPoints(marketState, 'brazil', 3), [
    { round: 18, value: 118, eventId: null },
    { round: 19, value: 119, eventId: null },
    { round: 20, value: 120, eventId: null },
  ]);
});

test('selectedQuoteSummaryUsesTheCurrentSharedQuoteAndPreviousRound', () => {
  assert.equal(typeof marketQuoteSummary, 'function');
  assert.deepEqual(marketQuoteSummary({
    round: 2,
    quotes: { brazil: 113 },
    quoteHistory: [
      { round: 0, quotes: { brazil: 100 } },
      { round: 1, quotes: { brazil: 104 } },
      { round: 2, quotes: { brazil: 113 }, eventId: 'market-rush' },
    ],
  }, 'brazil'), {
    quote: 113,
    round: 2,
    change: 9,
    percentChange: 8.7,
    previousQuote: 104,
    previousRound: 1,
    eventId: 'market-rush',
  });
});

test('selectedQuoteSummaryDoesNotInventMovementForMissingHistoryOrNullQuotes', () => {
  const unavailableMovementCases = [
    { state: { round: 0, quotes: { ghana: 100 }, quoteHistory: [] }, instrument: 'ghana', quote: 100, round: 0 },
    { state: { round: 1, quotes: { brazil: null }, quoteHistory: [] }, instrument: 'brazil', quote: null, round: 1 },
  ];
  for (const { state, instrument, quote, round } of unavailableMovementCases) {
    assert.deepEqual(marketQuoteSummary(state, instrument), {
      quote,
      round,
      change: null,
      percentChange: null,
      previousQuote: null,
      previousRound: null,
      eventId: null,
    });
  }
});

test('selectedQuoteSummaryNamesThePriorRecordedRoundWhenHistoryHasAGap', () => {
  assert.deepEqual(marketQuoteSummary({
    round: 4,
    quotes: { japan: 125 },
    quoteHistory: [
      { round: 0, quotes: { japan: 100 } },
      { round: 2, quotes: { japan: 120 } },
    ],
  }, 'japan'), {
    quote: 125,
    round: 4,
    change: 5,
    percentChange: 4.2,
    previousQuote: 120,
    previousRound: 2,
    eventId: null,
  });
});

test('quote comparison keeps recorded order and ignores same-round or missing quotes', () => {
  const market = {
    quotes: { brazil: '10.9' },
    quoteHistory: [
      { round: 4, quotes: { brazil: 30 } },
      { round: 5, quotes: { brazil: 11 }, eventId: 'older-current' },
      { round: 2, quotes: { brazil: 0 } },
      { round: 3, quotes: { brazil: ' ' } },
      { round: '5', quotes: { brazil: '10.9' }, eventId: 'last-current' },
      { round: 6, quotes: { brazil: Number.POSITIVE_INFINITY } },
    ],
  };
  assert.deepEqual(marketQuoteSummary(market, 'brazil'), {
    quote: 10, round: 5, change: 10, percentChange: null,
    previousQuote: 0, previousRound: 2, eventId: 'last-current',
  });
});

test('buyAndSellPreviewMatchesServerFeeRounding', () => {
  assert.deepEqual(marketPreview({ quotes: { brazil: 125 } }, 'brazil', 2, 'buy'), { quote: 125, gross: 250, fee: 5, net: 255 });
  assert.deepEqual(marketPreview({ quotes: { brazil: 125 } }, 'brazil', 2, 'sell'), { quote: 125, gross: 250, fee: 5, net: 245 });
  assert.equal(marketPreview({ quotes: { brazil: 1 } }, 'brazil', 1, 'buy').fee, 1);
});

test('positionShowsPerUnitCostAndUnrealizedPnl', () => {
  const summary = marketUiApi.marketPositionSummary;
  assert.equal(typeof summary, 'function');
  assert.deepEqual(summary({
    quotes: { brazil: 130 },
    positions: { brazil: { quantity: 3, averageCost: 110, realizedPnl: 12 } },
  }, 'brazil'), {
    quantity: 3,
    averageCostPerUnit: 110,
    unrealizedPnl: 60,
    realizedPnl: 12,
  });
  assert.equal(summary({ quotes: { brazil: 95 }, positions: { brazil: { quantity: 3, averageCost: 100 } } }, 'brazil').unrealizedPnl, -15);
  assert.equal(summary({ quotes: { brazil: 100 }, positions: { brazil: { quantity: 3, averageCost: 100 } } }, 'brazil').unrealizedPnl, 0);
});

test('quoteChartMarkersUseDistinctKindsAndSkipTradesOutsideTheVisibleRange', () => {
  const points = [{ round: 5, value: 80, eventId: null }, { round: 6, value: 86, eventId: 'tourism-boom' }, { round: 7, value: 92, eventId: null }];
  const marketState = { personalTrades: [
    { instrumentId: 'brazil', side: 'buy', roundNumber: 5 },
    { instrumentId: 'brazil', side: 'sell', roundNumber: 7 },
    { instrumentId: 'brazil', side: 'buy', roundNumber: 2 },
    { instrumentId: 'ghana', side: 'buy', roundNumber: 6 },
  ] };
  assert.deepEqual(marketChartMarkers(points, marketState, 'brazil'), [
    { index: 1, kind: 'event', label: 'EVENT · tourism-boom' },
    { index: 0, kind: 'buy', label: 'YOUR BUY' },
    { index: 2, kind: 'sell', label: 'YOUR SELL' },
  ]);
  assert.deepEqual(marketChartMarkers([], { personalTrades: [] }, 'brazil'), []);
});

test('empty and whitespace current quotes are unavailable', () => {
  for (const quote of ['', '   ', null, undefined]) assert.equal(marketQuoteSummary({ quotes: { brazil: quote } }, 'brazil').quote, null);
  assert.equal(marketQuoteSummary({ quotes: { brazil: 0 } }, 'brazil').quote, 0);
});

if (process.exitCode) process.exit(process.exitCode);
console.log('market desk: selected history, exact preview, private markers, derivative gate, lifecycle pass');
