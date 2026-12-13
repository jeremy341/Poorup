import { ANALYTICS_RANGES, ANALYTICS_VIEWS, BALANCE_TABS, SECTIONS, SECTION_LABELS, SERVER_TABS, TAB_LABELS, isCatalogMember, sectionOf, tabForSection } from './analyticsCatalog.js';
import type { AnalyticsSection, AnalyticsTab, BalanceTab, AnalyticsRange } from './analyticsCatalog.js';
import { createAnalyticsTabStrip } from './analyticsPageTabs.js';
import type { AnalyticsTabController } from './analyticsPageTabs.js';
import { setSectionState, setSectionFailure, isUnauthorizedStatus } from './adminPanelState.js';
import { refreshScrollCues } from './adminReportController.js';
import { analyticsElement, renderAnalyticsStatus } from './analyticsReportView.js';
import type { AnalyticsReportView } from './analyticsReportView.js';
import { isAnalyticsPath, normalizeAnalyticsQuery, reportFields } from './analyticsViewModel.js';
import type { AnalyticsQuery, AnalyticsSnapshot } from './analyticsViewModel.js';

type Fetcher = (url: string, init?: RequestInit) => unknown;
type Announcer = (message: string) => void;
type Confirm = (options: { title: string; message: string; confirmLabel: string; onConfirm(): void }) => unknown;
type OpsTab = 'status' | Exclude<AnalyticsSection, 'analytics'>;

interface OperatorControls {
  readonly activeTab: string | null;
  show(tab: OpsTab): void;
  refresh(): void;
  destroy(): void;
}

interface OperatorOptions {
  root: Document;
  fetcher?: Fetcher;
  announce: Announcer;
  confirm: Confirm | null;
  pollMs?: number;
  getRange(): AnalyticsRange;
  isViewShown(): boolean;
  setFreshness(text: string, tone?: string, title?: string): void;
}

interface AnalyticsHost {
  readonly view: AnalyticsReportView;
  createAdminOps(options: OperatorOptions): OperatorControls;
  getSessionToken(): string | null | undefined;
}

interface ControllerOptions {
  fetcher?: Fetcher | null;
  announce?: Announcer;
  endpoint?: string;
  confirm?: Confirm | null;
  pollMs?: number;
}

// ---- URL ----
const URL_KEYS = Object.freeze(['range', 'tab', 'boardVariant', 'marketComplexity', 'botMode'] as const);
// Old links may carry these; they are dropped the first time the console writes the URL.
const RETIRED_URL_KEYS = Object.freeze(['view', 'admin', 'seasonId', 'eventId', 'rulesetRevision', 'balanceRevision', 'provider']);
const SKIPPED_FILTER_VALUES = new Set<unknown>(['', null]);

function shouldSerializeFilter(key: string, value: unknown) {
  if (key === 'minimumCohort') return false;
  return !SKIPPED_FILTER_VALUES.has(value) && value !== undefined;
}

// The request carries the server's own tab id; the page keeps the rail ids.
function queryString(filters: AnalyticsQuery) {
  const params = new URLSearchParams();
  Object.entries({ ...filters, tab: isCatalogMember(BALANCE_TABS, filters.tab) ? SERVER_TABS[filters.tab] : 'overview' }).forEach(([key, value]) => {
    if (shouldSerializeFilter(key, value)) params.set(key, String(value));
  });
  return params.toString();
}

function readUrlFilters() {
  const location = globalThis.window?.location;
  if (!location || !isAnalyticsPath(location.pathname)) return {};
  const params = new URLSearchParams(location.search || '');
  const filters = Object.fromEntries(params.entries());
  // ?admin=provider opens the Bots & AI tab.
  if (!filters.tab && !filters.view && filters.admin === 'provider') filters.tab = 'bots';
  return filters;
}

function syncUrlFilters(filters: AnalyticsQuery) {
  const location = globalThis.window?.location;
  const history = globalThis.window?.history;
  if (!location || !isAnalyticsPath(location.pathname) || typeof history?.replaceState !== 'function') return;
  const params = new URLSearchParams(location.search || '');
  [...RETIRED_URL_KEYS, ...URL_KEYS].forEach(key => params.delete(key));
  URL_KEYS.forEach(key => { if (shouldSerializeFilter(key, filters[key]) && filters[key] !== 'all') params.set(key, filters[key]); });
  const text = params.toString();
  history.replaceState(null, '', `${location.pathname}${text ? `?${text}` : ''}${location.hash || ''}`);
}

