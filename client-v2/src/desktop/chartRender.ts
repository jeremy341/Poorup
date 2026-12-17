// CHART RENDER: pure spec, then geometry, then SVG string. One renderer for line, area and
// bar charts, plus sparklines. Styling lives in pc-* CSS classes, so themes and forced-colors
// apply with no color lookups here. Series differ by tone and dash pattern, markers by shape and label.
import {
  finite, clamp, niceScale, naturalLimits, barDomain, linearScale, visibleLabelIndices, truncateLabel, unitKind, formatTick, formatValue,
} from "./chartMath.js";

const KINDS = ["line", "area", "bar"] as const;
const TONES = ["primary", "comparison", "ai", "warning", "bot", "positive"] as const;
const DASHES = ["", "7 4", "2 3", "9 3 2 3", "4 4", "1 3"] as const;
const MARKER_KINDS = ["event", "buy", "sell", "note"] as const;
const MAX_SERIES = 6;
export const MAX_CHART_POINTS = 168;
const PAD = { top: 12, right: 16, bottom: 28, left: 44 };
const CHAR = 7.2;

type ChartRecord = Record<string, unknown>;
type ChartKind = typeof KINDS[number];
type ChartTone = typeof TONES[number];
type MarkerKind = typeof MARKER_KINDS[number];
type ChartValue = number | null;
type Point = { x: number; y: number };

interface SeriesInput {
  id: string;
  name: string;
  tone: ChartTone;
  raw: ChartValue[];
}

interface ChartMarker {
  index: number;
  kind: MarkerKind;
  label: string;
  series: number;
}

interface ChartBar extends Point {
  i: number;
  s: number;
  tone: ChartTone;
  value: number;
  w: number;
  h: number;
}

function fields(value: unknown): ChartRecord {
  return value && typeof value === "object" ? value as ChartRecord : {};
}

function member<T extends string>(choices: readonly T[], value: unknown): value is T {
  return choices.some(choice => choice === value);
}

const ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
function esc(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, character => ESCAPES[character] ?? character);
}

function r(value: number) {
  return Math.round(value * 100) / 100;
}

/* ---------- normalising ---------- */

/**
 * Accepts `{ kind, labels, series: [{ id, name, tone, values }], unit, title, markers, baseline, orientation }`
 * and returns a clamped, finite-only spec. `values[i]` lines up with `labels[i]`; null leaves a gap.
 */
function normalizeSeriesList(input: ChartRecord, labels: readonly string[]): SeriesInput[] {
  return (Array.isArray(input.series) ? input.series : []).slice(0, MAX_SERIES).map((value: unknown, index) => {
    const entry = fields(value);
    const values = entry.values as Record<number, unknown> | null | undefined;
    return {
      id: String(entry.id ?? `s${index}`).slice(0, 40),
      name: String(entry.name ?? `Series ${index + 1}`).slice(0, 40),
      tone: member(TONES, entry.tone) ? entry.tone : TONES[index % TONES.length]!,
      raw: labels.map((_, position) => finite(values?.[position])),
    };
  });
}

// A 0..1 share is drawn as 0..100% so ticks, bars and tables read the same.
function displayScale({ unit, rawSeries }: { readonly unit: string; readonly rawSeries: readonly SeriesInput[] }) {
  const shares = rawSeries.length && rawSeries.every(series => series.raw.every(value => value === null || Math.abs(value) <= 1));
  return unitKind(unit) === "percent" && shares ? 100 : 1;
}

function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function normalizeMarker({ value, labelCount, maxSeriesIndex }: { value: unknown; labelCount: number; maxSeriesIndex: number }): ChartMarker | null {
  const marker = fields(value);
  const index = marker.index;
  if (!isInteger(index) || index < 0 || index >= labelCount) return null;
  return {
    index,
    kind: member(MARKER_KINDS, marker.kind) ? marker.kind : "note",
    label: String(marker.label ?? "").slice(0, 60),
    series: clamp(isInteger(marker.series) ? marker.series : 0, { low: 0, high: maxSeriesIndex }),
  };
}

