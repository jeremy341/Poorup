import type { RangeKey } from '../../lib/types';
import { adoptionModel, type AdoptionInput } from './chart-data';
import ChartCanvas from './ChartCanvas';
import { ChartFigure } from './ChartFigure';

interface AdoptionChartProps {
  range: RangeKey;
  rows: AdoptionInput[];
  minimumCohort?: number;
}

// Feature adoption as a share of eligible matches. Bars carry numerator and denominator in their labels; withheld
// cohorts are listed as their own state and are never drawn as a bar or as zero.
export default function AdoptionChart({ range, rows, minimumCohort }: AdoptionChartProps) {
  const model = adoptionModel(range, rows, minimumCohort);
  const height = Math.max(120, model.bars.length * 34 + 40);
  return (
    <ChartFigure
      summary={model.summary}
      legend={[
        { label: 'Adoption: used of eligible matches', tone: 'primary' },
        { label: 'Withheld for privacy', tone: null, note: 'listed below, not drawn' },
      ]}
      table={{
        caption: 'Feature adoption with used and eligible counts',
        headers: ['Feature', 'State', 'Adoption', 'Used', 'Eligible'],
        rows: model.table.map(row => [row.feature, row.state, row.adoption, row.used, row.eligible]),
      }}
      extra={model.withheld.length > 0 ? (
        <ul className="chart-withheld">
          {model.withheld.map(item => (
            <li key={item.feature}><span className="cell-primary">{item.feature}</span> · withheld ({item.reason}), not zero</li>
          ))}
        </ul>
      ) : null}
    >
      {model.bars.length > 0 ? (
        <ChartCanvas
          ariaLabel={model.summary}
          axis={model.bars.map(bar => bar.label)}
          series={[{ label: 'Adoption', data: model.bars.map(bar => Math.round(bar.value * 1000) / 10), tone: 'primary' }]}
          titles={model.bars.map(bar => bar.feature)}
          footers={model.bars.map(bar => bar.label)}
          unit="%"
          percent
          horizontal
          height={height}
        />
      ) : <p className="chart-empty">No feature adoption was measured in this window.</p>}
    </ChartFigure>
  );
}
