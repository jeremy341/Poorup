// Six console sections, one level of navigation (the left rail). The ids are the
// `?tab=` values. Legacy links keep working: overview opens status and
// match-health opens matches. Lookups go through an own-property allowlist so a
// crafted value such as `constructor` or `__proto__` can never resolve to a tab.
export const ANALYTICS_TABS = Object.freeze(['status', 'rooms', 'matches', 'bots', 'economy', 'release'] as const);

const TAB_LOOKUP = Object.freeze({
  __proto__: null,
  status: 'status', rooms: 'rooms', matches: 'matches', bots: 'bots', economy: 'economy', release: 'release',
  overview: 'status', 'match-health': 'matches',
} as const);

export type AnalyticsTab = typeof ANALYTICS_TABS[number];

export function isCatalogMember<T extends string>(list: readonly T[], key: unknown): key is T {
  return list.some(value => value === key);
}

export function resolveTab(value: unknown): AnalyticsTab {
  const key = String(value ?? '').trim().toLowerCase();
  return Object.hasOwn(TAB_LOOKUP, key) ? TAB_LOOKUP[key as Exclude<keyof typeof TAB_LOOKUP, '__proto__'>] : 'status';
}

export const TAB_LABELS = Object.freeze({
  status: 'Overview', rooms: 'Rooms', matches: 'Match health', bots: 'Bots & AI', economy: 'Economy', release: 'Release',
});

// Navigation: a top row of four surfaces; Analytics holds a second strip of three views.
// The `?tab=` ids above stay the single source of truth; these only group them for display.
export const SECTIONS = Object.freeze(['analytics', 'rooms', 'bots', 'release'] as const);
export const SECTION_LABELS = Object.freeze({ analytics: 'Analytics', rooms: 'Rooms', bots: 'Bots & AI', release: 'Release' });
export const ANALYTICS_VIEWS = Object.freeze(['status', 'matches', 'economy'] as const);
const SECTION_OF = Object.freeze({ __proto__: null, status: 'analytics', matches: 'analytics', economy: 'analytics', rooms: 'rooms', bots: 'bots', release: 'release' } as const);

export type AnalyticsSection = typeof SECTIONS[number];
export type BalanceTab = typeof ANALYTICS_VIEWS[number];

export function sectionOf(tab: unknown): AnalyticsSection {
  const key = String(tab);
  return Object.hasOwn(SECTION_OF, key) ? SECTION_OF[key as AnalyticsTab] : 'analytics';
}
// Opening a surface lands on its default view; Analytics reopens the view that was last open.
export function tabForSection(section: unknown, lastAnalytics: unknown = 'status'): AnalyticsTab {
  if (section === 'analytics') return isCatalogMember(ANALYTICS_VIEWS, lastAnalytics) ? lastAnalytics : 'status';
  return section === 'rooms' || section === 'bots' || section === 'release' ? section : 'status';
}

// The analytics endpoint still answers in its own tab ids. Only these three rail items read it.
export const SERVER_TABS = Object.freeze({ status: 'overview', matches: 'match-health', economy: 'economy' });
export const BALANCE_TABS = ANALYTICS_VIEWS;

// Window control: ranges the endpoints accept. `season` is tolerated for old links only.
export const ANALYTICS_RANGES = Object.freeze(['hour', 'day', 'week', 'month'] as const);

// Query dimensions the normalizer still carries. Only `range` has a control on the page.
export type AnalyticsRange = typeof ANALYTICS_RANGES[number];

export const ANALYTICS_FILTERS = Object.freeze(['range', 'boardVariant', 'marketComplexity', 'botMode']);

export const PANEL_DEFINITIONS = Object.freeze({
  status: { question: 'Is the parlor healthy right now?' },
  rooms: { question: 'Which tables are live, and are any stuck?' },
  matches: { question: 'Are matches starting and settling reliably?' },
  bots: { question: 'Are bot decisions stable, and which provider is serving them?' },
  economy: { question: 'Where are economic systems used or stressed?' },
  release: { question: 'Is the server open, draining or in maintenance?' },
});

// Tile order is part of the contract with the server.
export const OVERVIEW_KPIS = Object.freeze([
  { id: 'online-now', label: 'Online now' },
  { id: 'error-rate', label: 'Error rate' },
  { id: 'p95-action-latency', label: 'P95 action latency' },
  { id: 'completion-rate', label: 'Completion rate' },
  { id: 'started', label: 'Games started' },
  { id: 'peak-24h', label: '24h peak' },
]);