function normalizeMarkers({ input, labelCount, seriesCount }: { input: ChartRecord; labelCount: number; seriesCount: number }): ChartMarker[] {
  const markers: ChartMarker[] = [];
  if (!Array.isArray(input.markers)) return markers;
  const maxSeriesIndex = Math.max(0, seriesCount - 1);
  for (const value of input.markers) {
    const marker = normalizeMarker({ value, labelCount, maxSeriesIndex });
    if (!marker) continue;
    markers.push(marker);
    if (markers.length >= 60) break;
  }
  return markers;
}

export function normalizeChartSpec(value: unknown = {}) {
  const input = fields(value);
  const kind = member(KINDS, input.kind) ? input.kind : "line";
  const labels = (Array.isArray(input.labels) ? input.labels : []).slice(0, MAX_CHART_POINTS).map(label => String(label ?? "").slice(0, 80));
  const unit = String(input.unit || "value").slice(0, 24);
  const rawSeries = normalizeSeriesList(input, labels);
  const scale = displayScale({ unit, rawSeries });
  const series = rawSeries.map(entry => ({ ...entry, values: entry.raw.map(value => (value === null ? null : value * scale)) }));
  const markers = normalizeMarkers({ input, labelCount: labels.length, seriesCount: series.length });
  return {
    kind,
    title: String(input.title || "Chart").slice(0, 120),
    unit,
    labels,
    series,
    markers,
    scale,
    baseline: input.baseline === "zero" || input.baseline === "auto" ? input.baseline : (kind === "line" ? "auto" : "zero"),
    orientation: input.orientation === "horizontal" || input.orientation === "vertical" ? input.orientation : "auto",
    showValues: input.showValues !== false,
  } as const;
}

export type ChartSpec = ReturnType<typeof normalizeChartSpec>;

export function isHorizontal(spec: ChartSpec) {
  if (spec.kind !== "bar") return false;
  if (spec.orientation !== "auto") return spec.orientation === "horizontal";
  return spec.labels.length > 6 || Math.max(0, ...spec.labels.map(label => label.length)) > 9;
}

/** Height that gives each horizontal bar a readable row; everything else uses a fixed plot height. */
export function preferredChartHeight(spec: ChartSpec) {
  if (!isHorizontal(spec)) return 240;
  const row = 24 + 14 * Math.max(0, spec.series.length - 1);
  return clamp(64 + spec.labels.length * row, { low: 150, high: 540 });
}

/* ---------- layout ---------- */

function axisLeft({ ticks, unit }: { readonly ticks: readonly number[]; readonly unit: string }) {
  return clamp(Math.max(1, ...ticks.map(value => formatTick({ value, unit }).length)) * CHAR + 16, { low: 34, high: 76 });
}

function legendEntries({ spec, startX }: { readonly spec: ChartSpec; readonly startX: number }) {
  if (spec.series.length < 2) return [];
  let x = startX;
  return spec.series.map((series, index) => {
    const entry = { x, y: 6, name: series.name, tone: series.tone, dash: DASHES[index % DASHES.length] };
    x += 26 + series.name.length * CHAR + 16;
    return entry;
  });
}

function segmentsOf(values: readonly ChartValue[], xs: readonly number[], yAt: (value: number) => number) {
  const segments: Point[][] = [];
  let current: Point[] = [];
  values.forEach((value, index) => {
    if (value === null) {
      if (current.length) segments.push(current);
      current = [];
    } else current.push({ x: xs[index]!, y: yAt(value) });
  });
  if (current.length) segments.push(current);
  return segments;
}

const linePath = (points: readonly Point[]) => `M${points.map(point => `${r(point.x)} ${r(point.y)}`).join(" L")}`;
const areaPath = (points: readonly Point[], { baselineY }: { readonly baselineY: number }) => `${linePath(points)} L${r(points[points.length - 1]!.x)} ${r(baselineY)} L${r(points[0]!.x)} ${r(baselineY)} Z`;

