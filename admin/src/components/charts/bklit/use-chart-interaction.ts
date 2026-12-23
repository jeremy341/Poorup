/* eslint-disable */
// Vendored from Bklit UI (https://bklit.com/r, MIT, see ./LICENSE). Changes from upstream are listed in ./README.md.
// @ts-nocheck
import type {
  ScaleLinear as D3ScaleLinear,
  ScaleTime as D3ScaleTime,
} from "d3-scale";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type BandConfig,
  type ChartHoverStore,
  createChartHoverStore,
  type LineConfig,
  type Margin,
  type TooltipData,
} from "./chart-context";
import {
  type ChartPointerEvent,
  chartXFromEvent,
  nearestIndexFromX,
  resolveTooltipAt,
  type TooltipSources,
} from "./chart-hover-resolve";
import {
  type PointerActions,
  useMouseHandlers,
  useTouchHandlers,
} from "./use-chart-pointer-handlers";
import { useScheduledTooltip } from "./use-scheduled-tooltip";

type ScaleTime = D3ScaleTime<number, number>;
type ScaleLinear = D3ScaleLinear<number, number>;

export interface ChartSelection {
  startX: number;
  endX: number;
  startIndex: number;
  endIndex: number;
  active: boolean;
}

interface UseChartInteractionParams {
  xScale: ScaleTime;
  yScale: ScaleLinear;
  yScales: Record<string, ScaleLinear>;
  data: Record<string, unknown>[];
  lines: LineConfig[];
  /** `<Band>` configs — edge y-positions for tooltip dots. */
  bands?: BandConfig[];
  margin: Margin;
  xAccessor: (d: Record<string, unknown>) => Date;
  bisectDate: (
    data: Record<string, unknown>[],
    date: Date,
    lo: number
  ) => number;
  canInteract: boolean;
}

interface ChartInteractionResult {
  /**
   * Tooltip + selection state. Lives outside React state so a pointer move
   * re-renders only hover consumers (publish it with `ChartHoverStoreProvider`).
   */
  hoverStore: ChartHoverStore;
  interactionHandlers: {
    onMouseMove?: (event: React.MouseEvent<SVGGElement>) => void;
    onMouseLeave?: () => void;
    onMouseDown?: (event: React.MouseEvent<SVGGElement>) => void;
    onMouseUp?: () => void;
    onTouchStart?: (event: React.TouchEvent<SVGGElement>) => void;
    onTouchMove?: (event: React.TouchEvent<SVGGElement>) => void;
    onTouchEnd?: () => void;
  };
  interactionStyle: React.CSSProperties;
}

type TooltipResolver = (pixelX: number) => TooltipData | null;

function useXResolvers({
  xScale,
  yScale,
  yScales,
  data,
  lines,
  bands,
  xAccessor,
  bisectDate,
  seriesY,
}: TooltipSources) {
  const resolveTooltipFromX = useCallback<TooltipResolver>(
    (pixelX) =>
      resolveTooltipAt(
        {
          xScale,
          yScale,
          yScales,
          data,
          lines,
          bands,
          xAccessor,
          bisectDate,
          seriesY,
        },
        pixelX
      ),
    [
      xScale,
      yScale,
      yScales,
      data,
      lines,
      bands,
      xAccessor,
      bisectDate,
      seriesY,
    ]
  );

  const resolveIndexFromX = useCallback(
    (pixelX: number): number =>
      nearestIndexFromX({ xScale, data, xAccessor, bisectDate }, pixelX) ?? 0,
    [xScale, data, xAccessor, bisectDate]
  );

  return { resolveTooltipFromX, resolveIndexFromX };
}

interface PointerActionSources {
  marginLeft: number;
  hoverStore: ReturnType<typeof createChartHoverStore>;
  tooltip: ReturnType<typeof useScheduledTooltip<TooltipData>>;
  resolvers: ReturnType<typeof useXResolvers>;
  lastHoveredXRef: React.MutableRefObject<number | null>;
}

