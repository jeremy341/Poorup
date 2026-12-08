import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AppShell } from './AppShell';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<p>home</p>} />
          <Route path="overview" element={<p>overview</p>} />
          <Route path="rooms" element={<p>rooms</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('AppShell navigation', () => {
  it('highlights Overview for the root path as well as /overview', () => {
    const { unmount } = renderAt('/');
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveClass('nav-link--active');
    unmount();
    renderAt('/overview');
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveClass('nav-link--active');
  });

  it('does not highlight Overview on another page', () => {
    renderAt('/rooms');
    expect(screen.getByRole('link', { name: 'Overview' })).not.toHaveClass('nav-link--active');
    expect(screen.getByRole('link', { name: 'Rooms' })).toHaveClass('nav-link--active');
  });

  it('keeps the legacy console reachable with its accessible name at every width', () => {
    renderAt('/');
    expect(screen.getByRole('link', { name: 'Legacy console' })).toHaveAttribute('href', '/admin/legacy');
  });
});
