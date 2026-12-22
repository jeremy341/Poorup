// Visual and state coverage for the Admin Desk pages restyled in the Orchard pass: Providers, Diagnostics,
// Release, Audit log and NotFound. Every API answer is mocked from the desk fixtures; the page is served by the
// real server with throwaway data directories (qa/admin-desk-run.mjs). PNGs land in qa-artifacts/admin-desk-pages-b.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { balanceTabs, degradedStatus, emptyStatus, healthyBalance, healthyStatus, opsReads } from './admin-desk-fixtures.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'qa-artifacts', 'admin-desk-pages-b');
fs.mkdirSync(OUT, { recursive: true });

const SIZES = [[1920, 1080], [1366, 1024], [1024, 768], [944, 656]];
const STATES = ['degraded', 'unavailable', 'denied', 'loading', 'empty', 'stale'];
const PAGES = [
  { id: 'providers', path: '/admin/providers', heading: 'Provider settings', states: STATES },
  { id: 'diagnostics', path: '/admin/diagnostics', heading: 'Diagnostics', states: STATES },
  { id: 'release', path: '/admin/release', heading: 'Release', states: STATES },
  { id: 'audit', path: '/admin/audit', heading: 'Audit log', states: STATES },
  { id: 'not-found', path: '/admin/no-such-page', heading: 'This desk page does not exist', states: [] },
];

const now = () => new Date().toISOString();
const profile = (overrides) => ({
  id: 'fixture', label: 'Fixture provider', baseUrl: 'https://example.invalid/v1', model: 'fixture-model', protocol: 'chat',
  detectedProtocol: 'chat', timeoutMs: 4000, maxDecisionsPerGame: 240, keyConfigured: true, ...overrides,
});

function providersBody(scenario) {
  if (scenario === 'empty') return { success: true, providers: [], active: null, provider: null };
  if (scenario === 'degraded') {
    const failing = profile({ lastTest: { ok: false, testedAt: now(), latencyMs: 1500, reason: 'HTTP 401' } });
    return { success: true, active: failing, provider: { state: 'degraded' }, providers: [
      failing,
      profile({ id: 'backup', label: 'Backup profile', keyConfigured: false, lastTest: null }),
    ] };
  }
  const active = profile({ lastTest: { ok: true, testedAt: now(), latencyMs: 212 } });
  const provider = { state: 'healthy', aiCalls: 40, fallbackCount: 5, failureStreak: 0, lastFailure: null };
  return { success: true, active, provider, storage: { persistent: true, encrypted: true }, providers: [
    active,
    profile({ id: 'env', label: 'Environment', readOnly: true, keyConfigured: false, lastTest: null }),
  ] };
}

function deskStatus(scenario) {
  const degraded = { ...degradedStatus, maintenance: { ...degradedStatus.maintenance, lockout: true } };
  const body = ({ degraded, empty: emptyStatus })[scenario] ?? healthyStatus;
  return { ...body, generatedAt: now() };
}

function deskAudit(scenario) {
  const base = opsReads.audit;
  if (scenario === 'empty') return { ...base, total: 0, entries: [] };
  if (scenario !== 'degraded') return base;
  return {
    ...base,
    lastWriteOk: false,
    health: { state: 'unreadable', since: null, preservedAs: null, message: 'The audit log state could not be read.' },
  };
}

function deskHistory(scenario) {
  const base = opsReads['health-history'];
  if (scenario === 'empty') return { ...base, samples: [], markers: [] };
  if (scenario !== 'degraded') return base;
  return {
    ...base,
    samples: [
      { at: '2026-11-24T09:01:00.000Z', mode: 'normal', releaseId: 'fixture-2.4', state: 'down', checks: {} },
      { at: '2026-11-24T09:02:00.000Z', mode: 'draining', releaseId: 'fixture-2.4', state: 'degraded', checks: {} },
    ],
    markers: [{ at: '2026-11-24T09:01:30.000Z', kind: 'release-change', releaseId: 'fixture-2.4', mode: 'draining' }],
  };
}

function deskLimits(scenario) {
  if (scenario === 'empty') return { windowCoverageSeconds: { '1h': 0, '24h': 0 }, limiters: [] };
  if (scenario !== 'degraded') return opsReads['rate-limits'];
  return {
    windowCoverageSeconds: { '1h': 1200, '24h': 3600 },
    limiters: [
      { limiter: 'http', family: 'public', label: 'Public HTTP', rejections: { '1h': 6, '24h': 11, processLifetime: 11 } },
      { limiter: 'socket', family: 'room', label: 'Room actions', rejections: { '1h': null, '24h': null, processLifetime: 2 } },
    ],
  };
}

