import { lazy, Suspense } from 'react';
import { formatCount, formatSeconds, formatPercent } from '../lib/format';
import { windowBuckets, type WindowSlot } from '../lib/buckets';
import type { DataState, RangeKey } from '../lib/types';
import { Card } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { RangeControl } from '../components/ui/RangeControl';
import { StatTile } from '../components/ui/StatTile';
import { StateDisplay } from '../components/ui/StateDisplay';
import { ChartSkeleton } from '../components/charts/ChartSkeleton';
import { measureWord, tileValue } from './tileValue';
import { DeniedGate } from './pageStates';
import {
  AnalyticsTabs, DeskSection, RollupLoadState, RollupNotices, RollupTimestamp, asCount, definitionFor, measureFootnote, measureState,
  readFirstBreakdown, useAnalyticsRollup, type Measure,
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

function MatchCount({ id, label, value, flag }: { id: string; label: string; value: number | undefined; flag: DataState | undefined }) {
  return <StatTile id={id} label={label} flag={false} footnote="Counted in the selected window."
    value={tileValue(value, formatCount(value))} state={flag ?? (value === undefined ? 'unobserved' : 'zero')} />;
}

function MatchMeasure({ id, label, measure, flag, format, definition }: MatchTileProps & {
  format: (value?: number | null) => string; definition: string;
}) {
  const value = measure?.value;
  return <StatTile id={id} label={label} flag={false}
    value={tileValue(value, format(value), measureWord(measure))}
    state={flag ?? measureState(measure)} definition={definitionFor(measure, definition)} footnote={measureFootnote(measure)} />;
}

function DurationMeasure({ id, label, measure, flag }: MatchTileProps) {
  const value = measure?.value;
  const sampleSize = asCount(measure?.sampleSize);
  return <StatTile id={id} label={label} flag={false}
    value={tileValue(value, formatSeconds(value), measureWord(measure))} state={flag ?? measureState(measure)}
    sampleSize={sampleSize}
    footnote={sampleSize === 0 ? 'No duration samples were recorded in this window.' : measureFootnote(measure)} />;
}

function MatchActivitySection({ buckets, range }: { buckets: WindowSlot[]; range: RangeKey }) {
  return (
    <DeskSection id="activity-heading" title="Match activity" note="Starts and completions per bucket for the selected window. A bucket the rollup did not report is a gap marked not recorded, never zero.">
      <Card>
        {buckets.length > 0
          ? <Suspense fallback={<ChartSkeleton height={220} />}><MatchHealthChart range={range} slots={buckets} /></Suspense>
          : <p className="chart-empty">No series points recorded in this window.</p>}
      </Card>
    </DeskSection>
  );
}

function MatchOutcomes({ view = {}, flag }: MatchMeasureProps) {
  const started = asCount(view.startedMatches ?? view.starts);
  const completed = asCount(view.completedMatches ?? view.completions);
  const stalled = asCount(view.stalledMatches ?? view.stalls);
  return (
    <DeskSection id="outcomes-heading" title="Outcomes" note="Counts are measured in the selected window. A blank value means the rollup did not report it.">
      <div className="tile-grid--four">
        <MatchCount id="started" label="Matches started" value={started} flag={flag} />
        <MatchCount id="completed" label="Completed" value={completed} flag={flag} />
        <MatchCount id="stalled" label="Stalled" value={stalled} flag={flag} />
        <MatchMeasure id="completion-rate" label="Completion rate" measure={view.completionRate} flag={flag}
          format={formatPercent} definition="completed / started" />
      </div>
    </DeskSection>
  );
}

function MatchRecovery({ view, flag }: MatchMeasureProps) {
  return (
    <DeskSection id="recovery-heading" title="Reconnect and AFK" note="Both rates use started matches as the denominator. A rate is only shown when that denominator exists.">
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
    <DeskSection id="duration-heading" title="Match length" note="Durations are shown with their recorded sample counts.">
      <div className="tile-grid">
        <DurationMeasure id="duration-median" label="Median match length" measure={view?.durationMedian} flag={flag} />
        <DurationMeasure id="duration-p95" label="P95 match length" measure={view?.durationP95} flag={flag} />
      </div>
      {view?.denominators ? (
        <p className="panel-description">
          Rollup denominators: {formatCount(view.denominators.startedMatches)} started matches,
          {' '}{formatCount(view.denominators.completedRounds)} completed rounds.
        </p>
      ) : null}
      {!view ? <StateDisplay compact state="unobserved" detail="This server did not include a match-health breakdown in the rollup response." /> : null}
    </DeskSection>
  );
}

export function MatchHealthPage() {
  const { balance, data, failure, stale, range, select } = useAnalyticsRollup('match-health');
  const view = data ? readFirstBreakdown<MatchHealthView>(data) : undefined;
  const flag = stale ? 'stale' : undefined;
  const buckets = data ? windowBuckets(range, data.series ?? [], data.generatedAt) : [];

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

      {data ? (
        <div className={stale ? 'stack is-stale' : 'stack'}>
          <RollupNotices data={data} />

          <MatchActivitySection buckets={buckets} range={range} />

          <MatchOutcomes view={view} flag={flag} />

          <MatchRecovery view={view} flag={flag} />

          <MatchDuration view={view} flag={flag} />
        </div>
      ) : null}
    </div>
  );
}
