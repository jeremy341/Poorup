import { ANALYTICS_VIEWS, isCatalogMember } from './analyticsCatalog.js';
import type { BalanceTab } from './analyticsCatalog.js';
import { kpiMarkup, escapeHtml, finiteNumber, numberFormat } from './analyticsKpis.js';
import { setSectionState } from './adminPanelState.js';
import { refreshScrollCues } from './adminReportController.js';
import { formatClock } from './adminReportMarkup.js';
import { METRIC_LABELS, normalizeAnalyticsSnapshot, metricValue, reportFields } from './analyticsViewModel.js';
import type { AnalyticsSnapshot, MetricName } from './analyticsViewModel.js';

interface ChartOptions { title: string; unit: string; mode: string }
interface ChartAdapter {
  renderChart(container: HTMLElement, values: readonly unknown[], options: ChartOptions): unknown;
  disposeChart(container: Element): void;
}

export function analyticsElement(selector: string) {
  return typeof document === 'undefined' || typeof document.querySelector !== 'function'
    ? null : document.querySelector<HTMLElement>(selector);
}

// ---- Freshness chip: the one place the console says how fresh its data is ----
const ANALYTICS_STATUS_STATES = Object.freeze([
  ['LOADING', 'loading'],
  ['REFRESHING', 'refreshing'],
  ['STALE', 'stale'],
  ['NOTHING TO MEASURE', 'empty'],
  ['SUPPRESSED', 'suppressed'],
  ['MIN COHORT', 'suppressed'],
  ['ACCESS REQUIRED', 'unauthorized'],
  ['ACCOUNT REQUIRED', 'unauthorized'],
  ['RATE LIMITED', 'rate-limited'],
  ['UNAVAILABLE', 'unavailable'],
  ['TIMED OUT', 'unavailable'],
  ['NO VERIFIED', 'empty']
] as const);

function analyticsStatusState(normalized: string) {
  const match = ANALYTICS_STATUS_STATES.find(([keyword]) => normalized.includes(keyword));
  return match ? match[1] : 'verified';
}

export function renderAnalyticsStatus(message: string, tone = 'muted', title = '', { announce = true } = {}) {
  const chip = analyticsElement('#admin-analytics-status');
  if (!chip) return;
  const text = String(message || '');
  const statusState = analyticsStatusState(text.toUpperCase());
  chip.className = `t-micro admin-chip ${tone}`;
  chip.textContent = text;
  if (title) chip.setAttribute('title', title); else chip.removeAttribute('title');
  chip.setAttribute('data-analytics-state', statusState);
  chip.setAttribute('aria-busy', String(statusState === 'loading' || statusState === 'refreshing'));
  // The live Rooms clock changes every poll; announcing it every 15 seconds would drown a screen reader.
  chip.setAttribute('aria-live', announce ? 'polite' : 'off');
}

// ---- Chart series per balance section ----
interface PanelPoint {
  label: string;
  value: number;
  unit?: string;
  sampleSize?: number;
  numerator?: number;
  denominator?: number;
}

function panelPoint(label: unknown, value: unknown, unit = ''): PanelPoint | null {
  const numeric = finiteNumber(value);
  if (numeric === null) return null;
  const source = Array.isArray(value) ? {} : reportFields(value);
  const point: PanelPoint = { label: String(label || 'Observation').slice(0, 80), value: numeric };
  if (unit) point.unit = unit; else if (typeof source.unit === 'string') point.unit = source.unit.slice(0, 24);
  for (const key of ['sampleSize', 'numerator', 'denominator'] as const) {
    const metadata = finiteNumber(source[key]);
    if (metadata !== null) point[key] = metadata;
  }
  return point;
}

function labeledSeries(pairs: ReadonlyArray<readonly [string, unknown, string]>) {
  return pairs.map(([label, value, unit]) => panelPoint(label, value, unit)).filter(point => point !== null);
}

function objectSeries(value: unknown, unit = '') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  return Object.entries(value).slice(0, 24).map(([label, item]) => panelPoint(label, item, unit)).filter(point => point !== null);
}

function statusSeries(snapshot: AnalyticsSnapshot) { return snapshot.series; }

function matchesSeries(snapshot: AnalyticsSnapshot) {
  const model = reportFields(snapshot.breakdowns[0]);
  return labeledSeries([
    ['Starts', model.starts, 'matches'],
    ['Completions', model.completions, 'matches'],
    ['Stalls', model.stalls, 'matches'],
    ['Reconnect rate', model.reconnectRate, 'percent'],
    ['AFK rate', model.afkRate, 'percent'],
    ['Bankruptcies', model.bankruptcies, 'matches'],
    ['Comebacks', model.comebacks, 'matches']
  ]);
}

