import assert from 'node:assert/strict';
import test from 'node:test';
import { CHART_COLORS, disposeAnalyticsChart, renderAnalyticsChart, renderBoardMetricMap } from '../../public/clientAnalyticsCharts.js';
import { STANDARD_TILES, METRO_TILES } from '../../public/clientBoardData.js';
import { CHART_COLORS as chartColors } from '../../public/typed-client/desktop/analyticsCharts.js';
import { ANALYTICS_TABS } from '../../public/typed-client/desktop/analyticsCatalog.js';
import { ANALYTICS_PANEL_DESCRIPTORS } from '../../public/typed-client/desktop/analyticsReportView.js';
import * as model from '../../public/typed-client/desktop/analyticsViewModel.js';

// The legacy browser DOM helper reads window during module initialization.
globalThis.window = { matchMedia: () => ({ matches: false }), location: { pathname: '/' } };
globalThis.document = { querySelector: () => null };
globalThis.localStorage = { getItem: () => null };
globalThis.sessionStorage = { getItem: () => null };
const facade = await import('../../public/clientAnalytics.js');

test('Analytics entry keeps the original descriptor and report model bindings', () => {
  assert.equal(facade.ANALYTICS_TABS, ANALYTICS_TABS);
  assert.equal(facade.ANALYTICS_PANEL_DESCRIPTORS, ANALYTICS_PANEL_DESCRIPTORS);
  assert.equal(CHART_COLORS, chartColors);
  for (const name of ['normalizeAnalyticsQuery', 'normalizeAnalyticsSnapshot', 'metricValue', 'isAnalyticsPath', 'MIN_COHORT', 'ALLOWED_METRICS', 'METRIC_LABELS']) {
    assert.equal(facade[name], model[name], name);
  }
});

test('Analytics bootstrap skips other pages and an absent console root', () => {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  const selectors = [];
  try {
    globalThis.window = { location: { pathname: '/' } };
    globalThis.document = { querySelector(selector) { selectors.push(selector); return null; } };
    assert.equal(facade.initAnalytics(), false);
    assert.deepEqual(selectors, []);
    globalThis.window.location.pathname = '/admin/analytics';
    assert.equal(facade.initAnalytics(), false);
    assert.deepEqual(selectors, ['#view-admin-analytics']);
  } finally {
    if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument;
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
  }
});

test('chart entry binds both canonical boards and preserves zero and missing cells in the table fallback', () => {
  assert.equal(STANDARD_TILES.length, 40);
  assert.equal(METRO_TILES.length, 52);
  for (const [variant, topology] of [['standard-40', STANDARD_TILES], ['metro-52', METRO_TILES], ['unselected', STANDARD_TILES]]) {
    const board = { variant, metrics: { 0: 0, [topology.length - 1]: 7 } };
    const result = renderBoardMetricMap(null, board);
    assert.deepEqual(renderAnalyticsChart(null, [], { mode: 'board', board }), result);
    assert.equal(result.table, true);
    assert.deepEqual(result.tiles.map(tile => tile.label), topology.map(tile => tile.name));
    assert.deepEqual(result.tiles.map(tile => tile.index), topology.map((_tile, index) => index));
    assert.deepEqual(result.tiles.filter(tile => tile.value !== null).map(tile => [tile.index, tile.value]), [[0, 0], [topology.length - 1, 7]]);
  }
  assert.doesNotThrow(() => disposeAnalyticsChart(null));
});
