// Vendored from Bklit UI (https://bklit.com/r, MIT, see ../LICENSE). Split out of ./chart-tooltip.tsx.
import { useEffect, useMemo } from "react";
import { useChartConfig } from "../chart-config-context";
import {
  DISCRETE_INTERACTION_LABEL_THRESHOLD,
  type LineConfig,
  useChart,
} from "../chart-context";
import { registerDatePill } from "../date-pill-store";
import type { ChartTooltipProps } from "./chart-tooltip";
import {
  buildTooltipRows,
  collectBandDots,
  resolveActivePoint,
  resolveBoxMotion,
  resolveBoxPlacement,
  resolveDotSize,
  resolveIndicatorColor,
  resolveLineDotColor,
  resolveTitle,
  resolveTopmostPointY,
} from "./chart-tooltip-model";

type ChartData = ReturnType<typeof useChart>;

interface ModelInput {
  options: ChartTooltipProps;
  chart: ChartData;
}

/** Date pill state; tells `XAxis` a pill covers its labels while enabled. */
function useDatePill({
  options,
  chart,
  container,
}: ModelInput & { container: HTMLElement }) {
  const { showDatePill = true } = options;
  const dateLabels = options.dateLabels ?? chart.dateLabels;
  const isHorizontal = chart.orientation === "horizontal";
  const datePillEnabled =
    showDatePill && !isHorizontal && dateLabels.length > 0;

  // Tell `XAxis` a pill covers its labels, so it fades instead of highlights.
  useEffect(() => {
    if (!datePillEnabled) {
      return;
    }
    return registerDatePill(container);
  }, [container, datePillEnabled]);

  return { dateLabels, isHorizontal, datePillEnabled };
}

function useDotSize({ options, chart }: ModelInput) {
  const { dotVariant = "dot", dotSize = 5, dotScale = 1 } = options;
  const { bandWidth, lines, squareSnap } = chart;
  return useMemo(
    () =>
      resolveDotSize({
        dotVariant,
        dotSize,
        dotScale,
        bandWidth,
        seriesCount: lines.length,
        groupGap: squareSnap?.groupGap,
      }),
    [bandWidth, dotScale, dotSize, dotVariant, lines.length, squareSnap?.groupGap]
  );
}

function useBoxMotion(
  options: ChartTooltipProps,
  discreteInteraction: boolean
) {
  const { tooltipSpring } = useChartConfig();
  const {
    boxSpringConfig,
    damping,
    matchCrosshair = false,
    springConfig,
  } = options;
  return useMemo(
    () =>
      resolveBoxMotion({
        boxSpringConfig,
        matchCrosshair,
        crosshairSpring: springConfig ?? tooltipSpring,
        damping,
        discreteInteraction,
      }),
    [
      boxSpringConfig,
      damping,
      discreteInteraction,
      matchCrosshair,
      springConfig,
      tooltipSpring,
    ]
  );
}

/** Where the crosshair, dot and panel go for the hovered row. */
function resolvePosition({
  options,
  chart,
  isHorizontal,
}: ModelInput & { isHorizontal: boolean }) {
  const { tooltipData, margin, lines, nearestPointHover } = chart;
  const { indicatorEnd, topOffset = 0 } = options;
  const x = tooltipData?.x ?? 0;
  const xWithMargin = x + margin.left;
  // Nearest-point hover (jittered scatter): the dot and panel follow the
  // hovered point, not the column / first series.
  const activePoint = nearestPointHover
    ? resolveActivePoint(tooltipData, lines)
    : null;
  const boxPlacement = resolveBoxPlacement({
    activePoint,
    tooltipData,
    lines,
    margin,
    isHorizontal,
    xWithMargin,
    topOffset,
  });
  const indicatorBottom =
    indicatorEnd === "point"
      ? resolveTopmostPointY(tooltipData, lines)
      : undefined;
  return { x, xWithMargin, activePoint, boxPlacement, indicatorBottom };
}

/** Rows, band dots, colors and title for the hovered row. */
function useTooltipSeries({ options, chart }: ModelInput) {
  const { tooltipData, lines, bands, barXAccessor, xAccessor } = chart;
  const {
    rows: rowsRenderer,
    dotColor,
    indicatorColor: indicatorColorProp,
  } = options;
  const tooltipBands = useMemo(
    () => (bands ?? []).filter((band) => band.showInTooltip),
    [bands]
  );
  const tooltipRows = useMemo(
    () =>
      buildTooltipRows({
        tooltipData,
        lines,
        bands: tooltipBands,
        rowsRenderer,
      }),
    [tooltipData, lines, tooltipBands, rowsRenderer]
  );
  const bandDots = useMemo(
    () => collectBandDots(lines, tooltipBands),
    [lines, tooltipBands]
  );
  const resolveDotColor = useMemo(() => {
    return (line: LineConfig, index: number): string =>
      resolveLineDotColor({
        line,
        rowColor: rowsRenderer ? tooltipRows[index]?.color : undefined,
        dotColor,
        tooltipData,
      });
  }, [dotColor, rowsRenderer, tooltipData, tooltipRows]);
  const indicatorColor = useMemo(
    () => resolveIndicatorColor(indicatorColorProp, tooltipData),
    [indicatorColorProp, tooltipData]
  );
  const title = useMemo(
    () => resolveTitle({ tooltipData, barXAccessor, xAccessor }),
    [tooltipData, barXAccessor, xAccessor]
  );
  return { tooltipRows, bandDots, resolveDotColor, indicatorColor, title };
}

/** Everything the tooltip overlays need, derived from chart state and props. */
export function useChartTooltipModel(
  options: ChartTooltipProps,
  container: HTMLElement
) {
  const chart = useChart();
  const datePill = useDatePill({ options, chart, container });
  const { barXAccessor, nearestPointHover, tooltipData } = chart;
  // Bar charts (any orientation) and nearest-point hover (jittered scatter)
  // hide the crosshair line by default.
  const showCrosshair =
    options.showCrosshair ?? !(barXAccessor || nearestPointHover);
  const discreteInteraction =
    datePill.dateLabels.length > DISCRETE_INTERACTION_LABEL_THRESHOLD;
  const dotSize = useDotSize({ options, chart });
  const boxMotion = useBoxMotion(options, discreteInteraction);
  const position = resolvePosition({
    options,
    chart,
    isHorizontal: datePill.isHorizontal,
  });
  const series = useTooltipSeries({ options, chart });

  return {
    chart,
    ...datePill,
    ...position,
    ...series,
    showCrosshair,
    discreteInteraction,
    dotSize,
    boxMotion,
    visible: tooltipData !== null,
  };
}

export type ChartTooltipModel = ReturnType<typeof useChartTooltipModel>;
