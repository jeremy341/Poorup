import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from './cn';
import { usePopover, useTypeahead } from './usePopover';

// A select-only combobox (WAI-ARIA pattern) that replaces the native <select>. Focus stays on the trigger and
// aria-activedescendant names the highlighted option. With `name`, a hidden input carries the value into forms.
export interface SelectOption {
  value: string;
  label: string;
  // Consecutive options with the same group sit under one heading.
  group?: string;
  disabled?: boolean;
}

export interface SelectProps {
  options: ReadonlyArray<SelectOption>;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  name?: string;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  size?: 'default' | 'small';
  className?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
}

const PAGE_STEP = 10;
const OPEN_KEYS = ['ArrowDown', 'ArrowUp', 'Enter', ' ', 'Home', 'End'];

// Moves `delta` enabled options from `from`, stopping at either end.
function step(options: ReadonlyArray<SelectOption>, from: number, delta: number): number {
  const direction = Math.sign(delta);
  let index = from;
  for (let moved = 0; moved < Math.abs(delta); moved += 1) {
    let probe = index + direction;
    while (options[probe]?.disabled) probe += direction;
    if (!options[probe]) break;
    index = probe;
  }
  return index;
}

function moveTarget(key: string, options: ReadonlyArray<SelectOption>, from: number): number | null {
  switch (key) {
    case 'ArrowDown': return step(options, from, 1);
    case 'ArrowUp': return step(options, from, -1);
    case 'PageDown': return step(options, from, PAGE_STEP);
    case 'PageUp': return step(options, from, -PAGE_STEP);
    case 'Home': return step(options, -1, 1);
    case 'End': return step(options, options.length, -1);
    default: return null;
  }
}

export function Select({
  options, value, defaultValue, onValueChange, name, id, placeholder = 'Select…', disabled, invalid = false,
  size = 'default', className, 'aria-label': ariaLabel, 'aria-describedby': describedBy,
}: SelectProps) {
  const [inner, setInner] = useState(defaultValue ?? '');
  const current = value ?? inner;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [listLabel, setListLabel] = useState<string | undefined>(undefined);
  const trigger = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const typeahead = useTypeahead();
  const close = useCallback(() => setOpen(false), []);
  const popup = usePopover(open, trigger, close);
  const selectedIndex = options.findIndex(option => option.value === current);
  const selected = options[selectedIndex];

  useEffect(() => {
    if (open) popup.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active, popup]);

  // A form reset restores the default, as it would for a native control.
  useEffect(() => {
    const form = trigger.current?.closest('form');
    if (!form) return undefined;
    const reset = (): void => setInner(defaultValue ?? '');
    form.addEventListener('reset', reset);
    return () => form.removeEventListener('reset', reset);
  }, [defaultValue]);

  function show(at = selectedIndex): void {
    setListLabel(ariaLabel ?? trigger.current?.labels?.[0]?.textContent ?? undefined);
    setActive(at >= 0 ? at : step(options, -1, 1));
    setOpen(true);
  }

  function choose(index: number): void {
    const option = options[index];
    if (!option || option.disabled) return;
    setOpen(false);
    if (option.value === current) return;
    setInner(option.value);
    onValueChange?.(option.value);
  }

  function search(key: string): void {
    const found = typeahead.find(key, options.map(option => option.label), open ? active : selectedIndex, index => !options[index]?.disabled);
    if (!open) show(found >= 0 ? found : selectedIndex);
    else if (found >= 0) setActive(found);
  }

  function onOpenKey(event: KeyboardEvent<HTMLButtonElement>): void {
    const { key } = event;
    const target = moveTarget(key, options, active);
    if (target !== null) {
      event.preventDefault();
      setActive(target);
    } else if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      choose(active);
    } else if (key === 'Escape') {
      // Stop here so an enclosing dialog stays open.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (key === 'Tab') {
      choose(active);
      setOpen(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    const { key } = event;
    const typed = key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && (key !== ' ' || typeahead.active());
    if (typed) {
      event.preventDefault();
      search(key);
    } else if (open) {
      onOpenKey(event);
    } else if (OPEN_KEYS.includes(key)) {
      event.preventDefault();
      show(key === 'Home' || key === 'End' ? moveTarget(key, options, selectedIndex) ?? selectedIndex : selectedIndex);
    }
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        role="combobox"
        id={id}
        className={cn('select', size === 'small' && 'select--small', className)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        aria-label={ariaLabel}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        value={current}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        onBlur={close}
      >
        <span className={cn('select-value', !selected && 'select-value--empty')}>{selected?.label ?? placeholder}</span>
        <ChevronDown className="select-chevron" size={15} aria-hidden="true" />
      </button>
      {name ? <input type="hidden" name={name} value={current} disabled={disabled} /> : null}
      {open ? createPortal(
        // The press is cancelled so focus stays on the trigger while an option is picked.
        <div ref={popup} className="popover" role="presentation" onPointerDown={event => event.preventDefault()} onMouseDown={event => event.preventDefault()}>
          <div className="listbox" role="listbox" id={listId} aria-label={listLabel}>
            {options.map((option, index) => (
              <div key={option.value} role="presentation">
                {option.group && option.group !== options[index - 1]?.group ? <div className="listbox-group" role="presentation">{option.group}</div> : null}
                {/* Keyboard selection is handled on the combobox, which keeps focus. */}
                {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events */}
                <div
                  role="option"
                  tabIndex={-1}
                  id={`${listId}-${index}`}
                  className="listbox-option"
                  aria-selected={option.value === current}
                  aria-disabled={option.disabled || undefined}
                  data-active={index === active}
                  onMouseMove={() => { if (!option.disabled && index !== active) setActive(index); }}
                  onClick={() => choose(index)}
                >
                  <span>{option.label}</span>
                  <Check className="listbox-check" size={15} aria-hidden="true" />
                </div>
              </div>
            ))}
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
