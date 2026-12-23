import { lazy, Suspense } from 'react';
import { formatCount, formatSeconds, formatPercent } from '../lib/format';
import { windowBuckets, type WindowSlot } from '../lib/buckets';
import type { AnalyticsBalance, DataState, Kpi, RangeKey, RulesetRow } from '../lib/types';
import './desk-pages.css';
import { Card } from '../components/ui/Card';
import { DataTable, type Column } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { Grid, Stack } from '../components/ui/Layout';
import { SectionCard } from '../components/ui/Panel';
import { PageHeader } from '../components/ui/PageHeader';
import { RangeControl } from '../components/ui/RangeControl';
import { StatTile } from '../components/ui/StatTile';
import { StateDisplay } from '../components/ui/StateDisplay';
import { ChartSkeleton } from '../components/charts/ChartSkeleton';
import { measureWord, tileValue } from './tileValue';
import { DeniedGate } from './pageStates';
import {
  AnalyticsTabs, DeskSection, RollupLoadState, RollupNotices, RollupTimestamp, asCount, definitionFor, measureFootnote, measureState,
  readFirstBreakdown, useAnalyticsRollup, useAnalyticsRows, DataQualityCard, measureCell, type Measure,
} from './analyticsShared';

// The chart code (chart.js) loads only when this page is opened, not with the admin's main bundle.
const MatchHealthChart = lazy(() => import('../components/charts/MatchHealthChart'));

interface MatchHealthView {
  startedMatches?: number;
  completedMatches?: number;
  stalledMatches?: number;
  starts?: number;
  completions?: number;
  stalls?: number;
  completionRate?: Measure;
  durationMedian?: Measure;
  durationP95?: Measure;
  reconnectRate?: Measure;
  afkRate?: Measure;
  bankruptcies?: Measure;
  comebacks?: Measure;
  denominators?: { startedMatches?: number; completedRounds?: number };
}

interface MatchMeasureProps { view: MatchHealthView | undefined; flag: DataState | undefined }

interface MatchTileProps {
  id: string;
  label: string;
  measure: Measure | undefined;
  flag: DataState | undefined;
}

// The server compares "started" and "completion rate" with the previous window of the same length.
// A window it could not compare has no comparison, and the tile says nothing about it.
function comparisonNote(kpi: Kpi | undefined, format: (value: number) => string, delta: (value: number) => string): string | undefined {
  const comparison = kpi?.comparison;
  if (!comparison) return undefined;
  const sign = comparison.delta > 0 ? '+' : comparison.delta < 0 ? '−' : '±';
  return `${sign}${delta(Math.abs(comparison.delta))} vs ${comparison.period} (${format(comparison.value)}).`;
}

function MatchCount({ id, label, value, flag, note }: { id: string; label: string; value: number | undefined; flag: DataState | undefined; note?: string }) {
  return <StatTile id={id} label={label} flag={false} footnote={note ?? 'Counted in the selected window.'}
    value={tileValue(value, formatCount(value))} state={flag ?? (value === undefined ? 'unobserved' : 'zero')} />;
}

function MatchMeasure({ id, label, measure, flag, format, definition, note }: MatchTileProps & {
  format: (value?: number | null) => string; definition: string; note?: string;
}) {
  const value = measure?.value;
  // StatTile has two detail lines. With a period comparison, the formula gives way to the measured counts.
  const counts = measureFootnote(measure);
  const formula = definitionFor(measure, definition);
  return <StatTile id={id} label={label} flag={false}
    value={tileValue(value, format(value), measureWord(measure))} state={flag ?? measureState(measure)}
    definition={note ? counts ?? formula : formula} footnote={note ?? counts} />;
}

