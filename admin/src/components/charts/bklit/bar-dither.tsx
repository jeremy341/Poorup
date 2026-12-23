// Dithered bar paint: the pattern defs and the per-bar fill/pattern pair. Split out of `bar.tsx`.
import { useMemo } from "react";
import type { BarDitherOptions } from "./bar";
import type { BarBox, BarGeometry } from "./bar-shapes";
import { chartCssVars } from "./chart-context";
import {
  type BarRect,
  barDitherPath,
  resolveDither,
} from "./dither/dither-core";

/** Tint a colour for the solid layer under a dither. */
function ditherTint(color: string, tint: number): string {
  if (tint <= 0 || color.startsWith("url(")) {
    return "transparent";
  }
  return `color-mix(in oklch, ${color} ${Math.round(tint * 100)}%, transparent)`;
}

function denseEdge(
  bar: BarBox,
  growOrigin: number,
  isHorizontal: boolean
): BarRect["dense"] {
  if (isHorizontal) {
    return growOrigin <= bar.x + bar.width / 2 ? "right" : "left";
  }
  return growOrigin >= bar.y + bar.height / 2 ? "top" : "bottom";
}

export interface BarDitherInput {
  dither?: boolean | BarDitherOptions | undefined;
  geometries: BarGeometry[];
  fill: string;
  stroke?: string | undefined;
  pattern?: string | undefined;
  isHorizontal: boolean;
  /** `useId` value of the series, for unique pattern ids. */
  uniqueId: string;
}

export function useBarDither({
  dither,
  geometries,
  fill,
  stroke,
  pattern,
  isHorizontal,
  uniqueId,
}: BarDitherInput) {
  const ditherConfig = useMemo(() => resolveDither(dither), [dither]);
  const ditherFrom = typeof dither === "object" ? dither.from : undefined;
  const ditherTo = typeof dither === "object" ? dither.to : undefined;
  const ditherIdBase = `bar-dither-${uniqueId.replace(/:/g, "")}`;
  const ditherDefs = useMemo(() => {
    if (!ditherConfig) {
      return null;
    }
    return geometries.map((bar) => {
      const rect = {
        x: bar.x,
        y: bar.y,
        width: bar.width,
        height: bar.height,
      };
      const d = barDitherPath(
        { ...rect, dense: denseEdge(rect, bar.growOrigin, isHorizontal) },
        {
          cell: ditherConfig.cell,
          gap: ditherConfig.gap,
          gamma: ditherConfig.gamma,
          matrix: ditherConfig.matrix,
          from: ditherFrom,
          to: ditherTo,
        }
      );
      const base = bar.fill ?? fill;
      const ink =
        ditherConfig.color ??
        (base.startsWith("url(") ? (stroke ?? chartCssVars.linePrimary) : base);
      // The tile is the bar's own box, with the cells drawn from its top-left
      // (`barDitherPath` is bar-local), so the dither travels with the bar —
      // stacked segments rise from the baseline into place — instead of
      // staying at the final box while the bar moves under it.
      return (
        <pattern
          data-slot="bar-dither"
          height={1}
          id={`${ditherIdBase}-${bar.index}`}
          key={bar.key}
          patternUnits="objectBoundingBox"
          width={1}
          x={0}
          y={0}
        >
          <path d={d} fill={ink} shapeRendering="crispEdges" />
        </pattern>
      );
    });
  }, [
    ditherConfig,
    ditherFrom,
    ditherTo,
    ditherIdBase,
    fill,
    geometries,
    isHorizontal,
    stroke,
  ]);

  const barPaint = (bar: BarGeometry) => {
    const base = bar.fill ?? fill;
    if (!ditherConfig) {
      return { fill: base, pattern };
    }
    return {
      fill: ditherTint(base, ditherConfig.tint),
      pattern: `url(#${ditherIdBase}-${bar.index})`,
    };
  };

  return { ditherDefs, barPaint };
}
