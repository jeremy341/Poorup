import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { ArrowLeft, LogOut, Monitor, Moon, PanelLeft, SquareArrowOutUpRight, Sun } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { api } from '../lib/api';
import { NAV_SECTIONS, titleForPath, type NavDestination, type NavSection } from '../lib/navigation';
import { useTheme } from '../lib/theme';
import type { ThemePreference } from '../lib/theme';
import { FreshnessStamp } from '../components/ui/FreshnessStamp';
import { cn } from '../components/ui/cn';
import { RouteBoundary } from '../components/ui/RouteBoundary';

interface ShellStatus {
  iso: string | null;
  refreshing: boolean;
  stale: boolean;
  refresh: () => void;
}

interface ShellContextValue {
  setStatus: (status: ShellStatus) => void;
}

const NOOP = (): void => { /* no refresh action on a static page */ };
const EMPTY_STATUS: ShellStatus = { iso: null, refreshing: false, stale: false, refresh: NOOP };
const ShellContext = createContext<ShellContextValue>({ setStatus: () => undefined });

export function useShellStatus({ iso, refreshing, stale, refresh }: ShellStatus): void {
  const { setStatus } = useContext(ShellContext);
  useEffect(() => {
    setStatus({ iso, refreshing, stale, refresh });
    return () => setStatus(EMPTY_STATUS);
  }, [setStatus, iso, refreshing, stale, refresh]);
}

const THEME_OPTIONS: Array<{ value: ThemePreference; label: string; icon: LucideIcon }> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

const KNOWN_DESTINATIONS = new Set(NAV_SECTIONS.flatMap(section => section.items.map(item => item.to)));

function sameStatus(previous: ShellStatus, next: ShellStatus): boolean {
  return previous.iso === next.iso && previous.refreshing === next.refreshing
    && previous.stale === next.stale && previous.refresh === next.refresh;
}