function economySeries(snapshot: AnalyticsSnapshot) { return objectSeries(reportFields(snapshot.breakdowns[0]).adoption, 'adoption'); }

export const ANALYTICS_PANEL_DESCRIPTORS = Object.freeze({
  status: { title: 'Verified activity', unit: 'observations', mode: 'line', series: statusSeries },
  matches: { title: 'Match reliability', unit: 'matches', mode: 'bar', series: matchesSeries },
  economy: { title: 'Economic feature adoption', unit: 'adoption', mode: 'bar', series: economySeries },
});

function chartContainerFor(tab: BalanceTab) {
  return analyticsElement(`[data-analytics-panel="${tab}"] [data-analytics-chart]`);
}

// What the operator reads when no match has started in the window, per panel.
const NO_MATCHES_TEXT = Object.freeze({ status: 'No matches in this window yet', matches: 'No completed matches in this window yet', economy: 'No completed matches in this window yet' });

// True when nothing has started in the window: a rollup with nothing recorded, or a started count of exactly zero.
function windowHasNoMatches(snapshot: AnalyticsSnapshot) {
  if (reportFields(snapshot.dataQuality).empty === true) return true;
  const kpis = reportFields(snapshot.overview).kpis;
  const started = Array.isArray(kpis) ? kpis.find(item => reportFields(item).id === 'started') : null;
  return finiteNumber(reportFields(started).value) === 0;
}

const ADOPTION_LABELS: Readonly<Record<string, string>> = { loans: 'Player loans', loan: 'Player loans', auctions: 'Auctions' };
const OUTCOME_FIELDS = ['volatility', 'liquidationRate', 'shortDefaultRate', 'optionExerciseRate', 'negativeCashPrevention'] as const;
const OUTCOME_DEFINITIONS = [
  ['volatility', 'Median market volatility', 'value', 'volatility observations'],
  ['liquidationRate', 'Margin liquidation rate', 'rate', 'margin positions'],
  ['shortDefaultRate', 'Short default rate', 'rate', 'short positions'],
  ['optionExerciseRate', 'Option exercise rate', 'rate', 'collateralized options'],
  ['negativeCashPrevention', 'Negative cash prevented', 'count', 'matches started']
] as const;

function economyOutcomeRow(model: Record<string, unknown>, [key, label, kind, denominatorLabel]: typeof OUTCOME_DEFINITIONS[number]) {
  const entry = model[key];
  const outcome = reportFields(entry);
  const raw = entry && typeof entry === 'object' ? finiteNumber(outcome.value) : finiteNumber(entry);
  if (raw === null) return `<div class="economy-outcome-row" role="listitem"><span class="t-label f12 g100">${escapeHtml(label)}</span><strong class="t-money g100">Not recorded</strong><span class="t-micro ink-3">No verified measure in this window</span></div>`;
  const value = kind === 'rate' ? `${numberFormat(Math.max(0, Math.min(1, raw)) * 100, 1)}%` : numberFormat(raw, 2);
  const denominator = finiteNumber(outcome.denominator ?? outcome.sampleSize ?? outcome.observations);
  const detail = denominator === null ? 'Sample size unavailable' : `${numberFormat(denominator, 0)} ${denominatorLabel}`;
  return `<div class="economy-outcome-row" role="listitem"><span class="t-label f12 g100">${escapeHtml(label)}</span><strong class="t-money g100">${escapeHtml(value)}</strong><span class="t-micro ink-3">${escapeHtml(detail)}</span></div>`;
}

