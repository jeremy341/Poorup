import { FileX } from 'lucide-react';
import { Link } from 'react-router';
import { buttonClassName } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { useShellStatus } from '../shell/AppShell';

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
    </div>
  );
}
