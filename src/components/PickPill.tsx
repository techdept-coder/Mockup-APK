import { useCallback, useId, useRef, useState } from 'react';

import { Icons } from './Icons';
import { useDismiss } from './useDismiss';

/**
 * A small pill showing the current choice. Tapping it lists the others. The list lines up with the nearest positioned
 * parent, so give the row around it `position: relative`.
 */
export function PickPill<T extends string>({
  text,
  label,
  options,
  value,
  onChange,
  'data-dev': dev,
}: {
  text: string;
  /** What a screen reader calls the pill. */
  label: string;
  options: ReadonlyArray<{ value: T; label: string; detail?: string }>;
  value: T;
  onChange: (value: T) => void;
  /** The Dev mode section this belongs to. */
  'data-dev'?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const listId = useId();
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, wrapRef, toggleRef);

  return (
    <div className="compare" ref={wrapRef} data-dev={dev}>
      <button ref={toggleRef} type="button" className="compare-toggle" aria-label={label} aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>
        <span>
          {text}
          <Icons.chevron size={14} />
        </span>
      </button>
      <ul id={listId} className={`pick-list ${open ? 'open' : ''}`} inert={!open}>
        {options.map((option) => (
          <li key={option.value}>
            <button
              type="button"
              aria-current={option.value === value ? 'true' : undefined}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
                toggleRef.current?.focus();
              }}
            >
              <span>
                {option.label}
                {option.detail ? <span className="caption muted">{option.detail}</span> : null}
              </span>
              {option.value === value ? <Icons.check size={18} /> : null}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
