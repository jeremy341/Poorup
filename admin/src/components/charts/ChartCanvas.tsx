import { MotionConfig, useReducedMotion } from 'motion/react';
import { BarChart } from './bklit/bar-chart';
import { Bar } from './bklit/bar';
import { ParentSize } from './bklit/chart-parent-size';
import { Grid } from './bklit/grid';
import { ChartTooltip } from './bklit/tooltip/chart-tooltip';
import { formatCount, formatPercent } from '../../lib/format';
import { barRows, countScale, horizontalLayout, verticalPadding, type CanvasSeries } from './chart-layout';
import { AxisLayer, BackdropLayer } from './ChartLayers';

export type { CanvasSeries };

export interface ChartCanvasProps {
  ariaLabel: string;
  axis: string[];
  series: CanvasSeries[];
  titles: string[];
  footers: string[];
  unit: string;
  // Percent bars take values in 0 to 100 and print with a percent sign.
  percent?: boolean;
  horizontal?: boolean;
  // Height of a vertical chart. A horizontal chart is as tall as its rows.
  height: number;
  // The value axis in words, with its unit. Printed above a vertical chart.
  axisTitle?: string;
}

// With this few categories, upright bars would be slivers or slabs in a wide box, so they are drawn as rows.
const ROWS_BELOW = 4;
const VERTICAL_MARGIN = { top: 28, right: 8, bottom: 28, left: 40 };

export function formatValue(value: number | null | undefined, percent: boolean): string {
  if (value === null || value === undefined) return 'not recorded';
  return percent ? formatPercent(value / 100) : formatCount(value);
}

function TooltipBody({ index, props }: { index: number; props: ChartCanvasProps }) {
  const footer = props.footers[index];
  return (
    <div className="chart-tip">
      <p className="chart-tip-title">{props.titles[index]}</p>
      {props.series.map(series => {
        const value = series.data[index] ?? null;
        const unit = value === null || props.percent ? '' : ` ${props.unit}`;
        return (
          <p key={series.label} className="chart-tip-row">
            <span className={`chart-swatch chart-swatch--${series.tone}`} />
            <span className="chart-tip-name">{series.label}</span>
            <strong>{formatValue(value, Boolean(props.percent))}{unit}</strong>
          </p>
        );
      })}
      {footer ? <p className="chart-tip-footer">{footer}</p> : null}
    </div>
  );
}

interface PlotProps {
  props: ChartCanvasProps;
  horizontal: boolean;
  width: number;
}

function Plot({ props, horizontal, width }: PlotProps) {
  const reducedMotion = useReducedMotion() === true;
  const percent = Boolean(props.percent);
  const data = { count: props.axis.length, series: props.series };
  const rows = barRows(data);
  const scale = countScale({ series: props.series, percent });
  const layout = horizontal ? horizontalLayout(data) : null;
  const margin = layout ? layout.margin : VERTICAL_MARGIN;
  const innerWidth = width - margin.left - margin.right;
  const groupGap = layout || innerWidth > props.axis.length * 14 ? 2 : 1;
  const padding = layout ? layout.padding : verticalPadding({ innerWidth, ...data });
  return (
    <BarChart
      data={rows}
      xDataKey="key"
      orientation={horizontal ? 'horizontal' : 'vertical'}
      aspectRatio="auto"
      className="chart-plot"
      margin={margin}
      barGap={padding}
      valueDomain={[0, scale.max]}
      animationDuration={reducedMotion ? 0 : 420}
      yDomainTween={!reducedMotion}
    >
      {horizontal ? null : <Grid horizontal rowTickValues={scale.ticks} fadeHorizontal={false} strokeDasharray="0" />}
      <BackdropLayer series={props.series} groupGap={groupGap} />
      {props.series.map((series, index) => (
        <Bar
          key={series.tone}
          dataKey={`s${index}`}
          fill={`var(--chart-series-${series.tone})`}
          lineCap={4}
          groupGap={groupGap}
          // A reported zero keeps a sliver on the baseline, so it never looks like a gap.
          minBarHeight={horizontal ? 0 : 2}
          animate={!reducedMotion}
          fadedOpacity={0.45}
        />
      ))}
      <AxisLayer series={props.series} labels={props.axis} ticks={scale.ticks} groupGap={groupGap} title={props.axisTitle} format={value => formatValue(value, percent)} />
      <ChartTooltip
        showDatePill={false}
        showDots={false}
        showCrosshair={false}
        content={({ index }) => <TooltipBody index={index} props={props} />}
      />
    </BarChart>
  );
}

// One chart: Bklit bars on a hairline baseline with its own axis text, so the values are readable without hovering.
// The legend is the ChartFigure's HTML list, and the data table under it is the authoritative version.
export default function ChartCanvas(props: ChartCanvasProps) {
  const horizontal = props.horizontal === true || props.axis.length < ROWS_BELOW;
  const height = horizontal ? horizontalLayout({ count: props.axis.length, series: props.series }).height : props.height;
  return (
    <MotionConfig reducedMotion="user">
      <div className="chart-canvas" role="img" aria-label={props.ariaLabel} style={{ height }}>
        <ParentSize debounceTime={50}>
          {({ width }) => (width > 0 ? <Plot props={props} horizontal={horizontal} width={width} /> : null)}
        </ParentSize>
      </div>
    </MotionConfig>
  );
}
