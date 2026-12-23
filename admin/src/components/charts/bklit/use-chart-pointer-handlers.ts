/* eslint-disable */
// Vendored from Bklit UI (https://bklit.com/r, MIT, see ./LICENSE). Changes from upstream are listed in ./README.md.
// @ts-nocheck
/** Mouse and touch handlers for {@link useChartInteraction}. */
import { useCallback, useRef } from "react";
import type { ChartPointerEvent } from "./chart-hover-resolve";

export interface PointerActions {
  /** Pointer x inside the plot area, or `null` when it can't be measured. */
  getChartX: (event: ChartPointerEvent, touchIndex?: number) => number | null;
  /** Show the tooltip at `chartX` and remember it as the hovered position. */
  hoverAt: (chartX: number) => void;
  /** Select the range between two x positions, in either order. */
  selectBetween: (a: number, b: number) => void;
  clearSelection: () => void;
  clearHover: () => void;
  clearTooltip: () => void;
  resetTooltipDedupe: () => void;
}

export function useMouseHandlers({
  getChartX,
  hoverAt,
  selectBetween,
  clearSelection,
  clearHover,
  clearTooltip,
}: PointerActions) {
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef<number>(0);

  const onMouseMove = useCallback(
    (event: React.MouseEvent<SVGGElement>) => {
      const chartX = getChartX(event);
      if (chartX === null) {
        return;
      }
      if (isDraggingRef.current) {
        selectBetween(dragStartXRef.current, chartX);
        return;
      }
      hoverAt(chartX);
    },
    [getChartX, hoverAt, selectBetween]
  );

  const onMouseLeave = useCallback(() => {
    clearHover();
    isDraggingRef.current = false;
    clearSelection();
  }, [clearHover, clearSelection]);

  const onMouseDown = useCallback(
    (event: React.MouseEvent<SVGGElement>) => {
      const chartX = getChartX(event);
      if (chartX === null) {
        return;
      }
      // Stop the drag from starting a native text selection across the page
      // (tooltip, labels, nearby copy).
      event.preventDefault();
      isDraggingRef.current = true;
      dragStartXRef.current = chartX;
      clearTooltip();
      clearSelection();
    },
    [getChartX, clearTooltip, clearSelection]
  );

  const onMouseUp = useCallback(() => {
    isDraggingRef.current = false;
    clearSelection();
  }, [clearSelection]);

  return { onMouseMove, onMouseLeave, onMouseDown, onMouseUp };
}

export function useTouchHandlers({
  getChartX,
  hoverAt,
  selectBetween,
  clearSelection,
  clearTooltip,
  resetTooltipDedupe,
}: PointerActions) {
  const hoverTouch = useCallback(
    (event: React.TouchEvent<SVGGElement>) => {
      const chartX = getChartX(event, 0);
      if (chartX !== null) {
        hoverAt(chartX);
      }
    },
    [getChartX, hoverAt]
  );

  const selectPinch = useCallback(
    (event: React.TouchEvent<SVGGElement>) => {
      const x0 = getChartX(event, 0);
      const x1 = getChartX(event, 1);
      if (x0 === null || x1 === null) {
        return;
      }
      selectBetween(x0, x1);
    },
    [getChartX, selectBetween]
  );

  const onTouchStart = useCallback(
    (event: React.TouchEvent<SVGGElement>) => {
      if (event.touches.length === 1) {
        event.preventDefault();
        hoverTouch(event);
      } else if (event.touches.length === 2) {
        event.preventDefault();
        resetTooltipDedupe();
        clearTooltip();
        selectPinch(event);
      }
    },
    [hoverTouch, selectPinch, resetTooltipDedupe, clearTooltip]
  );

  const onTouchMove = useCallback(
    (event: React.TouchEvent<SVGGElement>) => {
      if (event.touches.length === 1) {
        event.preventDefault();
        hoverTouch(event);
      } else if (event.touches.length === 2) {
        event.preventDefault();
        selectPinch(event);
      }
    },
    [hoverTouch, selectPinch]
  );

  const onTouchEnd = useCallback(() => {
    clearTooltip();
    clearSelection();
  }, [clearTooltip, clearSelection]);

  return { onTouchStart, onTouchMove, onTouchEnd };
}
