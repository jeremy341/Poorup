import { readFileSync, readdirSync } from 'node:fs';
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
const SYSTEM_DARK = declarationsFor(tokensCss, ":root:not([data-theme='light'])");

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
const SHARED_STYLESHEETS = ['index.css', 'base.css', 'shell.css', 'components.css', 'layout.css'];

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

describe('Admin Desk tokens: Orchard dashboard values', () => {
  // The colour values are Orchard's dashboard palette (values only). These pins stop a drift back to the old palette.
  const LIGHT_VALUES: Record<string, string> = {
    '--desk-bg-app': '#f7eeee', '--desk-bg-surface': '#fffafa', '--desk-bg-raised': '#fffbfb', '--desk-bg-sunken': '#f7eded',
    '--desk-bg-hover': '#f2e6e6', '--desk-bg-active': '#eddfdf', '--desk-border': '#eddedd', '--desk-text': '#221e1e',
    '--desk-text-muted': '#594f50', '--desk-accent': '#df3047', '--desk-accent-solid': '#df3047', '--desk-accent-text': '#ad2c3a',
    '--desk-error-text': '#b1282b', '--desk-success-text': '#237542',
  };
  const DARK_VALUES: Record<string, string> = {
    '--desk-bg-app': '#180c0d', '--desk-bg-surface': '#1c1111', '--desk-bg-raised': '#241919', '--desk-bg-sunken': '#231819',
    '--desk-bg-hover': '#2a1d1e', '--desk-bg-active': '#322425', '--desk-border': '#2f2222', '--desk-text': '#f2ecec',
    '--desk-text-muted': '#a19594', '--desk-accent': '#eb4b58', '--desk-accent-solid': '#da394a', '--desk-accent-text': '#e8acab',
    '--desk-error-text': '#eaaca6', '--desk-success-text': '#74d791',
  };
  it('light uses Orchard light values', () => {
    for (const [name, value] of Object.entries(LIGHT_VALUES)) expect(LIGHT[name], name).toBe(value);
  });
  it('dark uses Orchard dark values, with near-black warm surfaces', () => {
    for (const [name, value] of Object.entries(DARK_VALUES)) expect(hexOf(DARK_THEME, name), name).toBe(value);
    expect(luminance(hexOf(DARK_THEME, '--desk-bg-app'))).toBeLessThan(0.01);
  });
  it('keeps the two adjusted faint values and says so in tokens.css', () => {
    expect(LIGHT['--desk-text-faint']).toBe('#756a6b');
    expect(DARK['--desk-text-faint']).toBe('#8e8080');
    expect(tokensCss).toContain('neutral-8 (#877c7c) is 3.51:1');
    expect(tokensCss).toContain('neutral-8 (#837475) is 3.84:1');
  });
});

