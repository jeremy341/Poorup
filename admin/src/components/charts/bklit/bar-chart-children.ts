// What `BarChart` reads from its children: render layers, bar series and overlay domain keys. Split out of `bar-chart.tsx`.
import { type ReactElement, type ReactNode, useMemo } from "react";
import type { BarProps } from "./bar";
import {
  forEachChartChild,
  isClipExcludedComponent,
  isPostOverlayComponent,
  isUnderlayComponent,
  isUnresolvedLazyChartChild,
  renderKeyedChartLayers,
  resolveChartChildElement,
} from "./chart-child-passthrough";
import { isNonSeriesChartChild, type LineConfig } from "./chart-context";
import { isGradientDefComponent, isPatternDefComponent } from "./chart-defs";

function componentNameOf(child: ReactElement): string {
  const childType = child.type as { displayName?: string; name?: string };
  return typeof child.type === "function"
    ? childType.displayName || childType.name || ""
    : "";
}

function isSeriesOverlayComponent(child: ReactElement): boolean {
  return componentNameOf(child) === "TrendLine";
}

type LayerName =
  | "defs"
  | "clipExcluded"
  | "underlay"
  | "preOverlay"
  | "seriesOverlay"
  | "postOverlay";

/** First match wins; anything else draws in the pre-overlay layer. */
const LAYER_RULES: [(child: ReactElement) => boolean, LayerName][] = [
  [isGradientDefComponent, "defs"],
  [isPatternDefComponent, "preOverlay"],
  [isPostOverlayComponent, "postOverlay"],
  [isClipExcludedComponent, "clipExcluded"],
  [isUnderlayComponent, "underlay"],
  [isSeriesOverlayComponent, "seriesOverlay"],
];

/** Trend lines (`seriesOverlay`) draw above every bar regardless of child order. */
export type BarChartLayers = Record<LayerName, ReactElement[]> & {
  hasPendingLazy: boolean;
};

/** Separate children into defs, pre-overlay, and post-overlay layers. */
function partitionBarChartLayers(children: ReactNode): BarChartLayers {
  const buckets: Record<LayerName, ReactElement[]> = {
    defs: [],
    clipExcluded: [],
    underlay: [],
    preOverlay: [],
    seriesOverlay: [],
    postOverlay: [],
  };
  let hasPendingLazy = false;

  forEachChartChild(children, (child: ReactElement) => {
    const resolvedChild = resolveChartChildElement(child);
    if (isUnresolvedLazyChartChild(resolvedChild)) {
      hasPendingLazy = true;
    }
    const rule = LAYER_RULES.find(([matches]) => matches(resolvedChild));
    buckets[rule?.[1] ?? "preOverlay"].push(child);
  });

  return {
    defs: buckets.defs,
    clipExcluded: renderKeyedChartLayers(buckets.clipExcluded),
    underlay: renderKeyedChartLayers(buckets.underlay),
    preOverlay: renderKeyedChartLayers(buckets.preOverlay),
    seriesOverlay: renderKeyedChartLayers(buckets.seriesOverlay),
    postOverlay: renderKeyedChartLayers(buckets.postOverlay),
    hasPendingLazy,
  };
}

export function useBarChartLayers(children: ReactNode): BarChartLayers {
  const memoLayers = useMemo(
    () => partitionBarChartLayers(children),
    [children]
  );
  // A lazy child resolves without `children` changing, so partition again.
  return memoLayers.hasPendingLazy
    ? partitionBarChartLayers(children)
    : memoLayers;
}

/**
 * Bar-depth surface layers (BarDepthBack/Front, BarPulse) carry a `dataKey` to
 * pair with a Bar but are not series themselves — counting them would inflate
 * the series count and shrink the real bars. Trend overlays fit an existing
 * series, so they are not bar series either.
 */
function isNonBarSeries(child: ReactElement, componentName: string) {
  if ((child.type as { __isBarDepthLayer?: boolean }).__isBarDepthLayer) {
    return true;
  }
  return componentName === "TrendLine" || isNonSeriesChartChild(child);
}

function barSeriesConfig(child: ReactElement): LineConfig | null {
  const componentName = componentNameOf(child);
  if (isNonBarSeries(child, componentName)) {
    return null;
  }
  const props = child.props as BarProps | undefined;
  if (!props?.dataKey) {
    return null;
  }
  const isBarComponent =
    componentName === "Bar" ||
    componentName === "BarSquares" ||
    typeof props.dataKey === "string";
  if (!isBarComponent) {
    return null;
  }
  return {
    dataKey: props.dataKey,
    // Use stroke for tooltip dot color if provided, otherwise fall back to fill
    // This allows gradient/pattern fills to have a solid dot color
    stroke: props.stroke || props.fill || "var(--chart-line-primary)",
    strokeWidth: 0,
    yAxisId: props.yAxisId,
    baseKey: props.baseKey,
  };
}

// Extract bar configs from children synchronously
function extractBarConfigs(children: ReactNode): LineConfig[] {
  const configs: LineConfig[] = [];
  forEachChartChild(children, (child: ReactElement) => {
    const config = barSeriesConfig(child);
    if (config) {
      configs.push(config);
    }
  });
  return configs;
}

export interface OverlayDomainConfig {
  keys: string[];
  /** The Bar the overlay belongs to; `undefined` means the first Bar. */
  barKey?: string | undefined;
}

interface BarDomainOverlay {
  __barDomainKeys?: (props: unknown) => string[];
  __barKey?: (props: unknown) => string | undefined;
}

/** Value keys from overlays like `BarWhisker` and `BarTick`, for the domain. */
function extractOverlayDomainKeys(children: ReactNode): OverlayDomainConfig[] {
  const configs: OverlayDomainConfig[] = [];
  forEachChartChild(children, (child: ReactElement) => {
    const childType = child.type as BarDomainOverlay;
    if (typeof childType.__barDomainKeys !== "function") {
      return;
    }
    configs.push({
      keys: childType.__barDomainKeys(child.props),
      barKey: childType.__barKey?.(child.props),
    });
  });
  return configs;
}

/**
 * Bar and overlay configs, keyed by a string signature so new `children`
 * identities (every parent render) keep the same references and skip the
 * domain and scale work.
 */
export function useBarSeriesConfigs(children: ReactNode) {
  const linesSignature = useMemo(
    () => JSON.stringify(extractBarConfigs(children)),
    [children]
  );
  const lines = useMemo(
    () => JSON.parse(linesSignature) as LineConfig[],
    [linesSignature]
  );
  const overlayDomainsSignature = useMemo(
    () => JSON.stringify(extractOverlayDomainKeys(children)),
    [children]
  );
  const overlayDomains = useMemo(
    () => JSON.parse(overlayDomainsSignature) as OverlayDomainConfig[],
    [overlayDomainsSignature]
  );
  return { lines, overlayDomains };
}