function deskPipeline(scenario) {
  const base = { ...opsReads['analytics-pipeline'], lastGameplayActivityAt: now() };
  if (scenario === 'degraded') return {
    pipelineHealth: 'degraded', rollupLagSeconds: 900, lastGameplayActivityAt: null,
    rollup: { loaded: true, fresh: false, empty: false, pendingWrites: null, rejectedEvents: 0, oldestAt: null },
  };
  if (scenario === 'empty') return {
    pipelineHealth: 'unknown', rollupLagSeconds: null, lastGameplayActivityAt: null,
    rollup: { loaded: false, fresh: null, empty: null, pendingWrites: null, rejectedEvents: null, oldestAt: null },
  };
  return base;
}

const OPS_BODY = {
  status: deskStatus, audit: deskAudit, 'health-history': deskHistory,
  'rate-limits': deskLimits, 'analytics-pipeline': deskPipeline,
  'mcp-credentials': scenario => ({ success: true, tokens: scenario === 'empty' ? [] : MCP_TOKENS }),
};
const FORBIDDEN = { status: 403, json: { success: false, error: 'Forbidden.' } };
const OFFLINE = { status: 503, json: { success: false, error: 'Service unavailable.' } };

function deskFailure(scenario, calls) {
  if (scenario === 'denied') return FORBIDDEN;
  if (scenario === 'unavailable' || (scenario === 'stale' && calls > 1)) return OFFLINE;
  return null;
}

function deskResponse(calls, scenario, name, route, buildBody) {
  calls[name] = (calls[name] ?? 0) + 1;
  if (scenario === 'loading') return new Promise(() => { /* never answers: the loading state stays on screen */ });
  const failure = deskFailure(scenario, calls[name]);
  if (failure) return route.fulfill(failure);
  return buildBody ? route.fulfill({ json: buildBody(scenario) }) : route.fallback();
}

// Mocks every read the five pages make. `stale` answers the first read and fails every later one, so the page keeps
// its last good snapshot and shows it muted. `loading` never answers. `denied` and `unavailable` answer errors.
async function mockDesk(page, scenario) {
  const calls = {};
  await page.route(/\/admin\/ops\/[a-z-]+(\?.*)?$/, route => {
    if (route.request().method() !== 'GET') return route.fallback();
    const name = new URL(route.request().url()).pathname.split('/').at(-1);
    const buildBody = Object.hasOwn(OPS_BODY, name) ? OPS_BODY[name] : null;
    return deskResponse(calls, scenario, name, route, buildBody);
  });
  await page.route(/\/admin\/analytics\/balance(\?.*)?$/, route => {
    const tab = new URL(route.request().url()).searchParams.get('tab');
    return route.fulfill({ json: balanceBody(tab, scenario) });
  });
  await page.route(/\/admin\/ai\/providers(\?.*)?$/, route => {
    if (route.request().method() !== 'GET') return route.fallback();
    return deskResponse(calls, scenario, 'providers', route, providersBody);
  });
}

async function expectContentFits(page) {
  const overflow = await page.evaluate(() => {
    const pane = document.querySelector('.content');
    return pane ? pane.scrollWidth - pane.clientWidth : 0;
  });
  expect(overflow, 'the content pane must not scroll sideways').toBeLessThanOrEqual(1);
}

async function snap(page, name) {
  // Skeletons and loading lines fade in after 160ms; wait past that so the capture shows the settled state.
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
}

function name({ page, scenario, w, h, scheme }) {
  return `${page.id}-${scenario}-${w}x${h}-${scheme}`;
}

const combos = [];
for (const pageDef of PAGES) {
  for (const [w, h] of SIZES) {
    for (const scheme of ['light', 'dark']) combos.push({ page: pageDef, scenario: 'healthy', w, h, scheme });
  }
  for (const scenario of pageDef.states) {
    combos.push({ page: pageDef, scenario, w: 1366, h: 1024, scheme: 'light' });
    combos.push({ page: pageDef, scenario, w: 944, h: 656, scheme: 'dark' });
  }
}
for (const scheme of ['light', 'dark']) combos.push({ page: PAGES[2], scenario: 'healthy', w: 640, h: 360, scheme });
for (const [w, h, scheme] of [[1366, 1024, 'light'], [944, 656, 'dark'], [640, 360, 'light']]) {
  combos.push({ page: PAGES[2], scenario: 'confirm', w, h, scheme });
}

