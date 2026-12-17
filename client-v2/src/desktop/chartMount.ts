// CHART MOUNT: the only DOM-touching chart module. Paints the SVG from clientChartRender into a
// container, repaints on resize, and owns the hover, touch and keyboard readout. Painting is
// synchronous with no engine to load, so a chart is either drawn or never mounted.
import {
  normalizeChartSpec, layoutChart, chartSVG, hoverMarkup, nearestIndex, readoutText, preferredChartHeight,
} from "./chartRender.js";
import type { ChartLayout, ChartSpec } from "./chartRender.js";

interface ChartMountOptions {
  label?: string;
  describedBy?: string;
  width?: number;
  height?: number;
}

export interface ChartMountHandle {
  status: "ready";
  engine: "svg";
  spec: ChartSpec;
  show(index: number, announce?: boolean): void;
  dispose(): void;
  teardown(): void;
}

type Frame = { kind: "animation"; handle: number } | { kind: "timeout"; handle: ReturnType<typeof setTimeout> };
interface MountState {
  model: ChartLayout | null;
  active: number;
  frame: Frame | null;
  width: number;
  height: number;
}

const mounts = new WeakMap<Element, { container: HTMLElement; handle: ChartMountHandle }>();
const DEFAULT_WIDTH = 360;

function requestFrame(repaint: () => void): Frame {
  return typeof globalThis.requestAnimationFrame === "function"
    ? { kind: "animation", handle: globalThis.requestAnimationFrame(repaint) }
    : { kind: "timeout", handle: setTimeout(repaint, 16) };
}

function cancelFrame(frame: Frame): void {
  if (frame.kind === "animation" && typeof globalThis.cancelAnimationFrame === "function") {
    globalThis.cancelAnimationFrame(frame.handle);
  } else {
    clearTimeout(frame.handle);
  }
}

/**
 * Draw `input` (see normalizeChartSpec) into `container`. Returns a handle, or
 * null when there is no container. The container becomes a focusable group:
 * arrow keys step through the points and the value is announced politely.
 */
// The chart index an arrow, Home or End key moves to, or null when the key does not move the focus.
function chartKeyTarget(key: string, active: number, last: number) {
  if (key === "ArrowRight" || key === "ArrowDown") return active < 0 ? 0 : Math.min(last, active + 1);
  if (key === "ArrowLeft" || key === "ArrowUp") return active < 0 ? last : Math.max(0, active - 1);
  if (key === "Home") return 0;
  if (key === "End") return last;
  return null;
}

type ChartShowRequest = { container: HTMLElement; state: MountState; spec: ChartSpec; index: number; announce: boolean };

function clearChartReadout(container: HTMLElement, hover: Element | null) {
  if (hover) hover.innerHTML = "";
  const status = container.querySelector(".pc-live");
  if (status) status.textContent = "";
}

function paintChartPoint({ container, state, spec, index, announce }: ChartShowRequest, hover: Element) {
  hover.innerHTML = hoverMarkup(state.model!, spec, index);
  container.querySelectorAll('.pc-bar[data-i="' + index + '"]').forEach(bar => bar.classList.add("is-active"));
  if (!announce) return;
  const status = container.querySelector(".pc-live");
  if (status) status.textContent = readoutText(spec, index);
}

function showChartPoint(request: ChartShowRequest) {
  const { container, state, index } = request;
  state.active = index;
  container.querySelectorAll(".pc-bar.is-active").forEach(bar => bar.classList.remove("is-active"));
  const hover = container.querySelector(".pc-hover");
  if (index < 0 || !hover || !state.model) {
    clearChartReadout(container, hover);
    return;
  }
  paintChartPoint(request, hover);
}

