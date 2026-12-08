import { useId } from 'react';
import type { ReactNode } from 'react';

// The page heading: an optional eyebrow, the title (32px, 650), a muted description, a meta row (status and
// facts) and right-aligned actions. Use one primary action per page; secondary actions go in the same row.
interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  eyebrow?: string;
  meta?: ReactNode;
  children?: ReactNode;
}

export function PageHeader({ title, description, actions, eyebrow, meta, children }: PageHeaderProps) {
  const descriptionId = useId();
  return (
    <header className="page-header" aria-describedby={description ? descriptionId : undefined}>
      <div className="page-heading">
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1 className="page-title">{title}</h1>
        {description ? <p className="page-description" id={descriptionId}>{description}</p> : null}
        {meta ? <div className="page-meta">{meta}</div> : null}
        {children}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}
