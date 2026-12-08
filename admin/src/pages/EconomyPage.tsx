import { formatCount, formatNumber, formatPercent } from '../lib/format';
import type { AnalyticsBalance, DataState, RangeKey } from '../lib/types';
import { PageHeader } from '../components/ui/PageHeader';
import { RangeControl } from '../components/ui/RangeControl';
import { StatTile } from '../components/ui/StatTile';
import { StateDisplay } from '../components/ui/StateDisplay';
import { EconomyAdoption, readAdoption } from './EconomyAdoption';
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

function formatCoverage(value: number | undefined): string {
  return value === undefined ? 'Not reported' : formatCount(value);
}

function MarketMechanics({ view, flag }: { view: EconomyView | undefined; flag: DataState | undefined }) {
  const metrics = view ?? {};
  return (
    <DeskSection id="mechanics-heading" title="Market mechanics" note="Rates use the denominator the rollup recorded; a blank means there was none.">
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

function EconomyBreakdown({ data, range, stale }: { data: AnalyticsBalance; range: RangeKey; stale: boolean }) {
  const view = readFirstBreakdown<EconomyView>(data);
  const adoption = readAdoption(view?.adoption);
  return (
    <div className={stale ? 'stack is-stale' : 'stack'}>
      <RollupNotices data={data} suppressionInPanel />
      <MarketMechanics view={view} flag={stale ? 'stale' : undefined} />
      <EconomyAdoption adoption={adoption} range={range} minimum={asCount(data.suppression?.minimumCohort)} />
      <EconomyPrivacy data={data} withheld={adoption.withheld} />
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
