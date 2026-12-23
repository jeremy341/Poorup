// Vendored from Bklit UI (https://bklit.com/r, MIT, see ../LICENSE). Split out of ./chart-tooltip.tsx.
// SVG layers drawn over the plot while hovering: crosshair and dots.
import { chartCssVars, type Margin } from "../chart-context";
import type { ChartTooltipProps } from "./chart-tooltip";
import { TooltipDot, type TooltipDotProps } from "./tooltip-dot";
import { TooltipIndicator } from "./tooltip-indicator";
import type { ChartTooltipModel } from "./use-chart-tooltip-model";

interface OverlayProps {
  options: ChartTooltipProps;
  model: ChartTooltipModel;
}

function PlotOverlay({
  slot,
  margin,
  children,
}: {
  slot: string;
  margin: Margin;
  children: React.ReactNode;
}) {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-visible"
      data-slot={slot}
      height="100%"
      width="100%"
    >
      <g transform={`translate(${margin.left},${margin.top})`}>{children}</g>
    </svg>
  );
}

/**
 * The indicator has no exit animation (it unmounts when hidden), so the
 * overlay is only mounted while hovering.
 */
export function CrosshairOverlay({ options, model }: OverlayProps) {
  const {
    indicatorDasharray,
    indicatorFadeEdges,
    indicatorFadeLength,
    indicatorEndColor,
    springConfig,
  } = options;
  const { chart, visible, indicatorColor } = model;
  if (!(model.showCrosshair && visible)) {
    return null;
  }
  return (
    <PlotOverlay margin={chart.margin} slot="tooltip-crosshair">
      <TooltipIndicator
        animate={!model.discreteInteraction}
        bottom={model.indicatorBottom}
        colorEdge={indicatorColor}
        colorEnd={indicatorEndColor}
        colorMid={indicatorColor}
        columnWidth={chart.columnWidth}
        fadeEdges={
          indicatorDasharray ? "none" : (indicatorFadeEdges ?? "both")
        }
        fadeLength={indicatorFadeLength}
        height={chart.innerHeight}
        springConfig={springConfig}
        strokeDasharray={indicatorDasharray}
        visible={visible}
        width="line"
        x={model.x}
      />
    </PlotOverlay>
  );
}

/** Props every hover dot shares. */
function resolveDotProps({ options, model }: OverlayProps) {
  const { dotVariant = "dot" } = options;
  return {
    animate: !model.discreteInteraction,
    cornerRadiusFraction:
      dotVariant === "ring" ? options.dotRadiusFraction : undefined,
    haloBlur: options.dotHaloBlur,
    haloOpacity: options.dotHaloOpacity,
    haloScale: options.dotHaloScale,
    size: model.dotSize,
    springConfig: options.springConfig,
    strokeColor: chartCssVars.background,
    strokeWidth: options.dotStrokeWidth,
    variant: dotVariant,
    visible: model.visible,
  } satisfies Partial<TooltipDotProps>;
}

/**
 * One dot that springs between points (any series) instead of one per series
 * mounting / unmounting as rows change.
 */
function ActiveDot(props: OverlayProps) {
  const { activePoint, resolveDotColor } = props.model;
  if (!activePoint) {
    return null;
  }
  return (
    <TooltipDot
      {...resolveDotProps(props)}
      color={resolveDotColor(activePoint.line, activePoint.index)}
      x={activePoint.x}
      y={activePoint.y}
    />
  );
}

function SeriesDots(props: OverlayProps) {
  const { chart, resolveDotColor, x } = props.model;
  const { lines, tooltipData } = chart;
  const dotProps = resolveDotProps(props);
  return lines.map((line, index) => {
    const lineY = tooltipData?.yPositions[line.dataKey];
    // No value here (a gap): no dot, rather than one at the top.
    if (lineY === undefined) {
      return null;
    }
    return (
      <TooltipDot
        {...dotProps}
        color={resolveDotColor(line, index)}
        key={line.dataKey}
        x={tooltipData?.xPositions?.[line.dataKey] ?? x}
        y={lineY}
      />
    );
  });
}

function BandDots(props: OverlayProps) {
  const { chart, bandDots, x } = props.model;
  const { dotColor } = props.options;
  const dotProps = resolveDotProps(props);
  return bandDots.map((dot) => {
    const y = chart.tooltipData?.yPositions[dot.key];
    if (y == null) {
      return null;
    }
    return (
      <TooltipDot
        {...dotProps}
        color={typeof dotColor === "string" ? dotColor : dot.color}
        key={`band-${dot.key}`}
        x={x}
        y={y}
      />
    );
  });
}

/** Dots on bars / lines — vertical charts only. */
export function DotsOverlay(props: OverlayProps) {
  const { showDots = true } = props.options;
  const { chart, visible, isHorizontal } = props.model;
  if (!(showDots && visible) || isHorizontal) {
    return null;
  }
  return (
    <PlotOverlay margin={chart.margin} slot="tooltip-dots">
      {chart.nearestPointHover ? (
        <ActiveDot {...props} />
      ) : (
        <SeriesDots {...props} />
      )}
      <BandDots {...props} />
    </PlotOverlay>
  );
}
