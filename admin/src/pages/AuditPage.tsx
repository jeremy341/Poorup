import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../lib/api';
import { formatCount, formatUtc, labelForState } from '../lib/format';
import { isOlderThan } from '../lib/freshness';
import type { AuditEntry, CheckState, OpsAudit } from '../lib/types';
import { useAdminResource } from '../lib/useAdminResource';
import { useShellStatus } from '../shell/AppShell';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { cn } from '../components/ui/cn';
import { DataTable, type Column } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { Field, Select } from '../components/ui/Input';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { ResourceNotice } from '../components/ui/ResourceNotice';
import { StatusBadge } from '../components/ui/StatusBadge';
import { DeniedGate, SkeletonBlock, isDenied, isStaleSnapshot } from './pageStates';
import './desk-pages.css';

const LIMIT = 100;
const POLL_MS = 60_000;
const loadAudit = (signal: AbortSignal) => api.audit(LIMIT, signal);

interface Row extends AuditEntry { rowId: number }

// The trail's own health word and tone. Each store state has its own message; an unreadable or corrupt store is
// a failing trail (danger), a store the desk does not know is a review (warning), and no report is unknown.
interface TrailView { label: string; tone: CheckState; alert: 'none' | 'error' | 'warning' | 'unknown' }
function trailView(state: string | undefined): TrailView {
  if (state === 'ok') return { label: 'Recording', tone: 'ok', alert: 'none' };
  if (state === 'unreadable') return { label: 'Unreadable', tone: 'bad', alert: 'error' };
  if (state === 'corrupt') return { label: 'Corrupt', tone: 'bad', alert: 'error' };
  if (state === undefined) return { label: 'Not reported', tone: 'unknown', alert: 'unknown' };
  return { label: labelForState(state), tone: 'warn', alert: 'warning' };
}

const columns: Column<Row>[] = [
  { key: 'time', header: 'Time (UTC)', sortValue: row => row.at ?? null, render: row => formatUtc(row.at) },
  { key: 'area', header: 'Area', sortValue: row => row.area ?? null, render: row => labelForState(row.area ?? 'unknown') },
  { key: 'action', header: 'Action', sortValue: row => row.action ?? null, render: row => labelForState(row.action ?? 'unknown') },
  { key: 'actor', header: 'Actor', render: row => /^admin-[a-f0-9]{8}$/.test(row.actor ?? '') ? <Badge>{row.actor}</Badge> : <span className="reading-missing">Not shown</span> },
  { key: 'outcome', header: 'Recorded outcome', sortValue: row => row.outcome ?? null, render: row => <StatusBadge state={row.outcome === 'failed' ? 'bad' : row.outcome ?? 'unknown'} label={labelForState(row.outcome ?? 'unknown')} /> },
];

function TrailNotice({ health }: { health: OpsAudit['health'] }) {
  const trail = trailView(health?.state);
  return (
    <>
      {health?.state === 'unreadable' ? (
        <Alert tone="error" kind="Unreadable" title="Audit store could not be read" testId="audit-trail-alert">
          Audit store could not be read. New actions may not be recorded.
        </Alert>
      ) : null}
      {health?.state === 'corrupt' ? (
        <Alert tone="error" kind="Corrupt" title="Audit store was corrupt" testId="audit-trail-alert">
          {`Earlier entries are missing from this view.${health.preservedAs ? ' The old file was preserved.' : ''}`}
        </Alert>
      ) : null}
      {trail.alert === 'warning' ? (
        <Alert tone="warning" kind="Review" title="Audit trail needs review" testId="audit-trail-alert">
          {health?.message ?? 'The audit trail reported a state the desk does not recognise.'}
        </Alert>
      ) : null}
      {trail.alert === 'unknown' ? (
        <Alert tone="neutral" kind="Not reported" title="Trail health was not reported" testId="audit-trail-alert">
          The server did not say whether the audit trail is readable.
        </Alert>
      ) : null}
    </>
  );
}

