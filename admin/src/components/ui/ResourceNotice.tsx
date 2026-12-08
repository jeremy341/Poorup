import type { LoadResult } from '../../lib/types';
import { Button } from './Button';
import { StateDisplay } from './StateDisplay';

export function ResourceNotice({ result, refresh }: { result: LoadResult<unknown>; refresh: () => void }) {
  if (result.status === 'success') return null;
  if (result.status === 'loading') return <StateDisplay state="loading" />;
  const { error } = result;
  if (error.kind === 'denied') return <StateDisplay state="denied" title="Admin access required" detail="Sign in with an admin account on the game site, then refresh." />;
  if (error.kind === 'malformed') return <StateDisplay state="malformed" title="Unexpected response" detail={error.message} />;
  if (error.kind === 'rate-limited') return <StateDisplay state="unavailable" title="Too many requests" detail={error.retryAfterSeconds === null ? 'Wait before trying again.' : `Try again in ${error.retryAfterSeconds} seconds.`} />;
  if (error.kind === 'refused') return <StateDisplay state="unavailable" title="Request refused" detail={error.message} />;
  return <StateDisplay state={result.data ? 'stale' : 'unavailable'} title={result.data ? 'Showing the last successful read' : 'Could not load this section'} detail={error.message}
    action={<Button variant="ghost" size="small" onClick={refresh}>Retry</Button>} />;
}
