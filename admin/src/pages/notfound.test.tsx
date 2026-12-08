import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { NotFoundPage } from './NotFoundPage';
import { RouteBoundary } from '../components/ui/RouteBoundary';

vi.mock('../shell/AppShell', () => ({ useShellStatus: () => undefined }));

describe('NotFoundPage', () => {
  it('links to the legacy console', () => {
    render(<MemoryRouter><NotFoundPage /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Legacy console' })).toHaveAttribute('href', '/admin/legacy');
  });

  it('links to the overview as the way back into the desk', () => {
    render(<MemoryRouter><NotFoundPage /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Go to Overview' })).toHaveAttribute('href', '/overview');
  });
});

describe('RouteBoundary reset', () => {
  it('clears a failed page when its key changes to another route', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Broken(): never { throw new Error('boom'); }
    const { rerender } = render(<RouteBoundary key="/a"><Broken /></RouteBoundary>);
    expect(screen.getByText('This page could not be shown')).toBeInTheDocument();
    rerender(<RouteBoundary key="/b"><p>Fine</p></RouteBoundary>);
    expect(screen.getByText('Fine')).toBeInTheDocument();
  });
});