describe('Admin Desk tokens: structure', () => {
  it('defines the same colour tokens in light and dark, apart from the two that resolve per theme', () => {
    // Colour tokens are the --desk-* values that are not a length, a font, a timing or a layout size.
    const colourKeys = (theme: Declarations): string[] => Object.keys(theme)
      .filter(key => key.startsWith('--desk-') && !/^\d+(\.\d+)?(px|rem|ms)$/.test(theme[key] ?? '') && !key.startsWith('--desk-font'))
      .filter(key => !/^--desk-(weight|dur|ease|z|space|radius|leading|focus-(width|offset)|page-width|sidebar|rail|topbar|row|nav-row|control-(height|row))/.test(key))
      .sort();
    const inheritedFromRoot = ['--desk-focus', '--desk-ring'];
    expect(colourKeys(DARK).filter(key => !inheritedFromRoot.includes(key)))
      .toEqual(colourKeys(LIGHT).filter(key => !inheritedFromRoot.includes(key)));
  });

  it('gives the system-preference dark block the same values as the explicit dark block', () => {
    expect(SYSTEM_DARK).toEqual(DARK);
  });

  it('defines the radii, spacing and motion the brief asks for', () => {
    expect(LIGHT['--desk-radius-control']).toBe('10px');
    expect(LIGHT['--desk-radius-card']).toBe('14px');
    expect(LIGHT['--desk-radius-panel']).toBe('18px');
    expect(LIGHT['--desk-radius-sheet']).toBe('28px');
    for (const space of ['1', '2', '3', '4', '6', '8', '12', '16']) {
      expect(LIGHT[`--desk-space-${space}`], `space ${space}`).toBe(`${Number(space) * 4}px`);
    }
    expect(LIGHT['--desk-dur-fast']).toBe('140ms');
    expect(LIGHT['--desk-dur-base']).toBe('220ms');
  });

  it('keeps type weights to 450, 550 and 650 across the stylesheets', () => {
    for (const file of SHARED_STYLESHEETS) {
      for (const match of read(file).matchAll(/font-weight:\s*([^;]+);/g)) {
        const value = (match[1] ?? '').trim();
        const allowed = ['450', '550', '650', 'inherit'].includes(value) || value.startsWith('var(--desk-weight-');
        expect(allowed, `${file}: font-weight ${value}`).toBe(true);
      }
    }
  });

  it('uses tokens, not hex colours, outside tokens.css', () => {
    for (const file of SHARED_STYLESHEETS) {
      expect(read(file).match(/#[0-9a-f]{3,8}\b/gi), `${file} hex colour`).toBeNull();
    }
  });

  it('ships the self-hosted fonts and their OFL licence texts beside the stylesheet', () => {
    const files = readdirSync(join(STYLES, 'fonts'));
    expect(files).toEqual(expect.arrayContaining([
      'plus-jakarta-sans-latin-wght.woff2',
      'jetbrains-mono-latin-wght.woff2',
      'OFL-plus-jakarta-sans.txt',
      'OFL-jetbrains-mono.txt',
    ]));
    for (const licence of ['OFL-plus-jakarta-sans.txt', 'OFL-jetbrains-mono.txt']) {
      expect(readFileSync(join(STYLES, 'fonts', licence), 'utf8')).toContain('SIL OPEN FONT LICENSE Version 1.1');
    }
  });
});

// Every rule whose selector list contains `selector` (for example `.tile-grid` inside `.tile-grid, .kpi-strip`).
function bodiesFor(file: string, selector: string): string[] {
  const css = read(file).replace(/\/\*[\s\S]*?\*\//g, '');
  const bodies: string[] = [];
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] ?? '').split(',').map(part => part.trim());
    if (selectors.includes(selector)) bodies.push(match[2] ?? '');
  }
  return bodies;
}

describe('Admin Desk layout rhythm', () => {
  it('spaces stacked blocks 24px, titles 12px from content and grid cards 16px', () => {
    const layoutGaps = {
      '.page-stack': 6,
      '.section-block': 3,
      '.tile-grid': 4,
      '.kpi-strip': 4,
    };
    for (const [selector, gap] of Object.entries(layoutGaps)) {
      expect(bodiesFor('layout.css', selector).join(' '), selector)
        .toMatch(new RegExp(String.raw`gap:\s*var\(--desk-space-${gap}\)`));
    }
  });

  it('gives cards 16px padding and keeps the body gap at half the padding or less', () => {
    expect(bodiesFor('components.css', '.panel-body').join(' ')).toMatch(/padding:\s*var\(--desk-space-3\) var\(--desk-space-4\) var\(--desk-space-4\)/);
    expect(bodiesFor('components.css', '.panel-body').join(' ')).toMatch(/gap:\s*var\(--desk-space-2\)/);
    expect(bodiesFor('components.css', '.card').join(' ')).toMatch(/padding:\s*var\(--desk-space-4\)/);
  });

  it('has no page-specific spacing overrides left in the stylesheets', () => {
    for (const file of SHARED_STYLESHEETS) {
      expect(read(file), file).not.toMatch(/overview-(page|metric)/);
    }
  });
});
