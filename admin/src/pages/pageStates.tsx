import { Lock } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ResourceNotice } from '../components/ui/ResourceNotice';
import { Skeleton } from '../components/ui/Skeleton';
import type { LoadResult } from '../lib/types';

// Shared state rules for the desk pages: a denied read renders only the gate card, a stale read keeps its
// numbers but mutes them, and a page with no data yet shows skeleton blocks at the footprint of its content.

export function isDenied<T>(result: LoadResult<T>): boolean {
  return result.status === 'failure' && result.error.kind === 'denied';
}

export function isStaleSnapshot<T>(result: LoadResult<T>): boolean {
  return result.status === 'failure' && result.data !== undefined;
}

export function DeniedGate({ refresh }: { refresh: () => void }) {
  return (
    <Card padding="large">
      <EmptyState
        kind="Denied"
        icon={Lock}
        title="Admin access required"
        description="Sign in with an admin account on the game site, then refresh. No data is shown until the session is accepted."
        action={<Button variant="secondary" onClick={refresh}>Refresh</Button>}
        testId="state-denied"
      />
    </Card>
  );
}

// A panel's own notice. A stale read is left to the page-level notice, so one page never repeats the same stale alert.
export function PanelNotice<T>({ result, refresh }: { result: LoadResult<T>; refresh: () => void }) {
  if (isStaleSnapshot(result)) return null;
  return <ResourceNotice result={result} refresh={refresh} />;
}

// Placeholder lines shaped like a table or a list. Decorative: the state line beside them carries the words.
export function SkeletonBlock({ rows = 3, height = 22 }: { rows?: number; height?: number }) {
  return (
    <div className="skeleton-stack" aria-hidden="true" style={{ minHeight: rows * (height + 10) }}>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="skeleton--row" style={{ height, width: `${100 - (index % 3) * 8}%` }} />
      ))}
    </div>
  );
}
