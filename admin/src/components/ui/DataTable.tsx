import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { cn } from './cn';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  sortValue?: (row: T) => number | string | null;
  align?: 'left' | 'right';
}

interface DataTableProps<T> {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  emptyState?: ReactNode;
  initialSort?: { key: string; direction: 'asc' | 'desc' } | null;
  className?: string;
  // Dense rows are 36px instead of 44px, for request logs and audit trails.
  dense?: boolean;
}

type SortState = { key: string; direction: 'asc' | 'desc' } | null;

export function DataTable<T>({ caption, columns, rows, rowKey, emptyState, initialSort = null, className, dense = false }: DataTableProps<T>) {
  const [sort, setSort] = useState<SortState>(initialSort);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);

  // A wrapper that can scroll sideways must be reachable by keyboard and named, or its hidden columns are lost.
  useLayoutEffect(() => {
    const element = wrapRef.current;
    if (!element) return undefined;
    const measure = (): void => {
      const next = element.scrollWidth > element.clientWidth;
      setScrollable(previous => (previous === next ? previous : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [rows, columns]);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const column = columns.find(item => item.key === sort.key);
    if (!column?.sortValue) return rows;
    const factor = sort.direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const left = column.sortValue?.(a) ?? null;
      const right = column.sortValue?.(b) ?? null;
      if (left === null && right === null) return 0;
      if (left === null) return 1;
      if (right === null) return -1;
      if (typeof left === 'number' && typeof right === 'number') return (left - right) * factor;
      return String(left).localeCompare(String(right)) * factor;
    });
  }, [rows, columns, sort]);

  function toggle(column: Column<T>): void {
    if (!column.sortValue) return;
    setSort(previous => {
      if (previous?.key !== column.key) return { key: column.key, direction: 'asc' };
      if (previous.direction === 'asc') return { key: column.key, direction: 'desc' };
      return null;
    });
  }

  return (
    <div
      className={cn('table-wrap', className)}
      data-testid="data-table"
      ref={wrapRef}
      {...(scrollable ? { tabIndex: 0, role: 'region', 'aria-label': caption } : {})}
    >
      <table className={cn('data-table', dense && 'data-table--compact')}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map(column => {
              const active = sort?.key === column.key;
              const ariaSort = active ? (sort?.direction === 'asc' ? 'ascending' : 'descending') : (column.sortValue ? 'none' : undefined);
              return (
                <th key={column.key} scope="col" aria-sort={ariaSort} className={column.align === 'right' ? 'align-right' : undefined}>
                  {column.sortValue ? (
                    <button className="sort-button" type="button" onClick={() => toggle(column)}>
                      {column.header}
                      <span className="sort-hint" aria-hidden="true">{active ? (sort?.direction === 'asc' ? '↑' : '↓') : '↕'}</span>
                    </button>
                  ) : column.header}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map(row => (
            <tr key={rowKey(row)}>
              {columns.map(column => <td key={column.key} className={column.align === 'right' ? 'align-right numeric' : undefined}>{column.render(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {sorted.length === 0 ? <div className="table-empty">{emptyState ?? <p>No rows to show.</p>}</div> : null}
    </div>
  );
}
