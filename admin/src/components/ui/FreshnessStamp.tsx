import { RefreshCw } from 'lucide-react';
import { formatRelative, formatUtc } from '../../lib/format';
import { Button } from './Button';
import { cn } from './cn';

interface FreshnessStampProps {
  iso: string | null;
  refreshing?: boolean;
  stale?: boolean;
  onRefresh?: () => void;
  className?: string;
}

// The button stays enabled while a background refresh runs: disabling a focused control drops focus and
// swallows key presses. Busy is announced on the region instead, and the handler decides what to do.
// A stale stamp is marked by an amber dot and the word "Stale", never by colour alone.
export function FreshnessStamp({ iso, refreshing = false, stale = false, onRefresh, className }: FreshnessStampProps) {
  return (
    <div className={cn('freshness', className)} data-testid="freshness" aria-busy={refreshing || undefined}>
      <span className={cn('freshness-dot', stale ? 'freshness-dot--stale' : 'freshness-dot--fresh')} aria-hidden="true" />
      {iso ? (
        <time className="freshness-time" dateTime={iso} title={formatUtc(iso)}>
          {stale ? <><span className="freshness-stale">Stale</span> · Last good data </> : 'Updated '}{formatRelative(iso)}
        </time>
      ) : (
        <span className="freshness-time">No data received yet</span>
      )}
      {onRefresh ? (
        <Button variant="ghost" size="small" onClick={onRefresh}>
          <RefreshCw size={14} aria-hidden="true" className={refreshing ? 'spin' : undefined} />
          <span className="topbar-label">{refreshing ? 'Refreshing…' : 'Refresh'}</span>
        </Button>
      ) : null}
    </div>
  );
}