function layoutLines({ spec, width, height, kind }: { readonly spec: ChartSpec; readonly width: number; readonly height: number; readonly kind: Exclude<ChartKind, "bar"> }) {
  const values = spec.series.flatMap(series => series.values);
  const scale = niceScale(values, { zero: spec.baseline === "zero", pad: 0.1, targetTicks: height < 180 ? 3 : 5, ...naturalLimits({ values, unit: spec.unit }) });
  const left = axisLeft({ ticks: scale.ticks, unit: spec.unit });
  const legend = legendEntries({ spec, startX: left });
  const top = PAD.top + (legend.length ? 22 : 0);
  const plot = { x: left, y: top, w: width - left - PAD.right, h: height - top - PAD.bottom };
  const inset = 8;
  const count = spec.labels.length;
  const xs = spec.labels.map((_, index) => (count === 1 ? plot.x + plot.w / 2 : plot.x + inset + (index / (count - 1)) * (plot.w - inset * 2)));
  const yAt = linearScale({ domain: [scale.min, scale.max], range: [plot.y + plot.h, plot.y] });
  const baselineY = yAt(clamp(0, { low: scale.min, high: scale.max }));
  const slot = count > 1 ? (plot.w - inset * 2) / (count - 1) : plot.w;
  const lines = spec.series.map((series, index) => {
    const segments = segmentsOf(series.values, xs, yAt);
    return {
      id: series.id, name: series.name, tone: series.tone, dash: DASHES[index % DASHES.length],
      d: segments.map(linePath).join(" "),
      area: spec.kind === "area" ? segments.map(segment => areaPath(segment, { baselineY })).join(" ") : "",
      points: series.values.map((value, position) => (value === null ? null : { i: position, x: xs[position]!, y: yAt(value) })),
    };
  });
  const markers = spec.markers.map(marker => {
    const value = spec.series[marker.series]?.values[marker.index];
    return value === null || value === undefined ? null : { ...marker, x: xs[marker.index]!, y: yAt(value) };
  }).filter(marker => marker !== null);
  return {
    kind, width, height, plot, scale, axis: "x", xs, baselineY, lines, markers, legend,
    dots: count <= 40 ? "all" : "last",
    yTicks: scale.ticks.map(value => ({ pos: yAt(value), label: formatTick({ value, unit: spec.unit }) })),
    xTicks: visibleLabelIndices(spec.labels, { slotWidth: slot }).map(index => ({ pos: xs[index]!, label: spec.labels[index], index })),
  } as const;
}

function layoutVerticalBars({ spec, width, height }: { readonly spec: ChartSpec; readonly width: number; readonly height: number }) {
  const values = spec.series.flatMap(series => series.values);
  const domain = barDomain({ values, unit: spec.unit });
  const scale = niceScale(values, { zero: true, targetTicks: height < 180 ? 3 : 5, domain });
  const left = axisLeft({ ticks: scale.ticks, unit: spec.unit });
  const legend = legendEntries({ spec, startX: left });
  const top = PAD.top + (legend.length ? 22 : 0) + 8;
  const plot = { x: left, y: top, w: width - left - PAD.right, h: height - top - PAD.bottom };
  const count = spec.labels.length;
  const slot = plot.w / count;
  const groupW = Math.min(slot * 0.7, 64 * spec.series.length);
  const barW = groupW / spec.series.length;
  const yAt = linearScale({ domain: [scale.min, scale.max], range: [plot.y + plot.h, plot.y] });
  const zeroY = yAt(0);
  const xs = spec.labels.map((_, index) => plot.x + slot * (index + 0.5));
  const bars: ChartBar[] = [];
  spec.series.forEach((series, seriesIndex) => series.values.forEach((value, index) => {
    if (value === null) return;
    const y = yAt(value);
    bars.push({
      i: index, s: seriesIndex, tone: series.tone, value,
      x: xs[index]! - groupW / 2 + seriesIndex * barW, y: Math.min(y, zeroY),
      w: Math.max(1, barW - (spec.series.length > 1 ? 2 : 0)), h: Math.max(1, Math.abs(y - zeroY)),
    });
  }));
  const withValues = spec.showValues && bars.length <= 14 && barW >= 18;
  const shown = visibleLabelIndices(spec.labels, { slotWidth: slot });
  const every = shown.length > 1 ? shown[1]! - shown[0]! : 1;
  const maxChars = Math.max(3, Math.floor((slot * every - 6) / CHAR));
  return {
    kind: "bar", horizontal: false, width, height, plot, scale, axis: "x", xs, legend, bars, zeroPos: zeroY,
    valueLabels: withValues ? bars.map(bar => ({ x: bar.x + bar.w / 2, y: bar.value >= 0 ? bar.y - 4 : bar.y + bar.h + 11, text: formatTick({ value: bar.value, unit: spec.unit }) })) : [],
    yTicks: scale.ticks.map(value => ({ pos: yAt(value), label: formatTick({ value, unit: spec.unit }) })),
    xTicks: shown.map(index => ({ pos: xs[index]!, label: truncateLabel(spec.labels[index], { maxChars }), index })),
  } as const;
}

