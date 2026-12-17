import { formatAdminNumber, reportFields } from './analyticsViewModel.js';
import { finite, formatValue } from './chartMath.js';
import { normalizeChartSpec, preferredChartHeight } from './chartRender.js';
import { mountChart, disposeChart } from './chartMount.js';
import { escapeHtml } from './analyticsKpis.js';

type ValueMap = Readonly<Record<string, unknown>>;

interface ChartPoint {
  label: string;
  value: number | null;
  values?: ValueMap | null;
  series?: string;
  unit: string;
  sampleSize: number | null;
  numerator: number | null;
  denominator: number | null;
}

interface ChartOptions {
  mode?: string;
  title?: string;
  unit?: string;
  seriesName?: string;
  summary?: string;
  variant?: string;
  board?: unknown;
}

interface ChartHost {
  boardTiles(variant: 'standard-40' | 'metro-52'): ReadonlyArray<{ name: string }>;
}

const CHART_ROLES = Object.freeze({
  primary: 'var(--analytics-primary)', comparison: 'var(--analytics-comparison)', human: 'var(--analytics-human)',
  ai: 'var(--analytics-ai)', bot: 'var(--analytics-bot)', positive: 'var(--analytics-positive)',
  negative: 'var(--analytics-negative)', warning: 'var(--analytics-warning)', neutral: 'var(--analytics-neutral)'
});
export const CHART_COLORS = Object.freeze({ ...CHART_ROLES, line: CHART_ROLES.primary, bar: CHART_ROLES.primary, muted: CHART_ROLES.neutral });
// Line, area and bar draw; every other mode is a verified data table only.
const MODES = new Set(['line', 'area', 'bar']);
const MAX_POINTS = 168;

function optionalFinite(value: unknown) { return value === null || value === undefined || value === '' ? null : finite(value); }
function mediaMatches(query: string) { const media = globalThis.matchMedia || globalThis.window?.matchMedia; return typeof media === 'function' && media.call(globalThis, query)?.matches === true; }

function cleanPoints(series: unknown): ChartPoint[] {
  if (!Array.isArray(series)) return [];
  return series.slice(0, MAX_POINTS).map((point: unknown, index) => {
    const source = point && typeof point === 'object' ? reportFields(point) : { value: point };
    const values = source.values && typeof source.values === 'object' && !Array.isArray(source.values) ? reportFields(source.values) : null;
    return {
      label: typeof source.label === 'string' ? source.label.slice(0, 80) : String(index + 1),
      value: finite(source.value ?? source.y), values,
      series: typeof source.series === 'string' ? source.series.slice(0, 40) : '',
      unit: typeof source.unit === 'string' ? source.unit.slice(0, 24) : '',
      sampleSize: optionalFinite(source.sampleSize),
      numerator: optionalFinite(source.numerator),
      denominator: optionalFinite(source.denominator)
    };
  }).filter(point => point.value !== null || point.values);
}

function formatNumber(value: unknown, maximumFractionDigits = 1) {
  const number = finite(value);
  return number === null ? 'N/A' : formatAdminNumber(number, maximumFractionDigits);
}

function metadataColumns(values: readonly ChartPoint[]) {
  return ([
    ['sampleSize', 'Sample'],
    ['numerator', 'Numerator'],
    ['denominator', 'Denominator']
  ] as const).filter(([field]) => values.some(point => point[field] !== null));
}

