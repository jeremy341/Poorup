import type { ReactNode } from 'react';
import { NavLink } from 'react-router';

// Underline tabs for views inside one page. A Tab is a router link: the active tab carries aria-current="page"
// (set by NavLink) and an accent underline. Tabs are never a filled style.
interface TabsProps {
  label: string;
  children: ReactNode;
}

export function Tabs({ label, children }: TabsProps) {
  return <nav className="desk-tabs" aria-label={label}>{children}</nav>;
}

interface TabProps {
  to: string;
  children: ReactNode;
  end?: boolean;
}

export function Tab({ to, children, end }: TabProps) {
  return <NavLink to={to} end={end} className="desk-tab">{children}</NavLink>;
}
