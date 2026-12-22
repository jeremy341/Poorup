import type { RangeKey } from '../../lib/types';
import type { WindowSlot } from '../../lib/buckets';
import { activityModel, WINDOW_BUCKETS } from './chart-data';
import ChartCanvas from './ChartCanvas';
import { ChartFigure } from './ChartFigure';

interface MatchActivityChartProps {
  range: RangeKey;
  slots: WindowSlot[];
}

// Matches started per bucket for the selected window. Lazy-loaded by the pages that render it.
export default function MatchActivityChart({ range, slots }: MatchActivityChartProps) {
  const model = activityModel(range, slots, 'matches');
  return (
    <ChartFigure
      summary={model.summary}
      legend={[
        { label: 'Matches started', tone: 'primary' },
        { label: 'Not recorded', tone: null, note: 'dashed gap, not zero' },
      ]}
      table={{ caption: 'Matches started per bucket (UTC)', headers: ['Bucket (UTC)', 'Matches started'], rows: model.table.map(row => [row.bucket, row.value]) }}
    >
      {model.coverage.reported === 0 ? <p className="chart-blank">Nothing recorded in this window</p> : <ChartCanvas
        axisTitle={`Matches per ${WINDOW_BUCKETS[range].unit} (UTC)`}
        ariaLabel={model.summary}
        axis={model.axis}
        series={[{ label: 'Matches started', data: model.values, tone: 'primary' }]}
        titles={model.titles}
        footers={model.footers}
        unit="matches"
        height={220}
      />}
    </ChartFigure>
  );
}
