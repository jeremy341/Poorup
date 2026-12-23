import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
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

type Move = (options: ReadonlyArray<SelectOption>, from: number) => number;

const MOVES: Readonly<Record<string, Move>> = {
  ArrowDown: (options, from) => step(options, from, 1),
  ArrowUp: (options, from) => step(options, from, -1),
  PageDown: (options, from) => step(options, from, PAGE_STEP),
  PageUp: (options, from) => step(options, from, -PAGE_STEP),
  Home: options => step(options, -1, 1),
  End: options => step(options, options.length, -1),
};

function moveTarget(key: string, options: ReadonlyArray<SelectOption>, from: number): number | null {
  return MOVES[key]?.(options, from) ?? null;
}

// A space only counts as typing once a search is under way.
function isTypedKey(event: KeyboardEvent, searching: () => boolean): boolean {
  const chord = event.ctrlKey || event.metaKey || event.altKey;
  if (chord || event.key.length !== 1) return false;
  return event.key !== ' ' || searching();
}

// A form reset restores the default, as it would for a native control.
function useFormReset(control: RefObject<HTMLButtonElement | null>, setValue: (value: string) => void, defaultValue: string | undefined): void {
  useEffect(() => {
    const form = control.current?.closest('form');
    if (!form) return undefined;
    const reset = (): void => setValue(defaultValue ?? '');
    form.addEventListener('reset', reset);
    return () => form.removeEventListener('reset', reset);
  }, [control, setValue, defaultValue]);
}

interface ListState {
  options: ReadonlyArray<SelectOption>;
  listId: string;
  current: string;
  active: number;
  setActive: (index: number) => void;
  choose: (index: number) => void;
}

function SelectRow({ index, list }: { index: number; list: ListState }) {
  const { options, listId, current, active, setActive, choose } = list;
  const option = options[index]!;
  return (
    <div role="presentation">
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
  );
}

function SelectPopup({ popupRef, label, list }: { popupRef: RefObject<HTMLDivElement | null>; label: string | undefined; list: ListState }) {
  return createPortal(
    // The press is cancelled so focus stays on the trigger while an option is picked.
    <div ref={popupRef} className="popover" role="presentation" onPointerDown={event => event.preventDefault()} onMouseDown={event => event.preventDefault()}>
      <div className="listbox" role="listbox" id={list.listId} aria-label={label}>
        {list.options.map((option, index) => <SelectRow key={option.value} index={index} list={list} />)}
      </div>
    </div>,
    document.body,
  );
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

  useFormReset(trigger, setInner, defaultValue);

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
    if (isTypedKey(event, typeahead.active)) {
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
      {open ? <SelectPopup popupRef={popup} label={listLabel} list={{ options, listId, current, active, setActive, choose }} /> : null}
    </>
  );
}