function DurationMeasure({ id, label, measure, flag }: MatchTileProps) {
  const value = measure?.value;
  const sampleSize = asCount(measure?.sampleSize);
  return <StatTile id={id} label={label} flag={false}
    value={tileValue(value, formatSeconds(value), measureWord(measure))} state={flag ?? measureState(measure)}
    sampleSize={sampleSize}
    footnote={sampleSize === 0 ? 'No duration samples were recorded in this window.'
      : measureFootnote(measure) ?? (sampleSize === undefined ? undefined : `${formatCount(sampleSize)} recorded matches.`)} />;
}

function MatchActivitySection({ buckets, range }: { buckets: WindowSlot[]; range: RangeKey }) {
  return (
    <DeskSection id="activity-heading" title="Match activity" note="Starts and completions per bucket. A bucket the rollup did not report is a gap, never zero.">
      <Card>
        {buckets.length > 0
          ? <Suspense fallback={<ChartSkeleton height={220} />}><MatchHealthChart range={range} slots={buckets} /></Suspense>
          : <EmptyState title="No series points recorded" description="The rollup returned no buckets for this window." />}
      </Card>
    </DeskSection>
  );
}

function MatchOutcomes({ view = {}, flag, kpis }: MatchMeasureProps & { kpis: Kpi[] }) {
  const started = asCount(view.startedMatches ?? view.starts);
  const completed = asCount(view.completedMatches ?? view.completions);
  const stalled = asCount(view.stalledMatches ?? view.stalls);
  const kpi = (id: string) => kpis.find(item => item.id === id);
  return (
    <DeskSection id="outcomes-heading" title="Outcomes" note="Measured in the selected window.">
      <div className="tile-grid--four">
        <MatchCount id="started" label="Matches started" value={started} flag={flag}
          note={comparisonNote(kpi('started'), formatCount, formatCount)} />
        <MatchCount id="completed" label="Completed" value={completed} flag={flag} />
        <MatchCount id="stalled" label="Stalled" value={stalled} flag={flag} />
        <MatchMeasure id="completion-rate" label="Completion rate" measure={view.completionRate} flag={flag}
          format={formatPercent} definition="completed / started"
          note={comparisonNote(kpi('completion-rate'), value => formatPercent(value), value => `${(value * 100).toFixed(1)} pts`)} />
      </div>
    </DeskSection>
  );
}

function MatchRecovery({ view, flag }: MatchMeasureProps) {
  return (
    <DeskSection id="recovery-heading" title="Player friction" note="Reconnect and AFK rates use started matches as the denominator.">
      <div className="tile-grid--four">
        <MatchMeasure id="reconnect-rate" label="Reconnect rate" measure={view?.reconnectRate} flag={flag} format={formatPercent} definition="reconnects / started" />
        <MatchMeasure id="afk-rate" label="AFK rate" measure={view?.afkRate} flag={flag} format={formatPercent} definition="AFK seats / started" />
        <MatchMeasure id="bankruptcies" label="Bankruptcies" measure={view?.bankruptcies} flag={flag} format={formatCount} definition="Recorded events" />
        <MatchMeasure id="comebacks" label="Comebacks" measure={view?.comebacks} flag={flag} format={formatCount} definition="Recorded events" />
      </div>
    </DeskSection>
  );
}

function MatchDuration({ view, flag }: MatchMeasureProps) {
  return (
    <DeskSection id="duration-heading" title="Match length">
      <div className="tile-grid">
        <DurationMeasure id="duration-median" label="Median match length" measure={view?.durationMedian} flag={flag} />
        <DurationMeasure id="duration-p95" label="P95 match length" measure={view?.durationP95} flag={flag} />
      </div>
      {!view ? <StateDisplay compact state="unobserved" detail="This server did not include a match-health breakdown in the rollup response." /> : null}
    </DeskSection>
  );
}