function layoutHorizontalBars({ spec, width, height }: { readonly spec: ChartSpec; readonly width: number; readonly height: number }) {
  const values = spec.series.flatMap(series => series.values);
  const domain = barDomain({ values, unit: spec.unit });
  const scale = niceScale(values, { zero: true, targetTicks: domain ? 5 : 4, domain });
  const labelW = clamp(Math.max(1, ...spec.labels.map(label => label.length)) * CHAR + 14, { low: 56, high: width * 0.4 });
  const maxChars = Math.floor((labelW - 12) / CHAR);
  const legend = legendEntries({ spec, startX: labelW });
  const top = PAD.top + (legend.length ? 22 : 0);
  const valueRoom = spec.showValues ? 44 : 8;
  const plot = { x: labelW, y: top, w: Math.max(40, width - labelW - PAD.right - valueRoom), h: height - top - 24 };
  const count = spec.labels.length;
  const slot = plot.h / count;
  const groupH = Math.min(slot * 0.7, 26 * spec.series.length);
  const barH = groupH / spec.series.length;
  const xAt = linearScale({ domain: [scale.min, scale.max], range: [plot.x, plot.x + plot.w] });
  const zeroX = xAt(0);
  const ys = spec.labels.map((_, index) => plot.y + slot * (index + 0.5));
  const bars: ChartBar[] = [];
  spec.series.forEach((series, seriesIndex) => series.values.forEach((value, index) => {
    if (value === null) return;
    const x = xAt(value);
    bars.push({
      i: index, s: seriesIndex, tone: series.tone, value,
      x: Math.min(x, zeroX), y: ys[index]! - groupH / 2 + seriesIndex * barH,
      w: Math.max(1, Math.abs(x - zeroX)), h: Math.max(1, barH - (spec.series.length > 1 ? 2 : 0)),
    });
  }));
  return {
    kind: "bar", horizontal: true, width, height, plot, scale, axis: "y", ys, legend, bars, zeroPos: zeroX,
    valueLabels: spec.showValues ? bars.map(bar => (bar.value >= 0
      ? { x: bar.x + bar.w + 5, y: bar.y + bar.h / 2 + 3.5, anchor: "start", text: formatTick({ value: bar.value, unit: spec.unit }) }
      : { x: bar.x - 5, y: bar.y + bar.h / 2 + 3.5, anchor: "end", text: formatTick({ value: bar.value, unit: spec.unit }) })) : [],
    rowLabels: spec.labels.map((label, index) => ({ y: ys[index]! + 3.5, text: truncateLabel(label, { maxChars }), full: label })),
    xTicks: scale.ticks.map(value => ({ pos: xAt(value), label: formatTick({ value, unit: spec.unit }) })),
  } as const;
}

export function layoutChart(spec: ChartSpec, { width = 360, height = 240 } = {}) {
  const w = Math.max(160, Math.round(width));
  const h = Math.max(120, Math.round(height));
  if (!spec.labels.length || !spec.series.length) return { kind: spec.kind, width: w, height: h, empty: true, axis: "x", xs: [], legend: [] } as const;
  if (spec.kind === "bar") return isHorizontal(spec) ? layoutHorizontalBars({ spec, width: w, height: h }) : layoutVerticalBars({ spec, width: w, height: h });
  return layoutLines({ spec, width: w, height: h, kind: spec.kind });
}

export type ChartLayout = ReturnType<typeof layoutChart>;
type PopulatedLayout = Exclude<ChartLayout, { readonly empty: true }>;

/** Index of the category nearest a pixel position along the chart's category axis. */
type NearestIndexArgs = [model: ChartLayout, point: Point] | [model: ChartLayout, x: number, y: number];

