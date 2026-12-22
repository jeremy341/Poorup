import { botModel, type BotProviderInput } from './chart-data';
import ChartCanvas from './ChartCanvas';
import { ChartFigure } from './ChartFigure';

interface BotUsageChartProps {
  rows: BotProviderInput[];
}

// AI decisions attempted and fallbacks per provider. The fallback rate's denominator is decisions attempted, and
// the summary and every footer say so.
export default function BotUsageChart({ rows }: BotUsageChartProps) {
  const model = botModel(rows);
  return (
    <ChartFigure
      summary={model.summary}
      legend={[
        { label: 'AI decisions attempted', tone: 'primary' },
        { label: 'Fallbacks to house engine', tone: 'secondary' },
      ]}
      footnote="Fallback rate = fallbacks divided by decisions attempted."
      table={{
        caption: 'Bot decisions and fallbacks by provider',
        headers: ['Provider', 'Mode', 'Attempted', 'Fallbacks', 'Fallback rate'],
        rows: model.table.map(row => [row.provider, row.mode, row.attempted, row.fallbacks, row.rate]),
      }}
    >
      {rows.length === 0 ? <p className="chart-blank">No bot decisions recorded in this window</p> : <ChartCanvas
        horizontal
        ariaLabel={model.summary}
        axis={model.labels}
        series={[
          { label: 'AI decisions attempted', data: model.decisions, tone: 'primary' },
          { label: 'Fallbacks to house engine', data: model.fallbacks, tone: 'secondary' },
        ]}
        titles={model.titles}
        footers={model.footers}
        unit="decisions"
        height={200}
      />}
    </ChartFigure>
  );
}
