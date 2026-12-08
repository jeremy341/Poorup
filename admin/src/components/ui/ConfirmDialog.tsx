import { useRef } from 'react';
import type { ReactNode } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';

// A confirmation for an action that changes state. Destructive confirmations focus Cancel first, so a stray
// Enter does not drop the change; the confirm button is a tinted red fill, never an outline.
interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open, title, description, confirmLabel = 'Confirm', cancelLabel = 'Cancel', destructive = false, busy = false, onConfirm, onCancel,
}: ConfirmDialogProps) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={open}
      title={title}
      description={description}
      busy={busy}
      onClose={onCancel}
      initialFocus={destructive ? cancelRef : confirmRef}
      actions={(
        <>
          <Button variant="ghost" onClick={onCancel} disabled={busy} ref={cancelRef}>{cancelLabel}</Button>
          <Button variant={destructive ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy} ref={confirmRef}>
            {busy ? 'Working…' : confirmLabel}
          </Button>
        </>
      )}
    />
  );
}