export function nearestIndex(...args: NearestIndexArgs) {
  const [model, pointOrX, positionalY] = args;
  const { x, y } = typeof pointOrX === "number" ? { x: pointOrX, y: positionalY as number } : pointOrX;
  const positions = model.axis === "y" ? model.ys : model.xs;
  if (!positions?.length) return -1;
  const target = model.axis === "y" ? y : x;
  let best = 0;
  positions.forEach((position, index) => {
    if (Math.abs(position - target) < Math.abs(positions[best]! - target)) best = index;
  });
  return best;
}

/* ---------- svg ---------- */

function pointTitle(spec: ChartSpec, { seriesIndex, index }: { readonly seriesIndex: number; readonly index: number }) {
  const series = spec.series[seriesIndex]!;
  return `${spec.labels[index]} · ${series.name}: ${formatValue({ value: series.raw[index], unit: spec.unit })}`;
}

function gridMarkup(model: PopulatedLayout) {
  const { plot } = model;
  if (model.kind === "bar" && model.horizontal) {
    return `<g class="pc-grid">${model.xTicks.map(tick => `<line x1="${r(tick.pos)}" y1="${r(plot.y)}" x2="${r(tick.pos)}" y2="${r(plot.y + plot.h)}"/>`).join("")}</g>`
      + `<g class="pc-axis"><line x1="${r(model.zeroPos)}" y1="${r(plot.y)}" x2="${r(model.zeroPos)}" y2="${r(plot.y + plot.h)}"/></g>`
      + `<g class="pc-ticks">${model.xTicks.map(tick => `<text x="${r(tick.pos)}" y="${r(plot.y + plot.h + 14)}" text-anchor="middle">${esc(tick.label)}</text>`).join("")}${model.rowLabels.map(row => `<text class="pc-cat" x="${r(plot.x - 8)}" y="${r(row.y)}" text-anchor="end">${esc(row.text)}<title>${esc(row.full)}</title></text>`).join("")}</g>`;
  }
  const zeroY = model.kind === "bar" ? model.zeroPos : model.baselineY;
  return `<g class="pc-grid">${model.yTicks.map(tick => `<line x1="${r(plot.x)}" y1="${r(tick.pos)}" x2="${r(plot.x + plot.w)}" y2="${r(tick.pos)}"/>`).join("")}</g>`
    + `<g class="pc-axis"><line x1="${r(plot.x)}" y1="${r(plot.y)}" x2="${r(plot.x)}" y2="${r(plot.y + plot.h)}"/><line x1="${r(plot.x)}" y1="${r(zeroY)}" x2="${r(plot.x + plot.w)}" y2="${r(zeroY)}"/></g>`
    + `<g class="pc-ticks">${model.yTicks.map(tick => `<text x="${r(plot.x - 6)}" y="${r(tick.pos + 3.5)}" text-anchor="end">${esc(tick.label)}</text>`).join("")}${model.xTicks.map(tick => `<text class="pc-cat" x="${r(tick.pos)}" y="${r(plot.y + plot.h + 16)}" text-anchor="middle">${esc(tick.label)}</text>`).join("")}</g>`;
}

function legendMarkup(model: PopulatedLayout) {
  if (!model.legend.length) return "";
  return `<g class="pc-legend">${model.legend.map(entry => `<g class="pc-tone-${entry.tone}" transform="translate(${r(entry.x)} ${entry.y})"><line class="pc-legend-swatch" x1="0" y1="6" x2="20" y2="6"${entry.dash ? ` stroke-dasharray="${entry.dash}"` : ""}/><text x="26" y="10">${esc(entry.name)}</text></g>`).join("")}</g>`;
}

function markerShape(marker: ChartMarker & Point) {
  const { x, y } = marker;
  if (marker.kind === "buy") return `M${r(x)} ${r(y - 7)} L${r(x + 6)} ${r(y + 4)} L${r(x - 6)} ${r(y + 4)} Z`;
  if (marker.kind === "sell") return `M${r(x)} ${r(y + 7)} L${r(x + 6)} ${r(y - 4)} L${r(x - 6)} ${r(y - 4)} Z`;
  return `M${r(x)} ${r(y - 7)} L${r(x + 7)} ${r(y)} L${r(x)} ${r(y + 7)} L${r(x - 7)} ${r(y)} Z`;
}

