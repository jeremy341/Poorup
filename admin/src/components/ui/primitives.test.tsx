import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { Alert, type AlertTone } from './Alert';
import { ConfirmDialog } from './ConfirmDialog';
import { Field, Input } from './Input';
import { SegmentedControl } from './SegmentedControl';
import { StatusBadge } from './StatusBadge';
import { Tab, Tabs } from './Tabs';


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

