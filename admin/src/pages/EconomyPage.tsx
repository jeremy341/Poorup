import { lazy, Suspense } from 'react';
import { formatCount, formatNumber, formatPercent } from '../lib/format';
import type { AnalyticsBalance, DataState, RangeKey } from '../lib/types';
import { Card } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { RangeControl } from '../components/ui/RangeControl';
import { StatTile } from '../components/ui/StatTile';
import { StatusBadge } from '../components/ui/StatusBadge';
import { StateDisplay } from '../components/ui/StateDisplay';
import { DataTable } from '../components/ui/DataTable';
import type { Column } from '../components/ui/DataTable';
import { ChartSkeleton } from '../components/charts/ChartSkeleton';
import type { AdoptionInput } from '../components/charts/chart-data';

// The chart code (chart.js) loads only when this page is opened, not with the admin's main bundle.
const AdoptionChart = lazy(() => import('../components/charts/AdoptionChart'));
import { measureWord, tileValue } from './tileValue';
import { DeniedGate } from './pageStates';
import {
  AnalyticsTabs, DeskSection, RollupLoadState, RollupNotices, RollupTimestamp, asCount, definitionFor, measureFootnote, measureState,
  readFirstBreakdown, useAnalyticsRollup, type Measure,
} from './analyticsShared';

interface EconomyView {
  adoption?: Record<string, Measure>;
  volatility?: Measure;
  liquidationRate?: Measure;
  shortDefaultRate?: Measure;
  optionExerciseRate?: Measure;
  negativeCashPrevention?: Measure;
}

interface AdoptionRow {
  feature: string;
  measure: Measure | undefined;
  suppressed: boolean;
  reason: string | undefined;
}

function adoptionRows(view: EconomyView | undefined): AdoptionRow[] {
  if (!view?.adoption) return [];
  return Object.keys(view.adoption)
    .filter(feature => Object.prototype.hasOwnProperty.call(view.adoption, feature))
    .sort((left, right) => left.localeCompare(right))
    .map(feature => {
      const raw = view.adoption?.[feature];
      const suppressed = raw?.suppressed === true;
      return {
        feature,
        measure: suppressed ? undefined : raw,
        suppressed,
        reason: suppressed ? raw?.suppressionReason ?? 'MIN_COHORT' : undefined,
      };
    });
}

// The chart reads the same adoption map as the table, so a suppressed cohort is withheld in both places.
function adoptionInputs(view: EconomyView | undefined): AdoptionInput[] {
  if (!view?.adoption) return [];
  return Object.keys(view.adoption)
    .filter(feature => Object.prototype.hasOwnProperty.call(view.adoption, feature))
    .map(feature => {
      const raw = view.adoption?.[feature];
      return {
        feature,
        value: raw?.suppressed === true ? undefined : raw?.value,
        numerator: asCount(raw?.numerator),
        denominator: asCount(raw?.denominator),
        suppressed: raw?.suppressed === true,
        reason: raw?.suppressionReason,
      };
    });
}

const adoptionColumns: Column<AdoptionRow>[] = [
  { key: 'feature', header: 'Feature (recorded ID)', sortValue: row => row.feature, render: row => <span className="cell-primary">{row.feature}</span> },
  {
    key: 'cohort', header: 'Cohort',
    render: row => row.suppressed
      ? <StatusBadge state="unknown" label={row.reason ? `Suppressed · ${row.reason}` : 'Suppressed'} />
      : <span className="cell-detail">Measured</span>,
  },
  { key: 'value', header: 'Adoption', align: 'right', sortValue: row => asCount(row.measure?.value) ?? null, render: row => row.suppressed ? '—' : formatPercent(row.measure?.value) },
  { key: 'used', header: 'Used', align: 'right', sortValue: row => asCount(row.measure?.numerator) ?? null, render: row => formatCount(row.measure?.numerator) },
  { key: 'eligible', header: 'Eligible', align: 'right', sortValue: row => asCount(row.measure?.denominator) ?? null, render: row => formatCount(row.measure?.denominator) },
];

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

function countWithheld(rows: AdoptionRow[]): number {
  return rows.filter(row => row.suppressed).length;
}

function formatCoverage(value: number | undefined): string {
  return value === undefined ? 'Not reported' : formatCount(value);
}

