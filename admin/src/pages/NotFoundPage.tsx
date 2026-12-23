import { FileX } from 'lucide-react';
import { Link } from 'react-router';
import { buttonClassName } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { useShellStatus } from '../shell/AppShell';
import { SectionCard } from '../components/ui/Panel';
import { NAV_SECTIONS } from '../lib/navigation';
import './desk-pages.css';

const noop = () => undefined;

// A dead end with two ways out: the desk's overview, or the legacy console for pages not yet moved to the desk.
export function NotFoundPage() {
  useShellStatus({ iso: null, refreshing: false, stale: false, refresh: noop });
  return (
    <div className="page-stack">
      <Card padding="large">
        <EmptyState
          kind="Not found"
          icon={FileX}
          title="This desk page does not exist"
          description="Pick a section from the sidebar, or go to the overview. The legacy console still serves a few older pages."
          action={(
            <div className="button-row">
              <Link className={buttonClassName({ variant: 'primary' })} to="/overview">Go to Overview</Link>
              <a className={buttonClassName({ variant: 'secondary' })} href="/admin/legacy">Legacy console</a>
            </div>
          )}
        />
      </Card>
      <SectionCard title="All desk pages">
        <nav className="notfound-nav" aria-label="All desk pages">
          {NAV_SECTIONS.map(section => (
            <div key={section.label} className="subsection-plain">
              <p className="subsection-title">{section.label}</p>
              <ul>
                {section.items.map(item => (
                  <li key={item.to}>
                    <Link className="notfound-link" to={item.to}>
                      <item.icon size={16} aria-hidden="true" />
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </SectionCard>
    </div>
  );
}
