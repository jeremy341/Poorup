import { Activity, ChartLine, Cpu, LayoutGrid, List, Plug, Radio, Rocket, Workflow } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface NavDestination {
  to: string;
  label: string;
  icon: LucideIcon;
}

export interface NavSection {
  label: string;
  items: NavDestination[];
}

export const NAV_SECTIONS: NavSection[] = [
  { label: 'Operations', items: [
    { to: '/overview', label: 'Overview', icon: LayoutGrid },
    { to: '/rooms', label: 'Rooms', icon: Radio },
    { to: '/diagnostics', label: 'Diagnostics', icon: Activity },
    { to: '/mcp', label: 'MCP connections', icon: Workflow },
  ] },
  {
    label: 'Analytics',
    items: [
      { to: '/analytics/match-health', label: 'Match health', icon: ChartLine },
      { to: '/analytics/economy', label: 'Economy', icon: ChartLine },
    ],
  },
  { label: 'Bots & AI', items: [
    { to: '/bots', label: 'Bot usage', icon: Cpu },
    { to: '/providers', label: 'Providers', icon: Plug },
  ] },
  {
    label: 'Changes',
    items: [
      { to: '/release', label: 'Release', icon: Rocket },
      { to: '/audit', label: 'Audit log', icon: List },
    ],
  },
];

export const PAGE_TITLES: Record<string, string> = {
  '/': 'Overview',
  '/overview': 'Overview',
  '/rooms': 'Rooms',
  '/bots': 'Bot usage',
  '/providers': 'Providers',
  '/diagnostics': 'Diagnostics',
  '/mcp': 'MCP connections',
  '/analytics': 'Analytics',
  '/analytics/match-health': 'Match health',
  '/analytics/economy': 'Economy',
  '/release': 'Release',
  '/audit': 'Audit log',
};

export function titleForPath(pathname: string): string {
  const normalized = pathname.replace(/\/$/, '') || '/';
  return PAGE_TITLES[normalized] ?? 'Admin Desk';
}
