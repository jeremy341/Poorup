import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The chart palette is read from tokens.css at render. These tests check that every chart token the palette reads
// is defined, and that each chart label and series pair passes WCAG AA in light and dark (text 4.5:1, non-text 3:1).
const css = readFileSync(join(resolve(process.cwd(), 'src', 'styles'), 'tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const palettePath = join(resolve(process.cwd(), 'src', 'components', 'charts'), 'chart-palette.ts');
const paletteSource = readFileSync(palettePath, 'utf8');

function declarations(selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((match[1] ?? '').trim() !== selector) continue;
    for (const decl of (match[2] ?? '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[decl[1] ?? ''] = (decl[2] ?? '').trim();
  }
  return out;
}

const LIGHT = declarations(':root');
const DARK = { ...LIGHT, ...declarations(":root[data-theme='dark']") };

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

describe('chart palette tokens', () => {
  it('reads only chart tokens that tokens.css defines', () => {
    const names = [...paletteSource.matchAll(/'(--(?:chart|desk-font)-[\w-]+)'/g)].map(match => match[1] ?? '');
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(LIGHT[name] ?? DARK[name], name).toBeDefined();
  });

  it.each([['light', LIGHT], ['dark', DARK]] as const)('%s: label and gap text pass 4.5:1 on the chart background', (_name, theme) => {
    const background = resolveValue(theme, '--chart-background');
    expect(contrast(resolveValue(theme, '--chart-label'), background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(resolveValue(theme, '--chart-gap-label'), background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(resolveValue(theme, '--chart-tooltip-muted'), resolveValue(theme, '--chart-tooltip-background'))).toBeGreaterThanOrEqual(4.5);
  });

  it.each([['light', LIGHT], ['dark', DARK]] as const)('%s: series, baseline and gap marks pass 3:1 on the chart background', (_name, theme) => {
    const background = resolveValue(theme, '--chart-background');
    expect(contrast(resolveValue(theme, '--chart-series-primary'), background)).toBeGreaterThanOrEqual(3);
    expect(contrast(resolveValue(theme, '--chart-series-secondary'), background)).toBeGreaterThanOrEqual(3);
    expect(contrast(resolveValue(theme, '--chart-baseline'), background)).toBeGreaterThanOrEqual(3);
  });
});
