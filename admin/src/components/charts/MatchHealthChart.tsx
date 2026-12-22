import type { RangeKey } from '../../lib/types';
import type { WindowSlot } from '../../lib/buckets';
import { healthModel, WINDOW_BUCKETS } from './chart-data';
import ChartCanvas from './ChartCanvas';
import { ChartFigure } from './ChartFigure';

interface MatchHealthChartProps {
  range: RangeKey;
  slots: WindowSlot[];
}

// Starts and completions per bucket. Completions are drawn only when the server sends them per bucket.
export default function MatchHealthChart({ range, slots }: MatchHealthChartProps) {
  const model = healthModel(range, slots);
  const series = [
    { label: 'Starts', data: model.starts, tone: 'primary' as const },
    ...(model.completions ? [{ label: 'Completions', data: model.completions, tone: 'secondary' as const }] : []),
  ];
  return (
    <ChartFigure
      summary={model.summary}
      legend={[
        { label: 'Starts', tone: 'primary' },
        model.completions
          ? { label: 'Completions', tone: 'secondary' as const }
          : { label: 'Completions', tone: null, note: 'not reported by this server' },
      ]}
      table={{
        caption: 'Match starts and completions per bucket (UTC)',
        headers: ['Bucket (UTC)', 'Starts', 'Completions'],
        rows: model.table.map(row => [row.bucket, row.starts, row.completions]),
      }}
    >
      {model.coverage.reported === 0 ? <p className="chart-blank">Nothing recorded in this window</p> : <ChartCanvas
        axisTitle={`Matches per ${WINDOW_BUCKETS[range].unit} (UTC)`}
        ariaLabel={model.summary}
        axis={model.axis}
        series={series}
        titles={model.titles}
        footers={model.footers}
        unit="matches"
        height={240}
      />}
    </ChartFigure>
  );
}
