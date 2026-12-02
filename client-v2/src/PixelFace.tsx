import type { PixelFace as PixelFaceModel } from './contracts';

const safeColor = /^#[0-9a-f]{6}$/i;

export function PixelFace({ grid, size }: PixelFaceModel) {
  const width = grid[0]?.length ?? 0;
  if (!width || !grid.length) return null;
  return <svg width={width * size} height={grid.length * size} viewBox={`0 0 ${width} ${grid.length}`} shapeRendering="crispEdges" aria-hidden="true">
    {grid.flatMap((row, y) => row.map((fill, x) => (
      (typeof fill === 'number' && Boolean(fill)) || (typeof fill === 'string' && safeColor.test(fill))
        ? <rect key={`${x}:${y}`} x={x} y={y} width="1" height="1" fill={String(fill)} />
        : null
    )))}
  </svg>;
}
