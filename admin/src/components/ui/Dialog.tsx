import { useEffect, useId, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';

// A modal sheet: 28px radius, 24px padding, an overlay shadow and a scrim. It fades in; it does not rise or scale.
// It traps focus, closes on Escape, moves focus to `initialFocus` (or the first control) on open, and returns
// focus to the element that opened it. The scrim closes it too, unless `busy` is set.
interface DialogProps {
  open: boolean;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  busy?: boolean;
  initialFocus?: RefObject<HTMLElement | null>;
  onClose: () => void;
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function trapFocus(event: KeyboardEvent, dialog: HTMLDivElement | null): void {
  if (!dialog) return;
  const focusable = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(element => element.offsetParent !== null);
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const edge = event.shiftKey ? first : last;
  const wrap = event.shiftKey ? last : first;
  if (edge && document.activeElement === edge) {
    event.preventDefault();
    wrap?.focus();
  }
}

function handleDialogKey(event: KeyboardEvent, dialog: HTMLDivElement | null, close: () => void): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    close();
    return;
  }
  if (event.key === 'Tab') trapFocus(event, dialog);
}

function useDialogFocus(open: boolean, onClose: () => void, initialFocus: DialogProps['initialFocus']) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = initialFocus?.current ?? dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();

    const onKeyDown = (event: KeyboardEvent): void => handleDialogKey(event, dialogRef.current, closeRef.current);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previous?.focus();
    };
  }, [open, initialFocus]);

  return dialogRef;
}

export function Dialog({ open, title, description, children, actions, busy = false, initialFocus, onClose }: DialogProps) {
  const dialogRef = useDialogFocus(open, onClose, initialFocus);
  const titleId = useId();
  const descriptionId = useId();

  if (!open) return null;

  return (
    <div className="dialog-layer">
      <button className="dialog-scrim" type="button" tabIndex={-1} aria-label="Close dialog" onClick={onClose} disabled={busy} />
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined} ref={dialogRef}>
        <h2 className="dialog-title" id={titleId}>{title}</h2>
        {description ? <div className="dialog-description" id={descriptionId}>{description}</div> : null}
        {children}
        {actions ? <div className="dialog-actions">{actions}</div> : null}
      </div>
    </div>
  );
}
