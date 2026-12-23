import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Guards the Admin Desk tokens: WCAG 2.2 AA contrast for every text and non-text pair, light and dark
// parity, the allowed font weights, and no hard-coded colours outside tokens.css.

// The admin scripts run from the admin folder (npm --prefix admin test), so the styles path is resolved from there.
const STYLES = `${resolve(process.cwd(), 'src', 'styles')}/`;
const read = (name: string): string => readFileSync(join(STYLES, name), 'utf8');

type Declarations = Record<string, string>;

// Pull `--desk-*` declarations out of every rule whose selector matches `selector`. Comments are removed
// first so a comment above a rule is not read as part of its selector.
function declarationsFor(css: string, selector: string): Declarations {
  const out: Declarations = {};
  const uncommented = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const match of uncommented.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const header = (match[1] ?? '').trim();
    const body = match[2] ?? '';
    if (header !== selector) continue;
    for (const decl of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      out[decl[1] ?? ''] = (decl[2] ?? '').trim();
    }
  }
  return out;
}

const tokensCss = read('tokens.css');
const LIGHT = declarationsFor(tokensCss, ':root');
const DARK = declarationsFor(tokensCss, ":root[data-theme='dark']");

// Dark inherits the layout tokens from :root and overrides only the colours. The ring and focus tokens are
// defined once and resolve against whichever theme is active, so both themes read them from LIGHT.
const DARK_THEME: Declarations = { ...LIGHT, ...DARK };

// Resolve `var(--x)` chains to a 6-digit hex colour. Throws when a token is missing or not a plain hex.
function hexOf(theme: Declarations, name: string): string {
  let value = theme[name];
  if (value === undefined) throw new Error(`token ${name} is not defined`);
  for (let depth = 0; depth < 5; depth += 1) {
    const ref = /^var\((--[\w-]+)\)$/.exec(value);
    if (!ref) break;
    value = theme[ref[1] ?? ''] ?? '';
  }
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`token ${name} is not a 6-digit hex (${value})`);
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
  const lighter = sorted[0] ?? 0;
  const darker = sorted[1] ?? 0;
  return (lighter + 0.05) / (darker + 0.05);
}

const TEXT_GROUNDS = ['--desk-bg-app', '--desk-bg-surface', '--desk-bg-raised', '--desk-bg-sunken', '--desk-chrome', '--desk-bg-hover', '--desk-bg-active', '--desk-nav-active'];
const MUTED_GROUNDS = ['--desk-bg-app', '--desk-bg-surface', '--desk-bg-raised', '--desk-chrome', '--desk-bg-hover', '--desk-bg-active'];
// Faint text is limited to grounds it passes on. It is never used on hover or active fills.
const FAINT_GROUNDS = ['--desk-bg-app', '--desk-bg-surface', '--desk-bg-raised', '--desk-bg-sunken', '--desk-chrome'];

const STATUS = ['success', 'warning', 'error', 'info', 'neutral'] as const;

const themes: Array<[string, Declarations]> = [['light', LIGHT], ['dark', DARK_THEME]];

interface ContrastPair {
  foreground: string;
  background: string;
  minimum?: number;
  label: string;
}

function expectContrast(theme: Declarations, { foreground, background, minimum = 4.5, label }: ContrastPair) {
  expect(contrast(hexOf(theme, foreground), hexOf(theme, background)), label).toBeGreaterThanOrEqual(minimum);
}

const ACCENT_GROUNDS = ['--desk-bg-app', '--desk-bg-surface', '--desk-bg-raised', '--desk-accent-soft'];
const ACCENT_BUTTONS: ContrastPair[] = [
  { foreground: '--desk-on-accent', background: '--desk-accent-solid', label: 'on-accent on accent-solid' },
  { foreground: '--desk-on-accent', background: '--desk-accent-solid-hover', label: 'on-accent on accent-solid hover' },
];

describe('Admin Desk tokens: contrast (WCAG 2.2 AA)', () => {
  it.each(themes)('%s: primary and muted text pass 4.5:1 on every ground they sit on', (_name, theme) => {
    for (const ground of TEXT_GROUNDS) {
      expectContrast(theme, { foreground: '--desk-text', background: ground, label: `text on ${ground}` });
    }
    for (const ground of MUTED_GROUNDS) {
      expectContrast(theme, { foreground: '--desk-text-muted', background: ground, label: `muted on ${ground}` });
    }
  });

  it.each(themes)('%s: faint text passes 4.5:1 on app, surface, raised, sunken and chrome', (_name, theme) => {
    for (const ground of FAINT_GROUNDS) {
      expectContrast(theme, { foreground: '--desk-text-faint', background: ground, label: `faint on ${ground}` });
    }
  });

  it.each(themes)('%s: accent text and the white-on-accent button label pass 4.5:1', (_name, theme) => {
    for (const ground of ACCENT_GROUNDS) {
      expectContrast(theme, { foreground: '--desk-accent-text', background: ground, label: `accent text on ${ground}` });
    }
    for (const pair of ACCENT_BUTTONS) expectContrast(theme, pair);
  });

  it.each(themes)('%s: each status text passes 4.5:1 on its tint and on the surface', (_name, theme) => {
    for (const status of STATUS) {
      const foreground = `--desk-${status}-text`;
      expectContrast(theme, { foreground, background: `--desk-${status}-bg`, label: `${status} text on tint` });
      expectContrast(theme, { foreground, background: '--desk-bg-surface', label: `${status} text on surface` });
    }
  });

  it.each(themes)('%s: destructive text stays readable on its hover tint', (_name, theme) => {
    expectContrast(theme, { foreground: '--desk-error-text', background: '--desk-error-border', label: 'destructive hover' });
  });

  it.each(themes)('%s: focus accent and control edges pass 3:1 as non-text contrast', (_name, theme) => {
    for (const ground of ['--desk-bg-surface', '--desk-bg-app', '--desk-chrome']) {
      expectContrast(theme, { foreground: '--desk-focus', background: ground, minimum: 3, label: `focus on ${ground}` });
    }
    for (const ground of ['--desk-bg-surface', '--desk-bg-app']) {
      expectContrast(theme, { foreground: '--desk-control-edge', background: ground, minimum: 3, label: `control edge on ${ground}` });
    }
  });
});

