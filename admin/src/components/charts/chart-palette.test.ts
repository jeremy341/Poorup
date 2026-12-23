import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Charts are SVG, so their colours are CSS variables. These tests check that every desk token charts.css points at
// is defined in tokens.css, and that chart text and marks pass WCAG AA in light and dark (text 4.5:1, marks 3:1).
const read = (...parts: string[]) => readFileSync(join(resolve(process.cwd(), 'src'), ...parts), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
const css = read('styles', 'tokens.css');
const chartCss = read('components', 'charts', 'charts.css');

function declarations(source: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const match of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((match[1] ?? '').trim() !== selector) continue;
    for (const decl of (match[2] ?? '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[decl[1] ?? ''] = (decl[2] ?? '').trim();
  }
  return out;
}

const SERIES = declarations(chartCss, '.chart-figure,\n.chart-spark');
const LIGHT = { ...declarations(css, ':root'), ...SERIES };
const DARK = { ...LIGHT, ...declarations(css, ":root[data-theme='dark']") };

function resolveValue(theme: Record<string, string>, name: string): string {
  let value = theme[name];
  if (value === undefined) throw new Error(`token ${name} is not defined`);
  for (let depth = 0; depth < 6; depth += 1) {
    const ref = /^var\((--[\w-]+)\)$/.exec(value);
    if (!ref) break;
    value = theme[ref[1] ?? ''] ?? '';
  }
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`token ${name} does not resolve to a 6-digit hex (${value})`);
  return value;
}

function luminance(hex: string): number {
  const channel = (offset: number): number => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const sorted = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((sorted[0] ?? 0) + 0.05) / ((sorted[1] ?? 0) + 0.05);
}

describe('chart colour tokens', () => {
  it('points only at tokens that tokens.css defines', () => {
    const names = [...chartCss.matchAll(/var\((--desk-[\w-]+)\)/g)].map(match => match[1] ?? '');
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(LIGHT[name] ?? DARK[name], name).toBeDefined();
  });

  it.each([['light', LIGHT], ['dark', DARK]] as const)('%s: label and gap text pass 4.5:1 on the chart background', (_name, theme) => {
    const background = resolveValue(theme, '--chart-background');
    expect(contrast(resolveValue(theme, '--chart-label'), background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(resolveValue(theme, '--chart-gap-label'), background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(resolveValue(theme, '--chart-tooltip-muted'), resolveValue(theme, '--chart-tooltip-background'))).toBeGreaterThanOrEqual(4.5);
  });

  it.each([['light', LIGHT], ['dark', DARK]] as const)('%s: series, baseline and sparkline marks pass 3:1 on the chart background', (_name, theme) => {
    const background = resolveValue(theme, '--chart-background');
    for (const name of ['--chart-series-primary', '--chart-series-secondary', '--chart-baseline', '--chart-spark-neutral', '--chart-spark-warn', '--chart-spark-bad']) {
      expect(contrast(resolveValue(theme, name), background), name).toBeGreaterThanOrEqual(3);
    }
  });
});
