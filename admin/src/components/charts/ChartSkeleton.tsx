import { Skeleton } from '../ui/Skeleton';

// Shown while a chart module loads. It takes the chart's footprint so the page does not jump when it arrives.
export function ChartSkeleton({ height = 200 }: { height?: number }) {
  return (
    <div className="chart-skeleton" aria-hidden="true">
      <Skeleton className="skeleton--panel" style={{ minHeight: height }} />
    </div>
  );
}
