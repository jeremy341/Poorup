import { cloneElement, useCallback, useId, useRef, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { usePopover } from './usePopover';

// A short hint on hover or keyboard focus. Escape hides it. It never carries the only copy of a fact:
// the control keeps its own accessible name.
export function Tooltip({ content, children }: { content: string; children: ReactElement<{ 'aria-describedby'?: string }> }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const id = useId();
  const close = useCallback(() => setOpen(false), []);
  const popup = usePopover(open, anchor, close);
  return (
    // The span only listens; the focusable element is the child.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <span
      ref={anchor}
      className="tooltip-anchor"
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={close}
      onPointerDown={close}
      onFocus={event => { if (event.target.matches(':focus-visible')) setOpen(true); }}
      onBlur={close}
      onKeyDown={event => { if (event.key === 'Escape') close(); }}
    >
      {cloneElement(children, { 'aria-describedby': open ? id : undefined })}
      {open ? createPortal(<div ref={popup} className="tooltip" role="tooltip" id={id}>{content}</div>, document.body) : null}
    </span>
  );
}
