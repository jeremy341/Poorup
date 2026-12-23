import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn';

// Native checkbox semantics with drawn boxes. Switch is the same input with role="switch", for a setting that
// applies as soon as it is flipped.
interface CheckProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode;
  hint?: ReactNode;
}

function CheckControl({ label, hint, className, id, kind, ...rest }: CheckProps & { kind: 'checkbox' | 'switch' }) {
  const generated = useId();
  const inputId = id ?? generated;
  const hintId = `${inputId}-hint`;
  return (
    <div className={cn('check', className)}>
      <input id={inputId} type="checkbox" role={kind === 'switch' ? 'switch' : undefined} className={kind}
        aria-describedby={hint ? hintId : undefined} {...rest} />
      <div className="check-text">
        <label className="check-label" htmlFor={inputId}>{label}</label>
        {hint ? <p className="field-hint" id={hintId}>{hint}</p> : null}
      </div>
    </div>
  );
}

export function Checkbox(props: CheckProps) {
  return <CheckControl {...props} kind="checkbox" />;
}

export function Switch(props: CheckProps) {
  return <CheckControl {...props} kind="switch" />;
}
