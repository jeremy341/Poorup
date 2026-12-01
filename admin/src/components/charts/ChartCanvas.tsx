import { useRef } from 'react';
import { Bar } from 'react-chartjs-2';
import type { ChartOptions, Plugin } from 'chart.js';
import './chart-setup';
import { useChartPalette, type ChartPalette } from './chart-palette';
import { seriesGapMarks } from './chart-data';
import { formatCount, formatPercent } from '../../lib/format';

export interface CanvasSeries {
  label: string;
  data: Array<number | null>;
  tone: 'primary' | 'secondary';
}

interface ChartCanvasProps {
  ariaLabel: string;
  axis: string[];
  series: CanvasSeries[];
  titles: string[];
  footers: string[];
  unit: string;
  // Percent bars take values in 0 to 100 and print with a percent sign.
  percent?: boolean;
  horizontal?: boolean;
  height: number;
}

// A zero is drawn on the hairline baseline. A bucket no series reported is a gap: a dashed mark on the baseline,
// labelled "not recorded" where the slot is wide enough to carry the words. Where one series is reported and another
// is not, the missing series gets a short dashed tick in its own colour at its bar, so it never reads as zero.
const GAP_DASH = [3, 2];
// Bar thickness of grouped series; the per-series ticks are placed one bar apart.
const GROUPED_THICKNESS = { vertical: 11, horizontal: 12 };

interface SeriesGapMark {
  colour: string;
  marks: boolean[];
}

function baselinePlugin(palette: ChartPalette, horizontal: boolean): Plugin<'bar'> {
  return {
    id: 'deskBaseline',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea } = chart;
      const scale = horizontal ? chart.scales.x : chart.scales.y;
      if (!chartArea || !scale) return;
      const zero = Math.round(scale.getPixelForValue(0)) + 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.strokeStyle = palette.baseline;
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      if (horizontal) {
        ctx.moveTo(zero, chartArea.top);
        ctx.lineTo(zero, chartArea.bottom);
      } else {
        ctx.moveTo(chartArea.left, zero);
        ctx.lineTo(chartArea.right, zero);
      }
      ctx.stroke();
      ctx.restore();
    },
  };
}

function gapPlugin(palette: ChartPalette, gaps: boolean[], seriesMarks: SeriesGapMark[], horizontal: boolean): Plugin<'bar'> {
  return {
    id: 'deskGaps',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea } = chart;
      const value = horizontal ? chart.scales.x : chart.scales.y;
      const category = horizontal ? chart.scales.y : chart.scales.x;
      if (!chartArea || !value || !category) return;
      const zero = Math.round(value.getPixelForValue(0)) + 0.5;
      const slot = gaps.length > 0 ? (horizontal ? chartArea.height : chartArea.width) / gaps.length : 0;
      const wideEnough = slot >= 20;
      ctx.save();
      ctx.lineWidth = 1;
      ctx.setLineDash(GAP_DASH);
      // Per-series ticks: each sits on the baseline at its own bar, in that series' colour.
      const step = horizontal ? GROUPED_THICKNESS.horizontal : GROUPED_THICKNESS.vertical;
      seriesMarks.forEach((mark, seriesIndex) => {
        const offset = (seriesIndex - (seriesMarks.length - 1) / 2) * step;
        ctx.strokeStyle = mark.colour;
        mark.marks.forEach((isMark, index) => {
          if (!isMark) return;
          const position = Math.round(category.getPixelForValue(index) + offset) + 0.5;
          ctx.beginPath();
          if (horizontal) {
            ctx.moveTo(zero - 5, position);
            ctx.lineTo(zero + 5, position);
          } else {
            ctx.moveTo(position, zero - 5);
            ctx.lineTo(position, zero + 5);
          }
          ctx.stroke();
        });
      });
      ctx.strokeStyle = palette.gapLabel;
      ctx.fillStyle = palette.gapLabel;
      ctx.font = `10px ${palette.monoFont}`;
      ctx.textBaseline = 'middle';
      gaps.forEach((isGap, index) => {
        if (!isGap) return;
        const position = Math.round(category.getPixelForValue(index)) + 0.5;
        ctx.beginPath();
        if (horizontal) {
          ctx.moveTo(zero, position - 6);
          ctx.lineTo(zero, position + 6);
          ctx.stroke();
          if (wideEnough) ctx.fillText('not recorded', zero + 6, position);
        } else {
          ctx.moveTo(position - 6, zero);
          ctx.lineTo(position + 6, zero);
          ctx.stroke();
          if (wideEnough) {
            ctx.save();
            ctx.translate(position, zero - 6);
            ctx.rotate(-Math.PI / 2);
            ctx.textAlign = 'left';
            ctx.fillText('not recorded', 0, 0);
            ctx.restore();
          }
        }
      });
      ctx.restore();
    },
  };
}

