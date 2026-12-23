// The svg of `BarChart`: its layers, the interaction area and the loading skeleton. Split out of `bar-chart.tsx`.
import type { MouseEvent } from "react";
import type { BarChartLayers } from "./bar-chart-children";
import type { Margin } from "./chart-context";
import type { ChartStatus } from "./chart-phase";
import { BarLoadingSkeleton } from "./loading-sweep";

/** Skeleton bars to show when `status="loading"` and `data` is empty. */
const FALLBACK_LOADING_BARS = 12;

export interface BarChartPlotProps {
  width: number;
  height: number;
  innerWidth: number;
  innerHeight: number;
  margin: Margin;
  layers: BarChartLayers;
  status: ChartStatus;
  barCount: number;
  loadingFill: string;
  canInteract: boolean;
  onMouseMove: (event: MouseEvent<SVGGElement>) => void;
  onMouseLeave: () => void;
}

function BarChartSeries(props: BarChartPlotProps) {
  if (props.status === "loading") {
    return (
      <BarLoadingSkeleton
        barCount={props.barCount || FALLBACK_LOADING_BARS}
        fill={props.loadingFill}
        innerHeight={props.innerHeight}
        innerWidth={props.innerWidth}
      />
    );
  }
  return (
    <>
      {props.layers.preOverlay}
      {props.layers.seriesOverlay}
    </>
  );
}

export function BarChartPlot(props: BarChartPlotProps) {
  const { width, height, margin, layers, canInteract } = props;
  return (
    <svg
      aria-hidden="true"
      className="overflow-visible"
      height={height}
      width={width}
    >
      {/* Gradient and pattern definitions */}
      {layers.defs.length > 0 && <defs>{layers.defs}</defs>}

      <rect fill="transparent" height={height} width={width} x={0} y={0} />

      {/* biome-ignore lint/a11y/noStaticElementInteractions: Chart interaction area */}
      <g
        onMouseLeave={canInteract ? props.onMouseLeave : undefined}
        onMouseMove={canInteract ? props.onMouseMove : undefined}
        style={{ cursor: canInteract ? "crosshair" : "default" }}
        transform={`translate(${margin.left},${margin.top})`}
      >
        {/* Background rect for mouse event detection */}
        <rect
          fill="transparent"
          height={props.innerHeight}
          width={props.innerWidth}
          x={0}
          y={0}
        />

        {layers.clipExcluded}
        {layers.underlay}
        <BarChartSeries {...props} />

        {/* Markers rendered last so they're on top for interaction */}
        {layers.postOverlay}
      </g>
    </svg>
  );
}
