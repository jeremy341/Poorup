import { OVERVIEW_KPIS, isCatalogMember } from './analyticsCatalog.js';
import { reportFields } from './analyticsViewModel.js';
import type { AnalyticsRecord } from './analyticsViewModel.js';

// The six headline tiles: the number, the change against the previous period (when sent),
// and the real denominator behind a rate. The definition is the tile title, also read out to AT.
// Amber or red only when the server says so (`state`) or sends thresholds; nothing invents a limit.

export function escapeHtml(value: unknown) { return String(value ?? '').replace(/[&<>"']/g, character => HTML_ESCAPES[character] ?? character); }

const HTML_ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function finiteNumberFromString(value: string) {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function firstFiniteField(value: AnalyticsRecord): number | null {
  for (const key of ['value', 'rate', 'count']) {
    const parsed = finiteNumber(value[key]);
    if (parsed !== null) return parsed;
  }
  return null;
}

export function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return finiteNumberFromString(value);
  if (value && typeof value === 'object') return firstFiniteField(reportFields(value));
  return null;
}

export function numberFormat(number: number | null, maximumFractionDigits = 2) {
  if (number === null) return 'N/A';
  return number.toLocaleString(undefined, { maximumFractionDigits });
}

function matchesAny(text: string, fragments: readonly string[]) { return fragments.some(fragment => text.includes(fragment)); }

function kpiUnit(item: AnalyticsRecord, id: string) {
  const rawUnit = String(item.unit || '').toLowerCase();
  if (rawUnit) return rawUnit;
  if (matchesAny(id, ['rate', 'adoption'])) return 'percent';
  if (matchesAny(id, ['latency', 'duration'])) return 'seconds';
  if (matchesAny(id, ['player', 'online', 'peak'])) return 'players';
  if (matchesAny(id, ['match', 'round', 'started'])) return 'matches';
  return 'value';
}

function isPercentUnit(unit: string) { return unit === 'percent' || unit === 'adoption' || unit.endsWith('rate'); }
function scaledPercent(number: number) { return Math.abs(number) <= 1 ? number * 100 : number; }

function displayValue(value: number | null, unit: string) {
  if (value === null) return '-';
  if (isPercentUnit(unit)) return `${numberFormat(scaledPercent(value), 1)}%`;
  if (unit === 'milliseconds') return numberFormat(value, 0);
  if (unit === 'seconds') return numberFormat(value);
  return numberFormat(value, unit === 'value' ? 2 : 1);
}

function deltaText(item: AnalyticsRecord, unit: string) {
  const comparison = reportFields(item.comparison);
  const delta = finiteNumber(comparison.delta ?? comparison.change);
  if (delta === null) return '';
  const percent = isPercentUnit(unit);
  const body = percent ? `${numberFormat(Math.abs(delta) * 100, 1)}pp` : numberFormat(Math.abs(delta));
  const sign = delta > 0 ? '+' : delta < 0 ? '−' : '±';
  const period = String(comparison.period || comparison.label || '').replace(/-/g, ' ').toLowerCase();
  return `${sign}${body}${period ? ` vs ${period}` : ''}`;
}

function denominatorText(item: AnalyticsRecord) {
  const numerator = finiteNumber(item.numerator);
  const denominator = finiteNumber(item.denominator);
  if (denominator === null) return '';
  return numerator === null ? `of ${numberFormat(denominator, 0)}` : `${numberFormat(numerator, 0)} of ${numberFormat(denominator, 0)}`;
}

const STATES = ['ok', 'warn', 'bad'] as const;

// Only a value that reaches a threshold is classed as warn or bad; a KPI with
// thresholds but no breach is ok.
function stateFromThresholds(value: number, thresholds: AnalyticsRecord) {
  const warn = finiteNumber(thresholds.warn);
  const bad = finiteNumber(thresholds.bad);
  if (bad !== null && value >= bad) return 'bad';
  if (warn !== null && value >= warn) return 'warn';
  return warn !== null || bad !== null ? 'ok' : 'none';
}

export function kpiState(input: unknown) {
  const item = reportFields(input);
  const given = String(item.state || '').toLowerCase();
  if (isCatalogMember(STATES, given)) return given;
  const thresholds = item.thresholds && typeof item.thresholds === 'object' ? item.thresholds : null;
  const value = finiteNumber(item.value);
  if (!thresholds || value === null) return 'none';
  return stateFromThresholds(value, reportFields(thresholds));
}

const STATE_WORDS = Object.freeze({ ok: 'WITHIN LIMIT', warn: 'WATCH', bad: 'OVER LIMIT', none: '' });

function renderKpi(item: AnalyticsRecord) {
  const id = String(item.id || '').toLowerCase();
  const unit = kpiUnit(item, id);
  const value = displayValue(finiteNumber(item.value), unit);
  const unitLabel = unit === 'value' || isPercentUnit(unit) ? '' : unit;
  const delta = deltaText(item, unit);
  const ratio = denominatorText(item);
  const state = kpiState(item);
  const definition = String(item.definition || '');
  const label = item.label || item.id || 'Metric';
  // The tile itself stays number, unit and change. The definition and the real denominator
  // live in the title (hover) and in text only assistive technology reads.
  const detail = [definition, ratio].filter(Boolean).join(' · ');
  return `<li class="analytics-metric admin-kpi panel noise" data-kpi-id="${escapeHtml(item.id || 'metric')}" data-kpi-state="${state}"${detail ? ` title="${escapeHtml(detail)}"` : ''}><span class="t-micro g400 admin-kpi-label">${escapeHtml(label)}</span><span class="admin-kpi-main"><strong class="t-money g100 admin-kpi-value">${escapeHtml(value)}</strong>${unitLabel ? `<span class="t-micro ink-3 admin-kpi-unit">${escapeHtml(unitLabel)}</span>` : ''}</span>${delta ? `<span class="t-micro ink-2 admin-kpi-delta">${escapeHtml(delta)}</span>` : ''}${state !== 'none' ? `<span class="t-micro admin-kpi-flag">${STATE_WORDS[state]}</span>` : ''}${detail ? `<span class="sr-only">${escapeHtml(detail)}</span>` : ''}</li>`;
}

// Contract order first, anything else after, each in the order received.
function orderedKpis(snapshot: unknown) {
  const values = reportFields(reportFields(snapshot).overview).kpis;
  const items = Array.isArray(values) ? values.map(reportFields) : [];
  const rank = (item: AnalyticsRecord) => { const index = OVERVIEW_KPIS.findIndex(entry => entry.id === item.id); return index === -1 ? OVERVIEW_KPIS.length : index; };
  return items.map((item, position) => ({ item, position })).sort((a, b) => rank(a.item) - rank(b.item) || a.position - b.position).map(entry => entry.item).slice(0, OVERVIEW_KPIS.length);
}

export function kpiMarkup(snapshot: unknown) { return orderedKpis(snapshot).map(renderKpi).join(''); }