function MarketMechanics({ view, flag }: { view: EconomyView | undefined; flag: DataState | undefined }) {
  return (
    <DeskSection id="mechanics-heading" title="Market mechanics" note="Rates use the denominator the rollup recorded; a blank means there was none.">
      <div className="tile-grid--five">
        <EconomyMetric id="liquidation-rate" label="Liquidation rate" measure={view?.liquidationRate} flag={flag} definition="liquidations / margin positions" />
        <EconomyMetric id="short-default-rate" label="Short default rate" measure={view?.shortDefaultRate} flag={flag} definition="short defaults / short positions" />
        <EconomyMetric id="option-exercise-rate" label="Option exercise rate" measure={view?.optionExerciseRate} flag={flag} definition="exercise attempts / collateralized options" />
        <VolatilityTile measure={view?.volatility} flag={flag} />
        <EconomyMetric id="negative-cash-prevention" label="Negative cash prevented" measure={view?.negativeCashPrevention} flag={flag} definition="Recorded prevention events" format={formatCount} />
      </div>
      {!view ? <StateDisplay compact state="unobserved" detail="This server did not include an economy breakdown in the rollup response." /> : null}
    </DeskSection>
  );
}

function EconomyAdoption({ view, range, minimum }: { view: EconomyView | undefined; range: RangeKey; minimum: number | undefined }) {
  const features = adoptionRows(view);
  const withheld = countWithheld(features);
  return (
    <DeskSection id="adoption-heading" title="Feature adoption" note="Used ÷ eligible, per feature.">
      <Card>
        <Suspense fallback={<ChartSkeleton height={160} />}>
          <AdoptionChart range={range} rows={adoptionInputs(view)} minimumCohort={minimum} />
        </Suspense>
      </Card>
      <Card padding="none">
        <DataTable
          dense
          caption="Feature adoption with used and eligible counts"
          columns={adoptionColumns}
          rows={features}
          rowKey={row => row.feature}
          emptyState={<StateDisplay compact state="empty" detail="No feature adoption was recorded in this window. This is an empty state, not a suppressed or failed response." />}
        />
      </Card>
      {withheld > 0 ? (
        <StateDisplay compact state="suppressed" title={`${formatCount(withheld)} ${withheld === 1 ? 'cohort' : 'cohorts'} withheld for privacy`}
          detail={`Below the minimum cohort${minimum === undefined ? '' : ` of ${formatCount(minimum)}`}. Their rates are not shown, and they are not zero.`} />
      ) : null}
    </DeskSection>
  );
}

function EconomyPrivacy({ data, view }: { data: AnalyticsBalance; view: EconomyView | undefined }) {
  const suppressedPanels = asCount(data.suppression?.suppressedPanels);
  const rollupSuppressions = asCount(data.dataQuality?.suppressionCount);
  const minimum = asCount(data.suppression?.minimumCohort);
  const withheld = countWithheld(adoptionRows(view));
  const reported = [suppressedPanels, rollupSuppressions, minimum].some(value => value !== undefined);
  const nothingWithheld = [suppressedPanels, rollupSuppressions, withheld].every(value => value === 0);
  return (
    <DeskSection id="privacy-heading" title="Privacy and coverage" note="Cohort suppression is counted here only.">
      {!reported ? (
        <StateDisplay compact state="unobserved" detail="This server did not report suppression or coverage counts for this window." />
      ) : (
        <>
          {nothingWithheld ? (
            <StateDisplay compact state="zero" title="No panels withheld" detail="Every reported panel met the cohort minimum in this window." />
          ) : null}
          <dl className="readiness-list">
            <div><dt>Minimum cohort</dt><dd>{formatCoverage(minimum)}</dd></div>
            <div><dt>Suppressed panels</dt><dd>{formatCoverage(suppressedPanels)}</dd></div>
            <div><dt>Rollup suppressions</dt><dd>{formatCoverage(rollupSuppressions)}</dd></div>
            <div><dt>Cohorts in this table</dt><dd>{formatCount(withheld)} withheld</dd></div>
          </dl>
        </>
      )}
    </DeskSection>
  );
}

export function EconomyPage() {
  const { balance, data, failure, stale, range, select } = useAnalyticsRollup('economy');
  const view = data ? readFirstBreakdown<EconomyView>(data) : undefined;
  const flag: DataState | undefined = stale ? 'stale' : undefined;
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

      {data ? (
        <div className={stale ? 'stack is-stale' : 'stack'}>
          <RollupNotices data={data} suppressionInPanel />

          <MarketMechanics view={view} flag={flag} />

          <EconomyAdoption view={view} range={range} minimum={asCount(data.suppression?.minimumCohort)} />

          <EconomyPrivacy data={data} view={view} />
        </div>
      ) : null}
    </div>
  );
}