const rulesetColumns: Column<RulesetRow>[] = [
  { key: 'ruleset', header: 'Ruleset', sortValue: row => row.rulesetPreset ?? null, render: row => <span className="cell-primary">{row.rulesetPreset ?? 'Not recorded'}</span> },
  { key: 'board', header: 'Board', sortValue: row => row.boardVariant ?? null, render: row => row.boardVariant ?? 'Not recorded' },
  { key: 'started', header: 'Started', align: 'right', sortValue: row => asCount(row.started) ?? null, render: row => asCount(row.started) === undefined ? 'Not recorded' : formatCount(row.started) },
  { key: 'completed', header: 'Completed', align: 'right', sortValue: row => asCount(row.completed) ?? null, render: row => asCount(row.completed) === undefined ? 'Not recorded' : formatCount(row.completed) },
  { key: 'rate', header: 'Completion', align: 'right', sortValue: row => asCount(row.completionRate?.value) ?? null, render: row => measureCell(row.completionRate, formatPercent) },
  { key: 'median', header: 'Median length', align: 'right', sortValue: row => asCount(row.medianDuration?.value) ?? null, render: row => measureCell(row.medianDuration, formatSeconds) },
];

function RulesetSection({ range }: { range: RangeKey }) {
  const { rows, status } = useAnalyticsRows<RulesetRow>('rulesets', range);
  return (
    <SectionCard title="By ruleset and board" description="An association, not a cause: different rulesets attract different tables." flush busy={status === 'loading'}>
      <DataTable dense caption="Match outcomes by ruleset and board" columns={rulesetColumns} rows={rows}
        rowKey={row => `${row.rulesetPreset}|${row.boardVariant}`}
        emptyState={status === 'failure'
          ? <EmptyState title="Ruleset table could not be loaded" description="The other figures on this page are unaffected." />
          : status === 'loading' ? <p>Loading rulesets…</p>
          : <EmptyState title="No ruleset rows in this window" description="Rows appear once matches are recorded." />} />
    </SectionCard>
  );
}

function MatchBreakdown({ data, range, stale }: { data: AnalyticsBalance; range: RangeKey; stale: boolean }) {
  const view = readFirstBreakdown<MatchHealthView>(data);
  const flag = stale ? 'stale' : undefined;
  const buckets = windowBuckets(range, data.series ?? [], data.generatedAt);
  const denominators = view?.denominators;
  return (
    <div className={stale ? 'stack is-stale' : 'stack'}>
      <RollupNotices data={data} />
      <MatchOutcomes view={view} flag={flag} kpis={data.overview.kpis ?? []} />
      <Grid layout="main-aside" align="start">
        <MatchActivitySection buckets={buckets} range={range} />
        <Stack>
          <MatchDuration view={view} flag={flag} />
          <DataQualityCard data={data} extra={denominators ? [
            { term: 'Started matches (denominator)', value: formatCount(denominators.startedMatches) },
            { term: 'Completed rounds', value: formatCount(denominators.completedRounds) },
          ] : []} />
        </Stack>
      </Grid>
      <MatchRecovery view={view} flag={flag} />
      <RulesetSection range={range} />
    </div>
  );
}

export function MatchHealthPage() {
  const { balance, data, failure, stale, range, select } = useAnalyticsRollup('match-health');
  // A denied session sees the shared gate and the tabs for navigation, and no data.
  if (failure?.kind === 'denied') {
    return (
      <div className="page-stack">
        <PageHeader title="Match health" eyebrow="Analytics" />
        <AnalyticsTabs range={range} />
        <DeniedGate refresh={balance.refresh} />
      </div>
    );
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Match health"
        eyebrow="Analytics"
        description="Starts, completions, stalls, reconnects and AFK, from the analytics rollup."
        meta={data?.generatedAt ? <RollupTimestamp value={data.generatedAt} /> : undefined}
        actions={<RangeControl range={range} onSelect={select} />}
      >
        <AnalyticsTabs range={range} />
      </PageHeader>

      <RollupLoadState status={balance.result.status} failure={failure} hasSnapshot={data !== undefined}
        label="Match health" groups={[4, 4, 2]} />

      {data ? <MatchBreakdown data={data} range={range} stale={stale} /> : null}
    </div>
  );
}
