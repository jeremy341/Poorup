import { useRef } from 'react';
import { Bar } from 'react-chartjs-2';
import type { ChartOptions, Plugin, Scale, TooltipItem } from 'chart.js';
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

interface GapPainter {
  ctx: CanvasRenderingContext2D;
  category: Scale;
  zero: number;
  horizontal: boolean;
}

function pixelFor(category: Scale, index: number, offset = 0): number {
  return Math.round(category.getPixelForValue(index) + offset) + 0.5;
}

function drawTick({ ctx }: GapPainter, start: [number, number], end: [number, number]): void {
  ctx.beginPath();
  ctx.moveTo(...start);
  ctx.lineTo(...end);
  ctx.stroke();
}

function drawSeriesMarks(painter: GapPainter, seriesMarks: SeriesGapMark[]): void {
  const { ctx, category, zero, horizontal } = painter;
  const step = GROUPED_THICKNESS[horizontal ? 'horizontal' : 'vertical'];
  seriesMarks.forEach(({ colour, marks }, seriesIndex) => {
    const offset = (seriesIndex - (seriesMarks.length - 1) / 2) * step;
    ctx.strokeStyle = colour;
    marks.forEach((isMark, index) => {
      if (isMark) drawSeriesTick(painter, pixelFor(category, index, offset), zero);
    });
  });
}

function drawSeriesTick(painter: GapPainter, position: number, zero: number): void {
  const from: [number, number] = painter.horizontal ? [zero - 5, position] : [position, zero - 5];
  const to: [number, number] = painter.horizontal ? [zero + 5, position] : [position, zero + 5];
  drawTick(painter, from, to);
}

function drawGapLabel({ ctx, zero, horizontal }: GapPainter, position: number): void {
  if (horizontal) {
    ctx.fillText('not recorded', zero + 6, position);
    return;
  }
  ctx.save();
  ctx.translate(position, zero - 6);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'left';
  ctx.fillText('not recorded', 0, 0);
  ctx.restore();
}

function drawMissingBucket(painter: GapPainter, index: number, label: boolean): void {
  const { horizontal, category, zero } = painter;
  const position = pixelFor(category, index);
  const from: [number, number] = horizontal ? [zero, position - 6] : [position - 6, zero];
  const to: [number, number] = horizontal ? [zero, position + 6] : [position + 6, zero];
  drawTick(painter, from, to);
  if (label) drawGapLabel(painter, position);
}

function drawMissingBuckets(painter: GapPainter, palette: ChartPalette, gaps: boolean[], wideEnough: boolean): void {
  const { ctx } = painter;
  ctx.strokeStyle = palette.gapLabel;
  ctx.fillStyle = palette.gapLabel;
  ctx.font = `10px ${palette.monoFont}`;
  ctx.textBaseline = 'middle';
  gaps.forEach((isGap, index) => {
    if (isGap) drawMissingBucket(painter, index, wideEnough);
  });
}

function gapPlugin(palette: ChartPalette, gaps: boolean[], seriesMarks: SeriesGapMark[], horizontal: boolean): Plugin<'bar'> {
  return {
    id: 'deskGaps',
    afterDatasetsDraw({ ctx, chartArea, scales }) {
      const value = scales[horizontal ? 'x' : 'y'];
      const category = scales[horizontal ? 'y' : 'x'];
      if (!chartArea || !value || !category) return;
      const width = horizontal ? chartArea.height : chartArea.width;
      const painter = { ctx, category, horizontal, zero: pixelFor(value, 0) };
      ctx.save();
      ctx.lineWidth = 1;
      ctx.setLineDash(GAP_DASH);
      drawSeriesMarks(painter, seriesMarks);
      drawMissingBuckets(painter, palette, gaps, width >= 20 * gaps.length);
      ctx.restore();
    },
  };
}

function tooltipLabel({ raw, dataset }: TooltipItem<'bar'>, props: ChartCanvasProps): string {
  const label = dataset.label;
  if (raw === null || raw === undefined) return `${label}: Not recorded`;
  if (props.percent) return `${label}: ${formatPercent(Number(raw) / 100)}`;
  return `${label}: ${formatCount(Number(raw))} ${props.unit}`;
}

function tooltipCopy(values: string[], items: TooltipItem<'bar'>[]): string {
  return values[items[0]?.dataIndex ?? 0] ?? '';
}

function tooltipFor(palette: ChartPalette, props: ChartCanvasProps): NonNullable<ChartOptions<'bar'>['plugins']>['tooltip'] {
  return {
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
      title: items => tooltipCopy(props.titles, items),
      label: item => tooltipLabel(item, props),
      footer: items => {
        const text = tooltipCopy(props.footers, items);
        return text ? [text] : [];
      },
    },
  };
}

function scalesFor(palette: ChartPalette, categoryAxis: 'x' | 'y', valueAxis: 'x' | 'y', percent: boolean) {
  const tick = { color: palette.label, font: { family: palette.monoFont, size: 11 } };
  const percentTick = (value: string | number) => `${value}%`;
  return {
    [valueAxis]: {
      beginAtZero: true,
      ...(percent ? { max: 100 } : {}),
      border: { display: false },
      grid: { color: palette.grid, lineWidth: 1, drawTicks: false },
      ticks: { ...tick, precision: 0, padding: 6, ...(percent ? { callback: percentTick } : {}) },
    },
    [categoryAxis]: {
      border: { display: false },
      grid: { display: false },
      ticks: { ...tick, autoSkip: true, maxRotation: 0, padding: 6 },
    },
  };
}

const HORIZONTAL_AXES = { category: 'y', value: 'x' } as const;
const VERTICAL_AXES = { category: 'x', value: 'y' } as const;

function optionsFor(palette: ChartPalette, props: ChartCanvasProps): ChartOptions<'bar'> {
  const { category, value } = props.horizontal === true ? HORIZONTAL_AXES : VERTICAL_AXES;
  return {
    responsive: true,
    maintainAspectRatio: false,
    layout: { padding: { top: 8, right: 8 } },
    animation: palette.reducedMotion ? false : { duration: 180 },
    indexAxis: category,
    interaction: { mode: 'index', intersect: false },
    plugins: { legend: { display: false }, tooltip: tooltipFor(palette, props) },
    scales: scalesFor(palette, category, value, Boolean(props.percent)),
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
