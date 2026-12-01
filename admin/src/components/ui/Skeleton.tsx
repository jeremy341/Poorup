import type { CSSProperties } from 'react';
import { cn } from './cn';

// Placeholder blocks shaped like the content they stand in for. They are decorative: the state line beside
// them carries the words, so assistive technology skips them. They fade in after 160ms (see components.css).
export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <span className={cn('skeleton', className)} style={style} aria-hidden="true" />;
}

export function SkeletonTiles({ count, className }: { count: number; className?: string }) {
  return (
    <div className={cn('tile-grid', className)} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div className="skeleton-tile" key={index}>
          <Skeleton className="skeleton--line" />
          <Skeleton className="skeleton--value" />
          <Skeleton className="skeleton--line" style={{ width: '70%' }} />
        </div>
      ))}
    </div>
  );
}

export function SkeletonRows({ rows, className }: { rows: number; className?: string }) {
  return (
    <div className={cn('panel-body', className)} aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton className="skeleton--row" key={index} style={{ width: `${100 - (index % 3) * 8}%` }} />
      ))}
    </div>
  );
}
