// CHART MATH: pure scale, tick, label and value-format helpers shared by every chart
// (admin analytics, market desk, match history). No DOM and no globals, so each function is
// unit testable, and every value is formatted in one place so the surfaces agree.
export function finite(value) {
    if (value === null || value === undefined || value === "")
        return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}
export function clamp(...args) {
    const [value, boundsOrLow, positionalHigh] = args;
    const { low, high } = typeof boundsOrLow === "number"
        ? { low: boundsOrLow, high: positionalHigh }
        : boundsOrLow;
    return Math.min(high, Math.max(low, value));
}
export function niceStep(...args) {
    const [input, positionalTargetTicks] = args;
    const range = typeof input === "number" ? input : input.range;
    const targetTicks = typeof input === "number" ? positionalTargetTicks ?? 5 : input.targetTicks ?? 5;
    if (!(range > 0))
        return 1;
    const rough = range / Math.max(1, targetTicks);
    const power = 10 ** Math.floor(Math.log10(rough));
    const fraction = rough / power;
    const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
    return nice * power;
}
function tidy(value, step) {
    const digits = Math.max(0, 1 - Math.floor(Math.log10(step)));
    return Number(value.toFixed(Math.min(digits, 10)));
}
function presentNumbers(values) {
    return values.filter((value) => typeof value === "number" && Number.isFinite(value));
}
function normalizeUnitValues(args) {
    const [input, unit] = args;
    return Array.isArray(input) ? { values: input, unit } : input;
}
/**
 * Limits the data cannot cross, so axis padding never invents impossible values:
 * no negative ticks for money or counts that were never negative, no tick past 100%.
 * Only the natural limits 0 and 100 are used, and every nice step divides both.
 */
export function naturalLimits(...args) {
    const { values, unit } = normalizeUnitValues(args);
    const numbers = presentNumbers(values);
    const limits = {};
    if (numbers.length && numbers.every(value => value >= 0))
        limits.floor = 0;
    if (unitKind(unit) === "percent" && numbers.length && numbers.every(value => value <= 100))
        limits.ceil = 100;
    return limits;
}
/**
 * Bars of a share are measured against the whole (0 to 100%), so an 8% rate looks like 8%
 * and not like a full bar. Anything outside 0 to 100 falls back to the data-driven scale.
 */
export function barDomain(...args) {
    const { values, unit } = normalizeUnitValues(args);
    const numbers = presentNumbers(values);
    const share = unitKind(unit) === "percent" && numbers.length && numbers.every(value => value >= 0 && value <= 100);
    return share ? [0, 100] : null;
}
/**
 * A y (or value) axis domain with round bounds and tick positions. `zero` forces the
 * baseline into view. Otherwise `pad` adds room around the data. `floor` and `ceil`
 * (see naturalLimits) cap that padding, and `domain: [low, high]` fixes the axis.
 */
