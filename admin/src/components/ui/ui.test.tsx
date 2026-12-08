import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataTable, type Column } from './DataTable';
import { RouteBoundary } from './RouteBoundary';
import { StatTile } from './StatTile';
import { StateDisplay, type ViewState } from './StateDisplay';
import { FreshnessStamp } from './FreshnessStamp';

afterEach(() => vi.restoreAllMocks());

describe('StatTile', () => {
  it('reads a missing value as not recorded, never as zero', () => {
    render(<StatTile id="x" label="Counter" value={null} />);
    expect(screen.getByTestId('stat-tile')).toHaveAttribute('data-state', 'unobserved');
    expect(screen.getByText('not recorded')).toBeInTheDocument();
  });

  it('treats the formatter dash as not recorded too', () => {
    render(<StatTile id="x" label="Counter" value="—" />);
    expect(screen.getByTestId('stat-tile')).toHaveAttribute('data-state', 'unobserved');
  });

  it('keeps an explicit state over the value', () => {
    render(<StatTile id="x" label="Counter" value="3" state="stale" />);
    expect(screen.getByTestId('stat-tile')).toHaveAttribute('data-state', 'stale');
  });
});

const ALL_STATES: ViewState[] = ['loading', 'zero', 'unobserved', 'empty', 'partial', 'suppressed', 'stale', 'unavailable',
  'denied', 'malformed', 'degraded'];

describe('StateDisplay', () => {
  // Changed: this now covers every state (it used to skip loading and the three access and response states).
  it('gives every state a distinct word-level title', () => {
    const titles = ALL_STATES.map(state => {
      const { unmount } = render(<StateDisplay state={state} />);
      const title = screen.getByTestId(`state-${state}`).querySelector('.state-title')?.textContent ?? '';
      unmount();
      return title;
    });
    expect(new Set(titles).size).toBe(ALL_STATES.length);
    titles.forEach(title => expect(title.trim()).not.toBe(''));
  });

  // New: each state has its own glyph, so the states stay distinct without colour or words.
  it('gives every state its own icon, and loading spins', () => {
    const glyphs = ALL_STATES.map(state => {
      const { container, unmount } = render(<StateDisplay state={state} />);
      const svg = container.querySelector('svg');
      const glyph = svg?.innerHTML ?? '';
      if (state === 'loading') expect(svg).toHaveClass('spin');
      unmount();
      return glyph;
    });
    expect(glyphs.every(glyph => glyph !== '')).toBe(true);
    expect(new Set(glyphs).size).toBe(ALL_STATES.length);
  });
});

describe('DataTable', () => {
  type Row = { id: string; value: number };
  const columns: Column<Row>[] = [
    { key: 'id', header: 'Id', render: row => row.id },
    { key: 'value', header: 'Value', sortValue: row => row.value, render: row => String(row.value) },
  ];

  it('is a named keyboard region only when its wrapper actually scrolls', () => {
    const scrollWidth = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(640);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(320);
    render(<DataTable caption="Live rooms" columns={columns} rows={[{ id: 'a', value: 1 }]} rowKey={row => row.id} />);
    const region = screen.getByRole('region', { name: 'Live rooms' });
    expect(region).toHaveAttribute('tabindex', '0');
    scrollWidth.mockRestore();
  });

  it('stays a plain wrapper when nothing overflows', () => {
    render(<DataTable caption="Live rooms" columns={columns} rows={[{ id: 'a', value: 1 }]} rowKey={row => row.id} />);
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('sorts a numeric column when its header is activated', async () => {
    const user = userEvent.setup();
    render(<DataTable caption="Values" columns={columns} rows={[{ id: 'a', value: 2 }, { id: 'b', value: 1 }]} rowKey={row => row.id} />);
    await user.click(screen.getByRole('button', { name: /Value/ }));
    const body = screen.getByRole('table').querySelector('tbody');
    expect(within(body as HTMLElement).getAllByRole('row')[0]).toHaveTextContent('1');
  });
});

describe('FreshnessStamp', () => {
  it('keeps the refresh control enabled and marks the region busy while refreshing', () => {
    const onRefresh = vi.fn();
    render(<FreshnessStamp iso={null} refreshing onRefresh={onRefresh} />);
    const button = screen.getByRole('button', { name: /Refreshing/ });
    expect(button).toBeEnabled();
    expect(screen.getByTestId('freshness')).toHaveAttribute('aria-busy', 'true');
  });
});

describe('RouteBoundary', () => {
  it('shows an unavailable state instead of a blank page when a page throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Broken(): never {
      throw new Error('bad payload');
    }
    render(<RouteBoundary><Broken /></RouteBoundary>);
    expect(screen.getByText('This page could not be shown')).toBeInTheDocument();
    expect(screen.getByTestId('state-unavailable')).toBeInTheDocument();
  });
});
