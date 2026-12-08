import { useLayoutEffect, useState, type RefObject } from 'react';

// Chart colours and type are read from the admin's CSS variables at render time, so light, dark and the system
// preference all reach the canvas without a second palette in JavaScript. Fallbacks are the light values, used
// only where no stylesheet is applied (tests, or a page shown before the stylesheet loads).
export interface ChartPalette {
  background: string;
  foreground: string;
  label: string;
  gapLabel: string;
  grid: string;
  baseline: string;
  primary: string;
  secondary: string;
  tooltipBackground: string;
  tooltipForeground: string;
  tooltipMuted: string;
  sansFont: string;
  monoFont: string;
  reducedMotion: boolean;
}

const FALLBACK: Omit<ChartPalette, 'reducedMotion'> = {
  background: '#fefefe',
  foreground: '#1f1f1f',
  label: '#535253',
  gapLabel: '#535253',
  grid: '#e3e3e3',
  baseline: '#808080',
  primary: '#5173c5',
  secondary: '#808080',
  tooltipBackground: '#ffffff',
  tooltipForeground: '#1f1f1f',
  tooltipMuted: '#535253',
  sansFont: "'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif",
  monoFont: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
};

// The token name each palette role reads. Every name is defined in styles/tokens.css.
const TOKEN: Record<keyof Omit<ChartPalette, 'reducedMotion'>, string> = {
  background: '--chart-background',
  foreground: '--chart-foreground',
  label: '--chart-label',
  gapLabel: '--chart-gap-label',
  grid: '--chart-grid',
  baseline: '--chart-baseline',
  primary: '--chart-series-primary',
  secondary: '--chart-series-secondary',
  tooltipBackground: '--chart-tooltip-background',
  tooltipForeground: '--chart-tooltip-foreground',
  tooltipMuted: '--chart-tooltip-muted',
  sansFont: '--desk-font-sans',
  monoFont: '--desk-font-mono',
};

function reducedMotionNow(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Reads the palette from the computed style of the element, so the inherited theme (data-theme) is what counts.
export function readChartPalette(element: Element | null): ChartPalette {
  const style = element && typeof window !== 'undefined' ? window.getComputedStyle(element) : null;
  const read = (key: keyof typeof TOKEN): string => {
    const value = style?.getPropertyValue(TOKEN[key]).trim();
    return value ? value : FALLBACK[key];
  };
  return {
    background: read('background'),
    foreground: read('foreground'),
    label: read('label'),
    gapLabel: read('gapLabel'),
    grid: read('grid'),
    baseline: read('baseline'),
    primary: read('primary'),
    secondary: read('secondary'),
    tooltipBackground: read('tooltipBackground'),
    tooltipForeground: read('tooltipForeground'),
    tooltipMuted: read('tooltipMuted'),
    sansFont: read('sansFont'),
    monoFont: read('monoFont'),
    reducedMotion: reducedMotionNow(),
  };
}

function observeTheme(refresh: () => void): () => void {
  const observer = typeof MutationObserver === 'function' ? new MutationObserver(refresh) : null;
  observer?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
  return () => observer?.disconnect();
}

function watchPreferences(refresh: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => {};
  const queries = ['(prefers-color-scheme: dark)', '(prefers-reduced-motion: reduce)'].map(query => window.matchMedia(query));
  for (const query of queries) query.addEventListener?.('change', refresh);
  return () => {
    for (const query of queries) query.removeEventListener?.('change', refresh);
  };
}

function watchFonts(refresh: () => void): () => void {
  let cancelled = false;
  void document.fonts?.ready.then(() => { if (!cancelled) refresh(); });
  return () => { cancelled = true; };
}

// Re-reads the palette when the theme changes (data-theme or the colour scheme), when the reduced-motion
// preference changes, and when the self-hosted fonts finish loading, so the canvas is never drawn in a stale
// theme or a fallback face. `version` changes on each re-read, so the chart can be redrawn under a new key.
export function useChartPalette(ref: RefObject<Element | null>): { palette: ChartPalette; version: number } {
  const [state, setState] = useState<{ palette: ChartPalette; version: number }>(() => ({
    palette: { ...FALLBACK, reducedMotion: reducedMotionNow() },
    version: 0,
  }));

  useLayoutEffect(() => {
    const refresh = () => setState(previous => ({ palette: readChartPalette(ref.current), version: previous.version + 1 }));
    refresh();
    if (typeof window === 'undefined') return undefined;
    const cleanup = [observeTheme(refresh), watchPreferences(refresh), watchFonts(refresh)];
    return () => { cleanup.forEach(stop => stop()); };
  }, [ref]);

  return state;
}
