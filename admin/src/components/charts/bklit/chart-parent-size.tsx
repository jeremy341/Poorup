/* eslint-disable */
// Vendored from Bklit UI (https://bklit.com/r, MIT, see ./LICENSE). Changes from upstream are listed in ./README.md.
// @ts-nocheck
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/** `useLayoutEffect` in the browser, `useEffect` on the server (no SSR warning). */
export const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

export interface ElementSize {
  width: number;
  height: number;
}

const ZERO_SIZE: ElementSize = { width: 0, height: 0 };

/**
 * Layout size of `element`, unaffected by CSS transforms. Fractional like
 * `ResizeObserver`'s `contentRect`, so the observer's first notification
 * matches and doesn't trigger a second render.
 */
function readElementSize(element: HTMLElement): ElementSize {
  const style = getComputedStyle(element);
  const width = Number.parseFloat(style.width);
  const height = Number.parseFloat(style.height);
  return {
    width: Number.isFinite(width) ? width : element.clientWidth,
    height: Number.isFinite(height) ? height : element.clientHeight,
  };
}

export interface ElementSizeOptions {
  /**
   * - `"layout"` (default): measure in a layout effect so the sized render
   *   commits before the first paint; later `ResizeObserver` changes are
   *   throttled to one update per `debounceTime`.
   * - `"observer"`: visx `useParentSize` timing, for charts whose enter
   *   motion was tuned on it. Stays 0×0 until the observer's first
   *   notification (applied in the next animation frame), reads the
   *   content-box size (`contentRect`), and debounces like visx: the first
   *   change applies at once, later ones once `debounceTime` passes without
   *   another.
   */
  timing?: "layout" | "observer";
}

const sameSize = (a: ElementSize, b: ElementSize) =>
  a.width === b.width && a.height === b.height;

/**
 * visx `debounce(fn, wait, { leading: true })`: fires on the first call, then
 * once more with the latest argument `wait` ms after the last call (only if
 * there were calls after the leading one).
 */
function leadingDebounce<A>(fn: (arg: A) => void, wait: number) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let pending: { arg: A } | null = null;
  const debounced = (arg: A) => {
    if (timeout === undefined) {
      fn(arg);
      pending = null;
    } else {
      pending = { arg };
    }
    clearTimeout(timeout);
    timeout = setTimeout(() => {
      timeout = undefined;
      if (pending !== null) {
        fn(pending.arg);
        pending = null;
      }
    }, wait);
  };
  debounced.cancel = () => {
    clearTimeout(timeout);
    timeout = undefined;
    pending = null;
  };
  return debounced;
}

/** visx useParentSize: rAF-deferred observer callbacks, debounced. Returns the cleanup. */
function observeContentRect(element: HTMLElement, debounceTime: number, onSize: (next: ElementSize) => void) {
  const resize = leadingDebounce<ElementSize>(onSize, debounceTime);
  let frame = 0;
  const observer = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const { width, height } = entry.contentRect;
      frame = requestAnimationFrame(() => resize({ width, height }));
    }
  });
  observer.observe(element);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    resize.cancel();
  };
}

/**
 * Calls `apply` on the first resize of a burst, then once per `wait` ms for as
 * long as further resizes arrived in the meantime. No wait means every resize.
 */
function throttledApply(apply: () => void, wait: number) {
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let trailing = false;
  const flush = () => {
    if (!trailing) {
      timeout = null;
      return;
    }
    trailing = false;
    apply();
    timeout = setTimeout(flush, wait);
  };
  const run = () => {
    if (wait <= 0) {
      apply();
    } else if (timeout !== null) {
      trailing = true;
    } else {
      apply();
      timeout = setTimeout(flush, wait);
    }
  };
  const cancel = () => {
    if (timeout !== null) {
      clearTimeout(timeout);
    }
  };
  return { run, cancel };
}

/** Measures at once, then follows later resizes. Returns the cleanup, if any. */
function observeLayoutSize(element: HTMLElement, debounceTime: number, onSize: (next: ElementSize) => void) {
  const apply = () => onSize(readElementSize(element));
  apply();
  if (typeof ResizeObserver === "undefined") {
    return;
  }
  const throttle = throttledApply(apply, debounceTime);
  const observer = new ResizeObserver(throttle.run);
  observer.observe(element);
  return () => {
    observer.disconnect();
    throttle.cancel();
  };
}

/**
 * Tracks an element's size. The first measurement happens in a layout effect,
 * so the sized render commits before the browser paints its first frame
 * (no blank frame while a `ResizeObserver` round-trips). Later changes come
 * from a `ResizeObserver`; `debounceTime` coalesces bursts after an
 * immediate leading update. `timing: "observer"` keeps visx `useParentSize`
 * behaviour instead (see {@link ElementSizeOptions}).
 */
export function useElementSize<T extends HTMLElement>(
  ref: RefObject<T | null>,
  debounceTime = 0,
  { timing = "layout" }: ElementSizeOptions = {}
): ElementSize {
  const [size, setSize] = useState<ElementSize>(ZERO_SIZE);

  const update = useCallback((next: ElementSize) => {
    setSize((prev) => (sameSize(prev, next) ? prev : next));
  }, []);

  // visx useParentSize: passive effect.
  useEffect(() => {
    const element = ref.current;
    if (timing !== "observer" || !element || typeof ResizeObserver === "undefined") {
      return;
    }
    return observeContentRect(element, debounceTime, update);
  }, [ref, debounceTime, timing, update]);

  useIsomorphicLayoutEffect(() => {
    const element = ref.current;
    if (timing !== "layout" || !element) {
      return;
    }
    return observeLayoutSize(element, debounceTime, update);
  }, [ref, debounceTime, timing, update]);

  return size;
}

export interface ChartParentSizeProps {
  children: (size: { width: number; height: number }) => ReactNode;
  className?: string;
  debounceTime?: number;
  style?: CSSProperties;
}

/**
 * Drop-in for visx `<ParentSize>` without its `overflow: hidden` measuring
 * layer, so tooltips, markers, and strokes at the chart edge aren't clipped.
 * Measures before first paint (see {@link useElementSize}).
 */
export function ParentSize({
  children,
  className,
  debounceTime,
  style,
}: ChartParentSizeProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(parentRef, debounceTime ?? 300);
  return (
    <div
      className={className}
      style={{ position: "relative", width: "100%", height: "100%", ...style }}
    >
      <div ref={parentRef} style={{ position: "absolute", inset: 0 }}>
        {children({ width, height })}
      </div>
    </div>
  );
}
