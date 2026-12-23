/* global process */
import assert from 'node:assert/strict';

globalThis.window = { matchMedia: () => ({ matches: false }), location: { pathname: '/' } };
globalThis.document = { querySelector: () => null };
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {} };

const { normalizeAnalyticsSnapshot, isAnalyticsPath, createAnalyticsController, renderAnalyticsSnapshot } = await import('./clientAnalytics.js');
const { resolveTab } = await import('./clientAnalyticsCatalog.js');
const { normalizeAnalyticsQuery: viewModelQuery, normalizeAnalyticsSnapshot: viewModelSnapshot } = await import('./clientAnalyticsViewModel.js');
const { renderAnalyticsChart } = await import('./clientAnalyticsCharts.js');
const { kpiMarkup, kpiState } = await import('./clientAnalyticsKpis.js');
const { state } = await import('./clientState.js');

async function check(name, run) {
  try {
    await run();
    console.log(`PASS - ${name}`);
  } catch (error) {
    console.error(`FAIL - ${name}:`, error.message);
    process.exitCode = 1;
  }
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

// A small DOM stand-in: elements keep attributes, classes and listeners; the document answers
// selector lookups from a map, so a test declares exactly the nodes the console should find.
function fakeElement({ attrs = {}, value = '' } = {}) {
  const listeners = new Map();
  const attributes = { ...attrs };
  const classes = new Set();
  return {
    value,
    innerHTML: '',
    textContent: '',
    hidden: false,
    disabled: false,
    isConnected: true,
    classList: {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      toggle: (name, force) => ((force ?? !classes.has(name)) ? classes.add(name) : classes.delete(name)),
      contains: name => classes.has(name),
    },
    get id() { return attributes.id ?? ''; },
    getAttribute(name) { return attributes[name] ?? null; },
    setAttribute(name, next) { attributes[name] = String(next); },
    hasAttribute(name) { return name in attributes; },
    removeAttribute(name) { delete attributes[name]; },
    addEventListener(name, handler) { listeners.set(name, handler); },
    removeEventListener(name) { listeners.delete(name); },
    dispatch(name, event = {}) { listeners.get(name)?.({ preventDefault() {}, ...event }); },
    focus() { this.focused = true; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
}

function fakeDocument({ one = {}, many = {} } = {}) {
  return {
    querySelector: selector => one[selector] || null,
    querySelectorAll: selector => many[selector] || [],
    addEventListener() {},
    removeEventListener() {},
    visibilityState: 'visible',
    hidden: false,
  };
}

function withGlobals(overrides, run) {
  const previous = {};
  for (const key of Object.keys(overrides)) previous[key] = globalThis[key];
  Object.assign(globalThis, overrides);
  const restore = () => { for (const key of Object.keys(overrides)) globalThis[key] = previous[key]; };
  try {
    const result = run();
    if (result && typeof result.then === 'function') return result.finally(restore);
    restore();
    return result;
  } catch (error) { restore(); throw error; }
}

const adminWindow = (search = '', replacements = []) => ({ location: { pathname: '/admin/analytics', search }, history: { replaceState: (_s, _t, url) => replacements.push(url) }, matchMedia: () => ({ matches: false }) });

await check('accepts only the internal analytics path', () => {
  assert.equal(isAnalyticsPath('/admin/analytics'), true);
  assert.equal(isAnalyticsPath('/admin/legacy?tab=release'), true);
  assert.equal(isAnalyticsPath('/admin/analytics/match-health'), false);
  assert.equal(isAnalyticsPath('/analytics'), false);
  assert.equal(isAnalyticsPath('/admin/analytics?range=day'), true);
});

await check('tab lookup is an own-property allowlist with legacy aliases', () => {
  assert.equal(resolveTab('overview'), 'status');
  assert.equal(resolveTab('match-health'), 'matches');
  assert.equal(resolveTab('MATCHES'), 'matches');
  assert.equal(resolveTab('bots'), 'bots');
  for (const hostile of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', '', undefined, null, 42, 'rulesets', 'quality']) assert.equal(resolveTab(hostile), 'status', String(hostile));
});

await check('view model keeps the minimum cohort fixed and rejects unknown query fields', () => {
  const query = viewModelQuery({ minimumCohort: 1, accountId: 'raw', unknown: 'drop', boardVariant: 'METRO-52' });
  assert.equal(query.minimumCohort, 5);
  assert.equal(query.boardVariant, 'metro-52');
  assert.equal(query.accountId, undefined);
  assert.equal(query.unknown, undefined);
  assert.equal(viewModelSnapshot({ suppression: { minimumCohort: 1 } }).suppression.minimumCohort, 5);
});

await check('view model recursively redacts private and raw payload fields', () => {
  const clean = viewModelSnapshot({
    breakdowns: [{ displayName: 'Ada', nested: { username: 'ada', roomCode: 'ROOM', raw: { payload: 'secret' }, safe: 3 } }],
    overview: { kpis: [{ id: 'x', value: 2, event: { data: 'secret' } }] },
  });
  const serialized = JSON.stringify(clean);
  assert.equal(serialized.includes('Ada'), false);
  assert.equal(serialized.includes('ROOM'), false);
  assert.equal(serialized.includes('secret'), false);
  assert.equal(clean.breakdowns[0].nested, undefined);
});

await check('view model drops unknown wrappers while retaining approved dynamic contexts', () => {
  const clean = viewModelSnapshot({ breakdowns: [{ metadata: { label: 'leak' }, actions: { roll: 3 }, outcomeDistribution: { wins: 2 } }] });
  assert.equal(clean.breakdowns[0].metadata, undefined);
  assert.equal(clean.breakdowns[0].actions.roll, 3);
  assert.equal(clean.breakdowns[0].outcomeDistribution.wins, 2);
});

await check('view model removes IP and User-Agent identity fields in dynamic contexts', () => {
  const clean = viewModelSnapshot({ breakdowns: [{ actions: {
    ipAddress: '1.2.3.4', rawIp: '1.2.3.5', userAgent: 'browser', rawUserAgent: 'raw-browser',
    ip_address: '1.2.3.6', raw_ip: '1.2.3.7', user_agent: 'ua', raw_user_agent: 'raw-ua',
    label: 'roll', value: 3,
  } }] });
  const serialized = JSON.stringify(clean).toLowerCase();
  for (const field of ['ipaddress', 'rawip', 'useragent', 'rawuseragent', 'ip_address', 'raw_ip', 'user_agent', 'raw_user_agent']) assert.equal(serialized.includes(field), false);
  assert.equal(clean.breakdowns[0].actions.label, 'roll');
});

await check('normalizes malformed metrics without leaking fields', () => {
  const snapshot = normalizeAnalyticsSnapshot({
    metrics: {
      'active-rounds': { value: '2', privateChat: 'secret' },
      'unknown': { value: 99 },
    },
  });
  assert.equal(snapshot.metrics['active-rounds'].value, 2);
  assert.equal(snapshot.metrics['active-rounds'].privateChat, undefined);
  assert.equal(snapshot.metrics.unknown, undefined);
});

await check('normalizes versioned aggregate snapshots without raw identity fields', () => {
  const snapshot = normalizeAnalyticsSnapshot({
    schemaVersion: 1,
    filters: { range: 'day', accountId: 'do-not-keep' },
    overview: { kpis: [{ id: 'completed-rounds', value: 8, denominator: 10, accountId: 'raw' }] },
    breakdowns: [{ pseudonymId: 'P-ABC', observations: 5, displayName: 'Ada', username: 'ada', accountId: 'raw' }],
    dataQuality: { stale: false }
  });
  const serialized = JSON.stringify(snapshot);
  assert.equal(snapshot.schemaVersion, 1);
  assert.equal(snapshot.overview.kpis[0].value, 8);
  assert.equal(snapshot.breakdowns[0].pseudonymId, 'P-ABC');
  assert.equal(serialized.includes('Ada'), false);
  assert.equal(serialized.includes('accountId'), false);
});

await check('preserves relative association deltas and version metadata', () => {
  const snapshot = normalizeAnalyticsSnapshot({ pseudonymVersion: 'hmac-v1', breakdowns: [{ relativeRateDelta: 0.25, relativeDelta: 0.1 }] });
  assert.equal(snapshot.pseudonymVersion, 'hmac-v1');
  assert.equal(snapshot.breakdowns[0].relativeRateDelta, 0.25);
});

function chartContainer(label = null) {
  let markup = '';
  return {
    get markup() { return markup; },
    set innerHTML(value) { markup = value; },
    get firstElementChild() { return {}; },
    getAttribute(name) { return name === 'aria-labelledby' ? label : null; },
    setAttribute() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
}

await check('mixed-unit bars use separate scales and keep a unit column', () => {
  withGlobals({ document: {} }, () => {
    const container = chartContainer();
    renderAnalyticsChart(container, [
      { label: 'STARTS', value: 12, unit: 'matches' },
      { label: 'RECONNECT RATE', value: 0.08, unit: 'percent' }
    ], { mode: 'bar', title: 'Reliability', unit: 'matches' });
    assert.equal((container.markup.match(/class="analytics-chart-engine"/g) || []).length, 2, 'each unit gets its own chart and scale');
    assert.match(container.markup, /8%/);
    assert.match(container.markup, /<th scope="col">Value<\/th>/);
    assert.match(container.markup, /<th scope="col">Unit<\/th>/);
    assert.equal(container.markup.includes('>0.08<'), false);
  });
});

await check('a tile is amber or red only when the server said so', () => {
  assert.equal(kpiState({ id: 'error-rate', value: 0.2 }), 'none', 'no state and no thresholds: no colour');
  assert.equal(kpiState({ id: 'error-rate', value: 0.2, state: 'bad' }), 'bad');
  assert.equal(kpiState({ id: 'error-rate', value: 0.2, state: 'nonsense' }), 'none');
  assert.equal(kpiState({ id: 'x', value: 3, thresholds: { warn: 2, bad: 5 } }), 'warn');
  assert.equal(kpiState({ id: 'x', value: 6, thresholds: { warn: 2, bad: 5 } }), 'bad');
  assert.equal(kpiState({ id: 'x', value: 1, thresholds: { warn: 2, bad: 5 } }), 'ok');
  assert.match(kpiMarkup({ overview: { kpis: [{ id: 'error-rate', label: 'Error rate', value: 0.2, unit: 'percent', state: 'warn' }] } }), /data-kpi-state="warn"[\s\S]*WATCH/);
  const sanitized = normalizeAnalyticsSnapshot({ overview: { kpis: [{ id: 'error-rate', value: 0.2, state: 'bad', thresholds: { warn: 0.01, bad: 0.05, secret: 'x' } }] } });
  assert.equal(sanitized.overview.kpis[0].state, 'bad');
  assert.equal(sanitized.overview.kpis[0].thresholds.secret, undefined);
});

await check('stale and suppressed snapshots say so in the chip', () => {
  const chip = fakeElement();
  withGlobals({ document: fakeDocument({ one: { '#admin-analytics-status': chip } }) }, () => {
    renderAnalyticsSnapshot({ generatedAt: '2026-09-15T12:00:00.000Z', dataQuality: { stale: true } }, 'status');
    assert.match(chip.textContent, /^STALE · LAST VERIFIED/);
    renderAnalyticsSnapshot({ suppression: { suppressedPanels: 1 } }, 'status');
    assert.match(chip.textContent, /MIN COHORT 5/);
  });
});

await check('an empty snapshot shows an empty state instead of blank tiles', () => {
  const grid = fakeElement();
  const kpis = fakeElement();
  const state = fakeElement();
  const body = fakeElement();
  kpis.querySelector = selector => (selector === '[data-section-state]' ? state : selector === '[data-section-body]' ? body : null);
  withGlobals({ document: fakeDocument({ one: { '#admin-analytics-grid': grid, '[data-section="kpis"]': kpis } }) }, () => {
    renderAnalyticsSnapshot({ overview: { kpis: [] }, metrics: {} }, 'status');
    assert.equal(kpis.getAttribute('data-section-kind'), 'empty');
    assert.match(state.textContent, /NO VERIFIED OBSERVATIONS/);
    assert.equal(kpis.classList.contains('is-hidden'), true, 'an empty tile row is not drawn: the chart area says it once');
    assert.equal(grid.innerHTML, '');
  });
});

// A section stand-in with a real message slot, so a test can read what the operator would read.
function messageSection() {
  const section = fakeElement();
  const message = fakeElement();
  const body = fakeElement();
  section.querySelector = selector => (selector === '[data-section-state]' ? message : selector === '[data-section-body]' ? body : null);
  return { section, message, body };
}

const ZERO_KPIS = [{ id: 'started', label: 'Matches started', value: 0, unit: 'matches' }, { id: 'completion-rate', label: 'Completion rate', value: null, unit: 'percent', numerator: 0, denominator: 0 }];

await check('an empty rollup reads as nothing to measure in the chip, never as STALE', () => {
  const chip = fakeElement();
  withGlobals({ document: fakeDocument({ one: { '#admin-analytics-status': chip } }) }, () => {
    renderAnalyticsSnapshot({ generatedAt: '2026-09-15T12:00:00.000Z', dataQuality: { fresh: true, stale: false, empty: true } }, 'status');
    assert.match(chip.textContent, /^NOTHING TO MEASURE YET/);
    assert.doesNotMatch(chip.textContent, /STALE/);
    assert.equal(chip.getAttribute('data-analytics-state'), 'empty');
    // The same chip still calls a rollup that is genuinely old STALE.
    renderAnalyticsSnapshot({ generatedAt: '2026-09-15T12:00:00.000Z', dataQuality: { fresh: false, stale: true, empty: false } }, 'status');
    assert.match(chip.textContent, /^STALE/);
  });
});

await check('Matches and Economy say no completed matches in this window yet when nothing started', () => {
  for (const [tab, breakdown] of [['matches', { starts: 0, completions: 0, stalls: 0, reconnectRate: { value: null, denominator: 0 } }], ['economy', { adoption: {} }]]) {
    const { section, message } = messageSection();
    const chartBox = fakeElement();
    chartBox.textContent = 'an earlier chart';
    withGlobals({ document: fakeDocument({ one: { [`[data-section="report-${tab}"]`]: section, [`[data-analytics-panel="${tab}"] [data-analytics-chart]`]: chartBox } }) }, () => {
      renderAnalyticsSnapshot({ generatedAt: '2026-09-15T12:00:00.000Z', filters: { tab: tab === 'matches' ? 'match-health' : 'economy' }, overview: { kpis: ZERO_KPIS }, breakdowns: [breakdown], dataQuality: { fresh: true, stale: false, empty: true } }, tab);
    });
    assert.equal(section.getAttribute('data-section-kind'), 'empty', tab);
    assert.equal(message.textContent, 'No completed matches in this window yet', tab);
    assert.equal(chartBox.textContent, '', `${tab}: no chart of zeros is drawn`);
  }
});

await check('a window with started matches still draws its chart and keeps the old empty text for a panel without figures', () => {
  const { section } = messageSection();
  const chartBox = fakeElement();
  withGlobals({ document: fakeDocument({ one: { '[data-section="report-matches"]': section, '[data-analytics-panel="matches"] [data-analytics-chart]': chartBox } }) }, () => {
    renderAnalyticsSnapshot({ filters: { tab: 'match-health' }, overview: { kpis: [{ id: 'started', value: 4, unit: 'matches' }] }, breakdowns: [{ starts: 4, completions: 3, stalls: 0 }], dataQuality: { fresh: true, empty: false } }, 'matches');
  });
  assert.equal(section.getAttribute('data-section-kind'), 'ready');
  assert.match(chartBox.innerHTML, /analytics-chart/);
  const economy = messageSection();
  withGlobals({ document: fakeDocument({ one: { '[data-section="report-economy"]': economy.section } }) }, () => {
    renderAnalyticsSnapshot({ filters: { tab: 'economy' }, overview: { kpis: [{ id: 'started', value: 4, unit: 'matches' }] }, breakdowns: [{ adoption: {} }] }, 'economy');
  });
  assert.equal(economy.message.textContent, 'NO VERIFIED OBSERVATIONS FOR THIS PANEL');
});

await check('Economy renders adoption and market outcome measures with correct units and honest denominators', () => {
  const { section } = messageSection();
  const chartBox = fakeElement();
  withGlobals({ document: fakeDocument({ one: { '[data-section="report-economy"]': section, '[data-analytics-panel="economy"] [data-analytics-chart]': chartBox } }) }, () => {
    renderAnalyticsSnapshot({ filters: { tab: 'economy' }, overview: { kpis: [{ id: 'started', value: 20, unit: 'matches' }] }, breakdowns: [{ adoption: { loans: { value: 0.42, numerator: 8, denominator: 19 }, auctions: { value: 0.28, denominator: 18 } }, volatility: { value: 0.17, sampleSize: 20 }, liquidationRate: { value: 0.06, denominator: 20 }, shortDefaultRate: { value: 0.02, denominator: 10 }, optionExerciseRate: { value: 0, denominator: 8 }, negativeCashPrevention: { value: 3, denominator: 20 } }] }, 'economy');
  });
  assert.match(chartBox.innerHTML, /Player loans/);
  assert.match(chartBox.innerHTML, /42%/);
  assert.match(chartBox.innerHTML, /8 of 19 eligible matches/);
  assert.match(chartBox.innerHTML, /Auctions/);
  assert.match(chartBox.innerHTML, /18 eligible matches/);
  assert.match(chartBox.innerHTML, /role="progressbar"/);
  assert.match(chartBox.innerHTML, /Market outcomes/);
  assert.match(chartBox.innerHTML, /Median market volatility[\s\S]*0[,.]17[\s\S]*20 volatility observations/);
  assert.match(chartBox.innerHTML, /Margin liquidation rate[\s\S]*6%[\s\S]*20 margin positions/);
  assert.match(chartBox.innerHTML, /Short default rate[\s\S]*2%[\s\S]*10 short positions/);
  assert.match(chartBox.innerHTML, /Option exercise rate[\s\S]*0%[\s\S]*8 collateralized options/);
  assert.match(chartBox.innerHTML, /Negative cash prevented[\s\S]*3[\s\S]*20 matches started/);
  assert.doesNotMatch(chartBox.innerHTML, /analytics-chart-engine/);
});

await check('Economy reports missing market measures as not recorded and preserves observed zero rates', () => {
  const chartBox = fakeElement();
  const { section } = messageSection();
  withGlobals({ document: fakeDocument({ one: { '[data-section="report-economy"]': section, '[data-analytics-panel="economy"] [data-analytics-chart]': chartBox } }) }, () => {
    renderAnalyticsSnapshot({ filters: { tab: 'economy' }, overview: { kpis: [{ id: 'started', value: 1 }] }, breakdowns: [{ adoption: {}, liquidationRate: { value: 0, denominator: 0 } }] }, 'economy');
  });
  assert.match(chartBox.innerHTML, /0%/);
  assert.match(chartBox.innerHTML, /0 margin positions/);
  assert.equal((chartBox.innerHTML.match(/Not recorded/g) || []).length, 4);
  assert.doesNotMatch(chartBox.innerHTML, /NaN|undefined/);
});

await check('controller reports rollup unavailable when fetch is missing', () => withGlobals({
  window: adminWindow(),
  fetch: undefined,
  document: fakeDocument({ one: { '#admin-analytics-status': fakeElement() } }),
}, async () => {
  const previousAccount = state.account;
  state.account = { sessionToken: 'session' };
  const status = globalThis.document.querySelector('#admin-analytics-status');
  const controller = createAnalyticsController();
  const result = await controller.load();
  assert.equal(result.status, 503);
  assert.equal(status.textContent, 'ROLLUP UNAVAILABLE · RETRY');
  controller.destroy();
  state.account = previousAccount;
}));

await check('restores the section and window from the URL and writes a clean deep link', () => {
  const replacements = [];
  withGlobals({ window: adminWindow('?view=economy&provider=ai&seasonId=S1&range=week', replacements), document: fakeDocument() }, () => {
    const controller = createAnalyticsController({ fetcher: async () => ({ success: true, overview: { kpis: [] } }) });
    assert.equal(controller.filters.tab, 'economy');
    assert.equal(controller.filters.range, 'week');
    assert.equal(Object.hasOwn(controller.filters, 'provider'), false);
    controller.setTab('bots');
    assert.equal(replacements.at(-1), '/admin/analytics?range=week&tab=bots');
    assert.doesNotMatch(replacements.at(-1), /provider|season|view=/);
    controller.destroy();
  });
});

await check('balance requests carry the server tab id and the chosen window, and no dead filters', () => withGlobals({
  window: adminWindow('?tab=matches&seasonId=S1&provider=ai'), document: fakeDocument(),
}, async () => {
  const urls = [];
  const controller = createAnalyticsController({ fetcher: async url => { urls.push(url); return { success: true, overview: { kpis: [] } }; } });
  await controller.load({ range: 'week' });
  assert.match(urls[0], /^\/admin\/analytics\/balance\?/);
  const params = new URL(urls[0], 'https://poorup.test').searchParams;
  assert.equal(params.get('tab'), 'match-health');
  assert.equal(params.get('range'), 'week');
  for (const dead of ['seasonId', 'eventId', 'rulesetRevision', 'balanceRevision', 'provider']) assert.equal(params.has(dead), false, dead);
  controller.destroy();
}));

await check('choosing a window reloads the balance report for that window', () => withGlobals({
  window: adminWindow('?tab=economy'), document: fakeDocument(),
}, async () => {
  const urls = [];
  const controller = createAnalyticsController({ fetcher: async url => { urls.push(url); return { success: true, overview: { kpis: [] } }; } });
  controller.setRange('month');
  await tick();
  assert.match(urls.at(-1), /range=month/);
  assert.equal(controller.filters.range, 'month');
  controller.setRange('year');
  assert.equal(controller.filters.range, 'month', 'an unknown window is ignored');
  controller.destroy();
}));

await check('cookie-authenticated analytics requests do not require a JavaScript session token', () => withGlobals({
  window: adminWindow(),
  document: fakeDocument({ one: { '#admin-analytics-status': fakeElement() } }),
  fetch: async (_url, options) => {
    globalThis.__requestOptions = options;
    return { ok: true, status: 200, json: async () => ({ success: true, overview: { kpis: [] } }) };
  },
}, async () => {
  const previousAccount = state.account;
  state.account = { sessionToken: '' };
  const controller = createAnalyticsController();
  const result = await controller.load();
  assert.equal(globalThis.__requestOptions?.credentials, 'include');
  assert.notEqual(result?.status, 403);
  assert.notEqual(globalThis.document.querySelector('#admin-analytics-status').textContent, 'ADMIN ACCOUNT REQUIRED');
  controller.destroy();
  state.account = previousAccount;
  delete globalThis.__requestOptions;
}));

await check('unauthorized responses clear the rendered tiles and chart and use a distinct chip', () => {
  const grid = fakeElement();
  grid.innerHTML = '<li>private</li>';
  grid.textContent = 'private';
  const chip = fakeElement();
  const chart = fakeElement();
  chart.textContent = 'private chart';
  return withGlobals({
    window: adminWindow(),
    document: fakeDocument({ one: { '#admin-analytics-grid': grid, '#admin-analytics-status': chip }, many: { '[data-analytics-chart]': [chart] } }),
  }, async () => {
    const controller = createAnalyticsController({ fetcher: async () => ({ success: false, status: 403 }) });
    await controller.load();
    assert.equal(grid.textContent, '');
    assert.equal(chart.textContent, '');
    assert.equal(chip.textContent, 'ADMIN ACCESS REQUIRED');
    assert.equal(controller.snapshot, null);
    controller.destroy();
  });
});

await check('a failed refresh keeps the last good snapshot and offers a retry message', () => {
  const chip = fakeElement();
  return withGlobals({ window: adminWindow(), document: fakeDocument({ one: { '#admin-analytics-status': chip } }) }, async () => {
    let calls = 0;
    const controller = createAnalyticsController({ fetcher: async () => { calls += 1; if (calls === 1) return { success: true, overview: { kpis: [] } }; throw new Error('offline'); } });
    await controller.load();
    const kept = controller.snapshot;
    await controller.refresh();
    assert.match(chip.textContent, /REFRESH TIMED OUT · RETRY/);
    assert.equal(controller.snapshot, kept);
    controller.destroy();
  });
});

