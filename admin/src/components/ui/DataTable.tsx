import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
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

function useScrollableTable<T>(rows: T[], columns: Column<T>[]) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);
  // Keyboard focus names the wrapper only when hidden columns need horizontal scrolling.
  useLayoutEffect(() => {
    const element = wrapRef.current;
    if (!element) return undefined;
    const measure = (): void => setScrollable(element.scrollWidth > element.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [rows, columns]);
  return { wrapRef, scrollable };
}

type CellValue = number | string | null;

function compareValues(left: CellValue, right: CellValue, direction: number): number {
  if (left === right) return 0;
  // Missing values keep their position at the end in both directions.
  if (left === null) return 1;
  if (right === null) return -1;
  if (typeof left === 'number' && typeof right === 'number') return (left - right) * direction;
  return String(left).localeCompare(String(right)) * direction;
}

function sortRows<T>(rows: T[], columns: Column<T>[], sort: SortState): T[] {
  if (!sort) return rows;
  const column = columns.find(item => item.key === sort.key);
  if (!column?.sortValue) return rows;
  const read = column.sortValue.bind(column);
  const direction = sort.direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => compareValues(read(a) ?? null, read(b) ?? null, direction));
}

function nextSort(sort: SortState, key: string): SortState {
  if (sort?.key !== key) return { key, direction: 'asc' };
  return sort.direction === 'asc' ? { key, direction: 'desc' } : null;
}

const SORT_LABELS = {
  asc: { aria: 'ascending', Icon: ArrowUp },
  desc: { aria: 'descending', Icon: ArrowDown },
  none: { aria: 'none', Icon: ArrowUpDown },
} as const;

function TableHeading<T>({ column, sort, toggle }: { column: Column<T>; sort: SortState; toggle: (column: Column<T>) => void }) {
  const heading = SORT_LABELS[sort?.key === column.key ? sort.direction : 'none'];
  return (
    <th scope="col" aria-sort={column.sortValue ? heading.aria : undefined} className={column.align === 'right' ? 'align-right' : undefined}>
      {column.sortValue ? (
        <button className="sort-button" type="button" onClick={() => toggle(column)}>
          {column.header}
          <heading.Icon className="sort-hint" size={13} aria-hidden="true" />
        </button>
      ) : column.header}
    </th>
  );
}

export function DataTable<T>({ caption, columns, rows, rowKey, emptyState, initialSort = null, className, dense = false }: DataTableProps<T>) {
  const [sort, setSort] = useState<SortState>(initialSort);
  const { wrapRef, scrollable } = useScrollableTable(rows, columns);
  const sorted = useMemo(() => sortRows(rows, columns, sort), [rows, columns, sort]);

  function toggle(column: Column<T>): void {
    if (!column.sortValue) return;
    setSort(previous => nextSort(previous, column.key));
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
            {columns.map(column => <TableHeading key={column.key} column={column} sort={sort} toggle={toggle} />)}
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