function useSidebar() {
  const [collapsed, setCollapsed] = useState(() => {
    try { return window.localStorage.getItem('poorup-admin-sidebar') === 'collapsed'; } catch { return false; }
  });
  const toggleSidebar = useCallback(() => {
    setCollapsed(previous => {
      const next = !previous;
      try { window.localStorage.setItem('poorup-admin-sidebar', next ? 'collapsed' : 'expanded'); } catch { /* not persisted */ }
      return next;
    });
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.altKey && event.key.toLowerCase() === 'm' && window.innerWidth > 1100) {
        event.preventDefault();
        toggleSidebar();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [toggleSidebar]);

  return { collapsed, toggleSidebar };
}

function SidebarLink({ item, currentSection }: { item: NavDestination; currentSection: string }) {
  const currentOverview = item.to === '/overview' && currentSection === '/overview';
  return (
    <li>
      <NavLink
        to={item.to}
        className={({ isActive }) => cn('nav-link', (isActive || currentOverview) && 'nav-link--active')}
        aria-label={item.label}
        title={item.label}
        end={item.to === '/overview'}
      >
        <item.icon size={18} aria-hidden="true" className="nav-link-icon" />
        <span className="nav-link-label">{item.label}</span>
      </NavLink>
    </li>
  );
}

function SidebarSection({ section, currentSection }: { section: NavSection; currentSection: string }) {
  return (
    <div className="nav-section">
      <p className="nav-section-label" aria-hidden="true">{section.label}</p>
      <ul>
        {section.items.map(item => (
          <SidebarLink key={item.to} item={item} currentSection={currentSection} />
        ))}
      </ul>
    </div>
  );
}

function Sidebar({ currentSection, collapsed, toggleSidebar, onNavigate }: {
  currentSection: string; collapsed: boolean; toggleSidebar: () => void; onNavigate: (to: string) => void;
}) {
  return (
    <aside className="sidebar" aria-label="Admin desk navigation">
      <div className="sidebar-head">
        <Link className="brand" to="/overview" aria-label="Poorup Admin Desk, overview">
          <img className="brand-mark" src="/favicon.svg" alt="" width="30" height="30" />
          <span className="brand-text"><span className="brand-name">Poorup Admin</span></span>
        </Link>
        <button className="icon-button sidebar-toggle" type="button" onClick={toggleSidebar} aria-expanded={!collapsed} title="Toggle sidebar (Alt+M)">
          <PanelLeft size={18} aria-hidden="true" />
          <span className="sr-only">{collapsed ? 'Expand sidebar' : 'Collapse sidebar'}</span>
        </button>
      </div>
      <nav className="sidebar-nav" aria-label="Desk sections">
        {NAV_SECTIONS.map(section => (
          <SidebarSection key={section.label} section={section} currentSection={currentSection} />
        ))}
      </nav>
      <label className="mobile-nav">
        <span className="sr-only">Desk section</span>
        <select value={KNOWN_DESTINATIONS.has(currentSection) ? currentSection : ''}
          onChange={event => onNavigate(event.target.value)}>
          <option value="" disabled>Choose a section</option>
          {NAV_SECTIONS.map(section => (
            <optgroup key={section.label} label={section.label}>
              {section.items.map(item => <option key={item.to} value={item.to}>{item.label}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <div className="sidebar-foot">
        {/* Kept visible at every width: at narrow widths and when collapsed only the icon shows, and aria-label keeps its name. */}
        <a className="nav-link nav-link--muted" href="/admin/legacy" aria-label="Legacy console" title="Legacy console">
          <SquareArrowOutUpRight size={18} aria-hidden="true" className="nav-link-icon" />
          <span className="nav-link-label">Legacy console</span>
        </a>
      </div>
    </aside>
  );
}

function ThemeSwitch({ preference, setPreference }: { preference: ThemePreference; setPreference: (preference: ThemePreference) => void }) {
  return (
    <div className="theme-switch" role="group" aria-label="Color theme">
      {THEME_OPTIONS.map(option => (
        <button
          key={option.value}
          type="button"
          className={cn('theme-option', preference === option.value && 'theme-option--active')}
          aria-pressed={preference === option.value}
          onClick={() => setPreference(option.value)}
          title={`${option.label} theme`}
        >
          <option.icon size={15} aria-hidden="true" />
          <span className="sr-only">{option.label}</span>
        </button>
      ))}
    </div>
  );
}

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const currentSection = location.pathname.replace(/\/$/, '') || '/overview';
  const { preference, setPreference } = useTheme();
  const { collapsed, toggleSidebar } = useSidebar();
  const [status, setStatusState] = useState<ShellStatus>(EMPTY_STATUS);
  const [signOutError, setSignOutError] = useState('');
  const mainId = useId();

  const setStatus = useCallback((next: ShellStatus) => {
    setStatusState(previous => (
      sameStatus(previous, next)
        ? previous
        : next
    ));
  }, []);
  const context = useMemo(() => ({ setStatus }), [setStatus]);

  useEffect(() => {
    document.title = `${titleForPath(location.pathname)} · Poorup Admin`;
    const main = document.getElementById(mainId);
    main?.focus({ preventScroll: true });
  }, [location.pathname, mainId]);

  async function signOut(): Promise<void> {
    setSignOutError('');
    try {
      await api.logout();
      window.location.assign('/');
    } catch {
      setSignOutError('Sign out failed. Try again.');
    }
  }

  return (
    <ShellContext.Provider value={context}>
      <div className={cn('app-shell', collapsed && 'app-shell--collapsed')}>
        <a className="skip-link" href={`#${mainId}`}>Skip to content</a>
        <Sidebar currentSection={currentSection} collapsed={collapsed} toggleSidebar={toggleSidebar}
          onNavigate={to => void navigate(to)} />

        <div className="workspace">
          <header className="topbar">
            <div className="topbar-tools">
              {status.refresh !== NOOP ? <FreshnessStamp iso={status.iso} refreshing={status.refreshing} stale={status.stale} onRefresh={status.refresh} /> : null}
              <ThemeSwitch preference={preference} setPreference={setPreference} />
              <a className="button button--quiet button--small" href="/">
                <ArrowLeft size={15} aria-hidden="true" /> <span className="topbar-label">Back to game</span>
              </a>
              <button className="button button--quiet button--small" type="button" onClick={() => void signOut()}>
                <LogOut size={15} aria-hidden="true" /> <span className="topbar-label">Sign out</span>
              </button>
            </div>
          </header>
          {signOutError ? <p className="topbar-error" role="status">{signOutError}</p> : null}
          <main className="content" id={mainId} tabIndex={-1}>
            <RouteBoundary key={location.pathname}>
              <Outlet />
            </RouteBoundary>
          </main>
        </div>
      </div>
    </ShellContext.Provider>
  );
}