function seriesMarkup(model: PopulatedLayout, spec: ChartSpec) {
  if (model.kind === "bar") {
    const bars = model.bars.map(bar => `<rect class="pc-bar pc-tone-${bar.tone}" data-i="${bar.i}" data-s="${bar.s}" x="${r(bar.x)}" y="${r(bar.y)}" width="${r(bar.w)}" height="${r(bar.h)}"><title>${esc(pointTitle(spec, { seriesIndex: bar.s, index: bar.i }))}</title></rect>`).join("");
    const values = model.valueLabels.map(label => `<text x="${r(label.x)}" y="${r(label.y)}" text-anchor="${("anchor" in label && label.anchor) || "middle"}">${esc(label.text)}</text>`).join("");
    return `<g class="pc-bars">${bars}</g><g class="pc-values">${values}</g>`;
  }
  const parts = model.lines.map((line, index) => {
    const dots = model.dots === "all" ? line.points.filter(point => point !== null) : [...line.points].reverse().filter(point => point !== null).slice(0, 1);
    const area = line.area ? `<path class="pc-area" d="${line.area}"/>` : "";
    const path = line.d ? `<path class="pc-line" d="${line.d}"${line.dash ? ` stroke-dasharray="${line.dash}"` : ""}/>` : "";
    const squares = dots.map(point => `<rect class="pc-dot" data-i="${point.i}" x="${r(point.x - 3)}" y="${r(point.y - 3)}" width="6" height="6"><title>${esc(pointTitle(spec, { seriesIndex: index, index: point.i }))}</title></rect>`).join("");
    return `<g class="pc-series pc-tone-${line.tone}">${area}${path}${squares}</g>`;
  }).join("");
  const markers = model.markers.map(marker => `<g class="pc-marker pc-marker-${marker.kind}" data-i="${marker.index}"><path d="${markerShape(marker)}"/><title>${esc(`${spec.labels[marker.index]} · ${marker.label || marker.kind}`)}</title></g>`).join("");
  return `${parts}<g class="pc-markers">${markers}</g>`;
}

/** The complete `<svg>` for a laid-out chart. `label` names it for assistive tech. */
export function chartSVG(model: ChartLayout, spec: ChartSpec, { label = "", describedBy = "" } = {}) {
  const described = describedBy ? ` aria-describedby="${esc(describedBy)}"` : "";
  const open = `<svg class="pc-svg pc-kind-${model.kind}" viewBox="0 0 ${model.width} ${model.height}" width="${model.width}" height="${model.height}" role="img" aria-label="${esc(label || spec.title)}"${described} focusable="false">`;
  if ("empty" in model) return `${open}<text class="pc-empty" x="${r(model.width / 2)}" y="${r(model.height / 2)}" text-anchor="middle">NO DATA</text></svg>`;
  return `${open}${gridMarkup(model)}${legendMarkup(model)}${seriesMarkup(model, spec)}<g class="pc-hover"></g></svg>`;
}

/** Markup for the hover/keyboard readout at category `index`: crosshair, point rings and a value box. */
// Where the readout is anchored: over the point for a column chart, over the row for a bar chart.
function hoverAnchor(model: PopulatedLayout, { index }: { readonly index: number }) {
  const yAxis = model.axis === "y";
  return {
    x: yAxis ? model.plot.x + model.plot.w / 2 : model.xs[index]!,
    y: yAxis ? model.ys[index]! : model.plot.y + 4,
  };
}

// The readout box beside the anchor, flipped to the left near the right edge and kept inside the chart.
function hoverBox({ model, lines, anchor }: { readonly model: PopulatedLayout; readonly lines: readonly string[]; readonly anchor: Point }) {
  const boxW = Math.max(...lines.map(line => line.length)) * CHAR + 16;
  const boxH = lines.length * 14 + 10;
  const flip = anchor.x + 14 + boxW > model.width - 4;
  const boxX = clamp(flip ? anchor.x - 14 - boxW : anchor.x + 14, { low: 4, high: model.width - boxW - 4 });
  const boxY = clamp(model.axis === "y" ? anchor.y - boxH / 2 : anchor.y, { low: 4, high: model.height - boxH - 4 });
  return { x: boxX, y: boxY, w: boxW, h: boxH };
}