// One unit across the table moves into the Value header; mixed units keep their own column.
function tableMarkup(title: string, unit: string, values: readonly ChartPoint[]) {
  const metadata = metadataColumns(values);
  const units = [...new Set(values.map(point => point.unit || unit))];
  const single = units.length === 1;
  const columns = single ? ['Label', `Value (${units[0]})`] : ['Label', 'Value', 'Unit'];
  const header = [...columns, ...metadata.map(([, label]) => label)];
  const rows = values.map(point => {
    const value = point.value === null ? 'N/A' : formatValue({ value: point.value, unit: point.unit || unit });
    const unitCell = single ? '' : `<td>${escapeHtml(point.unit || unit)}</td>`;
    const extra = metadata.map(([field]) => `<td>${escapeHtml(point[field] === null ? 'N/A' : formatNumber(point[field], 0))}</td>`).join('');
    return `<tr><th scope="row">${escapeHtml(point.label)}</th><td>${escapeHtml(value)}</td>${unitCell}${extra}</tr>`;
  }).join('');
  return `<table class="analytics-chart-table"><caption>${escapeHtml(title)} data table</caption><thead><tr>${header.map(column => `<th scope="col">${escapeHtml(column)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
}

// The verified table is part of every chart. It is read out to assistive technology but not drawn
// beside the chart (the chart is the picture); a mode with no drawing shows its table instead.
function dataRegionMarkup(title: string, id: string, table: string, visible = false) {
  if (!visible) return `<div class="analytics-chart-data sr-only" id="${escapeHtml(id)}">${table}</div>`;
  return `<div class="analytics-chart-data" data-scroll-cue data-overflow="false" id="${escapeHtml(id)}" tabindex="0" role="region" aria-label="Scrollable data table for ${escapeHtml(title)}">${table}</div>`;
}

function listenForMediaChange(media: MediaQueryList, handler: (event: MediaQueryListEvent) => void) {
  if (typeof media?.addEventListener === 'function') {
    media.addEventListener('change', handler);
    return () => media.removeEventListener?.('change', handler);
  }
  if (typeof media?.addListener !== 'function') return;
  media.addListener(handler);
  return () => media.removeListener?.(handler);
}

// The data table stays visible. Changing the OS preference only updates the figure marker.
function bindForcedColors(container: Element, preferenceCleanups: WeakMap<Element, () => void>) {
  const mediaFactory = globalThis.matchMedia || globalThis.window?.matchMedia;
  if (typeof mediaFactory !== 'function') return;
  const media = mediaFactory.call(globalThis, '(forced-colors: active)');
  const cleanup = listenForMediaChange(media, event => {
    const forced = event?.matches ?? media.matches;
    container.querySelector?.('.analytics-chart')?.setAttribute?.('data-forced-colors', forced ? 'active' : 'off');
  });
  if (cleanup) preferenceCleanups.set(container, cleanup);
}

// Values measured in different units never share an axis: one small chart per unit.
function chartGroups(values: readonly ChartPoint[], mode: string, options: ChartOptions) {
  const groups = new Map<string, ChartPoint[]>();
  values.forEach(point => {
    const unit = point.unit || options.unit || 'value';
    const group = groups.get(unit);
    if (group) group.push(point); else groups.set(unit, [point]);
  });
  return [...groups].map(([unit, points]) => {
    const keys = [...new Set(points.flatMap(point => (point.values ? Object.keys(point.values) : [])))].slice(0, 6);
    const series = keys.length
      ? keys.map(key => ({ id: key, name: key, values: points.map(point => finite(point.values?.[key])) }))
      : [{ id: 'value', name: options.seriesName || 'Verified', values: points.map(point => point.value) }];
    return { unit, input: { kind: mode, unit, labels: points.map(point => point.label), series } };
  });
}

// Each unit's chart shares the height in proportion to its categories, so a three-bar chart is not
// stretched as tall as a seven-bar one.
function engineMarkup(groups: ReturnType<typeof chartGroups>, mode: string) {
  return groups.map((group, index) => {
    const height = preferredChartHeight(normalizeChartSpec({ ...group.input, kind: mode }));
    const weight = Math.max(1, group.input.labels.length);
    const style = ` style="--analytics-chart-weight:${weight}${height === 240 ? '' : `;--analytics-chart-height:${height}px`}"`;
    const caption = groups.length > 1 ? `<p class="t-micro ink-3 analytics-chart-group">UNIT ${escapeHtml(group.unit)}</p>` : '';
    return `${caption}<div class="analytics-chart-engine" data-chart-group="${index}"${style}></div>`;
  }).join('');
}

interface FigureMarkupInput {
  readonly values: ChartPoint[];
  readonly options: ChartOptions;
  readonly mode: string;
  readonly tableId: string;
  readonly forcedColors: boolean;
  readonly labelledBy?: string | null;
}

function figureMarkup({ values, options, mode, tableId, forcedColors, labelledBy }: FigureMarkupInput) {
  const title = options.title || 'Analytics series';
  const unit = options.unit || 'value';
  const summaryId = `${tableId}-summary`;
  const captionId = labelledBy && /^[A-Za-z][A-Za-z0-9_-]*$/.test(labelledBy) ? ` id="${escapeHtml(labelledBy)}"` : '';
  const units = [...new Set(values.map(point => point.unit || unit))];
  const summaryUnit = units.length > 1 ? 'MULTIPLE UNITS' : units[0] || unit;
  const groups = MODES.has(mode) ? chartGroups(values, mode, options) : [];
  const plot = `<div class="analytics-chart-plot">${engineMarkup(groups, mode)}<p id="${escapeHtml(summaryId)}" class="sr-only analytics-chart-summary">${escapeHtml(options.summary || 'VERIFIED SERIES')} · UNIT ${escapeHtml(summaryUnit)} · POINTS ${values.length}</p></div>`;
  const markup = `<figure class="analytics-chart" data-chart-mode="${escapeHtml(mode)}" data-forced-colors="${forcedColors ? 'active' : 'off'}"><figcaption${captionId}>${escapeHtml(title)}</figcaption><div class="analytics-chart-split">${plot}${dataRegionMarkup(title, tableId, tableMarkup(title, unit, values), !MODES.has(mode))}</div></figure>`;
  return { title, groups, summaryId, markup };
}

interface BoardMetricTile {
  readonly index: number;
  readonly label: string;
  readonly value: number | null;
  readonly unit: string;
  readonly sampleSize: number | null;
  readonly numerator: number | null;
  readonly denominator: number | null;
}

function explicitBoardTile(input: readonly unknown[], index: number) {
  return input.find(entry => {
    const fields = reportFields(entry);
    return fields.index === index || fields.i === index;
  });
}

function boardMetricTile(tile: { readonly name: string }, index: number, candidateValue: unknown, metric: unknown): BoardMetricTile {
  const candidate = reportFields(candidateValue);
  return {
    index,
    label: String(candidate.label ?? candidate.name ?? tile.name).slice(0, 80),
    value: finite(candidate.value ?? candidate.metric ?? metric),
    unit: typeof candidate.unit === 'string' ? candidate.unit.slice(0, 24) : 'metric',
    sampleSize: optionalFinite(candidate.sampleSize),
    numerator: optionalFinite(candidate.numerator),
    denominator: optionalFinite(candidate.denominator)
  };
}

function boardMetricTiles(board: unknown, options: ChartOptions, boardTiles: ChartHost['boardTiles']) {
  const source = reportFields(board);
  const variant = String(source.variant || options.variant || 'standard-40').toLowerCase();
  const topology = boardTiles(variant === 'metro-52' ? 'metro-52' : 'standard-40');
  const input: readonly unknown[] = Array.isArray(source.tiles) ? source.tiles : Array.isArray(board) ? board : topology;
  const metrics = source.metrics as Record<number, unknown> | null | undefined;
  const tiles = topology.map((tile, index) => {
    const explicit = explicitBoardTile(input, index);
    return boardMetricTile(tile, index, explicit || input[index], metrics?.[index]);
  });
  return { variant, tiles };
}

function boardMetricMarkup(title: string, tiles: readonly BoardMetricTile[], tableId: string, forcedColors: boolean) {
  const points = tiles.map(tile => ({ label: `${tile.index} · ${tile.label}`, value: tile.value, unit: tile.unit, sampleSize: tile.sampleSize, numerator: tile.numerator, denominator: tile.denominator }));
  const summaryId = `${tableId}-summary`;
  const table = dataRegionMarkup(title, tableId, tableMarkup(title, 'metric', points), true);
  const populated = tiles.filter(tile => tile.value !== null).length;
  const markup = `<figure class="analytics-chart analytics-board-map" data-forced-colors="${forcedColors ? 'active' : 'off'}"><figcaption>${escapeHtml(title)}</figcaption><p id="${escapeHtml(summaryId)}" class="t-micro ink-3 analytics-chart-summary">ASSOCIATION, NOT CAUSATION · POINTS ${tiles.length} · POPULATED ${populated}</p>${table}</figure>`;
  return { markup };
}

export function createAnalyticsCharts({ boardTiles }: ChartHost) {
  let chartSequence = 0;
  const preferenceCleanups = new WeakMap<Element, () => void>();

  function disposeAnalyticsChart(target?: Element | null) {
    if (!target) return;
    const owner = target.matches?.('[data-analytics-chart]') ? target : target.closest?.('[data-analytics-chart]') || target;
    preferenceCleanups.get(owner)?.();
    preferenceCleanups.delete(owner);
    if (target.matches?.('.analytics-chart-engine')) disposeChart(target);
    owner.querySelectorAll?.('.analytics-chart-engine').forEach(disposeChart);
  }

  function renderFigure(container: HTMLElement, values: ChartPoint[], options: ChartOptions, mode: string) {
    disposeAnalyticsChart(container);
    const forcedColors = mediaMatches('(forced-colors: active)');
    const tableId = `analytics-chart-table-${++chartSequence}`;
    const labelledBy = container.getAttribute?.('aria-labelledby');
    const figure = figureMarkup({ values, options, mode, tableId, forcedColors, labelledBy });
    container.setAttribute?.('aria-label', figure.title);
    container.innerHTML = figure.markup;
    container.querySelectorAll?.<HTMLElement>('.analytics-chart-engine').forEach((engine, index) => {
      const group = figure.groups[index];
      if (!group) return;
      const label = figure.groups.length > 1 ? `${figure.title}, ${group.unit}` : figure.title;
      mountChart(engine, { ...group.input, title: label }, { label, describedBy: figure.summaryId });
    });
    bindForcedColors(container, preferenceCleanups);
    return container.firstElementChild;
  }

  function renderAnalyticsChart(container: HTMLElement | null, series: unknown, options: ChartOptions = {}) {
    const mode = String(options.mode || 'line').toLowerCase();
    if (mode === 'board') return renderBoardMetricMap(container, options.board || series, options);
    const values = cleanPoints(series);
    if (!container || typeof document === 'undefined') return { values, table: true };
    return renderFigure(container, values, options, mode);
  }

  function renderBoardMetricMap(container: HTMLElement | null, board: unknown, options: ChartOptions = {}) {
    if (container) disposeAnalyticsChart(container);
    const { variant, tiles } = boardMetricTiles(board, options, boardTiles);
    if (!container || typeof document === 'undefined') return { tiles, table: true };
    const title = options.title || `${variant.toUpperCase()} board metric`;
    const tableId = `analytics-chart-table-${++chartSequence}`;
    const forcedColors = mediaMatches('(forced-colors: active)');
    const figure = boardMetricMarkup(title, tiles, tableId, forcedColors);
    container.setAttribute?.('aria-label', title);
    container.innerHTML = figure.markup;
    return { tiles, element: container.firstElementChild };
  }

  return { renderAnalyticsChart, renderBoardMetricMap, disposeAnalyticsChart };
}
