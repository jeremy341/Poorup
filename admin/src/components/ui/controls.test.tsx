import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Switch } from './Checkbox';
import { Dialog } from './Dialog';
import { DefinitionGrid } from './Layout';
import { Menu } from './Menu';
import { Select } from './Select';

const FRUIT = [
  { value: 'apple', label: 'Apple' },
  { value: 'banana', label: 'Banana', disabled: true },
  { value: 'cherry', label: 'Cherry' },
  { value: 'date', label: 'Date' },
];

function highlighted(): string | null {
  const id = screen.getByRole('combobox').getAttribute('aria-activedescendant');
  return id ? document.getElementById(id)?.textContent ?? null : null;
}

describe('Select', () => {
  it('moves with arrows, Home and End, skips disabled options and picks with Enter', async () => {
    const onValueChange = vi.fn();
    const user = userEvent.setup();
    render(<Select aria-label="Fruit" options={FRUIT} defaultValue="apple" onValueChange={onValueChange} />);
    const trigger = screen.getByRole('combobox', { name: 'Fruit' });
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(highlighted()).toBe('Apple');
    await user.keyboard('{ArrowDown}');
    expect(highlighted()).toBe('Cherry');
    await user.keyboard('{End}');
    expect(highlighted()).toBe('Date');
    await user.keyboard('{Home}{ArrowDown}{Enter}');
    expect(onValueChange).toHaveBeenCalledWith('cherry');
    expect(trigger).toHaveTextContent('Cherry');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('jumps by first letters and closes on Escape without changing the value', async () => {
    const onValueChange = vi.fn();
    const user = userEvent.setup();
    render(<Select aria-label="Fruit" options={FRUIT} defaultValue="apple" onValueChange={onValueChange} />);
    screen.getByRole('combobox').focus();
    await user.keyboard('d');
    expect(highlighted()).toBe('Date');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(screen.getByRole('combobox')).toHaveFocus();
  });

  it('carries its value into a form under its name', async () => {
    const user = userEvent.setup();
    const sent = vi.fn();
    render(
      <form onSubmit={event => { event.preventDefault(); sent(new FormData(event.currentTarget).get('fruit')); }}>
        <Select aria-label="Fruit" name="fruit" options={FRUIT} defaultValue="apple" />
        <button type="submit">Send</button>
      </form>,
    );
    await user.click(screen.getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: 'Date' }));
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(sent).toHaveBeenCalledWith('date');
  });

  it('closes only itself when Escape is pressed inside a dialog', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Dialog open title="Pick" onClose={onClose}><Select aria-label="Fruit" options={FRUIT} /></Dialog>);
    screen.getByRole('combobox').focus();
    await user.keyboard('{ArrowDown}{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('Menu', () => {
  it('focuses items with arrows, runs one, and returns focus to the trigger on Escape', async () => {
    const run = vi.fn();
    const user = userEvent.setup();
    render(<Menu label="Actions" items={[{ id: 'a', label: 'Copy', onSelect: run }, { id: 'b', label: 'Remove', danger: true }]} />);
    const trigger = screen.getByRole('button', { name: 'Actions' });
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Copy' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Remove' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(trigger).toHaveFocus();
    await user.keyboard('{ArrowDown}{Enter}');
    expect(run).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

describe('Switch and DefinitionGrid', () => {
  it('exposes a labelled switch', async () => {
    const user = userEvent.setup();
    render(<Switch label="Lockout" />);
    await user.click(screen.getByLabelText('Lockout'));
    expect(screen.getByRole('switch', { name: 'Lockout' })).toBeChecked();
  });

  it('reads a missing value as words, never as zero', () => {
    render(<DefinitionGrid items={[{ term: 'Backup', value: null }, { term: 'Failures', value: 0 }]} />);
    expect(screen.getByText('Not recorded')).toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
  });
});
