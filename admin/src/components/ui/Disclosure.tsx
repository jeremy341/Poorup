import type { ReactNode } from 'react';
import { cn } from './cn';

// A native <details>, so keyboard, find-in-page and screen readers work unchanged; only the marker is drawn.
interface DisclosureProps {
  summary: ReactNode;
  // Right-aligned fact shown beside the title, such as a count or a status.
  meta?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
}

export function Disclosure({ summary, meta, children, defaultOpen, className }: DisclosureProps) {
  return (
    <details className={cn('disclosure', className)} open={defaultOpen}>
      <summary>
        <span className="disclosure-title">{summary}</span>
        {meta ? <span className="disclosure-meta">{meta}</span> : null}
      </summary>
      <div className="disclosure-body">{children}</div>
    </details>
  );
}