function economyReportMarkup(snapshot: AnalyticsSnapshot, values: PanelPoint[]) {
  const model = reportFields(snapshot.breakdowns[0]);
  const labelFor = (label: string) => ADOPTION_LABELS[label.toLowerCase()] || label.replace(/[-_]+/g, ' ').replace(/\b\w/g, char => char.toUpperCase());
  const rows = values.map(point => {
    const ratio = point.value > 1 ? point.value / 100 : point.value;
    const pct = Math.round(Math.max(0, Math.min(100, ratio * 100)) * 10) / 10;
    const sample = point.numerator !== undefined && point.denominator !== undefined
      ? `${point.numerator.toLocaleString()} of ${point.denominator.toLocaleString()} eligible matches`
      : point.denominator !== undefined ? `${point.denominator.toLocaleString()} eligible matches` : point.sampleSize !== undefined ? `Sample: ${point.sampleSize.toLocaleString()}` : 'Sample size unavailable';
    return `<div class="economy-adoption-row" role="listitem"><div class="economy-adoption-copy"><span class="t-label f12 g100">${escapeHtml(labelFor(point.label))}</span><strong class="t-money g100">${pct.toLocaleString(undefined, { maximumFractionDigits: 1 })}%</strong></div><div class="economy-adoption-track" role="progressbar" aria-label="${escapeHtml(labelFor(point.label))} adoption" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div><span class="t-micro ink-3">${escapeHtml(sample)}</span></div>`;
  }).join('');
  const outcomeRows = OUTCOME_DEFINITIONS.map(definition => economyOutcomeRow(model, definition)).join('');
  return `<div class="economy-report" role="region" aria-label="Economy report" tabindex="0"><section class="economy-adoption-zone" aria-labelledby="economy-adoption-title"><div class="economy-report-head"><strong id="economy-adoption-title" class="t-label f12 g100">Feature adoption</strong><p class="t-micro ink-3">Share of eligible matches where players used each feature.</p></div><div class="economy-adoption-list" role="list" aria-label="Economic feature adoption rates">${rows || '<p class="t-micro ink-3">No feature adoption recorded.</p>'}</div></section><section class="economy-outcomes-zone" aria-labelledby="economy-outcomes-title"><div class="economy-report-head"><strong id="economy-outcomes-title" class="t-label f12 g100">Market outcomes</strong><p class="t-micro ink-3">Rates use their recorded position denominators; counts and volatility show recorded samples.</p></div><div class="economy-outcome-list" role="list" aria-label="Market outcome measures">${outcomeRows}</div></section></div>`;
}

function renderTabChart(charts: ChartAdapter, snapshot: AnalyticsSnapshot, tab: BalanceTab, empty: boolean) {
  const container = chartContainerFor(tab);
  if (!container) return false;
  function clear(container: HTMLElement) {
    charts.disposeChart(container);
    container.textContent = '';
    return false;
  }
  if (empty) return clear(container);
  if (tab === 'economy') {
    const values = economySeries(snapshot);
    const model = reportFields(snapshot.breakdowns[0]);
    if (!values.length && !OUTCOME_FIELDS.some(key => finiteNumber(model[key]) !== null)) return clear(container);
    charts.disposeChart(container);
    container.setAttribute?.('aria-label', 'Economic feature adoption');
    container.innerHTML = economyReportMarkup(snapshot, values);
    return true;
  }
  const descriptor = ANALYTICS_PANEL_DESCRIPTORS[tab];
  const values = descriptor.series(snapshot);
  if (!values.length) return clear(container);
  charts.renderChart(container, values, {
    title: container.getAttribute('data-chart-title') || descriptor.title,
    unit: container.getAttribute('data-chart-unit') || descriptor.unit,
    mode: container.getAttribute('data-chart-mode') || descriptor.mode,
  });
  return true;
}

// ---- Rendering a balance snapshot ----
function metricCardMarkup(name: string, entry: { type?: string }) {
  const label = METRIC_LABELS[name as MetricName];
  return `<li class="analytics-metric admin-kpi panel noise" data-kpi-id="${escapeHtml(name)}" data-kpi-state="none"><span class="t-micro g400 admin-kpi-label">${escapeHtml(label)}</span><strong class="t-money g100 admin-kpi-value">${escapeHtml(metricValue(entry).toLocaleString())}</strong><span class="t-micro ink-3 admin-kpi-unit">${entry.type === 'gauge' ? 'current' : 'recorded'}</span></li>`;
}

function statusGridMarkup(snapshot: AnalyticsSnapshot) {
  const kpis = kpiMarkup(snapshot);
  if (kpis) return kpis;
  return Object.entries(snapshot.metrics).map(([name, entry]) => metricCardMarkup(name, entry)).join('');
}

function associationText(value: AnalyticsSnapshot['association']) {
  if (!value) return '';
  const association = reportFields(value);
  const side = (value: unknown) => {
    const number = finiteNumber(value);
    return number === null ? 'N/A' : numberFormat(Math.abs(number) <= 1 ? number * 100 : number, 1) + (Math.abs(number) <= 1 ? '%' : '');
  };
  return `${association.label || 'ASSOCIATION, NOT CAUSATION'} · EXPOSED ${side(association.exposed)} · CONTROL ${side(association.control)} · RELATIVE DELTA ${association.relativeRateDelta ?? 'N/A'}`;
}