const measured = (numerator, denominator) => ({ value: numerator / denominator, numerator, denominator });
const BREAKDOWN_ROWS = {
  rulesets: [
    { rulesetPreset: 'classic', boardVariant: 'standard-40', started: 30, completed: 26, completionRate: measured(26, 30), medianDuration: { value: 1620, denominator: 26 } },
    { rulesetPreset: 'after-hours', boardVariant: 'metro-52', started: 12, completed: 9, completionRate: measured(9, 12), medianDuration: { value: null, denominator: 0 } },
  ],
  events: [
    { eventId: 'market-crash', eligibility: { value: 18 }, warningToActive: measured(12, 14), turnout: measured(9, 18), recoveryRate: measured(8, 12), medianDuration: { value: 240, denominator: 12 } },
    { eventId: 'rent-strike', eligibility: { value: 6 }, warningToActive: measured(2, 3), turnout: { suppressed: true }, recoveryRate: { value: null, denominator: 0 }, medianDuration: { value: null, denominator: 0 } },
  ],
};

function balanceBody(tab, scenario) {
  const empty = scenario === 'empty';
  if (BREAKDOWN_ROWS[tab]) return { ...healthyBalance, breakdowns: [{ rows: empty ? [] : BREAKDOWN_ROWS[tab] }] };
  const base = { ...healthyBalance, ...balanceTabs[tab] };
  return empty ? { ...base, series: [], breakdowns: [{}], overview: { kpis: [] } } : base;
}

const MCP_TOKENS = [
  { id: 'a', name: 'Codex on desktop', scope: 'read', createdAt: '2026-11-20T10:00:00.000Z', expiresAt: '2027-03-01T10:00:00.000Z' },
  { id: 'b', name: 'Release helper', scope: 'operate', createdAt: '2026-11-01T10:00:00.000Z', expiresAt: '2026-11-08T10:00:00.000Z' },
];

const EXTRA_PAGES = [
  { id: 'match-health', path: '/admin/analytics/match-health?range=day', heading: 'Match health' },
  { id: 'economy', path: '/admin/analytics/economy?range=day', heading: 'Economy' },
  { id: 'mcp', path: '/admin/mcp', heading: 'MCP connections' },
];
for (const pageDef of EXTRA_PAGES) {
  for (const [w, h, scheme] of [[1920, 1080, 'light'], [1920, 1080, 'dark'], [944, 656, 'light'], [390, 844, 'light']]) {
    combos.push({ page: pageDef, scenario: 'healthy', w, h, scheme });
  }
  combos.push({ page: pageDef, scenario: 'empty', w: 1366, h: 1024, scheme: 'light' });
}
for (const pageDef of PAGES) combos.push({ page: pageDef, scenario: 'healthy', w: 390, h: 844, scheme: 'light' });

const HEALTHY_ASSERTIONS = {
  'match-health': page => expect(page.getByRole('table', { name: 'Match outcomes by ruleset and board' })).toBeVisible(),
  economy: page => expect(page.getByRole('table', { name: 'Global event outcomes' })).toBeVisible(),
  mcp: page => expect(page.getByRole('button', { name: 'Create credential' })).toBeEnabled(),
  async providers(page) {
    await expect(page.getByRole('button', { name: 'Create profile' })).toBeVisible();
    await expect(page.getByText('Configured · write-only')).toBeVisible();
  },
  async diagnostics(page) {
    await expect(page.getByRole('table', { name: 'Readiness timeline' })).toBeVisible();
    await expect(page.getByText('Pipeline health')).toBeVisible();
  },
  async release(page) {
    await expect(page.getByRole('button', { name: 'Start drain' })).toBeEnabled();
    await expect(page.getByRole('region', { name: 'Release controls' })).not.toHaveAttribute('aria-busy', 'true');
  },
  audit: page => expect(page.getByLabel('Filter by area')).toBeVisible(),
  async 'not-found'(page) {
    await expect(page.getByRole('link', { name: 'Go to Overview' })).toBeVisible();
    await expect(page.locator('.content').getByRole('link', { name: 'Legacy console' })).toHaveAttribute('href', '/admin/legacy');
  },
};
const DEGRADED_ASSERTIONS = {
  providers: page => expect(page.getByText('Degraded', { exact: true })).toBeVisible(),
  diagnostics: page => expect(page.getByText('Partial: some counters not recorded')).toBeVisible(),
  release: page => expect(page.getByText('Draining', { exact: true }).first()).toBeVisible(),
  audit: page => expect(page.getByText('Audit store could not be read').first()).toBeVisible(),
};
const EMPTY_ASSERTIONS = {
  'match-health': page => expect(page.getByText('No ruleset rows in this window')).toBeVisible(),
  economy: page => expect(page.getByText('No global events recorded')).toBeVisible(),
  mcp: page => expect(page.getByText('No credentials yet')).toBeVisible(),
  providers: page => expect(page.getByText('Not active', { exact: true })).toBeVisible(),
  diagnostics: page => expect(page.getByText('No samples or markers recorded yet')).toBeVisible(),
  audit: page => expect(page.getByText('No audit entries returned')).toBeVisible(),
};