function defaultAnnounce(message: string) {
  const target = analyticsElement('[data-document-announcer]');
  if (target) target.textContent = message;
}

export function createAnalyticsReportController(host: AnalyticsHost, {
  fetcher = null, announce = defaultAnnounce, endpoint = '/admin/analytics/balance', confirm = null, pollMs,
}: ControllerOptions = {}) {
  const customFetcher = typeof fetcher === 'function';
  const requestFetcher = customFetcher ? fetcher : globalThis.fetch?.bind(globalThis);
  let filters = normalizeAnalyticsQuery(readUrlFilters());
  let snapshot: AnalyticsSnapshot | null = null;
  let request: Promise<unknown> | null = null;
  let abortController: AbortController | null = null;
  let destroyed = false;
  let requestGeneration = 0;
  let interrupted = false;
  let sectionTabs: AnalyticsTabController<AnalyticsSection> | null = null;
  let viewTabs: AnalyticsTabController<BalanceTab> | null = null;
  let ops: OperatorControls | null = null;
  let resizeFrame: number | ReturnType<typeof setTimeout> = 0;
  let lastAnalytics: BalanceTab = isCatalogMember(ANALYTICS_VIEWS, filters.tab) ? filters.tab : 'status';
  let shownSection: AnalyticsSection | null = null;
  const listeners: Array<() => void> = [];

  function listen(target: EventTarget | null | undefined, event: string, handler: EventListener) {
    target?.addEventListener?.(event, handler);
    if (target?.removeEventListener) listeners.push(() => target.removeEventListener(event, handler));
  }

  const isBalanceTab = (tab: unknown): tab is BalanceTab => isCatalogMember(BALANCE_TABS, tab);
  // Loading and failures are shown once, on the chart area; the tiles and the health line stay quiet.
  const chartSection = (tab: AnalyticsTab) => analyticsElement(`[data-section="report-${tab}"]`);

  function abortBalance() { requestGeneration += 1; abortController?.abort(); request = null; }

  function syncChrome() {
    const section = sectionOf(filters.tab);
    document.querySelectorAll?.('[data-analytics-range]')?.forEach(button => button.setAttribute('aria-pressed', String(button.getAttribute('data-analytics-range') === filters.range)));
    // Rooms and Release are live state, not a window of history.
    const windowControl = analyticsElement('[data-analytics-window]');
    if (windowControl) windowControl.hidden = section === 'rooms' || section === 'release';
    const title = analyticsElement('#admin-analytics-title');
    if (title) title.textContent = SECTION_LABELS[section].toUpperCase();
  }

  function activate() {
    const tab = filters.tab;
    const section = sectionOf(tab);
    const sectionChanged = section !== shownSection;
    shownSection = section;
    syncChrome();
    document.dispatchEvent?.(new CustomEvent('poorup-admin-tab', { detail: { tab } }));
    if (isBalanceTab(tab)) { void load(filters); } else { abortBalance(); renderAnalyticsStatus('LOADING…'); }
    // The health line belongs to the whole Analytics surface: switching views does not re-read it.
    if (section === 'analytics') { if (sectionChanged || !ops?.activeTab) ops?.show('status'); }
    else ops?.show(section);
    refreshScrollCues(document);
  }

  function setTab(tab: unknown) {
    const previousTab = filters.tab;
    filters = normalizeAnalyticsQuery({ ...filters, tab });
    if (isCatalogMember(ANALYTICS_VIEWS, filters.tab)) lastAnalytics = filters.tab;
    syncUrlFilters(filters);
    sectionTabs?.setPage(sectionOf(filters.tab));
    viewTabs?.setPage(isCatalogMember(ANALYTICS_VIEWS, filters.tab) ? filters.tab : lastAnalytics);
    if (filters.tab !== previousTab) { abortBalance(); activate(); }
    return { ...filters };
  }

  function setRange(range: unknown) {
    const requested = String(range ?? '').toLowerCase();
    if (requested !== 'season' && !isCatalogMember(ANALYTICS_RANGES, requested)) return { ...filters };
    const next = normalizeAnalyticsQuery({ ...filters, range: requested }).range;
    if (next === filters.range) return { ...filters };
    filters = { ...filters, range: next };
    syncUrlFilters(filters);
    syncChrome();
    abortBalance();
    if (isBalanceTab(filters.tab)) void load(filters); else if (filters.tab === 'bots') ops?.show('bots');
    return { ...filters };
  }

  function setFilters(next: object = {}) {
    abortBalance();
    filters = normalizeAnalyticsQuery({ ...filters, ...next });
    syncUrlFilters(filters);
    syncChrome();
    return { ...filters };
  }

  // A balance request in flight is aborted while the tab is hidden and restarted when it shows again.
  function pauseBalanceWhileHidden() {
    if (request) { abortBalance(); interrupted = true; }
  }

  function resumeBalanceWhenShown() {
    if (!interrupted) return;
    interrupted = false;
    if (isBalanceTab(filters.tab)) void load(filters);
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') pauseBalanceWhileHidden();
    else resumeBalanceWhenShown();
  }

  function onWindowResize() {
    if (resizeFrame) return;
    resizeFrame = (globalThis.requestAnimationFrame || (callback => setTimeout(callback, 16)))(() => { resizeFrame = 0; refreshScrollCues(document); });
  }

  function wireTabStrips(root: HTMLElement | null) {
    sectionTabs = createAnalyticsTabStrip(SECTIONS, {
      root, tabAttr: 'data-admin-section', panelAttr: 'data-admin-section-panel', initialPage: sectionOf(filters.tab),
      onPageChange: section => { if (section && section !== sectionOf(filters.tab)) setTab(tabForSection(section, lastAnalytics)); },
      announce: section => { if (section) announce(SECTION_LABELS[section] + ' section'); }
    });
    viewTabs = createAnalyticsTabStrip(ANALYTICS_VIEWS, {
      root, tabAttr: 'data-analytics-tab', panelAttr: 'data-analytics-panel', initialPage: lastAnalytics,
      onPageChange: view => { if (view && view !== filters.tab) setTab(view); },
      announce: view => { if (view) announce(TAB_LABELS[view] + ' view'); }
    });
  }

  function wireRangeAndLifecycleControls() {
    document.querySelectorAll?.('[data-analytics-range]')?.forEach(button => listen(button, 'click', () => setRange(button.getAttribute('data-analytics-range'))));
    listen(analyticsElement('[data-analytics-refresh]'), 'click', () => { void refresh(); });
    listen(document, 'visibilitychange', onVisibilityChange);
    listen(globalThis.window, 'resize', onWindowResize);
  }

  function createOpsController() {
    ops = host.createAdminOps({
      root: document,
      fetcher: customFetcher ? fetcher ?? undefined : undefined,
      announce,
      confirm,
      pollMs,
      getRange: () => filters.range,
      isViewShown: () => !analyticsElement('#view-admin-analytics')?.classList?.contains('is-hidden'),
      setFreshness: (text, tone, title) => { if (!isBalanceTab(filters.tab)) renderAnalyticsStatus(text, tone, title, { announce: filters.tab !== 'rooms' }); }
    });
  }

  function wireControls() {
    if (typeof document === 'undefined') return;
    wireTabStrips(analyticsElement('#admin-analytics-main'));
    wireRangeAndLifecycleControls();
    createOpsController();
    syncChrome();
  }

  function loadHeaders(): Record<string, string> {
    if (customFetcher) return {};
    const token = host.getSessionToken();
    if (!token) return {};
    return { 'x-poorup-session-token': token };
  }

  function responseCodes(payload: unknown, response: unknown) {
    return [reportFields(payload).status, reportFields(response).status].filter(code => code !== undefined && code !== null);
  }

  function failureMessage(codes: readonly unknown[]) {
    if (codes.includes(401)) return { text: 'ADMIN ACCOUNT REQUIRED', status: 401 };
    if (codes.includes(403)) return { text: 'ADMIN ACCESS REQUIRED', status: 403 };
    if (codes.includes(503)) return { text: 'ROLLUP UNAVAILABLE · RETRY', status: 503 };
    if (codes.includes(429)) return { text: 'ANALYTICS RATE LIMITED · RETRY', status: 429 };
    return { text: 'ANALYTICS UNAVAILABLE · RETRY', status: 500 };
  }

  function showFailure(status: number, text: string) {
    const unauthorized = isUnauthorizedStatus(status);
    if (unauthorized) { snapshot = null; host.view.clearBalanceOutput(); }
    analyticsElement('[data-section="kpis"]')?.classList.toggle('is-hidden', unauthorized);
    setSectionFailure(chartSection(filters.tab), status, () => { void load(filters); }, text);
    renderAnalyticsStatus(text, 'warning');
  }

  function renderLoadFailure(payload: unknown, response: unknown) {
    const message = failureMessage(responseCodes(payload, response));
    showFailure(message.status, message.text);
  }

  function handleResponse(payload: unknown, response: unknown, generation: number) {
    if (generation !== requestGeneration || destroyed) return { success: false, status: 499 };
    const failed = reportFields(response).ok === false || reportFields(payload).success === false;
    if (failed) { renderLoadFailure(payload, response); return payload; }
    analyticsElement('[data-section="kpis"]')?.classList.remove('is-hidden');
    snapshot = host.view.renderSnapshot(payload, filters.tab);
    return snapshot;
  }

  function loadFailureResult(error: unknown) {
    if (reportFields(error).name === 'AbortError') return { success: false, status: 499 };
    showFailure(503, snapshot ? 'ANALYTICS REFRESH TIMED OUT · RETRY' : 'ANALYTICS UNAVAILABLE · RETRY');
    return { success: false, status: 503 };
  }

  function finishRequest(generation: number) {
    if (generation !== requestGeneration) return;
    request = null;
    abortController = null;
  }

  async function load(next: object = {}): Promise<unknown> {
    if (destroyed) return { success: false, status: 499 };
    if (request) return request;
    filters = normalizeAnalyticsQuery({ ...filters, ...next });
    if (!isBalanceTab(filters.tab)) return { success: false, status: 204 };
    if (!requestFetcher) { showFailure(503, 'ROLLUP UNAVAILABLE · RETRY'); return { success: false, status: 503 }; }
    const url = `${endpoint}?${queryString(filters)}`;
    const headers = loadHeaders();
    abortController = typeof AbortController === 'function' ? new AbortController() : null;
    const refreshing = Boolean(snapshot);
    setSectionState(chartSection(filters.tab), 'loading', { message: 'LOADING…' });
    renderAnalyticsStatus(refreshing ? 'REFRESHING ANALYTICS…' : 'LOADING ANALYTICS…');
    announce(refreshing ? 'Refreshing analytics' : 'Loading analytics');
    const generation = ++requestGeneration;
    request = Promise.resolve()
      .then(() => requestFetcher(url, { headers, credentials: 'include', signal: abortController?.signal }))
      .then(async response => {
        const reply = reportFields(response);
        const payload: unknown = typeof reply.json === 'function' ? await reply.json() : response;
        return handleResponse(payload, response, generation);
      })
      .catch(loadFailureResult)
      .finally(() => finishRequest(generation));
    return request;
  }

  function refresh() {
    if (isBalanceTab(filters.tab)) {
      abortBalance();
      if (sectionOf(filters.tab) === 'analytics') ops?.show('status');
      return load(filters);
    }
    ops?.refresh();
    return Promise.resolve();
  }

  function destroy() {
    destroyed = true;
    abortBalance();
    if (typeof resizeFrame === 'number' && resizeFrame && globalThis.cancelAnimationFrame) globalThis.cancelAnimationFrame(resizeFrame);
    ops?.destroy();
    ops = null;
    host.view.disposeCharts();
    sectionTabs?.destroy();
    viewTabs?.destroy();
    sectionTabs = null;
    viewTabs = null;
    listeners.splice(0).forEach(remove => remove());
  }

  wireControls();
  return Object.freeze({
    destroy, load, refresh, setFilters, setTab, setRange, activate,
    get filters() { return { ...filters }; },
    get snapshot() { return snapshot; },
    get ops() { return ops; },
  });
}
