import { lazy, Suspense, useCallback, useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../lib/api';
import { formatCount, formatNumber, formatPercent, formatUtc } from '../lib/format';
import { failureCopy } from '../lib/failure';
import { readRange } from '../lib/ranges';
import { useAdminResource } from '../lib/useAdminResource';
import { useShellStatus } from '../shell/AppShell';
import type { DataState, RangeKey } from '../lib/types';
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
import { failureState, measureWord, tileValue } from './tileValue';
import { DeniedGate } from './pageStates';
import {
  AnalyticsFootprint, AnalyticsTabs, DeskSection, RollupNotices, asCount, definitionFor, measureFootnote, measureState,
  readFirstBreakdown, type Measure,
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

export function EconomyPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawRange = searchParams.get('range');
  const range: RangeKey = readRange(rawRange);

  useEffect(() => {
    if (rawRange !== null && rawRange !== range) {
      setSearchParams(previous => {
        const next = new URLSearchParams(previous);
        next.set('range', range);
        return next;
      }, { replace: true });
    }
  }, [rawRange, range, setSearchParams]);

  const load = useCallback((signal: AbortSignal) => api.balance('economy', range, signal), [range]);
  const balance = useAdminResource(load, 60_000);
  useShellStatus({
    iso: balance.updatedAt,
    refreshing: balance.refreshing,
    stale: balance.result.status === 'failure' || balance.result.data?.dataQuality?.stale === true,
    refresh: balance.refresh,
  });

  const data = balance.result.data;
  const view = data ? readFirstBreakdown<EconomyView>(data) : undefined;
  const failure = balance.result.status === 'failure' ? balance.result.error : null;
  const fromFailure = failure !== null;
  const stale = fromFailure || data?.dataQuality?.stale === true;
  const flag: DataState | undefined = stale ? 'stale' : undefined;
  const features = adoptionRows(view);
  const suppressedRows = features.filter(row => row.suppressed);

  const suppression = data?.suppression;
  const quality = data?.dataQuality;
  const suppressedPanels = asCount(suppression?.suppressedPanels);
  const rollupSuppressions = asCount(quality?.suppressionCount);
  const minimum = asCount(suppression?.minimumCohort);
  const suppressionReported = suppressedPanels !== undefined || rollupSuppressions !== undefined || minimum !== undefined;
  const nothingWithheld = suppressedPanels === 0 && rollupSuppressions === 0 && suppressedRows.length === 0;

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
        meta={data?.generatedAt ? <span className="verdict-meta">Rollup generated {formatUtc(data.generatedAt)}</span> : undefined}
        actions={<RangeControl range={range} onSelect={next => setSearchParams(previous => {
          const params = new URLSearchParams(previous);
          params.set('range', next);
          return params;
        })} />}
      >
        <AnalyticsTabs range={range} />
      </PageHeader>

      {balance.result.status === 'loading' && !data ? <><StateDisplay state="loading" /><AnalyticsFootprint groups={[5, 3]} /></> : null}
      {failure ? (
        <>
          <StateDisplay state={failureState(failure.kind, data !== undefined)} {...failureCopy(failure, 'Economy analytics')}
            detail={data ? 'Showing the last good snapshot while the live refresh is failing.' : failureCopy(failure, 'Economy analytics').detail} />
          {data ? null : <AnalyticsFootprint groups={[5, 3]} />}
        </>
      ) : null}

      {data ? (
        <div className={stale ? 'stack is-stale' : 'stack'}>
          <RollupNotices data={data} suppressionInPanel />

          <DeskSection id="mechanics-heading" title="Market mechanics" note="Rates use the denominator the rollup recorded; a blank means there was none.">
            <div className="tile-grid--five">
              <StatTile id="liquidation-rate" label="Liquidation rate" flag={false}
                value={tileValue(view?.liquidationRate?.value, formatPercent(view?.liquidationRate?.value), measureWord(view?.liquidationRate))}
                state={flag ?? measureState(view?.liquidationRate)}
                definition={definitionFor(view?.liquidationRate, 'liquidations / margin positions')} footnote={measureFootnote(view?.liquidationRate)} />
              <StatTile id="short-default-rate" label="Short default rate" flag={false}
                value={tileValue(view?.shortDefaultRate?.value, formatPercent(view?.shortDefaultRate?.value), measureWord(view?.shortDefaultRate))}
                state={flag ?? measureState(view?.shortDefaultRate)}
                definition={definitionFor(view?.shortDefaultRate, 'short defaults / short positions')} footnote={measureFootnote(view?.shortDefaultRate)} />
              <StatTile id="option-exercise-rate" label="Option exercise rate" flag={false}
                value={tileValue(view?.optionExerciseRate?.value, formatPercent(view?.optionExerciseRate?.value), measureWord(view?.optionExerciseRate))}
                state={flag ?? measureState(view?.optionExerciseRate)}
                definition={definitionFor(view?.optionExerciseRate, 'exercise attempts / collateralized options')} footnote={measureFootnote(view?.optionExerciseRate)} />
              <StatTile id="median-volatility" label="Median volatility" flag={false}
                value={tileValue(view?.volatility?.value, formatNumber(view?.volatility?.value, 2), measureWord(view?.volatility))}
                state={flag ?? measureState(view?.volatility)}
                definition={definitionFor(view?.volatility, 'median of recorded volatility observations')}
                sampleSize={asCount(view?.volatility?.observations)}
                footnote={asCount(view?.volatility?.observations) === 0 ? 'No volatility observations were recorded in this window.' : measureFootnote(view?.volatility)} />
              <StatTile id="negative-cash-prevention" label="Negative cash prevented" flag={false}
                value={tileValue(view?.negativeCashPrevention?.value, formatCount(view?.negativeCashPrevention?.value), measureWord(view?.negativeCashPrevention))}
                state={flag ?? measureState(view?.negativeCashPrevention)}
                definition={definitionFor(view?.negativeCashPrevention, 'Recorded prevention events')} footnote={measureFootnote(view?.negativeCashPrevention)} />
            </div>
            {!view ? <StateDisplay compact state="unobserved" detail="This server did not include an economy breakdown in the rollup response." /> : null}
          </DeskSection>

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
            {suppressedRows.length > 0 ? (
              <StateDisplay compact state="suppressed" title={`${formatCount(suppressedRows.length)} ${suppressedRows.length === 1 ? 'cohort' : 'cohorts'} withheld for privacy`}
                detail={`Below the minimum cohort${minimum === undefined ? '' : ` of ${formatCount(minimum)}`}. Their rates are not shown, and they are not zero.`} />
            ) : null}
          </DeskSection>

          <DeskSection id="privacy-heading" title="Privacy and coverage" note="Cohort suppression is counted here only.">
            {!suppressionReported ? (
              <StateDisplay compact state="unobserved" detail="This server did not report suppression or coverage counts for this window." />
            ) : (
              <>
                {nothingWithheld ? (
                  <StateDisplay compact state="zero" title="No panels withheld" detail="Every reported panel met the cohort minimum in this window." />
                ) : null}
                <dl className="readiness-list">
                  <div><dt>Minimum cohort</dt><dd>{minimum === undefined ? 'Not reported' : formatCount(minimum)}</dd></div>
                  <div><dt>Suppressed panels</dt><dd>{suppressedPanels === undefined ? 'Not reported' : formatCount(suppressedPanels)}</dd></div>
                  <div><dt>Rollup suppressions</dt><dd>{rollupSuppressions === undefined ? 'Not reported' : formatCount(rollupSuppressions)}</dd></div>
                  <div><dt>Cohorts in this table</dt><dd>{formatCount(suppressedRows.length)} withheld</dd></div>
                </dl>
              </>
            )}
          </DeskSection>
        </div>
      ) : null}
    </div>
  );
}
