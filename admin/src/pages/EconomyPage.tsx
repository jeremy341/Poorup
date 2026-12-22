import { formatCount, formatNumber, formatPercent, formatSeconds } from '../lib/format';
import type { AnalyticsBalance, DataState, EventRow, RangeKey } from '../lib/types';
import { DataTable, type Column } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { DefinitionGrid, Grid, Stack } from '../components/ui/Layout';
import { SectionCard } from '../components/ui/Panel';
import { ShieldCheck } from 'lucide-react';
import './desk-pages.css';
import { PageHeader } from '../components/ui/PageHeader';
import { RangeControl } from '../components/ui/RangeControl';
import { StatTile } from '../components/ui/StatTile';
import { StateDisplay } from '../components/ui/StateDisplay';
import { EconomyAdoption, readAdoption } from './EconomyAdoption';
import { measureWord, tileValue } from './tileValue';
import { DeniedGate } from './pageStates';
import {
  AnalyticsTabs, DeskSection, RollupLoadState, RollupNotices, RollupTimestamp, asCount, definitionFor, measureFootnote, measureState,
  readFirstBreakdown, useAnalyticsRollup, useAnalyticsRows, DataQualityCard, measureCell, type Measure,
} from './analyticsShared';

interface EconomyView {
  adoption?: Record<string, Measure>;
  volatility?: Measure;
  liquidationRate?: Measure;
  shortDefaultRate?: Measure;
  optionExerciseRate?: Measure;
  negativeCashPrevention?: Measure;
}

interface EconomyTileProps { measure: Measure | undefined; flag: DataState | undefined }

function EconomyMetric({ id, label, measure, flag, definition, format = formatPercent }: EconomyTileProps & {
  id: string; label: string; definition: string; format?: (value?: number | null) => string;
}) {
  const value = measure?.value;
  return <StatTile id={id} label={label} flag={false} value={tileValue(value, format(value), measureWord(measure))}
    state={flag ?? measureState(measure)} definition={definitionFor(measure, definition)} footnote={measureFootnote(measure)} />;
}

function VolatilityTile({ measure, flag }: EconomyTileProps) {
  const value = measure?.value;
  const observations = asCount(measure?.observations);
  return <StatTile id="median-volatility" label="Median volatility" flag={false}
    value={tileValue(value, formatNumber(value, 2), measureWord(measure))}
    state={flag ?? measureState(measure)} definition={definitionFor(measure, 'median of recorded volatility observations')}
    sampleSize={observations}
    footnote={observations === 0 ? 'No volatility observations were recorded in this window.' : measureFootnote(measure)} />;
}

function MarketMechanics({ view, flag }: { view: EconomyView | undefined; flag: DataState | undefined }) {
  const metrics = view ?? {};
  return (
    <DeskSection id="mechanics-heading" title="Market mechanics" note="Rates use the denominator the rollup recorded.">
      <div className="tile-grid--five">
        <EconomyMetric id="liquidation-rate" label="Liquidation rate" measure={metrics.liquidationRate} flag={flag} definition="liquidations / margin positions" />
        <EconomyMetric id="short-default-rate" label="Short default rate" measure={metrics.shortDefaultRate} flag={flag} definition="short defaults / short positions" />
        <EconomyMetric id="option-exercise-rate" label="Option exercise rate" measure={metrics.optionExerciseRate} flag={flag} definition="exercise attempts / collateralized options" />
        <VolatilityTile measure={metrics.volatility} flag={flag} />
        <EconomyMetric id="negative-cash-prevention" label="Negative cash prevented" measure={metrics.negativeCashPrevention} flag={flag} definition="Recorded prevention events" format={formatCount} />
      </div>
      {!view ? <StateDisplay compact state="unobserved" detail="This server did not include an economy breakdown in the rollup response." /> : null}
    </DeskSection>
  );
}

