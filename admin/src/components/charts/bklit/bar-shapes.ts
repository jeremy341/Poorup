// Box geometry and paint layers shared by the animated and the static bar. Split out of `bar.tsx`.

export interface BarBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Geometry for one bar — independent of hover, so it is memoized once. */
export interface BarGeometry extends BarBox {
  key: string;
  index: number;
  rx: number;
  growOrigin: number;
  /** Per-bar fill from `colorKey`. */
  fill: string | undefined;
  valueLabel: string | undefined;
  labelX: number;
  labelY: number;
  labelTransform: string | undefined;
}

/** Paint layers for one bar: the fill, an optional pattern over it, and an
 * optional stroke inset inside the bar's edge. */
export interface BarLayer {
  key: string;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  /** Shrinks the rect on every side, so a stroke sits inside the bar. */
  inset: number;
}

export interface BarPaint {
  fill: string;
  pattern?: string | undefined;
  insideStroke?: string | undefined;
  insideStrokeWidth?: number | undefined;
}

export function barLayers({
  fill,
  pattern,
  insideStroke,
  insideStrokeWidth = 0,
}: BarPaint): BarLayer[] {
  const layers: BarLayer[] = [{ key: "fill", fill, inset: 0 }];
  if (pattern) {
    layers.push({ key: "pattern", fill: pattern, inset: 0 });
  }
  if (insideStrokeWidth > 0) {
    layers.push({
      key: "inside-stroke",
      fill: "none",
      stroke: insideStroke ?? fill,
      strokeWidth: insideStrokeWidth,
      inset: insideStrokeWidth / 2,
    });
  }
  return layers;
}

/**
 * A bar box as Motion values. `attrX` / `attrY` animate the rect's x / y
 * attributes; plain `x` / `y` become a CSS translate, which also moves the
 * rect's user space, so a `userSpaceOnUse` fill laid over the bar's final box
 * (`dither`, or a `pattern`) would slide with it while the bar grows and snap
 * back when the static bar takes over.
 */
export function motionRect(rect: BarBox) {
  return {
    attrX: rect.x,
    attrY: rect.y,
    width: rect.width,
    height: rect.height,
  };
}

/** A bar's box collapsed onto its grow origin (zero length). */
export function collapsedBarBox(
  bar: BarGeometry,
  isHorizontal: boolean
): BarBox {
  return isHorizontal
    ? { x: bar.growOrigin, y: bar.y, width: 0, height: bar.height }
    : { x: bar.x, y: bar.growOrigin, width: bar.width, height: 0 };
}

export function insetRect(rect: BarBox, inset: number): BarBox {
  // Only the box: callers spread this onto a <rect>, so passing the whole
  // geometry through would leak its other fields (fill, index…) onto the DOM.
  if (inset === 0) {
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  }
  return {
    x: rect.x + inset,
    y: rect.y + inset,
    width: Math.max(0, rect.width - inset * 2),
    height: Math.max(0, rect.height - inset * 2),
  };
}