function optionsFor(palette: ChartPalette, props: ChartCanvasProps): ChartOptions<'bar'> {
  const horizontal = props.horizontal === true;
  const valueAxis = horizontal ? 'x' : 'y';
  const categoryAxis = horizontal ? 'y' : 'x';
  const tick = { color: palette.label, font: { family: palette.monoFont, size: 11 } };
  return {
    responsive: true,
    maintainAspectRatio: false,
    layout: { padding: { top: 8, right: 8 } },
    animation: palette.reducedMotion ? false : { duration: 180 },
    indexAxis: horizontal ? 'y' : 'x',
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: palette.tooltipBackground,
        titleColor: palette.tooltipForeground,
        bodyColor: palette.tooltipForeground,
        footerColor: palette.tooltipMuted,
        borderColor: palette.grid,
        borderWidth: 1,
        cornerRadius: 6,
        padding: 8,
        titleFont: { family: palette.sansFont, size: 12, weight: 600 },
        bodyFont: { family: palette.sansFont, size: 12 },
        footerFont: { family: palette.sansFont, size: 11, weight: 400 },
        callbacks: {
          title: items => props.titles[items[0]?.dataIndex ?? 0] ?? '',
          label: context => {
            const raw = context.raw;
            if (raw === null || raw === undefined) return `${context.dataset.label}: Not recorded`;
            if (props.percent) return `${context.dataset.label}: ${formatPercent(Number(raw) / 100)}`;
            return `${context.dataset.label}: ${formatCount(Number(raw))} ${props.unit}`;
          },
          footer: items => (props.footers[items[0]?.dataIndex ?? 0] ? [props.footers[items[0]?.dataIndex ?? 0] ?? ''] : []),
        },
      },
    },
    scales: {
      [valueAxis]: {
        beginAtZero: true,
        ...(props.percent ? { max: 100 } : {}),
        border: { display: false },
        grid: { color: palette.grid, lineWidth: 1, drawTicks: false },
        ticks: { ...tick, precision: 0, padding: 6, ...(props.percent ? { callback: (tickValue: string | number) => `${tickValue}%` } : {}) },
      },
      [categoryAxis]: {
        border: { display: false },
        grid: { display: false },
        ticks: { ...tick, autoSkip: true, maxRotation: 0, padding: 6 },
      },
    },
  };
}

// One chart: bars on a hairline baseline, a legend-free canvas (the legend is the ChartFigure's HTML list, so it can
// use the same tokens as the rest of the page), tooltips with the value, the interval and the sample size.
export default function ChartCanvas(props: ChartCanvasProps) {
  const holder = useRef<HTMLDivElement>(null);
  const { palette, version } = useChartPalette(holder);
  const horizontal = props.horizontal === true;
  const gaps = props.axis.map((_, index) => props.series.every(series => series.data[index] === null || series.data[index] === undefined));
  const colours: Record<CanvasSeries['tone'], string> = { primary: palette.primary, secondary: palette.secondary };
  const marks = seriesGapMarks(props.series.map(series => series.data));
  const seriesMarks: SeriesGapMark[] = props.series.map((series, index) => ({ colour: colours[series.tone], marks: marks[index] ?? [] }));
  const data = {
    labels: props.axis,
    datasets: props.series.map(series => ({
      label: series.label,
      data: series.data,
      backgroundColor: colours[series.tone],
      borderRadius: 4,
      borderSkipped: false as const,
      // A fixed thickness keeps grouped series side by side. A capped (flex) thickness spreads them across the category.
      barThickness: props.series.length > 1 ? (horizontal ? GROUPED_THICKNESS.horizontal : GROUPED_THICKNESS.vertical) : (horizontal ? 22 : 24),
    })),
  };
  return (
    <div ref={holder} className="chart-canvas" style={{ height: props.height }}>
      <Bar
        key={version}
        role="img"
        aria-label={props.ariaLabel}
        data={data}
        options={optionsFor(palette, props)}
        plugins={[baselinePlugin(palette, horizontal), gapPlugin(palette, gaps, seriesMarks, horizontal)]}
      />
    </div>
  );
}