export function mountChart(target: HTMLElement | null | undefined, input: unknown, options: ChartMountOptions = {}): ChartMountHandle | null {
  if (!target) return null;
  const container = target;
  disposeChart(container);
  const spec = normalizeChartSpec(input);
  const label = options.label || spec.title;
  const state: MountState = { model: null, active: -1, frame: null, width: 0, height: 0 };
  const cleanups: Array<() => void> = [];

  const measure = () => ({
    width: Math.round(container.clientWidth) || options.width || DEFAULT_WIDTH,
    height: Math.round(container.clientHeight) || options.height || preferredChartHeight(spec),
  });

  function show(index: number, announce = true) {
    showChartPoint({ container, state, spec, index, announce });
  }

  function paint() {
    state.frame = null;
    const size = measure();
    state.width = size.width;
    state.height = size.height;
    state.model = layoutChart(spec, size);
    container.innerHTML = `${chartSVG(state.model, spec, { label, describedBy: options.describedBy || "" })}<p class="sr-only pc-live" aria-live="polite"></p>`;
    container.dataset.chartEngine = "svg";
    if (state.active >= 0) show(state.active, false);
  }

  function schedule() {
    if (state.frame) return;
    state.frame = requestFrame(() => {
      const size = measure();
      if (size.width !== state.width || size.height !== state.height) paint();
      else state.frame = null;
    });
  }

  const listen = <K extends keyof HTMLElementEventMap>(type: K, handler: (event: HTMLElementEventMap[K]) => void) => {
    container.addEventListener(type, handler);
    cleanups.push(() => container.removeEventListener(type, handler));
  };

  const indexAt = (event: PointerEvent) => {
    const svg = container.querySelector(".pc-svg");
    if (!svg || !state.model) return -1;
    const box = svg.getBoundingClientRect();
    return nearestIndex(state.model, { x: event.clientX - box.left, y: event.clientY - box.top });
  };

  container.setAttribute("role", "group");
  container.setAttribute("aria-roledescription", "chart");
  container.setAttribute("aria-label", `${label}. Use arrow keys to read each point.`);
  container.tabIndex = 0;
  if (options.describedBy) container.setAttribute("aria-describedby", options.describedBy);

  listen("pointermove", event => {
    if (event.pointerType === "touch") return;
    const index = indexAt(event);
    if (index !== state.active) show(index, false);
  });
  listen("pointerdown", event => show(indexAt(event), true));
  listen("pointerleave", event => {
    if (event.pointerType !== "touch" && globalThis.document?.activeElement !== container) show(-1);
  });
  listen("focusout", () => show(-1));
  listen("keydown", event => {
    const last = spec.labels.length - 1;
    if (last < 0) return;
    if (event.key === "Escape") {
      if (state.active < 0) return;
      event.stopPropagation();
      show(-1);
      return;
    }
    const next = chartKeyTarget(event.key, state.active, last);
    if (next === null) return;
    event.preventDefault();
    show(next, true);
  });

  let stopObserving = () => {};
  const Observer = globalThis.ResizeObserver;
  if (typeof Observer === "function") {
    const observer = new Observer(schedule);
    observer.observe(container);
    stopObserving = () => observer.disconnect();
  } else if (typeof globalThis.addEventListener === "function") {
    globalThis.addEventListener("resize", schedule);
    stopObserving = () => globalThis.removeEventListener?.("resize", schedule);
  }

  paint();

  const handle: ChartMountHandle = {
    status: "ready",
    engine: "svg",
    spec,
    show,
    dispose: () => disposeChart(container),
    teardown() {
      if (state.frame) cancelFrame(state.frame);
      stopObserving();
      cleanups.forEach(cleanup => cleanup());
    },
  };
  mounts.set(container, { container, handle });
  return handle;
}

export function disposeChart(target?: Element | null) {
  if (!target) return;
  const mounted = mounts.get(target);
  if (!mounted) return;
  const { handle, container } = mounted;
  handle.teardown();
  mounts.delete(container);
  container.innerHTML = "";
  container.removeAttribute("role");
  container.removeAttribute("aria-roledescription");
  container.removeAttribute("aria-label");
  container.removeAttribute("aria-describedby");
  container.removeAttribute("tabindex");
  delete container.dataset.chartEngine;
}

export function isChartMounted(container?: Element | null) {
  return Boolean(container && mounts.has(container));
}