const SCENARIO_ASSERTIONS = {
  healthy: (page, id) => HEALTHY_ASSERTIONS[id](page),
  degraded: (page, id) => DEGRADED_ASSERTIONS[id](page),
  empty: (page, id) => EMPTY_ASSERTIONS[id]?.(page),
  async denied(page) {
    await expect(page.getByTestId('state-denied')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create profile' })).toHaveCount(0);
    await expect(page.getByRole('table')).toHaveCount(0);
  },
  unavailable: page => expect(page.getByText('Could not load this section').first()).toBeVisible(),
  loading: page => expect(page.getByTestId('state-loading').first()).toBeVisible(),
  async stale(page) {
    const refresh = page.getByRole('button', { name: 'Refresh', exact: true });
    await expect(refresh).toBeVisible();
    await refresh.click();
    await expect(page.getByText('Showing the last successful read').first()).toBeVisible();
  },
  async confirm(page) {
    await page.getByRole('button', { name: 'Start drain' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(dialog.getByRole('button', { name: 'Start drain' })).toBeVisible();
  },
};

async function navigateDesk(page, pageDef) {
  if (pageDef.id !== 'not-found') {
    await page.goto(pageDef.path);
    return expect(page.getByRole('heading', { level: 1 })).toContainText(pageDef.heading);
  }
  // The server answers unknown /admin paths with JSON 404, so reach the not-found view in-app.
  await page.goto('/admin/audit');
  await page.evaluate(() => {
    window.history.pushState({}, '', '/admin/no-such-page');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  return expect(page.getByText(pageDef.heading)).toBeVisible();
}

async function exercisePage(page, combo) {
  const { page: pageDef, scenario, w, h, scheme } = combo;
  await page.setViewportSize({ width: w, height: h });
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await mockDesk(page, scenario === 'confirm' ? 'healthy' : scenario);
  await navigateDesk(page, pageDef);
  await expectContentFits(page);
  await SCENARIO_ASSERTIONS[scenario](page, pageDef.id);
  await snap(page, name(combo));
}

test.describe('Admin Desk pages B: states, sizes and schemes', () => {
  // One browser project carries this suite; each combination sets its own viewport and colour scheme.
  // Playwright requires an object pattern as the first argument, even when no fixture is used.
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1920x1080', 'the viewport matrix runs once, in the desktop project');
  });

  for (const combo of combos) {
    test(name(combo), async ({ page }) => {
      await exercisePage(page, combo);
    });
  }

  test('Release at 640x360 keeps its header compact and content near the top', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1920x1080', 'the viewport matrix runs once, in the desktop project');
    await page.setViewportSize({ width: 640, height: 360 });
    await mockDesk(page, 'healthy');
    await page.goto('/admin/release');
    await expect(page.getByRole('heading', { name: 'Release controls' })).toBeVisible();
    const top = await page.getByRole('heading', { name: 'Current state' }).boundingBox();
    const title = await page.getByRole('heading', { level: 1 }).boundingBox();
    // One compact bar holds the tools (freshness, theme, back, sign-out); the title follows it and the first panel
    // starts in the upper part of a 360px-tall window. Thresholds guard this layout against regressions.
    expect(title.y, 'page title position').toBeLessThan(110);
    expect(top.y, 'first panel position').toBeLessThan(215);
  });
});
