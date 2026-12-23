// Vendored from Bklit UI (https://bklit.com/r, MIT, see ./LICENSE). Changes from upstream are listed in ./README.md.
import { m, type MotionValue } from "motion/react";

/** Fade-mask and shimmer definitions for `<Grid>`. */

function FadeStops() {
  return (
    <>
      <stop offset="0%" style={{ stopColor: "white", stopOpacity: 0 }} />
      <stop offset="10%" style={{ stopColor: "white", stopOpacity: 1 }} />
      <stop offset="90%" style={{ stopColor: "white", stopOpacity: 1 }} />
      <stop offset="100%" style={{ stopColor: "white", stopOpacity: 0 }} />
    </>
  );
}

/** Mask that fades grid lines out at both ends: `"x"` left/right, `"y"` top/bottom. */
export function GridFadeMask({
  maskId,
  axis,
  width,
  height,
}: {
  maskId: string;
  axis: "x" | "y";
  width: number;
  height: number;
}) {
  const gradientId = `${maskId}-gradient`;
  return (
    <defs>
      <linearGradient
        id={gradientId}
        x1="0%"
        x2={axis === "x" ? "100%" : "0%"}
        y1="0%"
        y2={axis === "y" ? "100%" : "0%"}
      >
        <FadeStops />
      </linearGradient>
      <mask id={maskId}>
        <rect
          fill={`url(#${gradientId})`}
          height={height}
          width={width}
          x="0"
          y="0"
        />
      </mask>
    </defs>
  );
}

/** The moving gradient the shimmer rows are stroked with. */
export function GridShimmerGradient({
  id,
  transform,
  length,
  color,
}: {
  id: string;
  transform: MotionValue<string>;
  length: number;
  color: string;
}) {
  return (
    <defs>
      <m.linearGradient
        gradientTransform={transform}
        gradientUnits="userSpaceOnUse"
        id={id}
        x1={0}
        x2={length}
        y1={0}
        y2={0}
      >
        <stop offset="0%" stopColor={color} stopOpacity={0} />
        <stop offset="35%" stopColor={color} stopOpacity={0.45} />
        <stop offset="50%" stopColor={color} stopOpacity={1} />
        <stop offset="65%" stopColor={color} stopOpacity={0.45} />
        <stop offset="100%" stopColor={color} stopOpacity={0} />
      </m.linearGradient>
    </defs>
  );
}
