/* eslint-disable */
// Vendored from Bklit UI (https://bklit.com/r, MIT, see ./LICENSE). Changes from upstream are listed in ./README.md.
// @ts-nocheck
export type BarValueLabelOrientation = "auto" | "horizontal" | "vertical";
export type BarValueLabelPosition = "top" | "center" | "bottom";

/** Approximate rendered height of a 12px label. */
const LABEL_LINE_HEIGHT = 12;
/** Distance between a top/bottom-aligned label and the bar edge. */
const LABEL_INSET = 6;
/** Smallest bar thickness (across the text) that still fits a 12px label. */
const MIN_CROSS_SIZE = LABEL_LINE_HEIGHT + 6;

interface BarValueLabelLayoutInput {
  x: number;
  y: number;
  width: number;
  height: number;
  labelWidth: number;
  isHorizontal: boolean;
  orientation: BarValueLabelOrientation;
  position: BarValueLabelPosition;
}

/** Whether the label fits inside the bar, and whether it has to be rotated. */
function resolveLabelFit({
  width,
  height,
  labelWidth,
  orientation,
}: BarValueLabelLayoutInput) {
  const normalFits = width >= labelWidth + 10 && height >= MIN_CROSS_SIZE;
  const rotatedFits = height >= labelWidth + 10 && width >= MIN_CROSS_SIZE;
  if (orientation === "horizontal") {
    return { fits: normalFits, rotated: false };
  }
  if (orientation === "vertical") {
    return { fits: rotatedFits, rotated: rotatedFits };
  }
  return {
    fits: normalFits || rotatedFits,
    rotated: rotatedFits && !normalFits,
  };
}

/** Horizontal bars: "top" is the value end (right), "bottom" the base (left). */
function horizontalBarLabelX(
  { x, width, position }: BarValueLabelLayoutInput,
  extentX: number
) {
  if (position === "top") {
    return x + width - LABEL_INSET - extentX / 2;
  }
  if (position === "bottom") {
    return x + LABEL_INSET + extentX / 2;
  }
  return x + width / 2;
}

function verticalBarLabelY(
  { y, height, position }: BarValueLabelLayoutInput,
  extentY: number
) {
  if (position === "top") {
    return y + LABEL_INSET + extentY / 2;
  }
  if (position === "bottom") {
    return y + height - LABEL_INSET - extentY / 2;
  }
  return y + height / 2;
}

export function getBarValueLabelLayout(input: BarValueLabelLayoutInput) {
  const { x, y, width, height, labelWidth, isHorizontal } = input;
  const { fits, rotated } = resolveLabelFit(input);
  // Footprint of the (possibly rotated) label, so top/bottom placement keeps
  // the whole label inside the bar instead of just its centre point.
  const extentX = rotated ? LABEL_LINE_HEIGHT : labelWidth;
  const extentY = rotated ? labelWidth : LABEL_LINE_HEIGHT;

  return {
    fits,
    rotated,
    x: isHorizontal ? horizontalBarLabelX(input, extentX) : x + width / 2,
    y: isHorizontal ? y + height / 2 : verticalBarLabelY(input, extentY),
  };
}
