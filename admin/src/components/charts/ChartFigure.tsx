import type { ReactNode } from 'react';
import { useId } from 'react';
import './charts.css';

export interface LegendItem {
  label: string;
  tone: 'primary' | 'secondary' | null;
  note?: string;
}

export interface TableModel {
  caption: string;
  headers: string[];
  rows: Array<Array<string>>;
}

interface ChartFigureProps {
  // The one summary: used as the region's aria-label and printed as the visible text below the chart.
  summary: string;
  coverage?: string;
  legend: LegendItem[];
  table: TableModel;
  children: ReactNode;
  footnote?: string;
  // Anything that is its own state beside the chart, such as withheld cohorts. It is never drawn as a bar.
  extra?: ReactNode;
}

// A chart with its alternatives. The region is focusable, and its aria-label is the same summary the text shows.
// The canvas inside is role="img" with the same label, and the data table under it is the authoritative version.
export function ChartFigure({ summary, coverage, legend, table, children, footnote, extra }: ChartFigureProps) {
  const tableId = useId();
  return (
    <div className="chart-figure">
      {/* Focusable on purpose: keyboard users reach the labelled summary and then the data table below. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className="chart-region" role="group" aria-label={summary} tabIndex={0}>
        {children}
      </div>
      <ul className="chart-legend" aria-label="Legend">
        {legend.map(item => (
          <li key={item.label} className="chart-legend-item">
            {item.tone ? <span aria-hidden="true" className={`chart-swatch chart-swatch--${item.tone}`} /> : <span aria-hidden="true" className="chart-swatch chart-swatch--none" />}
            <span>{item.label}</span>
            {item.note ? <span className="chart-legend-note">{item.note}</span> : null}
          </li>
        ))}
      </ul>
      <p className="chart-summary">{summary}</p>
      {coverage ? <p className="chart-coverage">{coverage}</p> : null}
      {footnote ? <p className="chart-footnote">{footnote}</p> : null}
      {extra}
      <details className="chart-table">
        <summary aria-controls={tableId}>View data table</summary>
        <div className="table-wrap">
          <table id={tableId} className="data-table data-table--compact">
            <caption className="chart-table-caption">{table.caption}</caption>
            <thead>
              <tr>{table.headers.map((header, index) => (
                <th key={header} scope="col" className={index === 0 ? undefined : 'align-right'}>{header}</th>
              ))}</tr>
            </thead>
            <tbody>
              {table.rows.map((row, rowIndex) => (
                <tr key={`${row[0] ?? ''}-${rowIndex}`}>
                  {row.map((cell, index) => (
                    index === 0
                      ? <td key={`cell-${index}`}>{cell}</td>
                      : <td key={`cell-${index}`} className="align-right numeric">{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