function snapshotStatus(snapshot: AnalyticsSnapshot) {
  const clock = formatClock(snapshot.generatedAt);
  const quality = reportFields(snapshot.dataQuality);
  const lag = finiteNumber(quality.lagSeconds);
  const queue = finiteNumber(quality.queueDepth);
  const title = [`GENERATED ${snapshot.generatedAt || 'UNKNOWN'}`, lag === null ? '' : `LAG ${lag}S`, queue === null ? '' : `QUEUE ${queue}`].filter(Boolean).join(' · ');
  if (snapshot.suppression.suppressedPanels > 0) return { message: 'INSUFFICIENT COHORT · MIN COHORT 5', tone: 'warning', title };
  if (quality.empty === true) return { message: `NOTHING TO MEASURE YET · ${clock}`, tone: 'muted', title };
  if (quality.stale === true || quality.fresh === false) return { message: `STALE · LAST VERIFIED ${clock}`, tone: 'warning', title };
  return { message: `SYNCED · ${clock}`, tone: 'green', title };
}

function showKpiTiles(grid: HTMLElement | null, markup: string) {
  if (grid) grid.innerHTML = markup;
  analyticsElement('[data-section="kpis"]')?.classList.remove('is-hidden');
  setSectionState(analyticsElement('[data-section="kpis"]'), 'ready');
}

function showNoFigures(grid: HTMLElement | null) {
  // No figures: say it once, under the views, not in a second bar above them.
  if (grid) grid.innerHTML = '';
  const kpis = analyticsElement('[data-section="kpis"]');
  setSectionState(kpis, 'empty', { message: 'NO VERIFIED OBSERVATIONS FOR THIS WINDOW' });
  kpis?.classList.add('is-hidden');
}

// The six tiles sit above the views, so any view's response can refresh them; a response without
// tiles leaves the last ones in place rather than blanking the row.
function renderKpiTiles(snapshot: AnalyticsSnapshot, active: BalanceTab) {
  const grid = analyticsElement('#admin-analytics-grid');
  const markup = statusGridMarkup(snapshot);
  if (markup) showKpiTiles(grid, markup);
  else if (active === 'status' || !grid?.innerHTML) showNoFigures(grid);
}

function renderPanelChart(charts: ChartAdapter, snapshot: AnalyticsSnapshot, active: BalanceTab, section: HTMLElement | null) {
  const noMatches = windowHasNoMatches(snapshot);
  if (renderTabChart(charts, snapshot, active, noMatches)) setSectionState(section, 'ready');
  else setSectionState(section, 'empty', { message: noMatches ? NO_MATCHES_TEXT[active] : 'NO VERIFIED OBSERVATIONS FOR THIS PANEL' });
}

function renderPanelAssociation(snapshot: AnalyticsSnapshot, active: BalanceTab) {
  const note = analyticsElement(`[data-analytics-panel="${active}"] [data-analytics-association]`);
  if (!note) return;
  note.textContent = associationText(snapshot.association);
  note.classList.toggle('is-hidden', !snapshot.association);
}

export function createAnalyticsReportView(charts: ChartAdapter) {
  function disposeCharts() {
    if (typeof document !== 'undefined') document.querySelectorAll?.('[data-analytics-chart]')?.forEach(element => { charts.disposeChart(element); });
  }

  function clearBalanceOutput() {
    if (typeof document === 'undefined') return;
    const grid = analyticsElement('#admin-analytics-grid');
    if (grid) grid.textContent = '';
    document.querySelectorAll?.('[data-analytics-chart]')?.forEach(element => {
      charts.disposeChart(element);
      element.textContent = '';
    });
  }

  function renderSnapshot(value: unknown, tab?: unknown) {
    const snapshot = normalizeAnalyticsSnapshot(value);
    const active = isCatalogMember(ANALYTICS_VIEWS, tab) ? tab
      : isCatalogMember(ANALYTICS_VIEWS, snapshot.filters.tab) ? snapshot.filters.tab : 'status';
    renderKpiTiles(snapshot, active);
    renderPanelChart(charts, snapshot, active, analyticsElement(`[data-section="report-${active}"]`));
    renderPanelAssociation(snapshot, active);
    const status = snapshotStatus(snapshot);
    renderAnalyticsStatus(status.message, status.tone, status.title);
    refreshScrollCues(typeof document === 'undefined' ? null : document);
    return snapshot;
  }

  return { renderSnapshot, clearBalanceOutput, disposeCharts };
}

export type AnalyticsReportView = ReturnType<typeof createAnalyticsReportView>;
