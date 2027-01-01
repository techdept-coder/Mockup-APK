import { useEffect, useRef, useState, type ReactNode } from 'react';

import { DATA_MODE } from '../api/config';
import { DATE_RANGE_OPTIONS, resolveRange, utcToday } from '../lib/dates';
import type { DateRangeKey, DateRangeSelection } from '../lib/types';
import { Collapse } from './Collapse';
import { RangeMenu } from './RangeMenu';
import { Button, Field } from './ui';

export function RangeChips({
  value,
  onChange,
  datesOpen,
  onDatesOpenChange,
  beside,
  'data-dev': dev = 'pulse.dates',
}: {
  value: DateRangeSelection;
  onChange: (range: DateRangeSelection) => void;
  /** Shows the From and To fields. */
  datesOpen: boolean;
  onDatesOpenChange: (open: boolean) => void;
  /** Folds the chips into one pill and puts this next to it. */
  beside?: ReactNode;
  /** The Dev mode section this belongs to. */
  'data-dev'?: string;
}) {
  const today = utcToday();
  const selectedRef = useRef<HTMLButtonElement | null>(null);
  const [customStart, setCustomStart] = useState(value.customStart ?? today);
  const [customEnd, setCustomEnd] = useState(value.customEnd ?? today);

  useEffect(() => {
    const chip = selectedRef.current;
    const row = chip?.parentElement;
    if (!chip || !row) return;
    const index = DATE_RANGE_OPTIONS.findIndex((option) => option.value === value.key);
    if (index <= 3) {
      row.scrollLeft = 0;
      return;
    }
    const rowRect = row.getBoundingClientRect();
    const chipRect = chip.getBoundingClientRect();
    // The phone may be drawn smaller than its layout, and scrolling counts in layout pixels.
    const scale = rowRect.width / row.offsetWidth || 1;
    const before = (chipRect.left - rowRect.left) / scale - 8;
    const after = (chipRect.right - rowRect.right) / scale + 8;
    if (before < 0) row.scrollLeft += before;
    else if (after > 0) row.scrollLeft += after;
  }, [value.key]);

  useEffect(() => {
    if (value.customStart) setCustomStart(value.customStart);
    if (value.customEnd) setCustomEnd(value.customEnd);
  }, [value.customStart, value.customEnd]);

  // Opened from the calendar: start from the dates on screen. Nothing changes until they are compared.
  useEffect(() => {
    if (!datesOpen || value.key === 'CUSTOM') return;
    const { start, end } = resolveRange({ key: value.key }, today);
    setCustomStart(start);
    setCustomEnd(end > today ? today : end);
  }, [datesOpen, value.key, today]);

  const select = (key: DateRangeKey) => {
    if (key === 'CUSTOM') {
      onDatesOpenChange(value.key === 'CUSTOM' ? !datesOpen : true);
      onChange({ key, customStart, customEnd });
      return;
    }
    onDatesOpenChange(false);
    onChange({ key });
  };

  return (
    <div className="range-block" data-dev={dev}>
      {beside ? (
        <div className="compare-row">
          <RangeMenu value={value} onSelect={select} />
          {beside}
        </div>
      ) : (
        <div className="salon-pills range-pills">
          {DATE_RANGE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              ref={value.key === option.value ? selectedRef : undefined}
              className={value.key === option.value ? 'selected' : ''}
              onClick={() => select(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
      {/* The live API can't measure chosen dates. */}
      <Collapse open={datesOpen && DATA_MODE !== 'api'}>
        <div className="custom-range">
          <Field
            label="From"
            type="date"
            value={customStart}
            max={customEnd}
            onChange={(e) => setCustomStart(e.target.value)}
          />
          <Field
            label="To"
            type="date"
            value={customEnd}
            min={customStart}
            max={today}
            onChange={(e) => setCustomEnd(e.target.value)}
          />
          <Button
            label="Compare these dates"
            variant="secondary"
            onClick={() => {
              if (!customStart || !customEnd || customStart > customEnd) return;
              onChange({ key: 'CUSTOM', customStart, customEnd });
            }}
          />
        </div>
      </Collapse>
    </div>
  );
}
