import { useCallback, useId, useRef, useState } from 'react';

import { DATE_RANGE_OPTIONS, formatSpan, resolveRange } from '../lib/dates';
import type { DateRangeKey, DateRangeSelection } from '../lib/types';
import { Icons } from './Icons';
import { useDismiss } from './useDismiss';

/** The same choices as the row of date chips, folded into one pill. The list lines up with the nearest positioned parent. */
export function RangeMenu({ value, onSelect }: { value: DateRangeSelection; onSelect: (key: DateRangeKey) => void }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const listId = useId();
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, wrapRef, toggleRef);
  const range = resolveRange(value);
  const label = value.key === 'CUSTOM' ? formatSpan(range.start, range.end) : DATE_RANGE_OPTIONS.find((option) => option.value === value.key)?.label;

  return (
    <div className="range-menu" ref={wrapRef}>
      <button ref={toggleRef} type="button" className="range-toggle" aria-label={`${label}. Change dates`} aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>
        <span>
          {label}
          <Icons.chevron size={14} />
        </span>
      </button>
      <ul id={listId} className={`pick-list ${open ? 'open' : ''}`} inert={!open}>
        {DATE_RANGE_OPTIONS.map((option) => (
          <li key={option.value}>
            <button
              type="button"
              aria-current={option.value === value.key ? 'true' : undefined}
              onClick={() => {
                setOpen(false);
                toggleRef.current?.focus();
                onSelect(option.value);
              }}
            >
              <span>{option.label}</span>
              {option.value === value.key ? <Icons.check size={18} /> : null}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