function TrailHealth({ data, refreshing }: { data: OpsAudit; refreshing: boolean }) {
  const health = data.health;
  const trail = trailView(health?.state);
  return (
    <Panel title="Trail health" busy={refreshing}
      actions={<StatusBadge state={health?.state ?? 'unknown'} tone={trail.tone} label={trail.label} />}>
      <TrailNotice health={health} />
      <dl className="desk-facts">
        <div><dt>Retained entries</dt><dd>{formatCount(data.total)}</dd></div>
        <div><dt>Capacity</dt><dd>{formatCount(data.capacity)}</dd></div>
        <div><dt>Oldest entry</dt><dd>{formatUtc(data.oldestAt)}</dd></div>
        <div><dt>Last write</dt><dd>{data.lastWriteOk == null
          ? <StatusBadge state="unknown" label="Unconfirmed" />
          : data.lastWriteOk ? <StatusBadge state="ok" label="Recorded" /> : <StatusBadge state="bad" label="Failed" />}</dd></div>
      </dl>
    </Panel>
  );
}

function RecentActions({ area, areas, rows, entryCount, refreshing, onArea }: {
  area: string; areas: string[]; rows: Row[]; entryCount: number; refreshing: boolean; onArea: (next: string) => void;
}) {
  return (
    <Panel title="Recent actions" busy={refreshing}
      description={`Showing ${rows.length} of ${entryCount} fetched entries. The filter applies to the fetched entries only.`}>
      <Field id="audit-area" label="Filter by area" hint="Only areas present in the fetched entries are listed.">
        <Select id="audit-area" value={area} onChange={event => onArea(event.target.value)}>
          <option value="">All areas</option>
          {areas.map(value => <option key={value} value={value}>{labelForState(value)}</option>)}
        </Select>
      </Field>
      <DataTable caption="Recent admin actions" columns={columns} rows={rows} rowKey={row => String(row.rowId)} initialSort={{ key: 'time', direction: 'desc' }} dense
        emptyState={area ? (
          <EmptyState title="No actions in this area" description="Try another area, or clear the filter to see every fetched entry."
            action={<Button variant="secondary" size="small" onClick={() => onArea('')}>Clear filter</Button>} />
        ) : (
          <EmptyState title="No audit entries returned" description="There are no entries in the returned window." />
        )} />
    </Panel>
  );
}

export function AuditPage() {
  const [params, setParams] = useSearchParams();
  const audit = useAdminResource(loadAudit, POLL_MS);
  const data = audit.result.data;
  const stale = isStaleSnapshot(audit.result) || isOlderThan(audit.updatedAt, POLL_MS * 2);
  const entries = useMemo(() => data?.entries ?? [], [data]);
  // The area filter lists only areas that appear in the fetched entries, so it can never offer an empty choice.
  const areas = useMemo(
    () => [...new Set(entries.map(entry => entry.area).filter((area): area is string => typeof area === 'string' && area.length > 0))].sort(),
    [entries],
  );
  const requested = params.get('area') ?? '';
  const area = areas.includes(requested) ? requested : '';
  const rows: Row[] = entries.map((entry, index) => ({ ...entry, rowId: index })).filter(entry => !area || entry.area === area);
  useShellStatus({ iso: audit.updatedAt, refreshing: audit.refreshing, stale, refresh: audit.refresh });

  const header = <PageHeader eyebrow="Changes" title="Audit log" description="Recorded operator actions. Actor IDs are pseudonyms; targets and private configuration are omitted." />;
  if (isDenied(audit.result)) {
    return <div className="page-stack">{header}<DeniedGate refresh={audit.refresh} /></div>;
  }

  return (
    <div className={cn('page-stack', stale && 'is-stale')}>
      {header}
      <ResourceNotice result={audit.result} refresh={audit.refresh} />
      {data ? <>
        <TrailHealth data={data} refreshing={audit.refreshing} />
        <RecentActions area={area} areas={areas} rows={rows} entryCount={entries.length} refreshing={audit.refreshing}
          onArea={next => setParams(next ? { area: next } : {})} />
      </> : <>
        <Panel title="Trail health"><SkeletonBlock rows={3} /></Panel>
        <Panel title="Recent actions"><SkeletonBlock rows={5} /></Panel>
      </>}
    </div>
  );
}
