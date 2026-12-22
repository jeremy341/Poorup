import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { Alert, type AlertTone } from './Alert';
import { Badge } from './Badge';
import { Button, buttonClassName } from './Button';
import { Card } from './Card';
import { ConfirmDialog } from './ConfirmDialog';
import { DataTable } from './DataTable';
import { EmptyState } from './EmptyState';
import { Field, Input, Select, Textarea } from './Input';
import { PageHeader } from './PageHeader';
import { Panel } from './Panel';
import { SegmentedControl } from './SegmentedControl';
import { StatusBadge } from './StatusBadge';
import { Tab, Tabs } from './Tabs';

// Reads the rule body for an exact selector from the component stylesheet (jsdom does not load CSS here).
function ruleBody(selector: string): string {
  const css = readFileSync(join(resolve(process.cwd(), 'src', 'styles'), 'components.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((match[1] ?? '').trim() === selector) return match[2] ?? '';
  }
  throw new Error(`no rule for ${selector}`);
}

describe('Button', () => {
  it('styles destructive as a tinted red fill, never an outline', () => {
    render(<Button variant="danger">Drain</Button>);
    const button = screen.getByRole('button', { name: 'Drain' });
    expect(button).toHaveClass('button', 'button--danger');
    const rule = ruleBody('.button--danger');
    expect(rule).toMatch(/background:\s*var\(--desk-error-bg\)/);
    expect(rule).not.toMatch(/border/);
  });

  it('defaults to a secondary tinted neutral and sizes small on request', () => {
    render(<><Button>Plain</Button><Button size="small" variant="ghost">Small</Button></>);
    expect(screen.getByRole('button', { name: 'Plain' })).toHaveClass('button--secondary');
    expect(screen.getByRole('button', { name: 'Small' })).toHaveClass('button--ghost', 'button--small');
  });

  it('gives a router link the same classes as a button', () => {
    expect(buttonClassName({ variant: 'primary' })).toBe('button button--primary');
    expect(buttonClassName({ variant: 'ghost', size: 'small' })).toBe('button button--ghost button--small');
  });
});

describe('StatusBadge', () => {
  it('always shows a word alongside the dot, for every tone', () => {
    const states = ['healthy', 'degraded', 'down', 'unknown', 'info-state'];
    for (const state of states) {
      const { unmount } = render(<StatusBadge state={state} />);
      const badge = document.querySelector('[data-state]');
      expect(badge?.textContent?.trim() ?? '', state).not.toBe('');
      expect(badge?.querySelector('.status-dot')).toHaveAttribute('aria-hidden', 'true');
      unmount();
    }
  });

  it('maps degraded to amber with its word', () => {
    render(<StatusBadge state="degraded" />);
    const badge = screen.getByText('Degraded').closest('.status-badge');
    expect(badge).toHaveClass('status-badge--warn');
  });

  it('keeps a supplied label as the word', () => {
    render(<StatusBadge state="ok" label="Configured" />);
    expect(screen.getByText('Configured')).toBeInTheDocument();
  });
});

describe('Badge', () => {
  it('renders its tone class and label', () => {
    render(<Badge tone="warning">Pending</Badge>);
    expect(screen.getByText('Pending')).toHaveClass('badge', 'badge--warning');
  });
});

describe('Alert', () => {
  it.each<AlertTone>(['neutral', 'info', 'success', 'warning', 'error'])('%s tone carries its word and an icon', tone => {
    render(<Alert tone={tone} title="Heading word" kind="Kind">Detail</Alert>);
    const title = screen.getByText('Heading word').closest('.alert-title');
    expect(title).toHaveTextContent('Kind');
    expect(document.querySelector('.alert')?.querySelector('svg')).not.toBeNull();
    expect(document.querySelector('.alert')).toHaveClass(`alert--${tone}`);
  });
});

describe('EmptyState', () => {
  it('renders its title, description and action', () => {
    render(<EmptyState title="No rooms" description="Nothing is live." action={<Button variant="secondary">Refresh</Button>} />);
    expect(screen.getByText('No rooms')).toHaveClass('state-title');
    expect(screen.getByText('Nothing is live.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  });
});

describe('ConfirmDialog', () => {
  it('focuses Cancel first for a destructive change and closes on Escape', async () => {
    const onCancel = vi.fn();
    const user = userEvent.setup();
    render(<ConfirmDialog open destructive title="Start drain?" description="Players will be asked to leave." confirmLabel="Start drain" onConfirm={() => undefined} onCancel={onCancel} />);
    const dialog = screen.getByRole('dialog', { name: 'Start drain?' });
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('styles the destructive confirm as a tinted fill', () => {
    render(<ConfirmDialog open destructive title="Remove?" description="Gone." confirmLabel="Remove" onConfirm={() => undefined} onCancel={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Remove' })).toHaveClass('button--danger');
  });

  it('focuses the confirm button first for a non-destructive change', () => {
    render(<ConfirmDialog open title="Save?" description="Save it." confirmLabel="Save" onConfirm={() => undefined} onCancel={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
  });
});

describe('SegmentedControl', () => {
  it('marks the selected option pressed and reports the next choice', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<SegmentedControl label="Range" options={[{ value: 'day', label: '24H' }, { value: 'week', label: '7D' }]} value="day" onChange={onChange} />);
    expect(screen.getByRole('button', { name: '24H' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: '7D' }));
    expect(onChange).toHaveBeenCalledWith('week');
  });
});

describe('Field and form controls', () => {
  it('labels its control and flags an invalid one', () => {
    render(<Field id="provider-name" label="Provider name" error="Name is required"><Input id="provider-name" invalid /></Field>);
    const input = screen.getByLabelText('Provider name');
    expect(input).toHaveClass('input');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Name is required')).toHaveClass('field-error');
  });

  it('uses the select and textarea control classes', () => {
    render(<><Select aria-label="Mode" options={[{ value: 'fast', label: 'Fast' }]} /><Textarea aria-label="Message" /></>);
    expect(screen.getByRole('combobox', { name: 'Mode' })).toHaveClass('select');
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveClass('textarea');
  });
});

describe('Tabs', () => {
  it('marks the current tab with aria-current and the accent underline class', () => {
    render(
      <MemoryRouter initialEntries={['/analytics/economy']}>
        <Tabs label="Analytics sections">
          <Tab to="/analytics/match-health">Match health</Tab>
          <Tab to="/analytics/economy">Economy</Tab>
        </Tabs>
      </MemoryRouter>,
    );
    expect(screen.getByRole('navigation', { name: 'Analytics sections' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Economy' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Match health' })).not.toHaveAttribute('aria-current');
  });
});

describe('Layout primitives', () => {
  it('renders the dense table variant with a class and keeps the caption', () => {
    render(<DataTable dense caption="Audit" columns={[{ key: 'id', header: 'Id', render: row => row.id }]} rows={[{ id: 'a' }]} rowKey={row => row.id} />);
    expect(screen.getByRole('table')).toHaveClass('data-table', 'data-table--compact');
    expect(screen.getByRole('table', { name: 'Audit' })).toBeInTheDocument();
  });

  it('renders the page meta row under the description', () => {
    render(<PageHeader title="Release" description="Drain and maintenance." meta={<span>Status: ready</span>} actions={<Button variant="primary">Start</Button>} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Release' })).toHaveClass('page-title');
    expect(screen.getByText('Status: ready').parentElement).toHaveClass('page-meta');
    expect(screen.getByRole('button', { name: 'Start' })).toHaveClass('button--primary');
  });

  it('gives cards the three padding sizes', () => {
    const { container, rerender } = render(<Card>one</Card>);
    expect(container.firstElementChild).toHaveClass('card');
    rerender(<Card padding="none">two</Card>);
    expect(container.firstElementChild).toHaveClass('card--flush');
    rerender(<Card padding="large">three</Card>);
    expect(container.firstElementChild).toHaveClass('card--lg');
  });

  it('keeps the panel tone class and the title as a heading', () => {
    render(<Panel title="Server status" tone="warning">Body</Panel>);
    expect(screen.getByRole('region', { name: 'Server status' })).toHaveClass('panel', 'panel--warning');
  });
});