// A flat range gets room on both sides; a zero-anchored one grows upward only.
function flatRangeBounds(value, zero) {
    if (zero)
        return [value, value + 1];
    const bump = Math.abs(value) * 0.1 || 1;
    return [value - bump, value + bump];
}
function scaleBounds({ min, max, zero, pad }) {
    let low = min;
    let high = max;
    if (zero) {
        low = Math.min(low, 0);
        high = Math.max(high, 0);
    }
    if (low === high)
        return flatRangeBounds(low, zero);
    if (!zero && pad) {
        const span = high - low;
        return [low - span * pad, high + span * pad];
    }
    return [low, high];
}
export function niceScale(values, { zero = false, targetTicks = 5, pad = 0, floor = null, ceil = null, domain = null } = {}) {
    const numbers = presentNumbers(values);
    let min = numbers.length ? Math.min(...numbers) : 0;
    let max = numbers.length ? Math.max(...numbers) : 1;
    if (domain) {
        [min, max] = domain;
    }
    else {
        [min, max] = scaleBounds({ min, max, zero, pad });
        if (floor !== null)
            min = Math.max(min, floor);
        if (ceil !== null)
            max = Math.min(max, ceil);
    }
    const step = niceStep({ range: max - min, targetTicks });
    const low = Math.floor(min / step + 1e-9) * step;
    const high = Math.ceil(max / step - 1e-9) * step;
    const count = Math.max(1, Math.round((high - low) / step));
    const ticks = Array.from({ length: count + 1 }, (_, index) => tidy(low + index * step, step));
    return { min: ticks[0], max: ticks[ticks.length - 1], step, ticks };
}
function normalizeLinearScale(args) {
    const [input, domainEnd, rangeStart, rangeEnd] = args;
    if (typeof input !== "number")
        return input;
    return { domain: [input, domainEnd], range: [rangeStart, rangeEnd] };
}
export function linearScale(...args) {
    const { domain, range } = normalizeLinearScale(args);
    const [domainStart, domainEnd] = domain;
    const [rangeStart, rangeEnd] = range;
    const span = domainEnd - domainStart || 1;
    return (value) => rangeStart + ((value - domainStart) / span) * (rangeEnd - rangeStart);
}
function normalizeVisibleLabelArgs(args) {
    const [labels, optionsOrWidth, legacyOptions = {}] = args;
    const options = typeof optionsOrWidth === "number"
        ? { ...legacyOptions, slotWidth: optionsOrWidth }
        : optionsOrWidth;
    return {
        labels, slotWidth: options.slotWidth, charWidth: options.charWidth ?? 7.2, gap: options.gap ?? 10,
    };
}
export function visibleLabelIndices(...args) {
    const { labels, slotWidth, charWidth, gap } = normalizeVisibleLabelArgs(args);
    const count = labels.length;
    if (!count)
        return [];
    const longest = Math.max(1, ...labels.map(label => String(label).length));
    const needed = longest * charWidth + gap;
    const every = Math.max(1, Math.ceil(needed / Math.max(slotWidth, 1)));
    const indices = [];
    for (let index = 0; index < count; index += every)
        indices.push(index);
    const last = count - 1;
    const lastShown = indices[indices.length - 1];
    if (lastShown !== last && (last - lastShown) * slotWidth >= needed)
        indices.push(last);
    return indices;
}
export function truncateLabel(...args) {
    const [label, optionsOrMaxChars] = args;
    const maxChars = typeof optionsOrMaxChars === "number" ? optionsOrMaxChars : optionsOrMaxChars.maxChars;
    const text = String(label ?? "");
    if (maxChars < 2 || text.length <= maxChars)
        return text;
    return `${text.slice(0, Math.max(1, maxChars - 1))}…`;
}
export function unitKind(unit) {
    const name = String(unit || "").toLowerCase();
    if (name === "percent" || name === "adoption" || name.endsWith("rate"))
        return "percent";
    if (name === "dollars" || name === "dollar" || name === "cash")
        return "money";
    if (name === "seconds")
        return "seconds";
    if (name === "milliseconds")
        return "milliseconds";
    return "number";
}
function formatNumber(value, maximumFractionDigits = 1) {
    return value.toLocaleString(undefined, { maximumFractionDigits });
}
function normalizeValueFormat(args) {
    const [input, unit] = args;
    return args.length === 1 ? input : { value: input, unit };
}
export function formatValue(...args) {
    const { value, unit } = normalizeValueFormat(args);
    const number = finite(value);
    if (number === null)
        return "N/A";
    const kind = unitKind(unit);
    if (kind === "percent")
        return `${formatNumber(Math.abs(number) <= 1 ? number * 100 : number, 1)}%`;
    if (kind === "money")
        return number < 0 ? `-$${formatNumber(Math.abs(number), 2)}` : `$${formatNumber(number, 2)}`;
    if (kind === "seconds")
        return formatNumber(number, 2);
    if (kind === "milliseconds")
        return formatNumber(number, 0);
    return formatNumber(number, 2);
}
const COMPACT = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
function normalizeTickFormat(args) {
    const [input, unit] = args;
    return typeof input === "number" ? { value: input, unit: unit } : input;
}
export function formatTick(...args) {
    const { value, unit } = normalizeTickFormat(args);
    const kind = unitKind(unit);
    if (kind === "percent")
        return `${formatNumber(value, 1)}%`;
    const text = Math.abs(value) >= 10000 ? COMPACT.format(value) : formatNumber(value, 2);
    if (kind === "money")
        return value < 0 ? `-$${text.replace("-", "")}` : `$${text}`;
    return text;
}
