import type { CSSProperties, ReactNode } from 'react';
import { cn } from './cn';

// Page layout primitives. Columns follow the page width (container queries on .page-stack), not the window.
export type GridLayout = 'two' | 'three' | 'four' | 'main-aside' | 'auto';

interface GridProps {
  // 'main-aside' is a wide column and a narrow one; 'auto' fits as many columns of at least `min` as fit.
  layout: GridLayout;
  min?: string;
  // 'start' lets cards keep their own height instead of stretching to the row.
  align?: 'stretch' | 'start';
  className?: string;
  children: ReactNode;
}

export function Grid({ layout, min, align = 'stretch', className, children }: GridProps) {
  return (
    <div className={cn('layout-grid', `layout-grid--${layout}`, align === 'start' && 'layout-grid--start', className)}
      style={min ? { '--grid-min': min } as CSSProperties : undefined}>
      {children}
    </div>
  );
}

// A column of blocks 16px apart, for one cell of a Grid.
export function Stack({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('layout-stack', className)}>{children}</div>;
}

export interface Definition {
  term: string;
  // null or undefined reads "Not recorded", never zero.
  value: ReactNode;
  detail?: ReactNode;
}

interface DefinitionGridProps {
  items: ReadonlyArray<Definition>;
  // 'grid' stacks each term over its value in as many columns as fit; 'rows' is a single label/value list.
  layout?: 'grid' | 'rows';
  className?: string;
}

export function DefinitionGrid({ items, layout = 'grid', className }: DefinitionGridProps) {
  return (
    <dl className={cn('desk-facts', layout === 'rows' && 'desk-facts--rows', className)}>
      {items.map(item => (
        <div key={item.term}>
          <dt>{item.term}</dt>
          <dd>
            {item.value ?? <span className="reading-missing">Not recorded</span>}
            {item.detail ? <span className="desk-fact-detail">{item.detail}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}