function usePointerActions({
  marginLeft,
  hoverStore,
  tooltip,
  resolvers,
  lastHoveredXRef,
}: PointerActionSources): PointerActions {
  const { setSelection } = hoverStore;
  const { scheduleTooltip, clearTooltip, resetTooltipDedupe } = tooltip;
  const { resolveTooltipFromX, resolveIndexFromX } = resolvers;

  const getChartX = useCallback(
    (event: ChartPointerEvent, touchIndex = 0) =>
      chartXFromEvent(event, marginLeft, touchIndex),
    [marginLeft]
  );

  const hoverAt = useCallback(
    (chartX: number) => {
      lastHoveredXRef.current = chartX;
      const next = resolveTooltipFromX(chartX);
      if (next) {
        scheduleTooltip(next);
      }
    },
    [resolveTooltipFromX, scheduleTooltip]
  );

  const selectBetween = useCallback(
    (a: number, b: number) => {
      const startX = Math.min(a, b);
      const endX = Math.max(a, b);
      setSelection({
        startX,
        endX,
        startIndex: resolveIndexFromX(startX),
        endIndex: resolveIndexFromX(endX),
        active: true,
      });
    },
    [resolveIndexFromX, setSelection]
  );

  const clearSelection = useCallback(
    () => setSelection(null),
    [setSelection]
  );

  const clearHover = useCallback(() => {
    lastHoveredXRef.current = null;
    clearTooltip();
  }, [clearTooltip]);

  return {
    getChartX,
    hoverAt,
    selectBetween,
    clearSelection,
    clearHover,
    clearTooltip,
    resetTooltipDedupe,
  };
}

/**
 * Re-anchor tooltip/crosshair under a still cursor when the scales or data
 * change (brush zoom commit, new data, every frame of the y-domain tween)
 * or a series moves its drawn line. Dedupe is reset so the same row with a
 * new value / y still updates the dots and panel.
 */
function useReanchor({
  canInteract,
  hoverStore,
  tooltip,
  resolveTooltipFromX,
  lastHoveredXRef,
}: {
  canInteract: boolean;
  hoverStore: ChartHoverStore;
  tooltip: ReturnType<typeof useScheduledTooltip<TooltipData>>;
  resolveTooltipFromX: TooltipResolver;
  lastHoveredXRef: React.MutableRefObject<number | null>;
}) {
  const { scheduleTooltip, clearTooltip, resetTooltipDedupe } = tooltip;
  const reanchor = useCallback(() => {
    if (!canInteract || lastHoveredXRef.current === null) {
      return;
    }
    const next = resolveTooltipFromX(lastHoveredXRef.current);
    if (next) {
      resetTooltipDedupe();
      scheduleTooltip(next);
      return;
    }
    clearTooltip();
  }, [
    canInteract,
    clearTooltip,
    resetTooltipDedupe,
    resolveTooltipFromX,
    scheduleTooltip,
  ]);
  useEffect(reanchor, [reanchor]);
  useEffect(
    () => hoverStore.seriesY?.subscribe(reanchor),
    [hoverStore, reanchor]
  );
}

export function useChartInteraction({
  margin,
  canInteract,
  ...sources
}: UseChartInteractionParams): ChartInteractionResult {
  const [hoverStore] = useState(createChartHoverStore);
  const tooltip = useScheduledTooltip<TooltipData>(hoverStore.setTooltipData);
  const lastHoveredXRef = useRef<number | null>(null);
  const resolvers = useXResolvers({
    ...sources,
    seriesY: hoverStore.seriesY,
  });
  const actions = usePointerActions({
    marginLeft: margin.left,
    hoverStore,
    tooltip,
    resolvers,
    lastHoveredXRef,
  });
  const mouseHandlers = useMouseHandlers(actions);
  const touchHandlers = useTouchHandlers(actions);
  useReanchor({
    canInteract,
    hoverStore,
    tooltip,
    resolveTooltipFromX: resolvers.resolveTooltipFromX,
    lastHoveredXRef,
  });

  const interactionHandlers = canInteract
    ? { ...mouseHandlers, ...touchHandlers }
    : {};

  const interactionStyle: React.CSSProperties = {
    cursor: canInteract ? "crosshair" : "default",
    touchAction: "none",
  };

  return {
    hoverStore,
    interactionHandlers,
    interactionStyle,
  };
}
