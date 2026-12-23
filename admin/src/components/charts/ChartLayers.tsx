// SVG layers drawn inside the Bklit BarChart: gap marks and tracks behind the bars, then axis and value text.
import { useId } from 'react';
import { useChartStable } from './bklit/chart-context';
import { seriesGapMarks } from './chart-data';
import { axisTicks, clipLabel, gapRuns, type CanvasSeries } from './chart-layout';

interface LayerProps {
  series: CanvasSeries[];
  groupGap: number;
}

// Where each category and each series inside it sits, matching the arithmetic of the Bklit Bar.
function useSlots({ series, groupGap }: LayerProps) {
  const { data, barScale, bandWidth, innerWidth, innerHeight, orientation, yScale } = useChartStable();
  if (!barScale || !bandWidth) return null;
  const rows = orientation === 'horizontal';
  const thickness = (bandWidth - groupGap * (series.length - 1)) / series.length;
  const start = (index: number) => barScale(String(index)) ?? 0;
  const step = barScale.step();
  return {
    count: data.length,
    rows,
    innerWidth,
    innerHeight,
    bandWidth,
    thickness,
    step,
    start,
    seriesStart: (index: number, position: number) => start(index) + position * (thickness + groupGap),
    value: (value: number) => yScale(value) ?? 0,
  };
}

export function BackdropLayer(props: LayerProps) {
  const slots = useSlots(props);
  const hatch = `chart-hatch-${useId().replace(/:/g, '')}`;
  if (!slots) return null;
  const { rows, count, innerWidth, innerHeight, thickness, step } = slots;
  const marks = seriesGapMarks(props.series.map(item => item.data));
  if (rows) {
    return (
      <g>
        {Array.from({ length: count }, (_, index) => props.series.map((item, position) => (
          <rect
            key={`${item.tone}-${index}`}
            className={(item.data[index] ?? null) === null ? 'chart-track chart-track--gap' : 'chart-track'}
            x={0}
            y={slots.seriesStart(index, position)}
            width={innerWidth}
            height={thickness}
            rx={4}
          />
        )))}
      </g>
    );
  }
  const half = (step - slots.bandWidth) / 2;
  return (
    <g>
      <defs>
        <pattern id={hatch} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line className="chart-hatch-line" x1={0} y1={0} x2={0} y2={6} />
        </pattern>
      </defs>
      {gapRuns({ count, series: props.series }).map(run => {
        const x = slots.start(run.start) - half + 1;
        const width = slots.start(run.end) + slots.bandWidth + half - x - 1;
        return (
          <g key={run.start}>
            <rect className="chart-gap-fill" fill={`url(#${hatch})`} x={x} y={0} width={width} height={innerHeight} />
            <line className="chart-gap-mark" x1={x + 2} x2={x + width - 2} y1={innerHeight} y2={innerHeight} />
            {width >= 68 ? <text className="chart-gap-text" x={x + width / 2} y={innerHeight / 2} textAnchor="middle" dominantBaseline="middle">not recorded</text> : null}
          </g>
        );
      })}
      {/* One series reported and the other not: a dashed tick at the missing bar, so it never reads as zero. */}
      {props.series.map((item, position) => (marks[position] ?? []).map((missing, index) => (missing ? (
        <line
          key={`${item.tone}-${index}`}
          className={`chart-gap-tick chart-gap-tick--${item.tone}`}
          x1={slots.seriesStart(index, position)}
          x2={slots.seriesStart(index, position) + thickness}
          y1={innerHeight - 4}
          y2={innerHeight - 4}
        />
      ) : null)))}
    </g>
  );
}

interface AxisProps extends LayerProps {
  labels: string[];
  ticks: number[];
  title?: string | undefined;
  format: (value: number | null) => string;
}

export function AxisLayer({ labels, ticks, title, format, ...props }: AxisProps) {
  const slots = useSlots(props);
  if (!slots) return null;
  const { rows, innerWidth, innerHeight, thickness, bandWidth } = slots;
  if (rows) {
    return (
      <g className="chart-axis">
        {labels.map((label, index) => (
          <g key={`${index}-${label}`}>
            <text className="chart-row-label" x={0} y={slots.start(index) - 7}><title>{label}</title>{clipLabel({ label, width: innerWidth })}</text>
            {props.series.map((item, position) => (
              <text key={item.tone} className="chart-row-value" x={innerWidth + 8} y={slots.seriesStart(index, position) + thickness / 2} dominantBaseline="central">
                {format(item.data[index] ?? null)}
              </text>
            ))}
          </g>
        ))}
      </g>
    );
  }
  const only = props.series.length === 1 ? props.series[0] : undefined;
  const peak = only ? Math.max(...only.data.map(value => value ?? -1)) : -1;
  const peakAt = only && peak > 0 ? only.data.indexOf(peak) : -1;
  return (
    <g className="chart-axis">
      <line className="chart-baseline" x1={0} x2={innerWidth} y1={innerHeight + 0.5} y2={innerHeight + 0.5} />
      {title ? <text className="chart-axis-title" x={-36} y={-16}>{title}</text> : null}
      {ticks.map(tick => (
        <text key={tick} className="chart-tick" x={-8} y={slots.value(tick)} textAnchor="end" dominantBaseline="central">{tick}</text>
      ))}
      {axisTicks({ labels, centre: index => slots.start(index) + bandWidth / 2, innerWidth }).map(tick => (
        <text key={tick.index} className="chart-tick" x={tick.x} y={innerHeight + 18} textAnchor={tick.anchor}>{labels[tick.index]}</text>
      ))}
      {peakAt >= 0 ? (
        <text className="chart-peak" x={slots.start(peakAt) + bandWidth / 2} y={slots.value(peak) - 6} textAnchor="middle">{format(peak)}</text>
      ) : null}
    </g>
  );
}