function EconomyPrivacy({ data, withheld }: { data: AnalyticsBalance; withheld: number }) {
  const suppressedPanels = asCount(data.suppression?.suppressedPanels);
  const rollupSuppressions = asCount(data.dataQuality?.suppressionCount);
  const minimum = asCount(data.suppression?.minimumCohort);
  const count = (value: number | undefined) => value === undefined ? undefined : formatCount(value);
  const reported = [suppressedPanels, rollupSuppressions, minimum].some(value => value !== undefined);
  const nothingWithheld = [suppressedPanels, rollupSuppressions, withheld].every(value => value === 0);
  return (
    <SectionCard title="Privacy and coverage" icon={ShieldCheck} description="Small cohorts are withheld, not shown as zero.">
      {!reported ? (
        <StateDisplay compact state="unobserved" detail="This server did not report suppression or coverage counts for this window." />
      ) : (
        <>
          {nothingWithheld ? (
            <StateDisplay compact state="zero" title="No panels withheld" detail="Every reported panel met the cohort minimum in this window." />
          ) : null}
          <DefinitionGrid layout="rows" items={[
            { term: 'Minimum cohort', value: count(minimum) },
            { term: 'Suppressed panels', value: count(suppressedPanels) },
            { term: 'Rollup suppressions', value: count(rollupSuppressions) },
            { term: 'Cohorts in this table', value: `${formatCount(withheld)} withheld` },
          ]} />
        </>
      )}
    </SectionCard>
  );
}

const eventColumns: Column<EventRow>[] = [
  { key: 'event', header: 'Event (recorded ID)', sortValue: row => row.eventId ?? null, render: row => <span className="cell-primary">{row.eventId ?? 'Not recorded'}</span> },
  { key: 'eligible', header: 'Eligible', align: 'right', sortValue: row => asCount(row.eligibility?.value) ?? null, render: row => measureCell(row.eligibility, formatCount) },
  { key: 'active', header: 'Warning to active', align: 'right', sortValue: row => asCount(row.warningToActive?.value) ?? null, render: row => measureCell(row.warningToActive, formatPercent) },
  { key: 'turnout', header: 'Vote turnout', align: 'right', sortValue: row => asCount(row.turnout?.value) ?? null, render: row => measureCell(row.turnout, formatPercent) },
  { key: 'recovery', header: 'Recovery', align: 'right', sortValue: row => asCount(row.recoveryRate?.value) ?? null, render: row => measureCell(row.recoveryRate, formatPercent) },
  { key: 'median', header: 'Median length', align: 'right', sortValue: row => asCount(row.medianDuration?.value) ?? null, render: row => measureCell(row.medianDuration, formatSeconds) },
];

function EventsSection({ range }: { range: RangeKey }) {
  const { rows, status } = useAnalyticsRows<EventRow>('events', range);
  return (
    <SectionCard title="Global events" description="How often each market event reached play in this window." flush busy={status === 'loading'}>
      <DataTable dense caption="Global event outcomes" columns={eventColumns} rows={rows} rowKey={row => String(row.eventId)}
        emptyState={status === 'failure'
          ? <EmptyState title="Event table could not be loaded" description="The other figures on this page are unaffected." />
          : status === 'loading' ? <p>Loading events…</p>
          : <EmptyState title="No global events recorded" description="Events appear here once a match triggers one." />} />
    </SectionCard>
  );
}

function EconomyBreakdown({ data, range, stale }: { data: AnalyticsBalance; range: RangeKey; stale: boolean }) {
  const view = readFirstBreakdown<EconomyView>(data);
  const adoption = readAdoption(view?.adoption);
  return (
    <div className={stale ? 'stack is-stale' : 'stack'}>
      <RollupNotices data={data} suppressionInPanel />
      <MarketMechanics view={view} flag={stale ? 'stale' : undefined} />
      <Grid layout="main-aside" align="start">
        <EconomyAdoption adoption={adoption} range={range} minimum={asCount(data.suppression?.minimumCohort)} />
        <Stack>
          <EconomyPrivacy data={data} withheld={adoption.withheld} />
          <DataQualityCard data={data} />
        </Stack>
      </Grid>
      <EventsSection range={range} />
    </div>
  );
}

export function EconomyPage() {
  const { balance, data, failure, stale, range, select } = useAnalyticsRollup('economy');
  // A denied session sees the shared gate and the tabs for navigation, and no data.
  if (failure?.kind === 'denied') {
    return (
      <div className="page-stack">
        <PageHeader title="Economy" eyebrow="Analytics" />
        <AnalyticsTabs range={range} />
        <DeniedGate refresh={balance.refresh} />
      </div>
    );
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Economy"
        eyebrow="Analytics"
        description="Feature adoption and market mechanics, from the analytics rollup."
        meta={data?.generatedAt ? <RollupTimestamp value={data.generatedAt} /> : undefined}
        actions={<RangeControl range={range} onSelect={select} />}
      >
        <AnalyticsTabs range={range} />
      </PageHeader>

      <RollupLoadState status={balance.result.status} failure={failure} hasSnapshot={data !== undefined}
        label="Economy analytics" groups={[5, 3]} />

      {data ? <EconomyBreakdown data={data} range={range} stale={stale} /> : null}
    </div>
  );
}
