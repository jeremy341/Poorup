import { lazy, Suspense } from 'react';
import { ChartSkeleton } from '../components/charts/ChartSkeleton';
import type { AdoptionInput } from '../components/charts/chart-data';
import { Card } from '../components/ui/Card';
import { DataTable, type Column } from '../components/ui/DataTable';
import { StateDisplay } from '../components/ui/StateDisplay';
import { StatusBadge } from '../components/ui/StatusBadge';
import { formatCount, formatPercent } from '../lib/format';
import type { RangeKey } from '../lib/types';
import { asCount, DeskSection, type Measure } from './analyticsShared';

// The chart library loads only when this section is displayed.
const AdoptionChart = lazy(() => import('../components/charts/AdoptionChart'));

interface AdoptionRow {
  feature: string;
  measure?: Measure;
  reason?: string;
  suppressed: boolean;
}

interface AdoptionSnapshot {
  features: AdoptionRow[];
  chartRows: AdoptionInput[];
  withheld: number;
}

// Classify each cohort once. Both presentations share the result, so neither can show a suppressed rate.
function adoptionRow([feature, measure]: [string, Measure]): AdoptionRow {
  if (measure?.suppressed !== true) return { feature, measure, suppressed: false };
  return { feature, reason: measure.suppressionReason ?? 'MIN_COHORT', suppressed: true };
}

function chartRow({ feature, measure, suppressed, reason }: AdoptionRow): AdoptionInput {
  return {
    feature, suppressed, reason,
    value: measure?.value, numerator: asCount(measure?.numerator), denominator: asCount(measure?.denominator),
  };
}

export function readAdoption(adoption: Record<string, Measure> | null | undefined): AdoptionSnapshot {
  const cohorts = Object.entries(adoption ?? {}).map(adoptionRow);
  const chartRows = cohorts.map(chartRow);
  const features = [...cohorts].sort((left, right) => left.feature.localeCompare(right.feature));
  return { features, chartRows, withheld: cohorts.filter(cohort => cohort.suppressed).length };
}

function CohortState({ row }: { row: AdoptionRow }) {
  if (!row.suppressed) return <span className="cell-detail">Measured</span>;
  return <StatusBadge state="unknown" label={row.reason ? `Suppressed · ${row.reason}` : 'Suppressed'} />;
}

const adoptionColumns: Column<AdoptionRow>[] = [
  { key: 'feature', header: 'Feature (recorded ID)', sortValue: row => row.feature, render: row => <span className="cell-primary">{row.feature}</span> },
  { key: 'cohort', header: 'Cohort', render: row => <CohortState row={row} /> },
  { key: 'value', header: 'Adoption', align: 'right', sortValue: row => asCount(row.measure?.value) ?? null, render: row => formatPercent(row.measure?.value) },
  { key: 'used', header: 'Used', align: 'right', sortValue: row => asCount(row.measure?.numerator) ?? null, render: row => formatCount(row.measure?.numerator) },
  { key: 'eligible', header: 'Eligible', align: 'right', sortValue: row => asCount(row.measure?.denominator) ?? null, render: row => formatCount(row.measure?.denominator) },
];

function WithheldNotice({ count, minimum }: { count: number; minimum: number | undefined }) {
  if (!count) return null;
  const label = count === 1 ? 'cohort' : 'cohorts';
  const limit = minimum === undefined ? '' : ` of ${formatCount(minimum)}`;
  return (
    <StateDisplay compact state="suppressed" title={`${formatCount(count)} ${label} withheld for privacy`}
      detail={`Below the minimum cohort${limit}. Their rates are not shown, and they are not zero.`} />
  );
}

export function EconomyAdoption({ adoption, range, minimum }: { adoption: AdoptionSnapshot; range: RangeKey; minimum: number | undefined }) {
  const { features, chartRows, withheld } = adoption;
  return (
    <DeskSection id="adoption-heading" title="Feature adoption" note="Used ÷ eligible, per feature.">
      <Card>
        <Suspense fallback={<ChartSkeleton height={160} />}>
          <AdoptionChart range={range} rows={chartRows} minimumCohort={minimum} />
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
      <WithheldNotice count={withheld} minimum={minimum} />
    </DeskSection>
  );
}
