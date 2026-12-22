import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { List, ShieldCheck } from 'lucide-react';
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
import { DefinitionGrid } from '../components/ui/Layout';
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
interface Filters { area: string; outcome: string }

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
  { key: 'target', header: 'Target', sortValue: row => row.target ?? null, render: row => row.target && row.target !== 'unknown' ? row.target : <span className="reading-missing">Not recorded</span> },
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
    <Panel title="Trail health" icon={ShieldCheck} busy={refreshing}
      tone={trail.tone === 'bad' ? 'danger' : trail.tone === 'warn' ? 'warning' : 'default'}
      actions={<StatusBadge state={health?.state ?? 'unknown'} tone={trail.tone} label={trail.label} />}>
      <TrailNotice health={health} />
      <DefinitionGrid items={[
        { term: 'Retained entries', value: typeof data.total === 'number' ? formatCount(data.total) : undefined },
        { term: 'Capacity', value: typeof data.capacity === 'number' ? formatCount(data.capacity) : undefined, detail: 'Oldest entries drop first.' },
        { term: 'Oldest entry', value: data.oldestAt ? formatUtc(data.oldestAt) : undefined },
        { term: 'Last write', value: data.lastWriteOk == null
          ? <StatusBadge state="unknown" label="Unconfirmed" />
          : data.lastWriteOk ? <StatusBadge state="ok" label="Recorded" /> : <StatusBadge state="bad" label="Failed" /> },
        { term: 'Failed in fetched entries', value: formatCount(data.entries.filter(entry => entry.outcome === 'failed').length) },
      ]} />
    </Panel>
  );
}

function RecentActions({ filters, options, rows, entryCount, refreshing, onFilter }: {
  filters: Filters; options: Record<keyof Filters, string[]>; rows: Row[]; entryCount: number; refreshing: boolean;
  onFilter: (next: Filters) => void;
}) {
  const choices = (all: string, values: string[]) => [{ value: '', label: all }, ...values.map(value => ({ value, label: labelForState(value) }))];
  const filtered = Boolean(filters.area || filters.outcome);
  return (
    <Panel title="Recent actions" icon={List} busy={refreshing}
      description={`Showing ${rows.length} of ${entryCount} fetched entries. Filters apply to the fetched entries only.`}>
      <div className="audit-filters">
        <Field id="audit-area" label="Filter by area">
          <Select id="audit-area" value={filters.area} onValueChange={area => onFilter({ ...filters, area })}
            options={choices('All areas', options.area)} />
        </Field>
        <Field id="audit-outcome" label="Filter by outcome">
          <Select id="audit-outcome" value={filters.outcome} onValueChange={outcome => onFilter({ ...filters, outcome })}
            options={choices('All outcomes', options.outcome)} />
        </Field>
        {filtered ? <Button variant="ghost" size="small" onClick={() => onFilter({ area: '', outcome: '' })}>Clear filters</Button> : null}
      </div>
      <DataTable caption="Recent admin actions" columns={columns} rows={rows} rowKey={row => String(row.rowId)} initialSort={{ key: 'time', direction: 'desc' }} dense
        emptyState={filtered
          ? <EmptyState title="No actions match these filters" description="Clear the filters to see every fetched entry." />
          : <EmptyState title="No audit entries returned" description="There are no entries in the returned window." />} />
    </Panel>
  );
}

function present(entries: AuditEntry[], key: keyof Filters): string[] {
  return [...new Set(entries.map(entry => entry[key]).filter((value): value is string => typeof value === 'string' && value.length > 0))].sort();
}

export function AuditPage() {
  const [params, setParams] = useSearchParams();
  const audit = useAdminResource(loadAudit, POLL_MS);
  const data = audit.result.data;
  const stale = isStaleSnapshot(audit.result) || isOlderThan(audit.updatedAt, POLL_MS * 2);
  const entries = useMemo(() => data?.entries ?? [], [data]);
  // Each filter lists only values present in the fetched entries, so it can never offer an empty choice.
  const options = useMemo(() => ({ area: present(entries, 'area'), outcome: present(entries, 'outcome') }), [entries]);
  const pick = (key: keyof Filters) => {
    const requested = params.get(key) ?? '';
    return options[key].includes(requested) ? requested : '';
  };
  const filters: Filters = { area: pick('area'), outcome: pick('outcome') };
  const rows: Row[] = entries.map((entry, index) => ({ ...entry, rowId: index }))
    .filter(entry => (!filters.area || entry.area === filters.area) && (!filters.outcome || entry.outcome === filters.outcome));
  useShellStatus({ iso: audit.updatedAt, refreshing: audit.refreshing, stale, refresh: audit.refresh });

  const header = <PageHeader eyebrow="Changes" title="Audit log" description="Recorded operator actions. Actor IDs are pseudonyms. Keys, URLs and messages are never stored." />;
  if (isDenied(audit.result)) {
    return <div className="page-stack">{header}<DeniedGate refresh={audit.refresh} /></div>;
  }

  return (
    <div className={cn('page-stack', stale && 'is-stale')}>
      {header}
      <ResourceNotice result={audit.result} refresh={audit.refresh} />
      {data ? <>
        <TrailHealth data={data} refreshing={audit.refreshing} />
        <RecentActions filters={filters} options={options} rows={rows} entryCount={entries.length} refreshing={audit.refreshing}
          onFilter={next => setParams(Object.fromEntries(Object.entries(next).filter(([, value]) => value)))} />
      </> : <>
        <Panel title="Trail health"><SkeletonBlock rows={3} /></Panel>
        <Panel title="Recent actions"><SkeletonBlock rows={5} /></Panel>
      </>}
    </div>
  );
}