// The vertical cursor and the rings on each series at this index. Only line charts on a column axis get them.
function hoverCursorMarkup({ model, index, anchorX }: { readonly model: PopulatedLayout; readonly index: number; readonly anchorX: number }) {
  if (model.axis !== "x" || model.kind === "bar") return "";
  return `<line class="pc-cursor" x1="${r(anchorX)}" y1="${r(model.plot.y)}" x2="${r(anchorX)}" y2="${r(model.plot.y + model.plot.h)}"/>`
    + model.lines.map(line => {
      const point = line.points[index];
      return point ? `<rect class="pc-ring pc-tone-${line.tone}" x="${r(point.x - 5)}" y="${r(point.y - 5)}" width="10" height="10"/>` : "";
    }).join("");
}

export function hoverMarkup(model: ChartLayout, spec: ChartSpec, index: number) {
  if ("empty" in model || index < 0 || index >= spec.labels.length) return "";
  const lines = [spec.labels[index]!, ...spec.series.map(series => (spec.series.length > 1 ? `${series.name}: ` : "") + formatValue({ value: series.raw[index], unit: spec.unit }))];
  spec.markers.filter(marker => marker.index === index && marker.label).forEach(marker => lines.push(marker.label));
  const anchor = hoverAnchor(model, { index });
  const box = hoverBox({ model, lines, anchor });
  const cursor = hoverCursorMarkup({ model, index, anchorX: anchor.x });
  const text = lines.map((line, row) => `<text x="${r(box.x + 8)}" y="${r(box.y + 14 + row * 14)}">${esc(line)}</text>`).join("");
  return `${cursor}<g class="pc-readout"><rect x="${r(box.x)}" y="${r(box.y)}" width="${r(box.w)}" height="${r(box.h)}"/>${text}</g>`;
}

/** Plain-text equivalent of the readout, for the live region. */
export function readoutText(spec: ChartSpec, index: number) {
  if (index < 0 || index >= spec.labels.length) return "";
  const values = spec.series.map(series => `${spec.series.length > 1 ? `${series.name} ` : ""}${formatValue({ value: series.raw[index], unit: spec.unit })}`);
  const notes = spec.markers.filter(marker => marker.index === index && marker.label).map(marker => marker.label);
  return [spec.labels[index], ...values, ...notes].join(", ");
}

/** One-call convenience used by tests and server-less callers. */
export function chartMarkup(input: unknown, { width = 360, height, label = "", describedBy = "" }: { width?: number; height?: number; label?: string; describedBy?: string } = {}) {
  const spec = normalizeChartSpec(input);
  const model = layoutChart(spec, { width, height: height || preferredChartHeight(spec) });
  return chartSVG(model, spec, { label, describedBy });
}

/** A label-free trend line for dense rows (history strip, rankings). */
export function sparklineSVG(values: unknown, { width = 96, height = 24, tone = "primary", label = "" } = {}) {
  const numbers = (Array.isArray(values) ? values : []).map(finite);
  const present = numbers.filter(value => value !== null);
  const w = Math.max(24, Math.round(width));
  const h = Math.max(12, Math.round(height));
  const open = `<svg class="pc-spark pc-tone-${member(TONES, tone) ? tone : "primary"}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label || "Trend")}" focusable="false">`;
  if (present.length < 2) return `${open}</svg>`;
  const low = Math.min(...present);
  const high = Math.max(...present);
  const inset = 3;
  const yAt = linearScale({ domain: [low === high ? low - 1 : low, low === high ? high + 1 : high], range: [h - inset, inset] });
  const xs = numbers.map((_, index) => inset + (index / (numbers.length - 1)) * (w - inset * 2));
  const path = segmentsOf(numbers, xs, yAt).map(linePath).join(" ");
  const lastIndex = numbers.map(value => value !== null).lastIndexOf(true);
  return `${open}<path class="pc-line" d="${path}"/><rect class="pc-dot" x="${r(xs[lastIndex]! - 2.5)}" y="${r(yAt(numbers[lastIndex]!) - 2.5)}" width="5" height="5"/></svg>`;
}
