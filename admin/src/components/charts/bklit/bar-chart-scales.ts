// Category and value scales of `BarChart`, and what is derived from them. Split out of `bar-chart.tsx`.
import { scaleBand, scaleLinear } from "d3-scale";
import { useCallback, useMemo } from "react";
import type { OverlayDomainConfig } from "./bar-chart-children";
import type { LineConfig } from "./chart-context";
import { shortDateFmt } from "./chart-formatters";
import {
  buildYScalesForLines,
  getPrimaryYScale,
  wrapSingleYScale,
} from "./y-axis-scales";
import {
  collectBarValueExtents,
  computeDivergingStackOffsets,
  resolveBarValueDomain,
} from "./y-domain-utils";

type Datum = Record<string, unknown>;

export function useCategoryAccessors(xDataKey: string) {
  // Category accessor function - returns string for categorical scale
  const categoryAccessor = useCallback(
    (d: Datum): string => {
      const value = d[xDataKey];
      if (value instanceof Date) {
        return shortDateFmt.format(value);
      }
      return String(value ?? "");
    },
    [xDataKey]
  );

  // For compatibility with ChartContext, provide a Date-based xAccessor
  const xAccessorDate = useCallback(
    (d: Datum): Date => {
      const value = d[xDataKey];
      if (value instanceof Date) {
        return value;
      }
      return new Date();
    },
    [xDataKey]
  );

  return { categoryAccessor, xAccessorDate };
}

export interface BarScaleInput {
  data: Datum[];
  innerWidth: number;
  innerHeight: number;
  isHorizontal: boolean;
  stacked: boolean;
  barGap: number;
  barWidthProp: number | undefined;
  valueDomain: [number, number] | undefined;
  lines: LineConfig[];
  overlayDomains: OverlayDomainConfig[];
  categoryAccessor: (d: Datum) => string;
}

/** Category scale (band) - for the categorical axis. */
function useCategoryScale({
  data,
  innerWidth,
  innerHeight,
  isHorizontal,
  barGap,
  categoryAccessor,
}: BarScaleInput) {
  return useMemo(() => {
    const domain = data.map((d) => categoryAccessor(d));
    const range: [number, number] = isHorizontal
      ? [0, innerHeight]
      : [0, innerWidth];
    return scaleBand<string>().domain(domain).range(range).padding(barGap);
  }, [innerWidth, innerHeight, data, categoryAccessor, barGap, isHorizontal]);
}

/**
 * Range bars (`baseKey`) widen the domain to their base values too, as do
 * overlays like `BarWhisker`. Stacked charts ignore both, so only their totals
 * count.
 */
function useDomainKeys({ lines, overlayDomains, stacked }: BarScaleInput) {
  return useCallback(
    (dataKeys: string[]) => {
      if (stacked) {
        return dataKeys;
      }
      const baseKeys = lines.flatMap((line) =>
        line.baseKey && dataKeys.includes(line.dataKey) ? [line.baseKey] : []
      );
      // Whiskers and ticks widen the domain of the Bar they sit on.
      const overlayKeys = overlayDomains.flatMap(({ keys, barKey }) =>
        dataKeys.includes(barKey ?? lines[0]?.dataKey ?? "") ? keys : []
      );
      return [...dataKeys, ...baseKeys, ...overlayKeys];
    },
    [lines, overlayDomains, stacked]
  );
}

/**
 * Value scale (linear) for the value axis, plus one scale per y axis. Always
 * includes zero so bars grow from the zero line in either direction.
 */
function useValueScales(input: BarScaleInput) {
  const { data, innerWidth, innerHeight, isHorizontal, stacked } = input;
  const { lines, valueDomain } = input;
  const domainKeys = useDomainKeys(input);

  const valueExtents = useMemo(
    () =>
      collectBarValueExtents(
        data,
        domainKeys(lines.map((line) => line.dataKey)),
        stacked
      ),
    [data, domainKeys, lines, stacked]
  );

  const valueScale = useMemo(() => {
    const range = isHorizontal ? [0, innerWidth] : [innerHeight, 0];
    if (valueDomain) {
      return scaleLinear().domain(valueDomain).range(range);
    }
    return scaleLinear()
      .domain(resolveBarValueDomain(valueExtents))
      .nice()
      .range(range);
  }, [innerWidth, innerHeight, valueExtents, isHorizontal, valueDomain]);

  const yScales = useMemo(() => {
    if (isHorizontal || valueDomain) {
      return wrapSingleYScale(valueScale);
    }
    return buildYScalesForLines({
      lines,
      data,
      innerHeight,
      resolveDomain: (dataKeys: string[]) =>
        resolveBarValueDomain(
          collectBarValueExtents(data, domainKeys(dataKeys), stacked)
        ),
    });
  }, [
    data,
    domainKeys,
    innerHeight,
    isHorizontal,
    lines,
    stacked,
    valueScale,
    valueDomain,
  ]);

  const primaryYScale = getPrimaryYScale(yScales, valueScale);

  return { valueScale, yScales, primaryYScale };
}

/** A time-scale stand-in over the category scale, for ChartContext. */
function useTimeScaleStandIn(
  categoryScale: ReturnType<typeof useCategoryScale>,
  { innerWidth, data }: BarScaleInput
) {
  return useMemo(() => {
    const now = Date.now();
    const start = now - data.length * 24 * 60 * 60 * 1000;
    const scale = {
      ...categoryScale,
      domain: () => [new Date(start), new Date(now)],
      range: () => [0, innerWidth] as [number, number],
      invert: (x: number) => new Date(start + (x / innerWidth) * (now - start)),
      copy: (): unknown => scale,
    };
    return scale;
  }, [categoryScale, innerWidth, data.length]);
}

export function useBarScales(input: BarScaleInput) {
  const { data, innerWidth, innerHeight, isHorizontal, stacked } = input;
  const { lines, categoryAccessor, barWidthProp } = input;

  const categoryScale = useCategoryScale(input);
  // Band width for bars - use prop if provided, otherwise use scale's bandwidth
  const bandWidth = barWidthProp ?? categoryScale.bandwidth();
  const valueScales = useValueScales(input);

  // Compute stack offsets for stacked bars
  const stackOffsets = useMemo(
    () =>
      stacked
        ? computeDivergingStackOffsets(
            data,
            lines.map((line) => line.dataKey)
          )
        : undefined,
    [data, lines, stacked]
  );

  // Column width for tooltip indicator
  const columnWidth = useMemo(() => {
    if (data.length < 1) {
      return 0;
    }
    return isHorizontal ? innerHeight / data.length : innerWidth / data.length;
  }, [innerWidth, innerHeight, data.length, isHorizontal]);

  // Pre-compute labels for ticker animation
  const dateLabels = useMemo(
    () => data.map((d) => categoryAccessor(d)),
    [data, categoryAccessor]
  );

  const fakeTimeScale = useTimeScaleStandIn(categoryScale, input);

  return {
    ...valueScales,
    categoryScale,
    bandWidth,
    stackOffsets,
    columnWidth,
    dateLabels,
    fakeTimeScale,
  };
}
